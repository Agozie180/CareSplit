import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import {
  Asset,
  Address,
  Keypair,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  xdr,
} from '@stellar/stellar-sdk';
import { NETWORK, server, submit, invoke, item, addr, amount, u64, json } from './chain.mjs';
const wasm = await readFile(process.env.CARESPLIT_WASM || 'artifacts/caresplit.wasm');
const wasmHash = createHash('sha256').update(wasm).digest('hex');
if (
  !process.env.CARESPLIT_WASM &&
  wasmHash !== 'ff7ed2684167cb0ae75a347c2273e956edc85747d1d71f3afe169e033b837008'
)
  throw new Error('Bundled WASM checksum mismatch. Check the release or build from source.');
await mkdir('.secrets', { recursive: true });
await mkdir('public', { recursive: true });
let secrets;
try {
  secrets = JSON.parse(await readFile('.secrets/demo.json', 'utf8'));
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
  secrets = Object.fromEntries(
    ['issuer', 'organiser', 'clinic', 'auntie', 'uncle'].map((r) => [r, Keypair.random().secret()]),
  );
  await writeFile('.secrets/demo.json', json(secrets), { mode: 0o600 });
}
const keys = Object.fromEntries(
  Object.entries(secrets).map(([r, s]) => [r, Keypair.fromSecret(s)]),
);
for (const [role, key] of Object.entries(keys)) {
  try {
    await server.getAccount(key.publicKey());
  } catch {
    const res = await fetch(`https://friendbot.stellar.org?addr=${key.publicKey()}`);
    if (!res.ok) throw new Error(`Friendbot failed for ${role}: ${res.status}`);
  }
  console.log(`Testnet identity ready: ${role} ${key.publicKey()}`);
}
const asset = new Asset('CAREUSD', keys.issuer.publicKey());
async function classic(key, operation) {
  const acc = await server.getAccount(key.publicKey());
  return submit(
    new TransactionBuilder(acc, { fee: '100000', networkPassphrase: NETWORK })
      .addOperation(operation)
      .setTimeout(180)
      .build(),
    key,
  );
}
for (const role of ['organiser', 'clinic', 'auntie', 'uncle']) {
  const r = await fetch(`https://horizon-testnet.stellar.org/accounts/${keys[role].publicKey()}`);
  const account = await r.json();
  if (
    !account.balances?.some(
      (b) => b.asset_code === 'CAREUSD' && b.asset_issuer === keys.issuer.publicKey(),
    )
  )
    await classic(keys[role], Operation.changeTrust({ asset }));
  await classic(
    keys.issuer,
    Operation.payment({ destination: keys[role].publicKey(), asset, amount: '2000' }),
  );
}
const token = asset.contractId(NETWORK);
try {
  await invoke(keys.issuer, token, 'name');
} catch {
  await submit(
    await server.prepareTransaction(
      new TransactionBuilder(await server.getAccount(keys.issuer.publicKey()), {
        fee: '1000000',
        networkPassphrase: NETWORK,
      })
        .addOperation(Operation.createStellarAssetContract({ asset }))
        .setTimeout(180)
        .build(),
    ),
    keys.issuer,
  );
}
async function deployOperation(operation) {
  const tx = new TransactionBuilder(await server.getAccount(keys.organiser.publicKey()), {
    fee: '1000000',
    networkPassphrase: NETWORK,
  })
    .addOperation(operation)
    .setTimeout(180)
    .build();
  return submit(await server.prepareTransaction(tx), keys.organiser);
}
let deployment;
try {
  deployment = JSON.parse(await readFile('public/deployment.json', 'utf8'));
  if (
    deployment.token !== token ||
    deployment.wasmHash !== wasmHash ||
    process.argv.includes('--redeploy')
  )
    throw new Error('asset changed');
} catch {
  console.log('Deploying verified CareSplit WASM to TESTNET…');
  const upload = await deployOperation(Operation.uploadContractWasm({ wasm }));
  const deployed = await deployOperation(
    Operation.createCustomContract({
      address: new Address(keys.organiser.publicKey()),
      salt: randomBytes(32),
      wasmHash: Buffer.from(wasmHash, 'hex'),
      constructorArgs: [addr(token)],
    }),
  );
  const contract = deployed.value;
  if (!/^C[A-Z2-7]{55}$/.test(contract)) throw new Error('No contract ID returned by RPC');
  deployment = {
    network: 'TESTNET',
    version: '0.2.0',
    rpc: 'https://soroban-testnet.stellar.org',
    contract,
    wasmHash,
    uploadTransaction: upload.hash,
    deployTransaction: deployed.hash,
    token,
    asset: 'CAREUSD',
    issuer: keys.issuer.publicKey(),
    decimals: 7,
    testToken: true,
    roles: Object.fromEntries(
      Object.entries(keys)
        .filter(([r]) => r !== 'issuer')
        .map(([r, k]) => [r, k.publicKey()]),
    ),
    seedTransactions: [],
  };
  await writeFile('public/deployment.json', json(deployment));
}
const now = Math.floor(Date.now() / 1000);
const schedule = ['Deposit', 'Procedure', 'Follow-up', 'Final balance'].map((label, i) =>
  item(1500000000n, now + (i + 1) * 86400, label),
);
const invoice = createHash('sha256')
  .update('CareSplit synthetic demo invoice: 600 CAREUSD; no patient data')
  .digest();
const created = await invoke(keys.organiser, deployment.contract, 'create', [
  addr(keys.organiser.publicKey()),
  addr(keys.clinic.publicKey()),
  amount(6000000000n),
  xdr.ScVal.scvVec(schedule),
  nativeToScVal(invoice),
  u64(now + 7 * 86400),
]);
deployment.planId = String(created.value);
deployment.startLedger ??= (await server.getTransaction(created.hash)).ledger;
deployment.createdAt = new Date().toISOString();
deployment.seedTransactions.push({ action: 'create', hash: created.hash });
deployment.demo = {
  nickname: 'Mama T',
  clinicName: 'Orbit Demo Clinic — not a real provider',
  invoiceHash: invoice.toString('hex'),
};
await writeFile('public/deployment.json', json(deployment));
console.log(`Seeded pending-clinic plan ${deployment.planId}. Contract: ${deployment.contract}`);
