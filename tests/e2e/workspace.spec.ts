import { test, expect } from '@playwright/test';

const PORTFOLIO_URL = process.env.PORTFOLIO_URL || 'http://127.0.0.1:4321';
const WEB_URL = process.env.WEB_URL || 'http://127.0.0.1:5174';

async function assertZeroHorizontalOverflow(page: import('@playwright/test').Page) {
  const hasOverflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
  });
  expect(hasOverflow).toBe(false);
}

test.describe('Uus Teaching Workspace E2E & Responsive Overflow Gate', () => {
  test('renders public portfolio & /privacy without overflow or UU PDP leaks across mobile, tablet, and desktop', async ({ page }) => {
    for (const vp of [
      { width: 360, height: 800 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto(PORTFOLIO_URL, { waitUntil: 'networkidle' });
      await expect(page.getByText('Uus Sri Rahayuningsih, S.Pd.').first()).toBeVisible();
      await assertZeroHorizontalOverflow(page);

      const bodyText = await page.locator('body').innerText();
      expect(bodyText).not.toMatch(/\b19\d{16}\b/);

      await page.locator('#open-materials button').first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await assertZeroHorizontalOverflow(page);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();

      await page.goto(`${PORTFOLIO_URL}/privacy`, { waitUntil: 'networkidle' });
      await expect(page.getByText(/Privasi/i).first()).toBeVisible();
      await assertZeroHorizontalOverflow(page);
    }
  });

  test('renders teacher workspace with single AI Assistant toggle, mobile bottom bar, and clean pills at 360px & 1280px', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${WEB_URL}/teacher/dashboard`, { waitUntil: 'networkidle' });
    await expect(page.getByText('Selamat mengajar, Ibu Uus')).toBeVisible();
    await expect(page.getByRole('button', { name: /Asisten AI/i })).toHaveCount(1);
    await assertZeroHorizontalOverflow(page);

    await page.goto(`${WEB_URL}/teacher/word`, { waitUntil: 'networkidle' });
    await expect(page.getByText(/Dokumen Word/i).first()).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    await page.goto(`${WEB_URL}/teacher/grades`, { waitUntil: 'networkidle' });
    await expect(page.getByText('Sudah Diperiksa').first()).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    await page.setViewportSize({ width: 360, height: 800 });
    await expect(page.getByRole('navigation', { name: 'Navigasi Bawah Ponsel' })).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    await page.goto(`${WEB_URL}/teacher/word`, { waitUntil: 'networkidle' });
    await assertZeroHorizontalOverflow(page);
  });

  test('auto-fills QR join PIN from /join?pin=849217 cleanly on 360px smartphone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`${WEB_URL}/join?pin=849217`, { waitUntil: 'networkidle' });
    const pinInput = page.locator('#pin-input');
    await expect(pinInput).toHaveValue('849217');
    await assertZeroHorizontalOverflow(page);
  });

  test('renders student portal identity, NIS badge, and full material reader cleanly across mobile & desktop', async ({ page }) => {
    for (const vp of [
      { width: 360, height: 800 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto(`${WEB_URL}/student/dashboard`, { waitUntil: 'networkidle' });
      await expect(page.getByText(/Portal Siswa - /i)).toBeVisible();
      await expect(page.getByText(/NIS:\s*20260801/i).first()).toBeVisible();
      await assertZeroHorizontalOverflow(page);

      await page.goto(`${WEB_URL}/student/materials`, { waitUntil: 'networkidle' });
      await expect(page.getByText('Materi Kelas & Pencarian Cepat')).toBeVisible();
      await page.getByRole('button', { name: 'Baca Materi Lengkap' }).first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await assertZeroHorizontalOverflow(page);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
    }
  });
});
