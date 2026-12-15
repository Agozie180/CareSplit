import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

export async function checkView(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  expect
    .soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
    .toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect.soft(violations.map((v) => [v.id, v.nodes.map((n) => n.target.join(' '))])).toEqual([]);
}
test('narrow home, shared plan, create and keyboard navigation', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  await expect(page.locator('.preview-steps li').first()).toBeVisible({ timeout: 45000 });
  await checkView(page);
  await page.screenshot({ path: 'docs/screenshots/home.png', fullPage: true });
  await page.goto('/?demo=1');
  await expect(page.getByText(/Receipts synced|Older receipts/)).toBeVisible({ timeout: 45000 });
  await checkView(page);
  await page.getByRole('button', { name: 'My plans', exact: true }).click();
  await expect(page.getByLabel('Close my plans')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clinic workspace' }).click();
  await page.getByText('Check invoice reference', { exact: true }).click();
  const reference = page.getByLabel('Agreed invoice reference');
  await reference.fill('wrong');
  await page.getByRole('button', { name: 'Check reference' }).click();
  await expect(page.getByText(/Reference does not match/)).toBeVisible();
  await reference.fill('CareSplit synthetic demo invoice: 600 CAREUSD; no patient data');
  await page.getByRole('button', { name: 'Check reference' }).click();
  await expect(page.getByText('Reference matches the plan.')).toBeVisible();
  await page.goto('/?new=1');
  await expect(page.getByLabel('Clinic Stellar address')).toHaveValue('');
  await checkView(page);
  await page.goto('/?plan=wrong');
  await expect(page.getByRole('alert')).toContainText('Invalid plan number');
  await expect(page.getByRole('button', { name: 'Review contribution' })).toHaveCount(0);
});
