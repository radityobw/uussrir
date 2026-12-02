import { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Download, Lock, Star } from 'lucide-react';
import {
  ApiProblemError,
  getPublicFormApi,
  getPublicMaterialShareApi,
  submitPublicFormApi,
  type FormFieldItem,
  type PublicSharedMaterial,
} from '../lib/api';
import { HumanCheckWidget } from './HumanCheckWidget';

function checkVisible(field: FormFieldItem, answers: Record<string, unknown>): boolean {
  if (!field.visibleWhen) return true;
  const val = answers[field.visibleWhen.sourceFieldId];
  const target = field.visibleWhen.value;
  switch (field.visibleWhen.operator) {
    case 'equals':
      return String(val ?? '') === String(target ?? '');
    case 'not_equals':
      return String(val ?? '') !== String(target ?? '');
    case 'is_filled':
      return Array.isArray(val) ? val.length > 0 : val !== undefined && val !== null && String(val).trim() !== '';
    default:
      return true;
  }
}

export function PublicFormRunner({ token }: { token: string }) {
  const [shareKind, setShareKind] = useState<'form' | 'material'>('form');
  const [sharedMaterial, setSharedMaterial] = useState<{
    material: PublicSharedMaterial;
    signedFileUrl: string | null;
  } | null>(null);
  const [title, setTitle] = useState('Tautan Belajar & Formulir');
  const [formDescription, setFormDescription] = useState('');
  const [confirmationMessage, setConfirmationMessage] = useState('');
  const [fields, setFields] = useState<FormFieldItem[]>([]);
  const [requireConsent, setRequireConsent] = useState(false);
  const [needsCode, setNeedsCode] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [guardianName, setGuardianName] = useState('');
  const [guardianRelation, setGuardianRelation] = useState('Orang Tua');
  const [consentAgreed, setConsentAgreed] = useState(false);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [quizResult, setQuizResult] = useState<{
    earnedPoints: number;
    maxPoints: number;
    score100: number;
    correctCount: number;
    gradedCount: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [currentSectionIdx, setCurrentSectionIdx] = useState(0);
  const [sectionNotice, setSectionNotice] = useState<string | null>(null);
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaResetSignal, setCaptchaResetSignal] = useState(0);

  const loadSharedMaterial = async (code?: string) => {
    try {
      const matRes = await getPublicMaterialShareApi(token, code);
      setShareKind('material');
      setSharedMaterial(matRes);
      setTitle(matRes.material.title);
      setNeedsCode(false);
      setErrorMsg(null);
    } catch (matErr) {
      if (matErr instanceof ApiProblemError && matErr.code === 'ACCESS_CODE_REQUIRED') {
        setShareKind('material');
        setTitle('Materi Terkunci Kode Akses');
        setNeedsCode(true);
        setErrorMsg(matErr.message);
        return;
      }
      setErrorMsg(matErr instanceof Error ? matErr.message : 'Tautan tidak ditemukan atau sudah kedaluwarsa.');
    }
  };

  const loadForm = async (code?: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      if (shareKind === 'material' && code) {
        await loadSharedMaterial(code);
        return;
      }
      const data = await getPublicFormApi(token, code);
      setShareKind('form');
      setSharedMaterial(null);
      setTitle(data.title);
      setFormDescription(data.schema.description ?? '');
      setConfirmationMessage(data.schema.confirmationMessage ?? '');
      setFields(data.schema.fields);
      setRequireConsent(data.schema.requireParentalConsent);
      setNeedsCode(false);
    } catch (err) {
      if (err instanceof ApiProblemError && err.code === 'ACCESS_CODE_REQUIRED') {
        setShareKind('form');
        setNeedsCode(true);
        setErrorMsg(err.message);
        return;
      }
      if (err instanceof ApiProblemError && err.status === 404) {
        await loadSharedMaterial(code);
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Tautan tidak dapat dimuat.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setCurrentSectionIdx(0);
    setSectionNotice(null);
    setCaptchaToken('');
    void loadForm();
  }, [token]);

  const isFieldFilled = (fld: FormFieldItem, val: unknown): boolean => {
    if (Array.isArray(val)) return val.length > 0;
    if (fld.type === 'rating' || fld.type === 'linear_scale') return Number(val ?? 0) > 0;
    return val !== undefined && val !== null && String(val).trim() !== '';
  };

  const formSections: Array<{
    id: string;
    title: string;
    description: string;
    fields: FormFieldItem[];
  }> = [];
  {
    let activeSection = {
      id: 'sec-intro',
      title: '',
      description: formDescription,
      fields: [] as FormFieldItem[],
    };
    for (const fld of fields) {
      if (!checkVisible(fld, answers)) continue;
      if (fld.type === 'section') {
        if (activeSection.fields.length > 0 || activeSection.title || activeSection.description) {
          formSections.push(activeSection);
        }
        activeSection = {
          id: fld.id,
          title: fld.label,
          description: fld.description ?? '',
          fields: [],
        };
      } else {
        activeSection.fields.push(fld);
      }
    }
    if (
      formSections.length === 0 ||
      activeSection.fields.length > 0 ||
      activeSection.title ||
      activeSection.description
    ) {
      formSections.push(activeSection);
    }
  }
  const safeSectionIdx = Math.min(currentSectionIdx, Math.max(0, formSections.length - 1));
  const currentSection = formSections[safeSectionIdx];
  const isMultiSection = formSections.length > 1;

  const handleNextSection = () => {
    if (!currentSection) return;
    for (const fld of currentSection.fields) {
      if (fld.required && !isFieldFilled(fld, answers[fld.id])) {
        setSectionNotice(`Mohon lengkapi pertanyaan wajib "${fld.label}" terlebih dahulu.`);
        return;
      }
    }
    setSectionNotice(null);
    setCurrentSectionIdx((i) => Math.min(formSections.length - 1, i + 1));
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (captchaRequired && !captchaToken) {
      setErrorMsg('Selesaikan verifikasi keamanan terlebih dahulu sebelum mengirim.');
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const payload = {
        accessCode: accessCode || undefined,
        answers,
        consent: requireConsent
          ? { guardianName, guardianRelation, agreed: consentAgreed }
          : undefined,
        ...(captchaToken ? { captchaToken } : {}),
      };
      const res = await submitPublicFormApi(
        token,
        payload as Parameters<typeof submitPublicFormApi>[1]
      );
      setSubmittedId(res.submissionId);
      setQuizResult(res.quizResult ?? null);
    } catch (err) {
      setCaptchaResetSignal((n) => n + 1);
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengirim formulir.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4 py-10">
      <div className="w-full max-w-xl min-w-0 rounded-3xl border border-[#E2D9C8] bg-white p-6 shadow-sm sm:p-7">
        <div className="flex items-center gap-3 border-b border-[#E2D9C8] pb-4">
          <img src="/assets/uussrir-logo-blender.svg" alt="Logo" className="h-9 w-9 shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold break-words text-[#0D3B66]">{title}</h1>
            <p className="text-xs text-[#4B586B]">Uus Teaching Workspace | SMP Negeri 4 Kota Serang</p>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 rounded-xl border border-[#D65A71]/40 bg-[#FDECEE] px-3.5 py-2.5 text-xs font-medium text-[#A61D2F]">
            {errorMsg}
          </div>
        )}

        {submittedId ? (
          <div className="mt-6 rounded-2xl bg-[#EAF4EE] p-6 text-center text-[#2B593F]">
            <CheckCircle2 className="mx-auto h-8 w-8" />
            <div className="mt-2 font-display text-lg font-bold">Kiriman Diterima</div>
            {confirmationMessage && <p className="mt-1.5 text-sm font-medium">{confirmationMessage}</p>}
            {quizResult && (
              <div className="mx-auto mt-3 inline-flex items-center rounded-xl border border-[#5F8F72]/40 bg-white px-4 py-2 text-xs font-bold text-[#0D3B66]">
                Nilai Anda: {quizResult.score100} / 100 ({quizResult.correctCount} dari {quizResult.gradedCount} benar, {quizResult.earnedPoints}/{quizResult.maxPoints} poin)
              </div>
            )}
            <p className="mt-2 text-xs">Nomor referensi: {submittedId}</p>
          </div>
        ) : loading ? (
          <div className="mt-6 rounded-2xl border border-[#E2D9C8] bg-[#FAF8F5] p-6 text-center text-xs font-medium text-[#4B586B]">
            Memuat formulir...
          </div>
        ) : needsCode ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadForm(accessCode);
            }}
            className="mt-6 space-y-3"
          >
            <label className="flex items-center gap-1.5 text-xs font-semibold text-[#0D3B66]" htmlFor="gate-code">
              <Lock className="h-4 w-4 text-[#C79A3A]" />
              <span>{shareKind === 'material' ? 'Masukkan Kode Akses Materi' : 'Masukkan Kode Akses Formulir'}</span>
            </label>
            <input
              id="gate-code"
              type="text"
              required
              value={accessCode}
              onChange={(e) => setAccessCode(e.target.value)}
              className="font-mono-code min-h-[44px] w-full rounded-xl border border-[#C4B7A0] px-3.5 py-2.5 text-base sm:text-sm"
            />
            <button type="submit" className="min-h-[44px] w-full cursor-pointer rounded-xl bg-[#0D3B66] py-2.5 text-xs font-semibold text-white">
              {shareKind === 'material' ? 'Buka Materi' : 'Buka Formulir'}
            </button>
          </form>
        ) : shareKind === 'material' && sharedMaterial ? (
          <div className="mt-6 space-y-4">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#EAF4EE] px-3 py-1 text-xs font-semibold text-[#2B593F]">
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span>{sharedMaterial.material.subject}</span>
            </span>

            {sharedMaterial.material.description && (
              <p className="text-sm text-[#4B586B]">{sharedMaterial.material.description}</p>
            )}

            <div className="rounded-2xl border border-[#E2D9C8] bg-[#FAF8F5] p-5 text-sm leading-relaxed whitespace-pre-line text-[#1A2433]">
              {sharedMaterial.material.contentText || 'Tidak ada catatan teks tambahan pada materi ini.'}
            </div>

            {sharedMaterial.signedFileUrl && (
              <a
                href={sharedMaterial.signedFileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0D3B66] px-4 py-3 text-sm font-semibold text-white hover:bg-[#092B4C]"
              >
                <Download className="h-4 w-4" />
                <span>Unduh / Buka File Lampiran</span>
              </a>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {isMultiSection && (
              <div className="space-y-2 rounded-2xl border border-[#E2D9C8] bg-[#FAF8F5] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#0D3B66] px-2.5 py-0.5 font-semibold text-white">
                    Bagian {safeSectionIdx + 1} dari {formSections.length}
                  </span>
                  <span className="font-mono-code font-semibold text-[#4B586B]">
                    {Math.round(((safeSectionIdx + 1) / formSections.length) * 100)}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2D9C8]">
                  <div
                    className="h-full rounded-full bg-[#C79A3A] transition-all duration-300"
                    style={{ width: `${Math.round(((safeSectionIdx + 1) / formSections.length) * 100)}%` }}
                  />
                </div>
                {(currentSection?.title || currentSection?.description) && (
                  <div className="pt-1">
                    {currentSection.title && (
                      <h2 className="font-display text-base font-bold text-[#0D3B66]">{currentSection.title}</h2>
                    )}
                    {currentSection.description && (
                      <p className="mt-1 text-xs leading-relaxed text-[#4B586B]">{currentSection.description}</p>
                    )}
                  </div>
                )}
              </div>
            )}
            {!isMultiSection && formDescription && (
              <div className="rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-4 py-3 text-xs leading-relaxed text-[#4B586B]">
                {formDescription}
              </div>
            )}
            {sectionNotice && (
              <div className="rounded-xl border border-[#C79A3A]/50 bg-[#FEF6E2] px-3.5 py-2.5 text-xs font-medium text-[#7A5A12]">
                {sectionNotice}
              </div>
            )}
            {(isMultiSection ? currentSection?.fields ?? [] : fields.filter((f) => checkVisible(f, answers))).map((fld) => {
              if (fld.type === 'section') {
                return (
                  <div
                    key={fld.id}
                    className="mt-2 rounded-2xl border border-[#E2D9C8] border-t-4 border-t-[#C79A3A] bg-[#FAF8F5] px-4 py-3.5"
                  >
                    <h2 className="font-display text-base font-bold text-[#0D3B66]">{fld.label}</h2>
                    {fld.description && (
                      <p className="mt-1 text-xs leading-relaxed text-[#4B586B]">{fld.description}</p>
                    )}
                  </div>
                );
              }
              return (
                <div key={fld.id} className="rounded-2xl border border-[#E2D9C8] bg-white p-4">
                  <label className="block text-xs font-semibold text-[#0D3B66]" htmlFor={`f-${fld.id}`}>
                    {fld.label} {fld.required ? '*' : ''}
                  </label>
                  {fld.description && (
                    <p className="mt-0.5 text-[11px] text-[#4B586B]">{fld.description}</p>
                  )}
                  {fld.type === 'dropdown' && fld.options ? (
                    <select
                      id={`f-${fld.id}`}
                      required={fld.required}
                      value={String(answers[fld.id] ?? '')}
                      onChange={(e) => setAnswers((prev) => ({ ...prev, [fld.id]: e.target.value }))}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-base sm:text-sm"
                    >
                      <option value="">Pilih...</option>
                      {fld.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : fld.type === 'radio' && fld.options ? (
                    <div className="mt-1.5 space-y-1.5">
                      {fld.options.map((opt) => (
                        <label
                          key={opt}
                          className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1A2433]"
                        >
                          <input
                            type="radio"
                            name={`f-${fld.id}`}
                            required={fld.required}
                            value={opt}
                            checked={String(answers[fld.id] ?? '') === opt}
                            onChange={(e) => setAnswers((prev) => ({ ...prev, [fld.id]: e.target.value }))}
                          />
                          <span>{opt}</span>
                        </label>
                      ))}
                    </div>
                  ) : fld.type === 'checkbox' && fld.options ? (
                    <div className="mt-1.5 space-y-1.5">
                      {fld.options.map((opt) => {
                        const selected = Array.isArray(answers[fld.id]) ? (answers[fld.id] as string[]) : [];
                        const isChecked = selected.includes(opt);
                        return (
                          <label
                            key={opt}
                            className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1A2433]"
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? [...selected, opt]
                                  : selected.filter((item) => item !== opt);
                                setAnswers((prev) => ({ ...prev, [fld.id]: next }));
                              }}
                            />
                            <span>{opt}</span>
                          </label>
                        );
                      })}
                    </div>
                  ) : fld.type === 'rating' ? (
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {[1, 2, 3, 4, 5].map((star) => {
                        const current = Number(answers[fld.id] ?? 0);
                        const active = current >= star;
                        return (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setAnswers((prev) => ({ ...prev, [fld.id]: star }))}
                            aria-label={`${fld.label}: ${star} bintang`}
                            className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${active
                                ? 'border-[#C79A3A] bg-[#FEF6E2] text-[#7A5A12]'
                                : 'border-[#E2D9C8] bg-[#FAF8F5] text-[#4B586B]'
                              }`}
                          >
                            <Star className={`h-3.5 w-3.5 ${active ? 'fill-[#C79A3A] text-[#C79A3A]' : ''}`} />
                            <span>{star}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : fld.type === 'linear_scale' ? (
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <span className="text-[11px] text-[#6E7A8A]">Kurang</span>
                      {[1, 2, 3, 4, 5].map((val) => {
                        const selected = Number(answers[fld.id] ?? 0) === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setAnswers((prev) => ({ ...prev, [fld.id]: val }))}
                            className={`min-h-[44px] min-w-[44px] cursor-pointer rounded-xl border text-xs font-bold transition-colors ${selected
                                ? 'border-[#0D3B66] bg-[#0D3B66] text-white'
                                : 'border-[#E2D9C8] bg-[#FAF8F5] text-[#0D3B66] hover:bg-[#F2EDE4]'
                              }`}
                          >
                            {val}
                          </button>
                        );
                      })}
                      <span className="text-[11px] text-[#6E7A8A]">Sangat Baik</span>
                    </div>
                  ) : fld.type === 'long_text' ? (
                    <textarea
                      id={`f-${fld.id}`}
                      rows={3}
                      required={fld.required}
                      value={String(answers[fld.id] ?? '')}
                      onChange={(e) => setAnswers((prev) => ({ ...prev, [fld.id]: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-[#C4B7A0] px-3 py-2 text-base sm:text-sm"
                    />
                  ) : (
                    <input
                      id={`f-${fld.id}`}
                      type={
                        fld.type === 'email'
                          ? 'email'
                          : fld.type === 'number'
                            ? 'number'
                            : fld.type === 'date'
                              ? 'date'
                              : fld.type === 'phone'
                                ? 'tel'
                                : 'text'
                      }
                      required={fld.required}
                      value={String(answers[fld.id] ?? '')}
                      onChange={(e) => setAnswers((prev) => ({ ...prev, [fld.id]: e.target.value }))}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#C4B7A0] px-3 py-2 text-base sm:text-sm"
                    />
                  )}
                </div>
              );
            })}

            {requireConsent && (!isMultiSection || safeSectionIdx === formSections.length - 1) && (
              <div className="space-y-2.5 rounded-2xl border border-[#5F8F72]/40 bg-[#EAF4EE] p-4">
                <div className="text-xs font-bold text-[#2B593F]">Persetujuan Orang Tua / Wali (UU PDP Pasal 25)</div>
                <input
                  type="text"
                  required
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  placeholder="Nama Lengkap Orang Tua / Wali"
                  className="min-h-[44px] w-full rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-base sm:text-sm"
                />
                <input
                  type="text"
                  required
                  value={guardianRelation}
                  onChange={(e) => setGuardianRelation(e.target.value)}
                  placeholder="Hubungan (Ibu / Ayah / Wali)"
                  className="min-h-[44px] w-full rounded-xl border border-[#C4B7A0] bg-white px-3 py-2 text-base sm:text-sm"
                />
                <label className="flex min-h-[44px] cursor-pointer items-start gap-2 pt-1 text-xs text-[#1A2433]">
                  <input
                    type="checkbox"
                    checked={consentAgreed}
                    onChange={(e) => setConsentAgreed(e.target.checked)}
                  />
                  <span>Saya selaku orang tua/wali menyetujui pembuatan akun belajar dan pengelolaan data pendidikan siswa sesuai UU PDP.</span>
                </label>
              </div>
            )}

            {(!isMultiSection || safeSectionIdx === formSections.length - 1) && (
              <HumanCheckWidget
                action="public_form_submit"
                resetSignal={captchaResetSignal}
                onTokenChange={setCaptchaToken}
                onRequiredChange={setCaptchaRequired}
              />
            )}

            {isMultiSection ? (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                {safeSectionIdx > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSectionNotice(null);
                      setCurrentSectionIdx((i) => Math.max(0, i - 1));
                    }}
                    className="min-h-[44px] cursor-pointer rounded-xl border border-[#C4B7A0] bg-white px-5 py-2.5 text-xs font-semibold text-[#0D3B66] hover:bg-[#FAF8F5]"
                  >
                    Sebelumnya
                  </button>
                ) : (
                  <span />
                )}
                {safeSectionIdx < formSections.length - 1 ? (
                  <button
                    type="button"
                    onClick={handleNextSection}
                    className="min-h-[44px] cursor-pointer rounded-xl bg-[#0D3B66] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#092B4C]"
                  >
                    Berikutnya
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="min-h-[48px] cursor-pointer rounded-xl bg-[#0D3B66] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#092B4C] disabled:opacity-55"
                  >
                    {submitting ? 'Mengirim...' : 'Kirim Formulir'}
                  </button>
                )}
              </div>
            ) : (
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[48px] w-full cursor-pointer rounded-xl bg-[#0D3B66] py-3 text-sm font-semibold text-white hover:bg-[#092B4C] disabled:opacity-55"
              >
                {submitting ? 'Mengirim...' : 'Kirim Formulir'}
              </button>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
