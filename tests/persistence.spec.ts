import { test, expect } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';

test('wallet service disables demo signing and retains indexed receipts after restart', async ({
  request,
}) => {
  test.setTimeout(150000);
  const port = 5184;
  const url = `http://127.0.0.1:${port}`;
  const database = resolve(`test-results/persistence-${crypto.randomUUID()}.sqlite`);
  let server: ChildProcess | undefined;
  async function start() {
    server = spawn(process.execPath, ['scripts/server.mjs'], {
      env: {
        ...process.env,
        PORT: String(port),
        HOST: '127.0.0.1',
        CARESPLIT_DEMO: '0',
        CARESPLIT_DB: database,
      },
      stdio: 'ignore',
    });
    await expect
      .poll(
        async () => {
          try {
            return (await request.get(`${url}/api/config`, { timeout: 2000 })).status();
          } catch {
            return 0;
          }
        },
        { timeout: 15000 },
      )
      .toBe(200);
  }
  async function stop() {
    if (!server || server.exitCode !== null) return;
    const stopped = once(server, 'exit');
    server.kill('SIGTERM');
    await stopped;
    server = undefined;
  }
  try {
    await start();
    const config = await (await request.get(`${url}/api/config`)).json();
    expect(config.demoEnabled).toBe(false);
    const denied = await request.post(`${url}/api/action`, {
      data: { action: 'cancel', role: 'organiser', id: config.planId },
    });
    expect(denied.status()).toBe(403);
    const history = await (await request.get(`${url}/api/receipts?id=${config.planId}`)).json();
    expect(history.length).toBeGreaterThan(0);
    const health = await (await request.get(`${url}/api/health`)).json();
    expect(health.connected).toBe(true);
    await stop();
    await start();
    const restored = await (await request.get(`${url}/api/receipts?id=${config.planId}`)).json();
    expect(restored).toEqual(history);
    const status = await (await request.get(`${url}/api/health`)).json();
    expect(status.index.ledger).toBeGreaterThanOrEqual(health.index.ledger);
    const requestState = await request.get(`${url}/api/request?id=invalid`);
    expect(await requestState.text()).not.toContain('xdr');
  } finally {
    await stop();
  }
});
