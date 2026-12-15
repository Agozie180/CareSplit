import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Copy, Download, RefreshCw, Wallet, X } from 'lucide-react';
import {
  accountStatus,
  addAssetTrustline,
  api,
  date,
  dismissPayment,
  explorer,
  friendly,
  money,
  pendingPayments,
  reconcilePayments,
  requestTestTokens,
  requestXlm,
  short,
} from './lib';
import type { AccountStatus, Deployment, Metadata, PendingPayment, Plan, Receipt } from './lib';

export function Dialog({
  title,
  className = '',
  busy = false,
  onClose,
  children,
}: {
  title: string;
  className?: string;
  busy?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${className}`}
      aria-labelledby={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      {children}
    </dialog>
  );
}

export function ServiceStatus() {
  const [message, setMessage] = useState('Checking receipt history…');
  useEffect(() => {
    let live = true;
    const check = async () => {
      let text = 'Receipt service offline. History may be incomplete.';
      try {
        const h = await api<{ connected: boolean; index: { ledger: number; gap: number } | null }>(
          'health',
        );
        if (h.connected && h.index)
          text = h.index.gap
            ? 'Older receipts may be missing because testnet history expired.'
            : `Receipts synced through ledger ${h.index.ledger.toLocaleString('en-US')}`;
      } catch {
        /* retain the offline message */
      }
      if (live) setMessage(text);
    };
    void check();
    const timer = setInterval(check, 30000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  return <p className="helper sync-status">{message}</p>;
}

export function InvoiceCheck({ expected }: { expected: Uint8Array }) {
  const [reference, setReference] = useState('');
  const [matches, setMatches] = useState<boolean | null>(null);
  return (
    <details className="invoice-check">
      <summary>Check invoice reference</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const digest = new Uint8Array(
            await crypto.subtle.digest('SHA-256', new TextEncoder().encode(reference)),
          );
          setMatches(expected.length === 32 && digest.every((n, i) => n === expected[i]));
        }}
      >
        <label>
          Agreed invoice reference
          <input
            required
            autoComplete="off"
            maxLength={300}
            value={reference}
            onChange={(e) => {
              setReference(e.target.value);
              setMatches(null);
            }}
          />
        </label>
        <p className="helper">Checked on this device. Verify the amounts and dates separately.</p>
        <button className="btn">Check reference</button>
        {matches !== null && (
          <p role="status" className={matches ? 'alert success' : 'alert error'}>
            {matches
              ? 'Reference matches the plan.'
              : 'Reference does not match. Check with the organiser before accepting.'}
          </p>
        )}
      </form>
    </details>
  );
}
export function WalletPanel({
  deployment,
  address,
  onClose,
  onDisconnect,
}: {
  deployment: Deployment;
  address: string;
  onClose: () => void;
  onDisconnect: () => void;
}) {
  const [account, setAccount] = useState<AccountStatus | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('');
  const refresh = useCallback(async () => {
    try {
      setAccount(await accountStatus(address));
    } catch (e) {
      setError(friendly(e));
    }
  }, [address]);
  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(timer);
  }, [refresh]);
  async function step(kind: 'xlm' | 'trust' | 'token') {
    setBusy(true);
    setError('');
    try {
      if (kind === 'xlm') await requestXlm(address);
      else if (kind === 'trust') await addAssetTrustline(deployment, address);
      else await requestTestTokens(address);
      setNotice('Confirmed. Your testnet balances have been refreshed.');
      await refresh();
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title="wallet-title" className="wallet-panel" onClose={onClose} busy={busy}>
      <button className="modal-close" aria-label="Close wallet" onClick={onClose} disabled={busy}>
        <X />
      </button>
      <span className="eyebrow">YOUR ACCOUNT · STELLAR TESTNET</span>
      <h2 id="wallet-title">Wallet</h2>
      <div className="wallet-address">
        <Wallet size={19} />
        <code>{address}</code>
        <button
          className="icon-button"
          aria-label="Copy wallet address"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(address);
              setNotice('Wallet address copied.');
            } catch {
              setError('Copy blocked. Select your wallet address to copy it manually.');
            }
          }}
        >
          <Copy size={15} />
        </button>
      </div>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="alert success" role="status">
          {notice}
        </p>
      )}
      {account ? (
        <>
          <div className="wallet-balances">
            <div>
              <span>Available for care</span>
              <strong>
                {account.balance} <small>{deployment.asset}</small>
              </strong>
            </div>
            <div>
              <span>Network fee balance</span>
              <strong>
                {account.xlm} <small>test XLM</small>
              </strong>
            </div>
          </div>
          <div className="onboarding-steps">
            <div>
              <span className={`setup-number ${account.exists ? 'done' : ''}`}>
                {account.exists ? <Check size={16} /> : '1'}
              </span>
              <div>
                <h4>Fund your testnet account</h4>
                <p>Free test XLM pays network fees. It has no cash value.</p>
                {!account.exists && (
                  <button className="btn" disabled={busy} onClick={() => void step('xlm')}>
                    Get free test XLM
                  </button>
                )}
              </div>
            </div>
            <div>
              <span className={`setup-number ${account.trustline ? 'done' : ''}`}>
                {account.trustline ? <Check size={16} /> : '2'}
              </span>
              <div>
                <h4>Allow the exact test asset</h4>
                <p>
                  Your wallet approves a trustline for {deployment.asset}. Verify the issuer before
                  signing.
                </p>
                <code>{deployment.issuer}</code>
                {!account.trustline && (
                  <button
                    className="btn"
                    disabled={busy || !account.exists}
                    onClick={() => void step('trust')}
                  >
                    Add {deployment.asset} trustline
                  </button>
                )}
              </div>
            </div>
            <div>
              <span className={`setup-number ${Number(account.balance) > 0 ? 'done' : ''}`}>
                {Number(account.balance) > 0 ? <Check size={16} /> : '3'}
              </span>
              <div>
                <h4>Get tokens for a trial contribution</h4>
                <p>1,000 unbacked test tokens per request. No purchase, loan or real payment.</p>
                {deployment.demoEnabled ? (
                  <button
                    className="btn"
                    disabled={busy || !account.trustline}
                    onClick={() => void step('token')}
                  >
                    Get test {deployment.asset}
                  </button>
                ) : (
                  <p>Test token requests are only available on the local judge server.</p>
                )}
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="empty">
          <RefreshCw className="spin" />
          Checking your account…
        </div>
      )}
      <div className="button-row">
        <button className="btn primary" onClick={onClose} disabled={busy}>
          Return to care plan
          <ArrowRight size={16} />
        </button>
        <button
          className="text-button"
          disabled={busy}
          onClick={() => {
            onDisconnect();
            onClose();
          }}
        >
          Disconnect wallet
        </button>
      </div>
    </Dialog>
  );
}
interface SavedPlan {
  id: string;
  state: string;
  total: string;
  current: number;
  count: number;
  clinic: string;
  organiser: string;
  role: string;
  expiry: string;
}
export function PlanDrawer({
  deployment,
  address,
  onClose,
}: {
  deployment: Deployment;
  address: string;
  onClose: () => void;
}) {
  const [plans, setPlans] = useState<SavedPlan[]>([]),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true),
    [openId, setOpenId] = useState('');
  useEffect(() => {
    let alive = true;
    api<SavedPlan[]>(`plans?address=${address}`)
      .then((p) => {
        if (alive) setPlans(p);
      })
      .catch((e) => {
        if (alive) setError(friendly(e));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [address]);
  return (
    <Dialog title="plans-title" className="plan-drawer" onClose={onClose}>
      <button className="modal-close" aria-label="Close my plans" onClick={onClose}>
        <X />
      </button>
      <h2 id="plans-title">My plans</h2>
      <p className="helper">
        Your wallet’s plans and contributions, read from contract events. Nicknames stay in your
        family’s share link. Discovery checks the latest 200 indexed plans; older plans can be
        opened by number.
      </p>
      <form
        className="open-plan"
        onSubmit={(e) => {
          e.preventDefault();
          location.href = `/?plan=${encodeURIComponent(openId)}`;
        }}
      >
        <label>
          Open a plan number
          <input
            required
            inputMode="numeric"
            pattern="[0-9]+"
            placeholder="e.g. 0"
            value={openId}
            onChange={(e) => setOpenId(e.target.value)}
          />
        </label>
        <button className="btn">
          Open
          <ArrowRight size={15} />
        </button>
      </form>
      {error && <p className="alert error">{error}</p>}
      {loading ? (
        <div className="empty">
          <RefreshCw className="spin" />
          Finding your plans…
        </div>
      ) : plans.length ? (
        plans.map((p) => (
          <a className="saved-plan" key={p.id} href={`/?plan=${p.id}`}>
            <div>
              <span className="eyebrow">
                PLAN {p.id} · {p.role.toUpperCase()}
              </span>
              <h3>
                {money(p.total)} {deployment.asset}
              </h3>
              <p>
                Clinic {short(p.clinic)} · {p.current} / {p.count} steps paid
              </p>
              <small>Expires {date(p.expiry)}</small>
            </div>
            <div>
              <span className="pill">{p.state}</span>
              <ArrowRight size={19} />
            </div>
          </a>
        ))
      ) : (
        <div className="inline-note">
          No plans found for this account yet. Open a family link or create a care plan from the
          organiser workspace.
        </div>
      )}
    </Dialog>
  );
}
export function PendingTransactions({ onRecovered }: { onRecovered: () => void }) {
  const [payments, setPayments] = useState<PendingPayment[]>(pendingPayments),
    [checking, setChecking] = useState(false);
  const callback = useRef(onRecovered);
  useEffect(() => {
    callback.current = onRecovered;
  }, [onRecovered]);
  const check = useCallback(async () => {
    const pending = pendingPayments().filter((p) => p.status === 'submitted');
    if (!pending.length) return;
    setChecking(true);
    const next = await reconcilePayments();
    setPayments(next);
    setChecking(false);
    if (
      next.some(
        (p) =>
          p.status === 'confirmed' &&
          pending.some(
            (old) => old.hash === p.hash || (old.requestId && old.requestId === p.requestId),
          ),
      )
    )
      callback.current();
  }, []);
  useEffect(() => {
    const listener = () => setPayments(pendingPayments());
    window.addEventListener('caresplit-payment', listener);
    const timer = setInterval(() => void check(), 15000);
    const initial = setTimeout(() => void check(), 0);
    return () => {
      clearInterval(timer);
      clearTimeout(initial);
      window.removeEventListener('caresplit-payment', listener);
    };
  }, [check]);
  if (!payments.length) return null;
  const visiblePayments = [
    ...payments.filter((p) => p.status === 'submitted'),
    ...payments.filter((p) => p.status !== 'submitted').slice(-1),
  ];
  return (
    <section className="transaction-recovery" aria-label="Transaction recovery">
      <div className="section-heading">
        <h3>Payment status</h3>
        <button className="text-button" disabled={checking} onClick={() => void check()}>
          <RefreshCw size={14} className={checking ? 'spin' : ''} />
          Check again
        </button>
      </div>
      {visiblePayments.map((p) => (
        <div className="recovery-row" key={p.hash}>
          <span className={`pill ${p.status === 'submitted' ? 'warning' : ''}`}>
            {p.status === 'submitted'
              ? 'Confirming'
              : p.status === 'confirmed'
                ? 'Confirmed'
                : 'Failed'}
          </span>
          <span>
            {p.action.replaceAll('_', ' ')} · Plan {p.planId}
          </span>
          {/^[a-f0-9]{64}$/.test(p.hash) ? (
            <a href={explorer(p.hash)} target="_blank" rel="noreferrer">
              Receipt {short(p.hash)}
            </a>
          ) : (
            <span className="muted">Preparing transaction</span>
          )}
          {p.status === 'confirmed' && p.action === 'create' && p.value && (
            <a href={`/?plan=${p.value}`}>
              Open recovered plan
              <ArrowRight size={13} />
            </a>
          )}
          {p.status !== 'submitted' && (
            <button
              className="icon-button"
              aria-label="Dismiss transaction"
              onClick={() => dismissPayment(p.hash)}
            >
              <X size={13} />
            </button>
          )}
        </div>
      ))}
      {payments.some((p) => p.status === 'submitted') && (
        <p>
          Confirmation continues after a refresh. Check the receipt before sending another payment.
        </p>
      )}
    </section>
  );
}
export function PaymentReceipt({
  receipt,
  plan,
  meta,
  asset,
  onClose,
}: {
  receipt: Receipt;
  plan: Plan;
  meta: Metadata;
  asset: string;
  onClose: () => void;
}) {
  const [copyStatus, setCopyStatus] = useState('');
  const item = receipt.stage != null ? plan.schedule[receipt.stage] : undefined;
  const payout = receipt.action === 'released';
  const title = payout
    ? 'Clinic payment receipt'
    : receipt.action === 'refund'
      ? 'Refund receipt'
      : 'Contribution receipt';
  const amount = payout ? item?.amount : receipt.amount;
  const fields = [
    ['Plan', `#${receipt.planId}`],
    ['Clinic display name', meta.clinicName],
    ['Fixed clinic address', plan.clinic],
    ...(item ? [['Milestone', item.label]] : []),
    ['Recorded', new Date(receipt.at).toLocaleString()],
    ...(receipt.ledger ? [['Ledger', String(receipt.ledger)]] : []),
    ['Transaction', receipt.hash],
  ];
  async function copyReceipt() {
    try {
      await navigator.clipboard.writeText(
        [
          `CareSplit · ${title} · Stellar Testnet`,
          amount != null ? `${money(amount)} ${asset} test tokens` : 'Amount unavailable',
          ...fields.map(([label, value]) => `${label}: ${value}`),
          explorer(receipt.hash),
          'No real money. Clinic display name is family-provided and unverified.',
        ].join('\n'),
      );
      setCopyStatus('Receipt copied.');
    } catch {
      setCopyStatus('Copy unavailable. Select the receipt text or open the transaction below.');
    }
  }
  return (
    <Dialog title="receipt-title" className="payment-receipt" onClose={onClose}>
      <button className="modal-close" aria-label="Close receipt" onClick={onClose}>
        <X />
      </button>
      <span className="eyebrow">Transaction confirmed · Stellar Testnet</span>
      <h2 id="receipt-title">{title}</h2>
      <p className="receipt-value">
        {amount != null ? money(amount) : 'Unavailable'} <span>{asset} test tokens</span>
      </p>
      <p>
        {payout
          ? 'This instalment was paid to the fixed clinic address. Released funds cannot be refunded through CareSplit.'
          : receipt.action === 'refund'
            ? 'Unreleased funds were returned to the contributor who claimed them.'
            : 'This contribution funded an instalment. It is separate from payment to the clinic.'}
      </p>
      <dl>
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="helper">
        No real money. Clinic display name is family-provided and unverified.
      </p>
      <div className="button-row">
        <button className="btn primary" onClick={() => void copyReceipt()}>
          <Copy size={15} />
          Copy receipt
        </button>
        <a className="btn" href={explorer(receipt.hash)} target="_blank" rel="noreferrer">
          View transaction
          <ArrowRight size={15} />
        </a>
      </div>
      {copyStatus && <p role="status">{copyStatus}</p>}
    </Dialog>
  );
}

export function ReceiptExport({
  plan,
  meta,
  receipts,
  asset,
  id,
}: {
  plan: Plan;
  meta: Metadata;
  receipts: Receipt[];
  asset: string;
  id: string;
}) {
  function download() {
    const safe = (x: unknown) => {
      const text = String(x ?? '');
      return `"${(/^[=+@\-\t\r]/.test(text) ? "'" : '') + text.replaceAll('"', '""')}"`;
    };
    const rows = [
      ['CareSplit Testnet receipt export'],
      ['Plan', id],
      ['Nickname', meta.nickname],
      ['Clinic display name', meta.clinicName],
      ['Fixed clinic address', plan.clinic],
      ['Total', money(plan.total), asset],
      [],
      ['Date', 'Action', 'Amount (base units)', 'Display name', 'Transaction hash', 'Ledger'],
      ...receipts.map((r) => [
        r.at,
        r.action,
        r.amount ?? '',
        r.action === 'contribute' ? r.displayName || 'Anonymous' : '',
        r.hash,
        r.ledger ?? '',
      ]),
    ];
    const blob = new Blob(['\uFEFF' + rows.map((r) => r.map(safe).join(',')).join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `CareSplit-plan-${id}-testnet.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
  return (
    <button className="text-button" disabled={!receipts.length} onClick={download}>
      <Download size={14} />
      Export receipts
    </button>
  );
}
export function DemoGuide({
  busy,
  state,
  funded,
  clinic,
  organiser,
  released,
  onStep,
}: {
  busy: boolean;
  state: string;
  funded: boolean;
  clinic: boolean;
  organiser: boolean;
  released: number;
  onStep: (view: 'family' | 'clinic' | 'organiser') => void;
}) {
  const steps = [
    { label: 'Clinic accepts', done: state !== 'PendingClinic', view: 'clinic' as const },
    { label: 'Family funds 150', done: funded || released > 0, view: 'family' as const },
    { label: 'Clinic confirms', done: clinic || released > 0, view: 'clinic' as const },
    { label: 'Organiser approves', done: organiser || released > 0, view: 'organiser' as const },
    { label: 'Release & receipt', done: released > 0, view: 'organiser' as const },
  ];
  return (
    <details className="demo-guide">
      <summary>Demo steps</summary>
      <ol>
        {steps.map((s, i) => (
          <li key={s.label}>
            <button
              disabled={busy}
              onClick={() => onStep(s.view)}
              className={s.done ? 'complete' : ''}
            >
              <span>{s.done ? <Check size={13} /> : i + 1}</span>
              {s.label}
            </button>
          </li>
        ))}
      </ol>
    </details>
  );
}
