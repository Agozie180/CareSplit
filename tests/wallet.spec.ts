import { test, expect } from '@playwright/test';
import { Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk';
import { readFileSync, writeFileSync } from 'node:fs';
const d = JSON.parse(readFileSync('public/deployment.json', 'utf8'));
type WalletRequest = {
  type: string;
  transactionXdr?: string;
  accountToSign?: string;
  blob?: string;
};
test('production wallet route: onboarding, rejected signature, payment, reload recovery, cross-device receipts and refund', async ({
  browser,
  request,
}) => {
  test.setTimeout(360000);
  const contributor = Keypair.random();
  let rejected = false;
  let wrongNetwork = true;
  const signed: string[] = [];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.exposeBinding('careTestWallet', async (_source, req: WalletRequest) => {
    if (req.type === 'REQUEST_CONNECTION_STATUS') return { isConnected: true };
    if (req.type === 'REQUEST_ACCESS') return { publicKey: contributor.publicKey() };
    if (req.type === 'REQUEST_ALLOWED_STATUS') return { isAllowed: true };
    if (req.type === 'SUBMIT_BLOB')
      return {
        signedBlob: Buffer.from(contributor.signMessage(req.blob!)).toString('base64'),
        signerAddress: contributor.publicKey(),
      };
    if (req.type === 'REQUEST_NETWORK_DETAILS')
      return {
        networkDetails: {
          network: wrongNetwork ? 'PUBLIC' : 'TESTNET',
          networkUrl: 'https://horizon-testnet.stellar.org',
          networkPassphrase: wrongNetwork ? Networks.PUBLIC : Networks.TESTNET,
          sorobanRpcUrl: 'https://soroban-testnet.stellar.org',
        },
      };
    if (req.type === 'SUBMIT_TRANSACTION') {
      if (rejected) {
        rejected = false;
        return {
          signedTransaction: '',
          signerAddress: contributor.publicKey(),
          apiError: { code: -4, message: 'The user rejected this request.' },
        };
      }
      if (req.accountToSign !== contributor.publicKey())
        throw new Error('Wallet was asked to sign for a different account');
      const tx = TransactionBuilder.fromXDR(req.transactionXdr!, Networks.TESTNET);
      tx.sign(contributor);
      signed.push(Buffer.from(tx.hash()).toString('hex'));
      return { signedTransaction: tx.toXDR(), signerAddress: contributor.publicKey() };
    }
    throw new Error(`Unexpected wallet request: ${req.type}`);
  });
  await context.addInitScript(() => {
    Object.defineProperty(window, 'freighter', { value: true });
    window.addEventListener('message', async (event) => {
      if (event.source !== window || event.data?.source !== 'FREIGHTER_EXTERNAL_MSG_REQUEST')
        return;
      const bridge = (
        window as unknown as { careTestWallet: (req: unknown) => Promise<Record<string, unknown>> }
      ).careTestWallet;
      const response = await bridge(event.data);
      window.postMessage(
        {
          source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE',
          messagedId: event.data.messageId,
          ...response,
        },
        location.origin,
      );
    });
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Fund care. One step at a time.' })).toBeVisible();
  await page.getByRole('button', { name: 'Connect wallet', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Wrong network');
  wrongNetwork = false;
  await page.getByRole('button', { name: 'Connect wallet', exact: true }).click();
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'Wallet', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Get free test XLM' }).click();
  await expect(page.getByRole('button', { name: 'Add CAREUSD trustline' })).toBeEnabled({
    timeout: 60000,
  });
  await page.getByRole('button', { name: 'Add CAREUSD trustline' }).click();
  await expect(page.getByRole('button', { name: 'Get test CAREUSD' })).toBeEnabled({
    timeout: 90000,
  });
  await page.getByRole('button', { name: 'Get test CAREUSD' }).click();
  await expect(page.getByText('1000.0000000', { exact: false })).toBeVisible({ timeout: 90000 });
  await page.getByRole('button', { name: 'Return to care plan' }).click();
  const now = Math.floor(Date.now() / 1000);
  const created = await request.post('/api/action', {
    data: {
      requestId: crypto.randomUUID(),
      role: 'organiser',
      action: 'create',
      clinic: d.roles.clinic,
      total: '100000000',
      invoiceReference: `wallet-integration-${now}`,
      expiry: now + 86400,
      schedule: [{ amount: '100000000', due: now + 3600, label: 'Deposit' }],
    },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const result = await created.json();
  const id = String(result.value);
  const accepted = await request.post('/api/action', {
    data: { requestId: crypto.randomUUID(), role: 'clinic', id, action: 'accept', accepted: true },
  });
  expect(accepted.ok(), await accepted.text()).toBe(true);
  await page.evaluate(
    ({ contract, id }) =>
      localStorage.setItem(`caresplit-receipts-${contract}-${id}`, 'broken cache'),
    { contract: d.contract, id },
  );
  await page.goto(`/?plan=${id}&nickname=Wallet+flow&clinic=Orbit+Demo+Clinic`);
  await expect(page.getByRole('heading', { name: 'Wallet flow’s care fund' })).toBeVisible({
    timeout: 45000,
  });
  await expect(page.getByLabel('Demo identity')).toHaveCount(0);
  await page.getByLabel('Your contribution (CAREUSD)').fill('10');
  await page.getByLabel('Display name (optional)').fill('Family supporter');
  await page.getByLabel('Show this name to people with the family link.', { exact: false }).check();
  await page.getByRole('button', { name: 'Review contribution' }).click();
  rejected = true;
  await page.getByRole('button', { name: 'Confirm test contribution' }).click();
  await expect(page.getByRole('alert')).toContainText('Signature rejected');
  await page.getByRole('button', { name: 'Confirm test contribution' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 90000 });
  await expect(
    page.getByText('Family supporter contributed 10.00 CAREUSD', { exact: true }),
  ).toBeVisible({
    timeout: 45000,
  });
  await page.reload();
  await expect(
    page
      .getByRole('region', { name: 'Transaction recovery' })
      .getByText('Confirmed', { exact: true }),
  ).toBeVisible({ timeout: 45000 });
  const clean = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const family = await clean.newPage();
  await family.goto(`/?plan=${id}&nickname=Wallet+flow&clinic=Orbit+Demo+Clinic`);
  await expect(
    family.getByText('Family supporter contributed 10.00 CAREUSD', { exact: true }),
  ).toBeVisible({ timeout: 45000 });
  const csv = family.waitForEvent('download');
  await family.getByRole('button', { name: 'Export receipts' }).click();
  expect((await csv).suggestedFilename()).toContain(`plan-${id}`);
  const cancelled = await request.post('/api/action', {
    data: { requestId: crypto.randomUUID(), role: 'organiser', id, action: 'cancel' },
  });
  expect(cancelled.ok()).toBe(true);
  await page.getByRole('button', { name: 'Refresh plan', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Claim my refund' })).toBeVisible({
    timeout: 45000,
  });
  await page.getByRole('button', { name: 'Claim my refund' }).click();
  await expect(page.getByRole('button', { name: 'Claim my refund' })).toHaveCount(0, {
    timeout: 90000,
  });
  await page.getByRole('button', { name: 'My plans', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText(`PLAN ${id}`, { timeout: 45000 });
  expect(errors).toEqual([]);
  writeFileSync(
    'public/wallet-verification.json',
    JSON.stringify(
      {
        network: 'TESTNET',
        contract: d.contract,
        planId: id,
        account: contributor.publicKey(),
        signedTransactions: signed,
        checkedAt: new Date().toISOString(),
        checks: [
          'wrong network',
          'new wallet Friendbot funding',
          'wallet-signed trustline',
          'test token faucet',
          'rejected wallet signature',
          'wallet-signed contribution',
          'corrupt optional receipt cache does not hide confirmed payment',
          'separately signed name publication',
          'refresh recovery',
          'fresh browser indexed receipt',
          'receipt CSV export',
          'wallet-signed refund',
          'account plan discovery',
        ],
        wallet:
          'Test-only Freighter messaging bridge with real signatures; not the installed extension.',
      },
      null,
      2,
    ),
  );
  await context.close();
  await clean.close();
});
