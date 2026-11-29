---
name: threejs-scroll-3d-brand
description: >-
  Use this skill when modifying, extending, or debugging the 3D scroll-driven logo showcase
  (uussrir.glb, Three.js PBR rig, PMREM studio lighting, Lenis smooth scroll, or WCAG fallbacks)
  in apps/portfolio. Never apply 3D WebGL inside apps/web student or exam routes.
---

# Three.js Scroll-Driven 3D Brand Rig Workflow

Acuan implementasi:
- Rig & koreksi GLB: `apps/portfolio/src/three/buildLogoRig.ts`
- Pencahayaan studio offline: `apps/portfolio/src/three/studioEnv.ts`
- Koreografi 5 babak: `apps/portfolio/src/three/logoChoreography.ts`
- Kanvas & lifecycle React: `apps/portfolio/src/components/Logo3DStage.tsx`

## Batasan Arsitektur (`ADR-015`)

- Seluruh kode Three.js / `GLTFLoader` / Lenis hanya hidup di `apps/portfolio`. Jangan pernah mengimpor Three.js ke `apps/web` agar Exam Runner dan Portal Siswa tetap ringan di HP menengah/bawah.

## Checklist Rigging GLB

1. **Centering & Orientasi**:
   - Model `uussrir.glb` diekspor datar pada bidang XZ dengan pusat off-center sekitar `(0.214, 0, -0.142)`.
   - Hitung `Box3` gabungan semua mesh, geser sebesar `-globalCenter`, lalu rotasikan parent pivot sebesar `rotation.x = +Math.PI / 2` agar berdiri tegak identik dengan logo `uussrir-logo.png`.
2. **Pita Tipis Nol Ketebalan**:
   - `book-center-fold-gold` dan `leaf-vein-green-light` memiliki ketebalan nol dan tanpa warna dasar default di GLB.
   - Gunakan `attachDualRibbon` dengan offset depan/belakang (`±0.0316` dan `±0.0116`) dan `side: THREE.DoubleSide` pada `MeshPhysicalMaterial` agar terlihat tegas dari semua sudut rotasi.
3. **Pivot Semantik Per Bagian**:
   - Engsel sayap buku kiri/kanan di `SPINE_PIVOT = (0.215, 0, -0.022)`.
   - Tangkai daun di `LEAF_STEM_PIVOT = (0.245, 0, -0.078)`.
   - Huruf U, balon kata, 3 titik putih, dan bintang dipivot ke bounding center masing-masing.
4. **Pencahayaan Offline Zero-CDN**:
   - Gunakan `createWarmStudioEnv(renderer)` memakai `PMREMGenerator.fromScene(...)` agar metalik emas (`#D4A53C`) dan clearcoat navy (`#0D3B66`) berkilau tanpa fetch HDRI dari internet.

## Checklist Performa & Aksesibilitas

1. Batasi `devicePixelRatio` (`<= 1.5` mobile, `<= 2` desktop).
2. Interpolasi frame memakai `THREE.MathUtils.damp` dan kurva `smoothstep01` antar keyframe scroll.
3. Hentikan loop animasi saat `document.hidden === true` (`visibilitychange`).
4. Hormati `window.matchMedia('(prefers-reduced-motion: reduce)')` dengan menonaktifkan scroll morph ekstrem.
5. Sediakan poster instan `uussrir-logo.png` dan tangani event `webglcontextlost` dengan fallback gambar statis bersih.
6. Verifikasi bundle dengan `pnpm --filter @uussrir/portfolio build` dan `anti-ai-slop-editorial/scripts/check_dashes.ps1`.
