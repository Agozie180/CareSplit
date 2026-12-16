import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import {
  Networks,
  Contract,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  rpc,
} from '@stellar/stellar-sdk';

// Read-only review: this module never imports the signer, opens .secrets or submits a transaction.
const offline = process.argv.includes('--offline');
const manifest = JSON.parse(await readFile('public/deployment.json', 'utf8'));
const checks = [];
const check = (label, actual, expected) => {
  assert.deepEqual(actual, expected, label);
  checks.push(label);
  console.log(`PASS ${label}`);
};
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
check('manifest is Testnet', manifest.network, 'TESTNET');
check('RPC is official Stellar Testnet', manifest.rpc, 'https://soroban-testnet.stellar.org');
const localWasm = await readFile('artifacts/caresplit.wasm');
check('bundled WASM matches manifest SHA-256', sha256(localWasm), manifest.wasmHash);
check('demo token is explicitly labelled', manifest.testToken, true);
check('token uses seven decimal places', manifest.decimals, 7);

let chain;
if (!offline) {
  const server = new rpc.Server(manifest.rpc, { timeout: 20000 });
  const network = await server.getNetwork();
  check('RPC network passphrase is Testnet', network.passphrase, Networks.TESTNET);
  const deployedWasm = await server.getContractWasmByContractId(manifest.contract);
  check('deployed WASM matches bundled bytes', sha256(deployedWasm), sha256(localWasm));
  const source = await server.getAccount(manifest.roles.organiser);
  async function inspect(method, args = []) {
    const query = new TransactionBuilder(source, {
      fee: '100',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(new Contract(manifest.contract).call(method, ...args))
      .setTimeout(60)
      .build();
    const result = await server.simulateTransaction(query);
    if (!rpc.Api.isSimulationSuccess(result) || !result.result?.retval) {
      throw new Error(
        `Read ${method} failed: ${rpc.Api.isSimulationError(result) ? result.error : 'no return value'}`,
      );
    }
    return scValToNative(result.result.retval);
  }
  check('escrow token matches manifest', await inspect('token'), manifest.token);
  const tx = new TransactionBuilder(source, { fee: '100', networkPassphrase: Networks.TESTNET })
    .addOperation(
      new Contract(manifest.contract).call(
        'plan',
        nativeToScVal(BigInt(manifest.planId), { type: 'u64' }),
      ),
    )
    .setTimeout(60)
    .build();
  const simulation = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(simulation) || !simulation.result?.retval) {
    throw new Error(
      `Cannot read seed plan: ${rpc.Api.isSimulationError(simulation) ? simulation.error : 'no return value'}`,
    );
  }
  const plan = scValToNative(simulation.result.retval);
  check('seed organiser matches manifest', plan.organiser, manifest.roles.organiser);
  check('seed clinic matches manifest', plan.clinic, manifest.roles.clinic);
  check(
    'seed instalments sum exactly to total',
    plan.schedule.reduce((n, item) => n + item.amount, 0n),
    plan.total,
  );
  check('seed has four instalments', plan.schedule.length, 4);
  check('seed total is 600 test tokens', plan.total, 6000000000n);
  check(
    'seed instalments are each 150 test tokens',
    plan.schedule.map((item) => item.amount),
    Array(4).fill(1500000000n),
  );
  check(
    'seed invoice hash matches manifest',
    Buffer.from(plan.invoice_hash).toString('hex'),
    manifest.demo.invoiceHash,
  );
  check(
    'each instalment stays within its funding limit',
    plan.schedule.every((item) => item.funded >= 0n && item.funded <= item.amount),
    true,
  );
  chain = {
    state: plan.state[0],
    current: plan.current,
    expiry: String(plan.expiry),
    latestLedger: simulation.latestLedger,
  };
  console.log(
    `Seed state: ${chain.state}; current index: ${chain.current}; expiry: ${new Date(Number(chain.expiry) * 1000).toISOString()}`,
  );
}
const report = {
  checkedAt: new Date().toISOString(),
  mode: offline ? 'offline artifact checks' : 'read-only Testnet',
  contract: manifest.contract,
  wasmHash: sha256(localWasm),
  checks,
  chain,
};
await mkdir('.data/review', { recursive: true });
await writeFile(
  `.data/review/deployment-${offline ? 'offline' : 'live'}.json`,
  JSON.stringify(report, null, 2) + '\n',
);
console.log(
  `${checks.length} checks passed. Report: .data/review/deployment-${offline ? 'offline' : 'live'}.json`,
);
if (offline) console.log('Network, deployed contract and plan were not checked in offline mode.');
