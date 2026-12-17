import {
  Address,
  Asset,
  Contract,
  Networks,
  Operation,
  TransactionBuilder,
  Transaction,
  nativeToScVal,
  scValToNative,
  rpc,
  xdr,
} from '@stellar/stellar-sdk';
import * as wallet from '@stellar/freighter-api';
export type Role = 'organiser' | 'clinic' | 'auntie' | 'uncle';
export type Mode = 'demo' | 'wallet';
export interface Item {
  amount: string;
  due: string;
  label: string;
  funded: string;
  clinic_ok: boolean;
  organiser_ok: boolean;
  released: boolean;
}
export interface Plan {
  organiser: string;
  clinic: string;
  total: string;
  schedule: Item[];
  invoice_hash: Uint8Array;
  expiry: string;
  state: string[];
  current: number;
  refunded: string;
  paused: boolean;
  responded: boolean;
  topup: Item | null;
  topup_used: boolean;
}
export interface Deployment {
  network: string;
  contract: string;
  token: string;
  asset: string;
  decimals: number;
  testToken: boolean;
  demoEnabled?: boolean;
  issuer: string;
  planId: string;
  roles: Record<Role, string>;
  demo: { nickname: string; clinicName: string };
}
export interface Receipt {
  action: string;
  planId: string;
  hash: string;
  at: string;
  amount: string | null;
  displayName?: string;
  stage?: number;
  ledger?: number;
}
export interface PendingPayment {
  hash: string;
  action: string;
  planId: string;
  at: string;
  address: string;
  status: 'submitted' | 'confirmed' | 'failed';
  value?: string;
  requestId?: string;
}
const pendingKey = 'caresplit-pending';
const isPendingPayment = (value: unknown): value is PendingPayment => {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return (
    typeof p.hash === 'string' &&
    typeof p.action === 'string' &&
    typeof p.planId === 'string' &&
    typeof p.at === 'string' &&
    typeof p.address === 'string' &&
    ['submitted', 'confirmed', 'failed'].includes(String(p.status))
  );
};
export const pendingPayments = (): PendingPayment[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(pendingKey) || '[]');
    return Array.isArray(saved) ? saved.filter(isPendingPayment) : [];
  } catch {
    return [];
  }
};
function savePending(p: PendingPayment) {
  const all = pendingPayments().filter((x) =>
    p.requestId ? x.requestId !== p.requestId : x.hash !== p.hash,
  );
  try {
    localStorage.setItem(pendingKey, JSON.stringify([...all, p].slice(-50)));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event('caresplit-payment'));
  return true;
}
export async function reconcilePayments(): Promise<PendingPayment[]> {
  const all = pendingPayments();
  for (const p of all.filter((x) => x.status === 'submitted')) {
    try {
      const result = await api<{ status: string; value?: string; hash?: string }>(
        p.requestId ? `request?id=${p.requestId}` : `transaction?hash=${p.hash}`,
      );
      if (result.status === 'SUCCESS')
        savePending({
          ...p,
          hash: result.hash || p.hash,
          status: 'confirmed',
          value: result.value,
        });
      else if (result.status === 'FAILED') savePending({ ...p, status: 'failed' });
    } catch {
      /* retain unresolved transaction */
    }
  }
  return pendingPayments();
}
export const dismissPayment = (hash: string) => {
  localStorage.setItem(
    pendingKey,
    JSON.stringify(pendingPayments().filter((p) => p.hash !== hash)),
  );
  window.dispatchEvent(new Event('caresplit-payment'));
};
export interface Metadata {
  nickname: string;
  clinicName: string;
}
export interface AccountStatus {
  exists: boolean;
  xlm: string;
  balance: string;
  trustline: boolean;
  issuer: string;
  asset: string;
}
export type Payload = Record<string, unknown>;
const server = new rpc.Server('https://soroban-testnet.stellar.org', { timeout: 20000 });
const addr = (a: string) => new Address(a).toScVal();
const u64 = (n: unknown) => nativeToScVal(BigInt(String(n)), { type: 'u64' });
const u32 = (n: unknown) => nativeToScVal(Number(n), { type: 'u32' });
const amt = (n: unknown) => nativeToScVal(BigInt(String(n)), { type: 'i128' });
const plain = <T>(v: unknown): T =>
  JSON.parse(JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? String(x) : x)));
export function units(input: string): string {
  if (!/^\d+(\.\d{1,7})?$/.test(input))
    throw new Error('Enter an amount greater than zero, with at most 7 decimal places.');
  const [whole, fraction = ''] = input.split('.');
  const value = BigInt(whole) * 10000000n + BigInt(fraction.padEnd(7, '0'));
  if (value <= 0n || value > 1000000000000000000n)
    throw new Error('Enter a positive amount within the supported limit.');
  return String(value);
}
export function money(value: string | bigint | undefined): string {
  const n = BigInt(value ?? 0);
  const whole = n / 10000000n;
  const frac = (n % 10000000n).toString().padStart(7, '0').replace(/0+$/, '');
  return `${whole.toLocaleString('en-US')}${frac ? '.' + frac.padEnd(2, '0') : '.00'}`;
}
export const date = (n: string) =>
  new Date(Number(n) * 1000).toLocaleDateString('en-NG', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
export const short = (s: string) => `${s.slice(0, 6)}…${s.slice(-5)}`;
export const explorer = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
export async function api<T>(path: string, payload?: Payload): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    signal: AbortSignal.timeout(path === 'action' ? 80000 : 30000),
    method: payload ? 'POST' : 'GET',
    headers: payload ? { 'Content-Type': 'application/json' } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
  });
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw new Error(
      'The local demo signer is unavailable. Run npm start on your computer, or connect a testnet wallet.',
    );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'The request could not be completed.');
  return data;
}
export async function accountStatus(address: string): Promise<AccountStatus> {
  return api<AccountStatus>(`account?address=${encodeURIComponent(address)}`);
}
export async function requestXlm(address: string) {
  return api<{ funded: boolean }>('faucet', { address, kind: 'xlm' });
}
export async function requestTestTokens(address: string) {
  return api<{ hash: string }>('faucet', { address, kind: 'token' });
}
export async function publishName(
  d: Deployment,
  hash: string,
  address: string,
  name: string,
): Promise<void> {
  const chosen = name.slice(0, 40);
  const message = `CareSplit display name\n${d.contract}\n${hash}\n${chosen}`;
  const signed = await wallet.signMessage(message, {
    address,
    networkPassphrase: Networks.TESTNET,
  });
  if (signed.error || !signed.signedMessage)
    throw new Error(
      'Your payment is confirmed. Display name was not published because you declined its separate signature.',
    );
  const signature =
    typeof signed.signedMessage === 'string'
      ? signed.signedMessage
      : btoa(String.fromCharCode(...signed.signedMessage));
  await api('profile', { hash, address, name: chosen, signature });
}
export async function connect(): Promise<string> {
  const installed = await wallet.isConnected();
  if (!installed.isConnected)
    throw new Error(
      'Wallet not installed. Install Varial (formerly Freighter), create a testnet account, then try again.',
    );
  const access = await wallet.requestAccess();
  if (access.error) throw new Error('You declined the wallet connection. Nothing was paid.');
  const details = await wallet.getNetworkDetails();
  if (details.networkPassphrase !== Networks.TESTNET)
    throw new Error('Wrong network. Switch your wallet to Stellar Testnet and reconnect.');
  if (!access.address) throw new Error('Your wallet did not provide an address. Please reconnect.');
  return access.address;
}
async function walletSubmit(address: string, tx: Transaction): Promise<string> {
  const signed = await wallet.signTransaction(tx.toXDR(), {
    networkPassphrase: Networks.TESTNET,
    address,
  });
  if (signed.error || !signed.signedTxXdr)
    throw new Error('Signature rejected. Nothing was paid. You can try again when ready.');
  const sent = await server.sendTransaction(
    TransactionBuilder.fromXDR(signed.signedTxXdr, Networks.TESTNET),
  );
  if (sent.status === 'ERROR')
    throw new Error(
      'The network rejected this wallet transaction. Check your test XLM balance and try again.',
    );
  if (sent.status === 'TRY_AGAIN_LATER')
    throw new Error(
      'Testnet is busy or this wallet already has a pending transaction. Check its receipt before trying again.',
    );
  for (let n = 0; n < 45; n++) {
    const result = await server.getTransaction(sent.hash);
    if (result.status === 'SUCCESS') return sent.hash;
    if (result.status === 'FAILED')
      throw new Error(`Wallet transaction failed. Check ${explorer(sent.hash)}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(
    `Confirmation is taking longer than usual. Check ${explorer(sent.hash)} before retrying.`,
  );
}
export async function addAssetTrustline(d: Deployment, address: string): Promise<string> {
  const account = await server.getAccount(address);
  const tx = new TransactionBuilder(account, { fee: '100000', networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.changeTrust({ asset: new Asset(d.asset, d.issuer) }))
    .setTimeout(180)
    .build();
  return walletSubmit(address, tx);
}
async function view(source: string, contract: string, method: string, args: xdr.ScVal[]) {
  const tx = new TransactionBuilder(await server.getAccount(source), {
    fee: '1000000',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(new Contract(contract).call(method, ...args))
    .setTimeout(180)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  if (!sim.result) throw new Error('No plan returned by the network.');
  return scValToNative(sim.result.retval);
}
export async function getPlan(d: Deployment, id: string): Promise<Plan> {
  const result = await view(d.roles.organiser, d.contract, 'plan', [u64(id)]);
  const raw = plain<Omit<Plan, 'invoice_hash' | 'topup'> & { invoice_hash: unknown; topup: Item[] }>(
    result,
  );
  const bytes = result.invoice_hash as Uint8Array | Record<string, number>;
  return {
    ...raw,
    invoice_hash:
      bytes instanceof Uint8Array ? bytes : new Uint8Array(Object.values(bytes ?? {})),
    topup: raw.topup[0] ?? null,
  };
}
export async function getRefund(d: Deployment, id: string, address: string): Promise<string> {
  return String(await view(d.roles.organiser, d.contract, 'refundable', [u64(id), addr(address)]));
}
function item(x: Payload): xdr.ScVal {
  const fields = {
    amount: amt(x.amount),
    clinic_ok: nativeToScVal(false),
    due: u64(x.due),
    funded: amt(0),
    label: nativeToScVal(String(x.label)),
    organiser_ok: nativeToScVal(false),
    released: nativeToScVal(false),
  };
  return xdr.ScVal.scvMap(
    Object.entries(fields)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: v })),
  );
}
export async function action(
  d: Deployment,
  mode: Mode,
  role: Role,
  id: string,
  address: string,
  action: string,
  data: Payload = {},
): Promise<{ hash: string; value?: string }> {
  if (mode === 'demo') {
    const requestId = String(data.requestId || crypto.randomUUID());
    const pending: PendingPayment = {
      hash: requestId,
      requestId,
      action,
      planId: id,
      at: new Date().toISOString(),
      address,
      status: 'submitted',
    };
    if (!savePending(pending))
      throw new Error(
        'Browser storage is unavailable. Enable it before submitting a payment. Nothing was sent.',
      );
    try {
      const result = await api<{ hash: string; value?: string }>('action', {
        role,
        id,
        action,
        ...data,
        requestId,
      });
      savePending({ ...pending, hash: result.hash, status: 'confirmed', value: result.value });
      return result;
    } catch (e) {
      const checked = await api<{ status: string; hash?: string; value?: string }>(
        `request?id=${requestId}`,
      ).catch(() => null);
      if (checked?.status === 'SUCCESS' && checked.hash) {
        savePending({ ...pending, hash: checked.hash, status: 'confirmed', value: checked.value });
        return { hash: checked.hash, value: checked.value };
      }
      if (checked?.status === 'NOT_FOUND' || checked?.status === 'FAILED')
        savePending({ ...pending, status: 'failed' });
      throw e;
    }
  }
  const network = await wallet.getNetworkDetails();
  if (network.networkPassphrase !== Networks.TESTNET)
    throw new Error('Wrong network. Switch your wallet to Stellar Testnet.');
  const who = addr(address),
    pid = u64(id);
  let args: xdr.ScVal[];
  if (action === 'create') {
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(String(data.invoiceReference)),
    );
    args = [
      who,
      addr(String(data.clinic)),
      amt(data.total),
      xdr.ScVal.scvVec((data.schedule as Payload[]).map(item)),
      nativeToScVal(new Uint8Array(digest)),
      u64(data.expiry),
    ];
  } else if (action === 'contribute') args = [pid, u32(data.index), who, amt(data.amount)];
  else if (action === 'accept') args = [pid, who, nativeToScVal(Boolean(data.accepted))];
  else if (action === 'decide_topup') args = [pid, who, nativeToScVal(Boolean(data.approved))];
  else if (action === 'propose_topup') args = [pid, who, item(data)];
  else if (['confirm', 'approve'].includes(action)) args = [pid, u32(data.index), who];
  else if (action === 'release') args = [pid, u32(data.index)];
  else if (action === 'expire') args = [pid];
  else args = [pid, who];
  const raw = new TransactionBuilder(await server.getAccount(address), {
    fee: '1000000',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(new Contract(d.contract).call(action, ...args))
    .setTimeout(180)
    .build();
  const prepared = await server.prepareTransaction(raw);
  const signed = await wallet.signTransaction(prepared.toXDR(), {
    networkPassphrase: Networks.TESTNET,
    address,
  });
  if (signed.error || !signed.signedTxXdr)
    throw new Error('Signature rejected. Nothing was paid. You can try again when ready.');
  const envelope = TransactionBuilder.fromXDR(signed.signedTxXdr, Networks.TESTNET);
  const pending: PendingPayment = {
    hash: Array.from(envelope.hash())
      .map((n) => n.toString(16).padStart(2, '0'))
      .join(''),
    action,
    planId: id,
    at: new Date().toISOString(),
    address,
    status: 'submitted',
  };
  if (!savePending(pending))
    throw new Error(
      'Browser storage is unavailable. Enable it before submitting a payment. Nothing was sent.',
    );
  const sent = await server.sendTransaction(envelope);
  if (sent.status === 'ERROR') {
    savePending({ ...pending, status: 'failed' });
    throw new Error(
      'The network rejected this payment. Check your test-token balance and trustline.',
    );
  }
  if (sent.status === 'TRY_AGAIN_LATER')
    throw new Error(
      'Testnet is busy or your account already has a pending transaction. Check its receipt, refresh, then try again.',
    );
  for (let n = 0; n < 45; n++) {
    const result = await server.getTransaction(sent.hash);
    if (result.status === 'SUCCESS') {
      savePending({
        ...pending,
        status: 'confirmed',
        value: result.returnValue ? String(scValToNative(result.returnValue)) : undefined,
      });
      return {
        hash: sent.hash,
        value: result.returnValue ? String(scValToNative(result.returnValue)) : undefined,
      };
    }
    if (result.status === 'FAILED') {
      savePending({ ...pending, status: 'failed' });
      throw new Error(`Payment failed. Check the receipt: ${explorer(sent.hash)}`);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(
    `Confirmation is taking longer than usual. Check ${explorer(sent.hash)} before paying again.`,
  );
}
export function friendly(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (text.startsWith('Your payment is confirmed.')) return text;
  const lower = text.toLowerCase();
  const codes: Record<string, string> = {
    '2': 'Plan not found. Check the family link or ask the organiser for the plan number.',
    '1': 'Check the amount, dates and instalment total. Each amount must be positive and the schedule must match the total.',
    '3': 'This action needs the clinic or organiser wallet registered on the plan.',
    '4': 'This plan has already moved to another stage. Refresh to see its current status.',
    '5': 'The clinic must accept this bill before anyone can contribute.',
    '6': 'That is more than this instalment needs. Refresh and enter the remaining amount or less.',
    '7': 'Only the current instalment can receive contributions.',
    '8': 'This instalment still needs contributions before it can be paid out.',
    '9': 'Both the clinic confirmation and organiser approval are needed.',
    '10': 'Release is paused. The clinic must respond and the organiser must resume it.',
    '11': 'You have no unclaimed refund on this plan.',
    '12': 'This plan has not expired yet.',
    '13': 'This plan already used its one top-up proposal.',
    '14': 'This amount would overflow the supported total.',
    '15': 'This plan has expired. Unreleased contributions can be refunded.',
    '16': 'The clinic must respond before the organiser can resume release.',
  };
  const code = text.match(/Error\(Contract, #?(\d+)\)/i);
  if (code && codes[code[1]]) return codes[code[1]];
  if (lower.includes('trust') || lower.includes('not authorized to maintain liabilities'))
    return 'Missing trustline. Add the configured test asset in your testnet wallet before paying or receiving a refund.';
  if (lower.includes('balance') || lower.includes('insufficient') || lower.includes('underfunded'))
    return 'Insufficient balance. You need enough test tokens for the contribution and test XLM for the network fee.';
  if (
    lower.includes('signature rejected') ||
    lower.includes('declined') ||
    lower.includes('user denied')
  )
    return 'Signature rejected. Nothing was paid. You can try again when ready.';
  if (
    lower.includes('failed to fetch') ||
    lower.includes('network error') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborted')
  )
    return 'Cannot reach Stellar Testnet. Your connection or the network may be unavailable. Check any pending receipt before trying again.';
  if (lower.includes('notfound') || lower.includes('not found'))
    return 'This plan or account could not be found on testnet. Check the link and refresh.';
  return text.length > 400
    ? 'The transaction could not be completed. Refresh the plan, check your balance and try again.'
    : text;
}
