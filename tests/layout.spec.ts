import { test, expect } from '@playwright/test';

test('compact workspaces fit mobile and desktop viewports', async ({ page }) => {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 1000 },
  ]) {
    await page.setViewportSize(viewport);
    const size = viewport.width < 700 ? 'mobile' : 'desktop';
    await page.goto('/');
    await expect(page.locator('.preview-steps li')).toHaveCount(4, { timeout: 45000 });
    await page.screenshot({ path: `docs/screenshots/${size}-home.png`, fullPage: true });
    await page.goto('/?demo=1');
    await expect(page.getByRole('heading', { name: 'The care schedule' })).toBeVisible({
      timeout: 45000,
    });
    await expect(page.getByRole('heading', { name: 'Care plan', exact: true })).toHaveCSS(
      'font-size',
      size === 'mobile' ? '21px' : '23px',
    );
    expect(
      await page.locator('.contribution-card').evaluate((el) => el.getBoundingClientRect().top),
    ).toBeLessThan(viewport.height);
    await expect(page.locator('.demo-guide')).not.toHaveAttribute('open');
    for (const view of ['Family & contributors', 'Organiser workspace', 'Clinic workspace']) {
      await page.getByRole('button', { name: view, exact: true }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      if (view !== 'Family & contributors') {
        const workspaceTop = await page
          .locator('.workspace')
          .first()
          .evaluate((el) => el.getBoundingClientRect().top);
        const scheduleTop = await page
          .locator('.schedule-card')
          .evaluate((el) => el.getBoundingClientRect().top);
        expect(workspaceTop).toBeLessThan(scheduleTop);
      }
      await page.screenshot({
        path: `docs/screenshots/${size}-${view.split(' ')[0].toLowerCase()}.png`,
        fullPage: true,
      });
    }
    await page.goto('/?new=1');
    await expect(page.getByLabel('Clinic Stellar address')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: `docs/screenshots/${size}-create.png`, fullPage: true });
  }
});
