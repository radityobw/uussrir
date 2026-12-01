## Ringkasan Perubahan

Jelaskan secara singkat apa yang diubah dan mengapa:

## Zona & Paket Terdampak

- [ ] `apps/portfolio` (`uussrir.my.id`)
- [ ] `apps/web` (`app.uussrir.my.id`)
- [ ] `apps/api-worker` (`app.uussrir.my.id/api/*`)
- [ ] `apps/files-worker` (`files.uussrir.my.id`)
- [ ] `packages/*` (`validators`, `db`, `adapters`)
- [ ] `infra/*` / `.github/*` / `docs/*`

## Daftar Periksa (*Checklist*)

- [ ] `pnpm run qa` lulus (`check_ai_slop.ps1` + build paralel + seluruh Vitest).
- [ ] `pnpm run typecheck` dan `pnpm run security:scan` lulus tanpa pelanggaran.
- [ ] Tidak ada karakter `U+2014` (em-dash), `U+2013` (en-dash), kutipan lengkung, atau jargon dev di UI (`apps/web`, `apps/portfolio`).
- [ ] Fitur baru guru sudah memiliki paritas penuh **Asisten Mengajar** (`Tier 0-3`, 1-Click Undo, live refresh, & Vitest) sesuai `.agents/rules/uussrir-ai-copilot-crud.md`.
- [ ] Kepatuhan UU PDP terjaga (tanpa NIP/tanggal lahir publik, persetujuan orang tua/wali untuk akun < 18 tahun, filter `deleted_at IS NULL`).
- [ ] Jika menaikkan versi, `VERSION`, `CHANGELOG.md`, dan `CITATION.cff` sudah diperbarui.
- [ ] Setiap deploy Cloudflare Produksi/Staging sudah disinkronkan ke `origin/main` dan `origin/dev`.
