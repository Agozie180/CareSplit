import { test, expect } from '@playwright/test';
test('home separates real wallet product from guided demo; service health and static security', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Fund care. One step at a time.' })).toBeVisible();
  await expect(page.getByLabel('Demo identity')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const response = await request.get('/');
  expect(response.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  const health = await request.get('/api/health');
  expect(health.ok()).toBe(true);
  expect((await health.json()).connected).toBe(true);
  const attack = await request.post('/api/action', {
    headers: { Origin: 'https://unrelated.example' },
    data: { role: 'organiser', action: 'cancel', id: '0' },
  });
  expect(attack.status()).toBe(403);
  await expect(page.getByRole('link', { name: 'Create a care plan', exact: true })).toHaveAttribute(
    'href',
    '/?new=1',
  );
});
test('same demo request cannot create two plans; receipt history comes from chain', async ({
  request,
}) => {
  const d = await (await request.get('/api/config')).json();
  const now = Math.floor(Date.now() / 1000);
  const data = {
    requestId: crypto.randomUUID(),
    role: 'organiser',
    action: 'create',
    clinic: d.roles.clinic,
    total: '10000000',
    invoiceReference: `idempotency-${now}`,
    expiry: now + 86400,
    schedule: [{ amount: '10000000', due: now + 3600, label: 'Deposit' }],
  };
  const first = await request.post('/api/action', { data });
  expect(first.ok(), await first.text()).toBe(true);
  const a = await first.json();
  const replay = await request.post('/api/action', { data });
  expect(replay.ok()).toBe(true);
  expect(await replay.json()).toEqual(a);
  const changed = await request.post('/api/action', { data: { ...data, total: '20000000' } });
  expect(changed.ok()).toBe(false);
  const history = await (await request.get(`/api/receipts?id=${a.value}`)).json();
  expect(
    history.some(
      (r: { hash: string; action: string }) => r.hash === a.hash && r.action === 'created',
    ),
  ).toBe(true);
  const cancel = await request.post('/api/action', {
    data: {
      requestId: crypto.randomUUID(),
      id: String(a.value),
      role: 'organiser',
      action: 'cancel',
    },
  });
  expect(cancel.ok()).toBe(true);
});
