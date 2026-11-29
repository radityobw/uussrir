import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ClipboardList,
  Download,
  Plus,
  Printer,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import {
  getRpmExportUrl,
  publishLkmToMaterialsApi,
  type ClassItem,
  type RpmContentDto,
} from '../lib/api';

type LkmActivityItem = NonNullable<NonNullable<RpmContentDto['worksheet']>['activities']>[number];
type LkmWorksheetData = NonNullable<RpmContentDto['worksheet']>;

const ACTIVITY_TYPE_LABELS: Record<LkmActivityItem['activityType'], string> = {
  reading: 'Membaca Teks (Reading)',
  vocabulary: 'Kosakata (Vocabulary)',
  grammar: 'Tata Bahasa (Grammar)',
  writing: 'Menulis (Writing)',
  speaking: 'Berbicara (Speaking)',
  discussion: 'Diskusi Kelompok',
  exercise: 'Latihan Soal & Praktik',
};

export function buildAutoWorksheetFromRpm(params: {
  rpmTitle: string;
  subject: string;
  gradeLevel: string;
  semester: string;
  content: RpmContentDto;
}): LkmWorksheetData {
  const { rpmTitle, subject, gradeLevel, semester, content } = params;
  return {
    title: `LKM - ${content.topic || rpmTitle}`,
    subtitle: `${subject} | Kelas ${gradeLevel} (${content.className || ''}) | Semester ${semester}`,
    studentIdentityFields: ['Nama Lengkap', 'Kelas / Rombel', 'Nomor Absen', 'Tanggal'],
    learningObjectives: (content.tpList ?? []).length > 0 ? [...content.tpList] : ['Memahami dan mempraktikkan materi inti pembelajaran hari ini.'],
    materialSummary:
      content.learningMaterials ||
      content.cpText ||
      'Ringkasan konsep inti, kosakata kunci, dan contoh kalimat sesuai topik pertemuan.',
    instructions:
      'Bacalah rangkuman materi bersama teman sebangku, lalu kerjakan setiap bagian latihan dan isi refleksi belajar di bagian akhir.',
    activities: [
      {
        id: `lkm-a-${Date.now()}-1`,
        title: 'Bagian 1: Pemahaman Bacaan & Kosakata Kunci',
        activityType: 'reading',
        instruction: 'Catat 5 kata kunci penting dari bacaan atau penjelasan guru beserta artinya.',
        prompts: [
          '1. Kosakata baru dan artinya: _____________________________________________________',
          '2. Gagasan utama materi hari ini: _________________________________________________',
        ],
      },
      {
        id: `lkm-a-${Date.now()}-2`,
        title: 'Bagian 2: Latihan Terbimbing & Aplikasi',
        activityType: 'writing',
        instruction:
          content.learningExperience?.core.activities[0] ||
          'Buatlah 3 sampai 5 kalimat sederhana sesuai topik pembelajaran.',
        prompts: [
          'Jawaban / Paragraf Anda: ___________________________________________________________',
          '____________________________________________________________________________________',
        ],
      },
    ],
    reflectionPrompts: [
      'Hal baru apa yang berhasil kamu pahami pada pertemuan ini?',
      'Bagian mana yang masih sulit dan ingin dibahas bersama guru?',
    ],
    assessmentRubricNote:
      content.assessmentPlan || 'Penilaian didasarkan pada ketepatan kosakata, pemahaman konsep, dan kelengkapan refleksi.',
  };
}

export function WorksheetBuilderPanel({
  rpmId,
  rpmTitle,
  subject,
  gradeLevel,
  semester,
  content,
  classes,
  offlineMode,
  onChangeWorksheet,
  onSaveRpmWithWorksheet,
  onOpenInWordMode,
  onNotice,
  onError,
}: {
  rpmId: string | null;
  rpmTitle: string;
  subject: string;
  gradeLevel: string;
  semester: string;
  content: RpmContentDto;
  classes: ClassItem[];
  offlineMode: boolean;
  onChangeWorksheet: (next: LkmWorksheetData) => void;
  onSaveRpmWithWorksheet: () => Promise<void>;
  onOpenInWordMode?: () => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const worksheet =
    content.worksheet ??
    buildAutoWorksheetFromRpm({ rpmTitle, subject, gradeLevel, semester, content });

  const [publishClassIds, setPublishClassIds] = useState<string[]>([]);
  const [publishing, setPublishing] = useState(false);

  const patchWs = (patch: Partial<LkmWorksheetData>) => {
    onChangeWorksheet({ ...worksheet, ...patch });
  };

  const activities = worksheet.activities ?? [];

  const handleMoveActivity = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= activities.length) return;
    const copy = [...activities];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    patchWs({ activities: copy });
  };

  const handlePublishToStudents = async () => {
    if (!rpmId) {
      onError('Simpan dokumen RPM terlebih dahulu sebelum membagikan LKM ke kelas.');
      return;
    }
    if (offlineMode) {
      onNotice('LKM dibagikan ke daftar Bahan Ajar Siswa (Mode Contoh).');
      return;
    }
    setPublishing(true);
    try {
      await onSaveRpmWithWorksheet();
      const mat = await publishLkmToMaterialsApi(rpmId, {
        visibility: publishClassIds.length > 0 ? 'class' : 'public',
        classIds: publishClassIds,
      });
      onNotice(`LKM "${mat.title}" berhasil diterbitkan ke Bahan Ajar agar mudah diunduh atau dibaca murid.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal membagikan LKM ke Bahan Ajar.');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="grid gap-5 @4xl:grid-cols-12">
      {/* Left: LKM Editor */}
      <div className="min-w-0 space-y-4 rounded-2xl border border-[#E2D9C8] bg-white p-5 @4xl:col-span-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2D9C8] pb-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#0D3B66]">
              Susun LKM (Lembar Kerja Murid)
            </h2>
            <p className="text-xs text-[#4B586B]">
              Selalu selaras dengan RPM aktif: berisi tujuan, materi singkat, latihan terpandu, dan refleksi murid.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                onChangeWorksheet(buildAutoWorksheetFromRpm({ rpmTitle, subject, gradeLevel, semester, content }));
                onNotice('Isi LKM diperbarui mengikuti topik, tujuan, dan materi pada RPM aktif.');
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#C79A3A] bg-[#FEF6E2] px-3 py-1.5 text-xs font-semibold text-[#7A5A12]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Isi Otomatis dari RPM</span>
            </button>
            {onOpenInWordMode && (
              <button
                type="button"
                onClick={onOpenInWordMode}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#0D3B66] bg-white px-3 py-1.5 text-xs font-semibold text-[#0D3B66] hover:bg-[#EBF3FA]"
              >
                <span>Edit LKM di Mode MS Word</span>
              </button>
            )}
          </div>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-[#0D3B66]">Judul Lembar Kerja Murid</label>
            <input
              type="text"
              value={worksheet.title ?? ''}
              onChange={(e) => patchWs({ title: e.target.value })}
              className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2 font-semibold"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#0D3B66]">Keterangan Kelas / Semester</label>
            <input
              type="text"
              value={worksheet.subtitle ?? ''}
              onChange={(e) => patchWs({ subtitle: e.target.value })}
              className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#0D3B66]">Ringkasan Materi untuk Murid</label>
            <textarea
              rows={3}
              value={worksheet.materialSummary ?? ''}
              onChange={(e) => patchWs({ materialSummary: e.target.value })}
              placeholder="Penjelasan konsep, contoh kalimat, atau kosakata penting..."
              className="w-full rounded-xl border border-[#C4B7A0] p-2.5"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#0D3B66]">Petunjuk Pengerjaan</label>
            <input
              type="text"
              value={worksheet.instructions ?? ''}
              onChange={(e) => patchWs({ instructions: e.target.value })}
              className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2"
            />
          </div>
        </div>

        {/* Activities Builder */}
        <div className="space-y-3 border-t border-[#E2D9C8] pt-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#0D3B66]">
              Daftar Latihan &amp; Aktivitas ({activities.length})
            </h3>
            <button
              type="button"
              onClick={() =>
                patchWs({
                  activities: [
                    ...activities,
                    {
                      id: `lkm-act-${Date.now()}`,
                      title: `Bagian ${activities.length + 1}: Latihan Tambahan`,
                      activityType: 'exercise',
                      instruction: 'Kerjakan soal berikut dengan teliti.',
                      prompts: ['1. Tuliskan jawaban Anda: _________________________________________'],
                    },
                  ],
                })
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#0D3B66]/30 bg-[#EBF3FA] px-3 py-1 text-xs font-semibold text-[#0D3B66]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Bagian Latihan</span>
            </button>
          </div>

          {activities.map((act, idx) => (
            <div key={act.id} className="space-y-2 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  value={act.activityType}
                  onChange={(e) => {
                    const next = [...activities];
                    next[idx] = { ...act, activityType: e.target.value as LkmActivityItem['activityType'] };
                    patchWs({ activities: next });
                  }}
                  className="rounded-lg border border-[#C4B7A0] bg-white px-2 py-1 font-semibold text-[#0D3B66]"
                >
                  {Object.entries(ACTIVITY_TYPE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleMoveActivity(idx, -1)}
                    aria-label="Naikkan bagian latihan"
                    className="cursor-pointer rounded p-1 text-[#4B586B] hover:bg-white"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMoveActivity(idx, 1)}
                    aria-label="Turunkan bagian latihan"
                    className="cursor-pointer rounded p-1 text-[#4B586B] hover:bg-white"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => patchWs({ activities: activities.filter((_, i) => i !== idx) })}
                    aria-label="Hapus bagian latihan"
                    className="cursor-pointer rounded p-1 text-[#A61D2F] hover:bg-[#FDECEE]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={act.title}
                onChange={(e) => {
                  const next = [...activities];
                  next[idx] = { ...act, title: e.target.value };
                  patchWs({ activities: next });
                }}
                placeholder="Judul latihan"
                className="w-full rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5 font-semibold"
              />
              <input
                type="text"
                value={act.instruction ?? ''}
                onChange={(e) => {
                  const next = [...activities];
                  next[idx] = { ...act, instruction: e.target.value };
                  patchWs({ activities: next });
                }}
                placeholder="Instruksi singkat untuk murid..."
                className="w-full rounded-lg border border-[#C4B7A0] bg-white px-2.5 py-1.5"
              />
              <textarea
                rows={2}
                value={(act.prompts ?? []).join('\n')}
                onChange={(e) => {
                  const next = [...activities];
                  next[idx] = {
                    ...act,
                    prompts: e.target.value
                      .split('\n')
                      .map((x) => x.trim())
                      .filter(Boolean),
                  };
                  patchWs({ activities: next });
                }}
                placeholder="Daftar pertanyaan atau isian murid (1 baris per nomor)"
                className="w-full rounded-lg border border-[#C4B7A0] bg-white p-2"
              />
            </div>
          ))}
        </div>

        {/* Reflection Prompts */}
        <div className="space-y-2 border-t border-[#E2D9C8] pt-3 text-xs">
          <label className="block font-semibold text-[#0D3B66]">Pertanyaan Refleksi Murid (1 per baris)</label>
          <textarea
            rows={2}
            value={(worksheet.reflectionPrompts ?? []).join('\n')}
            onChange={(e) =>
              patchWs({
                reflectionPrompts: e.target.value
                  .split('\n')
                  .map((x) => x.trim())
                  .filter(Boolean),
              })
            }
            className="w-full rounded-xl border border-[#C4B7A0] p-2.5"
          />
          <label className="block font-semibold text-[#0D3B66]">Catatan Penilaian / Rubrik</label>
          <input
            type="text"
            value={worksheet.assessmentRubricNote ?? ''}
            onChange={(e) => patchWs({ assessmentRubricNote: e.target.value })}
            className="w-full rounded-xl border border-[#C4B7A0] px-3 py-2"
          />
        </div>

        {/* Save & Share Actions */}
        <div className="space-y-3 border-t border-[#E2D9C8] pt-3 text-xs">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void onSaveRpmWithWorksheet()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0D3B66] px-4 py-2 font-semibold text-white hover:bg-[#092B4C]"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Simpan LKM Bersama RPM</span>
            </button>
            <button
              type="button"
              disabled={publishing}
              onClick={() => void handlePublishToStudents()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#5F8F72] px-4 py-2 font-semibold text-white hover:opacity-95 disabled:opacity-55"
            >
              <Send className="h-4 w-4" />
              <span>{publishing ? 'Membagikan...' : 'Bagikan LKM ke Bahan Ajar Siswa'}</span>
            </button>
          </div>
          {classes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#4B586B]">Target Kelas (opsional):</span>
              {classes.map((cls) => (
                <label key={cls.id} className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E2D9C8] bg-[#FAF8F5] px-2 py-1">
                  <input
                    type="checkbox"
                    checked={publishClassIds.includes(cls.id)}
                    onChange={(e) =>
                      setPublishClassIds((prev) =>
                        e.target.checked ? [...prev, cls.id] : prev.filter((id) => id !== cls.id)
                      )
                    }
                  />
                  <span>Kelas {cls.name}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right: Live A4 Printable LKM Preview */}
      <div className="min-w-0 space-y-3 @4xl:col-span-6">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E2D9C8] bg-white px-4 py-3">
          <span className="flex items-center gap-1.5 text-xs font-bold text-[#0D3B66]">
            <ClipboardList className="h-4 w-4 text-[#C79A3A]" />
            <span>Pratinjau LKM Siap Bagikan (Ukuran A4)</span>
          </span>
          <div className="flex flex-wrap gap-2">
            {rpmId && !offlineMode ? (
              <>
                <a
                  href={getRpmExportUrl(rpmId, 'pdf', content.includeLetterhead, 'lkm')}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0D3B66] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  LKM PDF
                </a>
                <a
                  href={getRpmExportUrl(rpmId, 'docx', content.includeLetterhead, 'lkm')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#C79A3A] bg-[#FEF6E2] px-3 py-1.5 text-xs font-semibold text-[#7A5A12]"
                >
                  <Download className="h-3.5 w-3.5" />
                  LKM Word
                </a>
                <a
                  href={getRpmExportUrl(rpmId, 'html', content.includeLetterhead, 'lkm')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2D9C8] bg-white px-3 py-1.5 text-xs font-semibold text-[#0D3B66]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Cetak LKM
                </a>
              </>
            ) : (
              <span className="text-[11px] text-[#6E7A8A]">Simpan RPM terlebih dahulu untuk mengunduh PDF / Word LKM.</span>
            )}
          </div>
        </div>

        <article className="rounded-2xl border border-[#D7CCB8] bg-white p-6 text-xs text-[#1E293B] shadow-md sm:p-8">
          {content.includeLetterhead && (
            <header className="mb-4 border-b-2 border-[#0D3B66] pb-3">
              <div className="text-[10px] font-bold tracking-wider text-[#4B586B]">
                PEMERINTAH KOTA SERANG - DINAS PENDIDIKAN DAN KEBUDAYAAN
              </div>
              <div className="font-display text-lg font-bold text-[#0D3B66]">
                {(content.schoolName || 'SMP Negeri 4 Kota Serang').toUpperCase()}
              </div>
              <div className="text-[11px] font-semibold text-[#7A5A12]">
                Guru Pengampu: {content.teacherName || 'Uus Sri Rahayuningsih, S.Pd.'}
              </div>
            </header>
          )}

          <div className="text-center">
            <h2 className="font-display text-base font-bold text-[#0D3B66]">
              {worksheet.title || 'LEMBAR KERJA MURID (LKM)'}
            </h2>
            {worksheet.subtitle && <p className="text-[11px] text-[#4B586B]">{worksheet.subtitle}</p>}
          </div>

          <div className="mt-4 grid gap-2 rounded-xl border border-[#E2D9C8] bg-[#FAF8F5] p-3 sm:grid-cols-2">
            {(worksheet.studentIdentityFields ?? ['Nama Lengkap', 'Kelas']).map((field) => (
              <div key={field} className="text-[11px]">
                <span className="font-semibold text-[#0D3B66]">{field}:</span>{' '}
                <span className="text-[#6E7A8A]">____________________</span>
              </div>
            ))}
          </div>

          {(worksheet.learningObjectives ?? []).length > 0 && (
            <div className="mt-4">
              <div className="rounded bg-[#F6E8D2] px-2.5 py-1 font-bold text-[#0D3B66]">A. Tujuan Pembelajaran</div>
              <ol className="mt-1.5 list-decimal space-y-1 pl-5">
                {worksheet.learningObjectives!.map((obj, i) => (
                  <li key={i}>{obj}</li>
                ))}
              </ol>
            </div>
          )}

          {worksheet.materialSummary && (
            <div className="mt-4">
              <div className="rounded bg-[#F6E8D2] px-2.5 py-1 font-bold text-[#0D3B66]">B. Ringkasan Materi</div>
              <p className="mt-1.5 whitespace-pre-line leading-relaxed">{worksheet.materialSummary}</p>
            </div>
          )}

          <div className="mt-4 space-y-3">
            <div className="rounded bg-[#F6E8D2] px-2.5 py-1 font-bold text-[#0D3B66]">C. Aktivitas &amp; Latihan Murid</div>
            {worksheet.instructions && <p className="italic text-[#4B586B]">{worksheet.instructions}</p>}
            {activities.map((act) => (
              <div key={act.id} className="rounded-xl border border-[#E2D9C8] p-3">
                <div className="font-bold text-[#0D3B66]">{act.title}</div>
                {act.instruction && <p className="mt-0.5 text-[#4B586B]">{act.instruction}</p>}
                <ul className="mt-2 space-y-1.5">
                  {(act.prompts ?? []).map((pr, idx) => (
                    <li key={idx} className="border-b border-dashed border-[#E2D9C8] pb-1">
                      {pr}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {(worksheet.reflectionPrompts ?? []).length > 0 && (
            <div className="mt-4">
              <div className="rounded bg-[#F6E8D2] px-2.5 py-1 font-bold text-[#0D3B66]">D. Refleksi Murid</div>
              <ol className="mt-1.5 list-decimal space-y-1.5 pl-5">
                {worksheet.reflectionPrompts!.map((rp, i) => (
                  <li key={i}>
                    {rp}
                    <div className="mt-1 border-b border-dashed border-[#C4B7A0] pt-3" />
                  </li>
                ))}
              </ol>
            </div>
          )}
        </article>
      </div>
    </div>
  );
}
