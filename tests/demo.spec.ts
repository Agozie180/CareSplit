import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
test.describe.configure({ mode: 'serial' });
let createdId: string;
test('mobile organiser creates real testnet plan, copy-link writes clipboard', async ({ page }) => {
  await page.goto('/?demo=1');
  await expect(page.getByRole('heading', { name: 'Care plan', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The care schedule' })).toBeVisible({
    timeout: 45000,
  });
  await page.getByRole('button', { name: 'Organiser workspace', exact: true }).click();
  await page.getByRole('button', { name: 'New plan', exact: true }).click();
  await page.getByLabel('Patient nickname').fill('Judge demo');
  await page.getByLabel('Private invoice reference').fill(`synthetic-judge-demo-${Date.now()}`);
  await page.getByRole('button', { name: 'Create & request clinic acceptance' }).click();
  await expect(page.getByRole('heading', { name: 'Judge demo’s care fund' })).toBeVisible({
    timeout: 90000,
  });
  createdId = new URL(page.url()).searchParams.get('plan')!;
  expect(createdId).toBeTruthy();
  await page.getByRole('button', { name: 'Copy family link' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Link copied' })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain(`plan=${createdId}`);
  expect(copied).toContain('nickname=Judge+demo');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  mkdirSync('docs/screenshots', { recursive: true });
  await page.screenshot({ path: 'docs/screenshots/mobile-pending.png', fullPage: true });
});
test('clinic accepts, two contributors fund, both approve, exact release advances', async ({
  page,
}) => {
  await page.goto(`/?demo=1&plan=${createdId}&nickname=Judge+demo`);
  await expect(page.getByRole('heading', { name: 'The care schedule' })).toBeVisible({
    timeout: 45000,
  });
  await page.getByRole('button', { name: 'Clinic workspace', exact: true }).click();
  await page.getByRole('button', { name: 'Accept bill', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Confirm current milestone' })).toBeVisible({
    timeout: 90000,
  });
  await page.getByRole('button', { name: 'Family & contributors', exact: true }).click();
  await page.getByLabel('Your contribution (CAREUSD)').fill('60');
  await page.getByLabel('Display name (optional)').fill('Ada');
  await page.getByRole('button', { name: 'Review contribution' }).click();
  await expect(page.getByRole('dialog')).toContainText('Funded / remaining');
  await page.getByRole('button', { name: 'Confirm test contribution' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 90000 });
  await expect(page.getByText('Ada contributed 60.00 CAREUSD', { exact: true })).toBeVisible();
  await page.getByLabel('Demo identity').selectOption('uncle');
  await page.getByLabel('Your contribution (CAREUSD)').fill('90');
  await page.getByLabel('Display name (optional)').fill('Emeka');
  await page.getByRole('button', { name: 'Review contribution' }).click();
  await page.getByRole('button', { name: 'Confirm test contribution' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 90000 });
  const release = page.getByRole('button', { name: 'Release 150.00 to clinic' });
  await expect(release).toBeDisabled();
  await page.getByRole('button', { name: 'Clinic workspace', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm current milestone' }).click();
  await expect(page.getByRole('button', { name: 'Confirm current milestone' })).toBeDisabled({
    timeout: 90000,
  });
  await expect(release).toBeDisabled();
  await page.getByRole('button', { name: 'Organiser workspace', exact: true }).click();
  await page.getByRole('button', { name: 'Approve current instalment' }).click();
  await expect(release).toBeEnabled({ timeout: 90000 });
  await release.click();
  await expect(page.getByText('Instalment 2 of 4', { exact: false })).toBeVisible({
    timeout: 90000,
  });
  await expect(page.getByText('150.00 paid to clinic', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Organiser workspace', exact: true })).toBeEnabled({
    timeout: 90000,
  });
  const payoutReceipt = page
    .locator('.receipt')
    .filter({ hasText: 'Paid clinic 150.00 CAREUSD · Deposit' });
  await payoutReceipt.click();
  await expect(page.getByRole('dialog')).toContainText('Clinic payment receipt');
  await expect(page.getByRole('dialog')).toContainText('fixed clinic address');
  await page.getByRole('button', { name: 'Copy receipt' }).click();
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('Receipt copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    'CareSplit · Clinic payment receipt',
  );
  const { violations } = await new AxeBuilder({ page })
    .include('dialog')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'docs/screenshots/mobile-payment-receipt.png' });
  await page.getByRole('button', { name: 'Close receipt' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.screenshot({ path: 'docs/screenshots/mobile-released.png', fullPage: true });
});
test('demo signature rejection leaves funding unchanged; cancel and exact refund through UI', async ({
  page,
}) => {
  await page.goto(`/?demo=1&plan=${createdId}&nickname=Judge+demo`);
  await expect(page.getByRole('heading', { name: 'The care schedule' })).toBeVisible({
    timeout: 45000,
  });
  await page.getByText('Demo controls & wallet error test', { exact: true }).click();
  await page.getByLabel('Reject the next demo signature').check();
  await page.getByLabel('Your contribution (CAREUSD)').fill('25');
  await page.getByRole('button', { name: 'Review contribution' }).click();
  await page.getByRole('button', { name: 'Confirm test contribution' }).click();
  await expect(page.getByRole('alert')).toContainText('Signature rejected');
  await page.getByRole('button', { name: 'Close payment review' }).click();
  await expect(page.getByText('0.00 funded', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Review contribution' }).click();
  await page.getByRole('button', { name: 'Confirm test contribution' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 90000 });
  await page.getByRole('button', { name: 'Organiser workspace', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel plan and enable refunds' }).click();
  await expect(page.getByRole('dialog')).toContainText(
    'already paid to the clinic stays with the clinic',
  );
  await page.getByRole('button', { name: 'Yes, cancel and enable refunds' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 90000 });
  await page.getByRole('button', { name: 'Family & contributors', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Claim my refund' })).toBeVisible({
    timeout: 45000,
  });
  await page.getByRole('button', { name: 'Claim my refund' }).click();
  await expect(page.getByRole('button', { name: 'Claim my refund' })).toHaveCount(0, {
    timeout: 90000,
  });
  await expect(page.getByText('0.00 held for care', { exact: false })).toBeVisible();
  await page.locator('.receipt').filter({ hasText: 'Refunded 25.00 CAREUSD' }).click();
  await expect(page.getByRole('dialog')).toContainText('Refund receipt');
  await expect(page.getByRole('dialog').locator('.receipt-value')).toContainText('25.00');
  await expect(
    page.getByRole('dialog').getByRole('link', { name: 'View transaction' }),
  ).toHaveAttribute('href', /https:\/\/stellar.expert\/explorer\/testnet\/tx\/[a-f0-9]{64}$/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
test('desktop and missing-wallet error', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.goto('/?demo=1');
  await expect(page.getByRole('heading', { name: 'The care schedule' })).toBeVisible({
    timeout: 45000,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: 'docs/screenshots/desktop.png', fullPage: true });
  await page.getByRole('button', { name: 'Connect wallet', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Wallet not installed', { timeout: 15000 });
});
test('clinic proposes topup, organiser sees new total, dispute response and behind state', async ({
  page,
  request,
}) => {
  await page.goto('/?demo=1');
  await expect(page.getByRole('heading', { name: 'The care schedule' })).toBeVisible({
    timeout: 45000,
  });
  await page.getByRole('button', { name: 'Organiser workspace', exact: true }).click();
  await page.getByRole('button', { name: 'New plan', exact: true }).click();
  await page.getByLabel('Patient nickname').fill('Top-up demo');
  await page.getByLabel('Private invoice reference').fill(`topup-ui-${Date.now()}`);
  await page.getByRole('button', { name: 'Create & request clinic acceptance' }).click();
  await expect(page.getByRole('heading', { name: 'Top-up demo’s care fund' })).toBeVisible({
    timeout: 90000,
  });
  const topupId = new URL(page.url()).searchParams.get('plan')!;
  await page.getByRole('button', { name: 'Clinic workspace', exact: true }).click();
  await page.getByRole('button', { name: 'Accept bill', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Confirm current milestone' })).toBeVisible({
    timeout: 90000,
  });
  await page.getByRole('button', { name: 'Propose top-up', exact: true }).click();
  await expect(
    page.getByText('New total if approved: 650.00 CAREUSD.', { exact: false }),
  ).toBeVisible({ timeout: 90000 });
  await page.getByRole('button', { name: 'Organiser workspace', exact: true }).click();
  await page.getByRole('button', { name: 'Approve new total', exact: true }).click();
  const confirmedTopup = page
    .getByRole('region', { name: 'Transaction recovery' })
    .locator('.recovery-row')
    .filter({ hasText: 'decide topup' })
    .getByText('Confirmed', { exact: true });
  await expect(confirmedTopup).toBeVisible({ timeout: 90000 });
  await page.getByRole('button', { name: 'Refresh plan', exact: true }).click();
  await expect(page.getByText('Instalment 1 of 5', { exact: false })).toBeVisible({
    timeout: 45000,
  });
  await page.getByRole('button', { name: 'Pause release for a dispute' }).click();
  await expect(page.getByRole('button', { name: 'Resume after clinic response' })).toBeDisabled({
    timeout: 90000,
  });
  await page.getByRole('button', { name: 'Clinic workspace', exact: true }).click();
  await page.getByRole('button', { name: 'Record clinic response to dispute' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Confirmed on Stellar Testnet' }),
  ).toBeVisible({ timeout: 90000 });
  await page.getByRole('button', { name: 'Organiser workspace', exact: true }).click();
  await expect(page.locator('.workspace .next-step')).toHaveText(
    'The clinic has responded. Review the response before resuming release.',
  );
  await expect(page.getByRole('button', { name: 'Resume after clinic response' })).toBeEnabled();
  await page.getByRole('button', { name: 'Resume after clinic response' }).click();
  await expect(page.getByRole('button', { name: 'Resume after clinic response' })).toHaveCount(0, {
    timeout: 90000,
  });
  await page.clock.setFixedTime(new Date(Date.now() + 2 * 86400000));
  await expect(page.getByText('Behind schedule', { exact: true })).toBeVisible({ timeout: 5000 });
  await page.clock.setFixedTime(new Date());
  await page.getByRole('button', { name: 'Cancel plan and enable refunds' }).click();
  await page.getByRole('button', { name: 'Yes, cancel and enable refunds' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 90000 });
  const config = await (await request.get('/api/config')).json();
  const plans = [createdId, topupId].filter(Boolean);
  const events = [];
  for (const id of plans) {
    const history = await (await request.get(`/api/receipts?id=${id}`)).json();
    events.push(
      ...history.map((event: Record<string, unknown>) =>
        Object.fromEntries(Object.entries(event).filter(([key]) => key !== 'displayName')),
      ),
    );
  }
  writeFileSync(
    'public/browser-verification.json',
    JSON.stringify(
      {
        network: 'TESTNET',
        contract: config.contract,
        checkedAt: new Date().toISOString(),
        plans,
        transactions: [...new Set(events.map((e) => e.hash))],
        events,
      },
      null,
      2,
    ),
  );
});
