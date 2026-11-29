export function OfflineReconnectBanner({
  message = 'Sedang memakai Mode Contoh Lokal karena sesi server belum aktif. Masuk ulang agar perubahan tersimpan ke server.',
  onRetry,
}: {
  message?: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C79A3A]/50 bg-[#FEF6E2] px-4 py-2.5 text-xs text-[#7A5A12]">
      <span>{message}</span>
      <div className="flex shrink-0 items-center gap-2">
        <a
          href="/login"
          className="rounded-lg bg-[#0D3B66] px-3 py-1 font-semibold text-white hover:bg-[#092B4C]"
        >
          Masuk ke Akun Guru
        </a>
        <button
          type="button"
          onClick={onRetry}
          className="cursor-pointer rounded-lg border border-[#C79A3A] bg-white px-3 py-1 font-semibold text-[#7A5A12] hover:bg-[#F6E8D2]"
        >
          Coba Sambung Ulang
        </button>
      </div>
    </div>
  );
}
