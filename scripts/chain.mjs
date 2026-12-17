import {
  Address,
  Contract,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  rpc,
  xdr,
} from '@stellar/stellar-sdk';
export const NETWORK = Networks.TESTNET;
export const RPC = 'https://soroban-testnet.stellar.org';
export const server = new rpc.Server(RPC, { timeout: 20000 });
export const addr = (a) => new Address(a).toScVal();
export const u64 = (n) => nativeToScVal(BigInt(n), { type: 'u64' });
export const u32 = (n) => nativeToScVal(Number(n), { type: 'u32' });
export const amount = (n) => nativeToScVal(BigInt(n), { type: 'i128' });
export function item(value, due, label) {
  const fields = {
    amount: amount(value),
    clinic_ok: nativeToScVal(false),
    due: u64(due),
    funded: amount(0),
    label: nativeToScVal(label),
    organiser_ok: nativeToScVal(false),
    released: nativeToScVal(false),
  };
  return xdr.ScVal.scvMap(
    Object.entries(fields)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: v })),
  );
}
export async function submit(tx, key, onSigned) {
  tx.sign(key);
  const expectedHash = Buffer.from(tx.hash()).toString('hex');
  if (onSigned) await onSigned({ hash: expectedHash, xdr: tx.toXDR() });
  const sent = await server.sendTransaction(tx);
  if (sent.status === 'ERROR')
    throw new Error(
      `Network rejected transaction: ${sent.errorResult?.toXDR('base64') ?? 'unknown error'}`,
    );
  if (sent.status === 'TRY_AGAIN_LATER')
    throw new Error(
      'Testnet is busy or this account already has a pending transaction. Wait for its receipt, refresh, then try again.',
    );
  for (let n = 0; n < 45; n++) {
    const result = await server.getTransaction(sent.hash);
    if (result.status === 'SUCCESS')
      return {
        hash: sent.hash,
        value: result.returnValue ? scValToNative(result.returnValue) : undefined,
      };
    if (result.status === 'FAILED') throw new Error(`Transaction failed: ${sent.hash}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Confirmation timed out. Check transaction ${sent.hash} before retrying.`);
}
export async function invoke(key, contract, method, args = [], onSigned) {
  const account = await server.getAccount(key.publicKey());
  const tx = new TransactionBuilder(account, { fee: '1000000', networkPassphrase: NETWORK })
    .addOperation(new Contract(contract).call(method, ...args))
    .setTimeout(180)
    .build();
  return submit(await server.prepareTransaction(tx), key, onSigned);
}
export async function read(source, contract, method, args = []) {
  const account = await server.getAccount(source);
  const tx = new TransactionBuilder(account, { fee: '1000000', networkPassphrase: NETWORK })
    .addOperation(new Contract(contract).call(method, ...args))
    .setTimeout(180)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  return scValToNative(sim.result.retval);
}
export const json = (v) =>
  JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x), 2);
