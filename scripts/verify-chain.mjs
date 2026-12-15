import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Keypair, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { invoke, read, addr, amount, item, u32, u64, json } from './chain.mjs';
const d = JSON.parse(await readFile('public/deployment.json', 'utf8'));
const secrets = JSON.parse(await readFile('.secrets/demo.json', 'utf8'));
const k = Object.fromEntries(Object.entries(secrets).map(([r, s]) => [r, Keypair.fromSecret(s)]));
const txs = [];
const checks = [];
async function call(role, method, args) {
  const r = await invoke(k[role], d.contract, method, args);
  txs.push({ action: method, hash: r.hash });
  return r.value;
}
const plan = (id) => read(k.organiser.publicKey(), d.contract, 'plan', [u64(id)]);
const bal = (a) => read(k.organiser.publicKey(), d.token, 'balance', [addr(a)]);
const check = (label, actual, expected) => {
  assert.deepEqual(actual, expected, label);
  checks.push(label);
  console.log(`PASS ${label}`);
};
async function make(amounts = [1500000000n, 1500000000n, 1500000000n, 1500000000n]) {
  const now = Math.floor(Date.now() / 1000);
  const digest = createHash('sha256').update(`verification synthetic invoice ${now}`).digest();
  return call('organiser', 'create', [
    addr(k.organiser.publicKey()),
    addr(k.clinic.publicKey()),
    amount(amounts.reduce((a, b) => a + b, 0n)),
    xdr.ScVal.scvVec(amounts.map((v, i) => item(v, now + (i + 1) * 86400, `Stage ${i + 1}`))),
    nativeToScVal(digest),
    u64(now + 7 * 86400),
  ]);
}
const n = await make();
const id = u64(n);
await call('clinic', 'accept', [id, addr(k.clinic.publicKey()), nativeToScVal(true)]);
const clinicBefore = await bal(k.clinic.publicKey());
const auntBefore = await bal(k.auntie.publicKey());
await call('auntie', 'contribute', [id, u32(0), addr(k.auntie.publicKey()), amount(600000000n)]);
await call('uncle', 'contribute', [id, u32(0), addr(k.uncle.publicKey()), amount(900000000n)]);
check('two relatives accumulate exactly', (await plan(n)).schedule[0].funded, 1500000000n);
await call('clinic', 'confirm', [id, u32((await plan(n)).current), addr(k.clinic.publicKey())]);
await call('organiser', 'approve', [
  id,
  u32((await plan(n)).current),
  addr(k.organiser.publicKey()),
]);
await call('organiser', 'release', [id, u32((await plan(n)).current)]);
check('clinic receives exact 150', await bal(k.clinic.publicKey()), clinicBefore + 1500000000n);
check('current instalment advances', (await plan(n)).current, 1);
await call('clinic', 'propose_topup', [
  id,
  addr(k.clinic.publicKey()),
  item(500000000n, Math.floor(Date.now() / 1000) + 5 * 86400, 'Additional balance'),
]);
check('proposed topup leaves total unchanged', (await plan(n)).total, 6000000000n);
await call('organiser', 'decide_topup', [id, addr(k.organiser.publicKey()), nativeToScVal(true)]);
check('approved topup appends and updates total', (await plan(n)).total, 6500000000n);
await call('auntie', 'contribute', [id, u32(1), addr(k.auntie.publicKey()), amount(250000000n)]);
await call('organiser', 'pause', [id, addr(k.organiser.publicKey())]);
check('pause preserves funding', (await plan(n)).schedule[1].funded, 250000000n);
await call('clinic', 'respond', [id, addr(k.clinic.publicKey())]);
await call('organiser', 'resume', [id, addr(k.organiser.publicKey())]);
await call('organiser', 'cancel', [id, addr(k.organiser.publicKey())]);
check(
  'cancel makes only unreleased contribution refundable',
  await read(k.auntie.publicKey(), d.contract, 'refundable', [id, addr(k.auntie.publicKey())]),
  250000000n,
);
await call('auntie', 'refund', [id, addr(k.auntie.publicKey())]);
check(
  'refund exact and released money excluded',
  await bal(k.auntie.publicKey()),
  auntBefore - 600000000n,
);
check(
  'claim consumed',
  await read(k.auntie.publicKey(), d.contract, 'refundable', [id, addr(k.auntie.publicKey())]),
  0n,
);
const completed = await make([10000000n]);
const cid = u64(completed);
await call('clinic', 'accept', [cid, addr(k.clinic.publicKey()), nativeToScVal(true)]);
await call('uncle', 'contribute', [cid, u32(0), addr(k.uncle.publicKey()), amount(10000000n)]);
await call('clinic', 'confirm', [cid, u32(0), addr(k.clinic.publicKey())]);
await call('organiser', 'approve', [cid, u32(0), addr(k.organiser.publicKey())]);
await call('organiser', 'release', [cid, u32(0)]);
check('single-stage plan completes', (await plan(completed)).state, ['Completed']);
await writeFile(
  'public/verification.json',
  json({
    network: 'TESTNET',
    contract: d.contract,
    verifiedAt: new Date().toISOString(),
    checks,
    transactions: txs,
    plans: [String(n), String(completed)],
  }),
);
console.log(`Verified ${checks.length} assertions across ${txs.length} real testnet transactions.`);
