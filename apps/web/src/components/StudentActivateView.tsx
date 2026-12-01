import { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { activateStudentAccountApi } from '../lib/api';
import { FadeContent } from './MotionMicro';

export function StudentActivateView({
  token,
  onGoLogin,
}: {
  token: string;
  onGoLogin: () => void;
}) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activatedUsername, setActivatedUsername] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (password.length < 6) {
      setErrorMsg('Kata sandi minimal 6 karakter.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Ulangan kata sandi belum sama.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await activateStudentAccountApi(token, {
        password,
        email: email.trim() ? email.trim() : null,
      });
      setActivatedUsername(res.username);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Tautan aktivasi sudah kedaluwarsa atau belum mendapat izin orang tua. Minta Ibu Uus mengirim tautan baru.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (activatedUsername) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4 py-10">
        <div className="w-full max-w-md rounded-3xl border border-[#E2D9C8] bg-white p-7 text-center shadow-sm">
          <CheckCircle2 className="mx-auto h-12 w-12 text-[#5F8F72]" />
          <FadeContent
            as="h1"
            text="Akun Siswa Sudah Aktif"
            className="mt-3 block font-display text-xl font-bold text-[#0D3B66]"
          />
          <p className="mt-2 text-xs leading-relaxed text-[#4B586B]">
            Selamat belajar! Gunakan NIS / nama pengguna{' '}
            <strong className="font-mono-code text-[#0D3B66]">{activatedUsername}</strong> dan kata sandi yang baru dibuat untuk masuk ke Portal Siswa.
          </p>
          <button
            type="button"
            onClick={onGoLogin}
            className="mt-6 min-h-[48px] w-full cursor-pointer rounded-xl bg-[#0D3B66] py-3 text-sm font-semibold text-white hover:bg-[#092B4C]"
          >
            Masuk ke Portal Siswa
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-[#E2D9C8] bg-white p-7 shadow-sm">
        <div className="flex items-center gap-3">
          <img src="/assets/uussrir-logo-blender.svg" alt="Logo" className="h-10 w-10 object-contain" />
          <div>
            <FadeContent
              as="h1"
              text="Aktifkan Akun Siswa"
              className="block font-display text-xl font-bold text-[#0D3B66]"
            />
            <p className="text-xs text-[#4B586B]">SMP Negeri 4 Kota Serang | Kelas Ibu Uus</p>
          </div>
        </div>

        <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[#5F8F72]/40 bg-[#EAF4EE] p-3.5 text-xs text-[#2B593F]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Izin orang tua/wali sudah tercatat sesuai perlindungan data siswa. Silakan buat kata sandi pribadi untuk masuk memakai NIS Anda.
          </span>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="act-pass" className="block text-xs font-semibold text-[#0D3B66]">
                Kata Sandi Baru
              </label>
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#0D3B66] hover:underline"
              >
                {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                <span>{showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}</span>
              </button>
            </div>
            <input
              id="act-pass"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 6 karakter"
              className="mt-1.5 min-h-[44px] w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3.5 py-2.5 text-base sm:text-sm focus:border-[#0D3B66] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="act-pass2" className="block text-xs font-semibold text-[#0D3B66]">
              Ulangi Kata Sandi
            </label>
            <input
              id="act-pass2"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ketik ulang kata sandi"
              className="mt-1.5 min-h-[44px] w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3.5 py-2.5 text-base sm:text-sm focus:border-[#0D3B66] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="act-email" className="block text-xs font-semibold text-[#0D3B66]">
              Email Siswa (Opsional, Boleh Dikosongkan)
            </label>
            <input
              id="act-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@contoh.sch.id"
              className="mt-1.5 min-h-[44px] w-full min-w-0 rounded-xl border border-[#C4B7A0] px-3.5 py-2.5 text-base sm:text-sm focus:border-[#0D3B66] focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-[#D65A71]/40 bg-[#FDECEE] px-3.5 py-2.5 text-xs font-medium text-[#A61D2F]">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0D3B66] py-3 text-sm font-semibold text-white hover:bg-[#092B4C] disabled:opacity-55"
          >
            <KeyRound className="h-4 w-4" />
            <span>{submitting ? 'Mengaktifkan...' : 'Aktifkan Akun Sekarang'}</span>
          </button>
        </form>

        <div className="mt-5 border-t border-[#E2D9C8] pt-4 text-center text-xs text-[#4B586B]">
          Sudah pernah mengaktifkan akun?{' '}
          <button
            type="button"
            onClick={onGoLogin}
            className="cursor-pointer font-semibold text-[#0D3B66] underline"
          >
            Kembali ke halaman Login
          </button>
        </div>
      </div>
    </div>
  );
}
