import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DemoGuide,
  PendingTransactions,
  PlanDrawer,
  ReceiptExport,
  PaymentReceipt,
  WalletPanel,
  ServiceStatus,
  Dialog,
} from './Product';
import { StrKey } from '@stellar/stellar-sdk';
import { InvoiceCheck } from './Product';
import {
  ArrowDownLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Heart,
  LockKeyhole,
  Plus,
  RefreshCw,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import {
  action,
  api,
  connect,
  date,
  explorer,
  friendly,
  getPlan,
  getRefund,
  money,
  short,
  units,
  publishName,
} from './lib';
import type { Deployment, Item, Metadata, Mode, Payload, Plan, Receipt, Role } from './lib';
type View = 'family' | 'organiser' | 'clinic';
const roleNames: Record<Role, string> = {
  organiser: 'Demo organiser',
  clinic: 'Demo clinic',
  auntie: 'Auntie Ada · contributor',
  uncle: 'Uncle Emeka · contributor',
};
const initialParams = new URLSearchParams(location.search);
const normalizePlanId = (raw: string) => (/^\d+$/.test(raw) ? raw.replace(/^0+(?=\d)/, '') : raw);
const initialPlanId = normalizePlanId(initialParams.get('plan') || '');
const metaFromLink = (): Metadata => ({
  nickname: (initialParams.get('nickname') || 'Family').slice(0, 40),
  clinicName: (initialParams.get('clinic') || 'Clinic name unavailable').slice(0, 100),
});
const dayInput = (days: number) =>
  new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const timestamp = (s: string) => Math.floor(new Date(`${s}T23:59:00Z`).getTime() / 1000);
const cachedReceipts = (key: string): Receipt[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(saved)
      ? saved.filter(
          (r): r is Receipt =>
            !!r &&
            typeof r === 'object' &&
            typeof r.action === 'string' &&
            typeof r.planId === 'string' &&
            typeof r.hash === 'string' &&
            typeof r.at === 'string',
        )
      : [];
  } catch {
    return [];
  }
};
export default function App() {
  const [deployment, setDeployment] = useState<Deployment | null>(null),
    [plan, setPlan] = useState<Plan | null>(null);
  const [id, setId] = useState(initialPlanId),
    [meta, setMeta] = useState<Metadata>(metaFromLink);
  const [view, setView] = useState<View>(initialParams.has('new') ? 'organiser' : 'family'),
    [role, setRole] = useState<Role>('auntie'),
    [mode, setMode] = useState<Mode>(initialParams.get('demo') === '1' ? 'demo' : 'wallet'),
    [walletAddress, setWalletAddress] = useState(
      () => sessionStorage.getItem('caresplit-wallet') || '',
    );
  const [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now() / 1000);
  const [demoEnabled, setDemoEnabled] = useState(false),
    [walletOpen, setWalletOpen] = useState(false),
    [plansOpen, setPlansOpen] = useState(false),
    [lastRead, setLastRead] = useState(''),
    [online, setOnline] = useState(navigator.onLine);
  const refreshVersion = useRef(0),
    inFlight = useRef(false);
  const [receipts, setReceipts] = useState<Receipt[]>([]),
    [refund, setRefund] = useState('0');
  const [selectedReceipt, setSelectedReceipt] = useState<Receipt | null>(null);
  const [payAmount, setPayAmount] = useState(''),
    [displayName, setDisplayName] = useState(''),
    [paymentConfirm, setPaymentConfirm] = useState(false),
    [cancelConfirm, setCancelConfirm] = useState(false),
    [rejectDemo, setRejectDemo] = useState(false);
  const [publishDisplayName, setPublishDisplayName] = useState(false);
  const [creating, setCreating] = useState(initialParams.has('new')),
    [topupAmount, setTopupAmount] = useState('50'),
    [topupDue, setTopupDue] = useState(dayInput(5)),
    [topupLabel, setTopupLabel] = useState('Additional balance');
  const address = mode === 'wallet' ? walletAddress : deployment?.roles[role] || '';
  useEffect(() => {
    let live = true;
    fetch('/api/config')
      .then(async (r) => {
        if (!r.ok)
          throw new Error('No testnet deployment found. Follow the README and run npm run seed.');
        return r.json();
      })
      .then((d: Deployment & { demoEnabled: boolean }) => {
        if (!live) return;
        setDeployment(d);
        setDemoEnabled(d.demoEnabled);
        if (!d.demoEnabled) setMode('wallet');
        if (!initialPlanId) setId(d.planId);
        if ((initialPlanId || d.planId) === d.planId)
          setMeta({
            nickname: initialParams.get('nickname')?.slice(0, 40) || d.demo.nickname,
            clinicName: initialParams.get('clinic')?.slice(0, 100) || d.demo.clinicName,
          });
      })
      .catch((e) => {
        if (live) setError(friendly(e));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, []);
  const refresh = useCallback(async () => {
    if (!deployment) return;
    const version = ++refreshVersion.current;
    setLoading(true);
    try {
      if (!/^\d{1,20}$/.test(id) || BigInt(id) > 18446744073709551615n)
        throw new Error(
          'Invalid plan number. Check the family link or open a plan from the home page.',
        );
      const p = await getPlan(deployment, id);
      if (version !== refreshVersion.current) return;
      setPlan(p);
      setLastRead(new Date().toISOString());
      const ownRefund = address ? await getRefund(deployment, id, address) : '0';
      if (version !== refreshVersion.current) return;
      setRefund(ownRefund);
      const local = cachedReceipts(`caresplit-receipts-${deployment.contract}-${id}`);
      try {
        const saved = await api<Receipt[]>(`receipts?id=${encodeURIComponent(id)}`);
        if (version === refreshVersion.current)
          setReceipts([...saved, ...local.filter((r) => !saved.some((s) => s.hash === r.hash))]);
      } catch {
        if (version === refreshVersion.current) setReceipts(local);
      }
    } catch (e) {
      if (version === refreshVersion.current) setError(friendly(e));
    } finally {
      if (version === refreshVersion.current) setLoading(false);
    }
  }, [deployment, id, address]);
  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(timer);
  }, [refresh]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && !inFlight.current) void refresh();
    }, 15000);
    return () => clearInterval(timer);
  }, [refresh]);
  useEffect(() => {
    const changed = () => setOnline(navigator.onLine);
    window.addEventListener('online', changed);
    window.addEventListener('offline', changed);
    return () => {
      window.removeEventListener('online', changed);
      window.removeEventListener('offline', changed);
    };
  }, []);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(timer);
  }, []);
  const shareUrl = () => {
    const url = new URL(location.origin + location.pathname);
    url.searchParams.set('plan', id);
    url.searchParams.set('nickname', meta.nickname);
    url.searchParams.set('clinic', meta.clinicName);
    return url.toString();
  };
  const switchView = (next: View) => {
    if (inFlight.current) return;
    setView(next);
    setRole(next === 'family' ? 'auntie' : next);
    setNotice('');
    setError('');
  };
  async function run(name: string, data: Payload = {}): Promise<string | undefined> {
    if (!deployment || inFlight.current) return;
    inFlight.current = true;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (mode === 'wallet' && !walletAddress)
        throw new Error('Connect your testnet wallet first.');
      if (rejectDemo && mode === 'demo') {
        setRejectDemo(false);
        throw new Error('Signature rejected. Nothing was paid. You can try again when ready.');
      }
      const result = await action(deployment, mode, role, id, address, name, {
        index: plan?.current,
        ...data,
        requestId: crypto.randomUUID(),
      });
      const receipt: Receipt = {
        action: name === 'release' ? 'released' : name,
        planId: name === 'create' ? String(result.value) : id,
        hash: result.hash,
        at: new Date().toISOString(),
        amount: data.amount ? String(data.amount) : name === 'refund' ? refund : null,
        displayName: name === 'contribute' ? displayName || 'Anonymous' : undefined,
        stage: ['release', 'contribute'].includes(name) ? plan?.current : undefined,
      };
      const key = `caresplit-receipts-${deployment.contract}-${receipt.planId}`;
      const old = cachedReceipts(key);
      try {
        localStorage.setItem(key, JSON.stringify([...old, receipt]));
      } catch {
        /* payment already confirmed; indexer supplies the receipt */
      }
      setNotice(`Confirmed on Stellar Testnet. Receipt: ${short(result.hash)}`);
      if (name === 'contribute' && mode === 'wallet' && displayName && publishDisplayName) {
        try {
          await publishName(deployment, result.hash, address, displayName);
        } catch (e) {
          setError(friendly(e));
        }
      }
      setPaymentConfirm(false);
      setCancelConfirm(false);
      setPayAmount('');
      setDisplayName('');
      setPublishDisplayName(false);
      if (name !== 'create') await refresh();
      return name === 'create' ? String(result.value) : result.hash;
    } catch (e) {
      setError(friendly(e));
      return undefined;
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(shareUrl());
      setNotice('Link copied. Send it to your family.');
    } catch {
      setError('Copy was blocked by your browser. Select and copy the share link shown below.');
    }
  }
  async function connectWallet() {
    setError('');
    try {
      const a = await connect();
      setWalletAddress(a);
      sessionStorage.setItem('caresplit-wallet', a);
      setMode('wallet');
      setWalletOpen(true);
      setNotice('Testnet wallet connected.');
    } catch (e) {
      setError(friendly(e));
    }
  }
  const state = plan?.state[0] || 'Loading';
  const current = plan?.schedule[plan.current];
  const expired = !!plan && Number(plan.expiry) <= now;
  const terminal = ['Completed', 'Cancelled', 'Expired'].includes(state) || expired;
  const behind =
    !!current &&
    Number(current.due) < now &&
    BigInt(current.funded) < BigInt(current.amount) &&
    !terminal;
  const remaining = current ? BigInt(current.amount) - BigInt(current.funded) : 0n;
  const isOrganiser = !!plan && address === plan.organiser,
    isClinic = !!plan && address === plan.clinic;
  const asset = deployment?.asset || 'CAREUSD';
  const totalFunded = plan?.schedule.reduce((n, x) => n + BigInt(x.funded), 0n) ?? 0n;
  const released =
    plan?.schedule.filter((x) => x.released).reduce((n, x) => n + BigInt(x.amount), 0n) ?? 0n;
  const held = totalFunded - released - BigInt(plan?.refunded ?? 0);
  const clinicPending = terminal ? 0n : BigInt(plan?.total ?? 0) - released;
  const shareText = `Help fund ${meta.nickname}'s care at ${meta.clinicName}. Contribute to one agreed stage at a time. Money is paid to the clinic only when the stage is fully funded, the clinic confirms it, and the organiser approves. ${shareUrl()} (Stellar Testnet demo; test tokens only.)`;
  const canPay = state === 'Active' && !expired && remaining > 0n;
  return (
    <>
      <div className="test-banner">
        <span className="status-dot" /> STELLAR TESTNET <span className="banner-divider">/</span>{' '}
        Demo clinic · {asset} test tokens · No real money
      </div>
      <header className="header">
        <a className="brand" href="/" aria-label="CareSplit home">
          <span className="brand-mark">
            <Heart size={23} />
          </span>
          CareSplit<span className="brand-dot">.</span>
        </a>
        <div className="header-right">
          <span className="network">
            <span className="status-dot" /> Testnet
          </span>
          <button
            className="text-button my-plans"
            disabled={busy}
            onClick={() => (address ? setPlansOpen(true) : void connectWallet())}
          >
            My plans
          </button>
          <button
            className="btn wallet-btn"
            onClick={() => (walletAddress ? setWalletOpen(true) : void connectWallet())}
            disabled={busy}
          >
            <Wallet size={16} />
            {walletAddress ? short(walletAddress) : 'Connect wallet'}
          </button>
        </div>
      </header>
      <main className="care-workspace">
        {!online && (
          <div className="alert error" role="alert">
            You’re offline. Showing the last read state. Reconnect before submitting a payment.
          </div>
        )}
        <PendingTransactions
          onRecovered={() => {
            if (!inFlight.current) void refresh();
          }}
        />
        <div className="page-heading">
          <h1>{creating ? 'New care plan' : 'Care plan'}</h1>
          {id && !creating && <span className="muted">#{id.padStart(3, '0')}</span>}
          {plan && !creating && !terminal && (
            <ol className="care-track" aria-label="Current instalment progress">
              {[
                ['Accepted', state !== 'PendingClinic'],
                ['Funded', remaining === 0n || state === 'Completed'],
                ['Clinic', !!current?.clinic_ok || state === 'Completed'],
                ['Organiser', !!current?.organiser_ok || state === 'Completed'],
              ].map(([label, done], i) => (
                <li key={String(label)} className={done ? 'done' : ''}>
                  <i>{done ? <Check size={11} /> : i + 1}</i>
                  {label}
                </li>
              ))}
            </ol>
          )}
        </div>
        <div className="workspace-frame">
          <nav className="tabs" aria-label="CareSplit role">
            <span className="workspace-label">WORKSPACE</span>
            {(['family', 'organiser', 'clinic'] as View[]).map((v) => (
              <button
                key={v}
                disabled={busy}
                aria-pressed={view === v}
                aria-label={
                  v === 'family'
                    ? 'Family & contributors'
                    : v === 'organiser'
                      ? 'Organiser workspace'
                      : 'Clinic workspace'
                }
                className={view === v ? 'active' : ''}
                onClick={() => switchView(v)}
              >
                {v === 'family' ? 'Family' : v === 'organiser' ? 'Organiser' : 'Clinic'}
                {view === v && <span />}
              </button>
            ))}
            <div className="workspace-privacy">
              <LockKeyhole size={18} />
              <strong>Agreed release rules</strong>
              <p>Full funding and both approvals. No medical records on-chain.</p>
            </div>
          </nav>
          <div className="workspace-main">
            <div className="demo-toolbar">
              <div>
                <strong>{mode === 'demo' ? 'Demo account' : 'Testnet wallet'}</strong>
              </div>
              <div className="demo-controls">
                {mode === 'demo' ? (
                  <label className="sr-only-label">
                    Demo identity
                    <select
                      aria-label="Demo identity"
                      value={role}
                      onChange={(e) => setRole(e.target.value as Role)}
                      disabled={busy}
                    >
                      {Object.entries(roleNames).map(([k, v]) => (
                        <option value={k} key={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  demoEnabled && (
                    <button
                      className="text-button"
                      onClick={() => {
                        setMode('demo');
                        const url = new URL(location.href);
                        url.searchParams.set('demo', '1');
                        history.replaceState(null, '', url);
                      }}
                    >
                      Start judge walkthrough
                    </button>
                  )
                )}
                <button
                  aria-label="Refresh plan"
                  className="icon-button"
                  onClick={() => void refresh()}
                  disabled={loading || busy}
                >
                  <RefreshCw size={17} className={loading ? 'spin' : ''} />
                </button>
              </div>
            </div>
            {mode === 'demo' && plan && (
              <DemoGuide
                busy={busy}
                state={state}
                funded={remaining === 0n}
                clinic={!!current?.clinic_ok}
                organiser={!!current?.organiser_ok}
                released={plan.current}
                onStep={switchView}
              />
            )}
            <div className="product-actions">
              <span>
                <span className={`status-dot ${!online ? 'offline' : ''}`} />
                {loading
                  ? 'Checking latest state…'
                  : lastRead
                    ? `Updated ${new Date(lastRead).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · refreshes automatically`
                    : 'Reading testnet'}
              </span>
              <div>
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => {
                    setView('organiser');
                    setRole('organiser');
                    setCreating(true);
                  }}
                >
                  Create care plan
                  <Plus size={14} />
                </button>
                <button
                  className="text-button"
                  onClick={() => (address ? setPlansOpen(true) : void connectWallet())}
                >
                  Find my plans
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
            {error && !paymentConfirm && !cancelConfirm && (
              <div className="alert error" role="alert">
                <span>{error}</span>
                <button aria-label="Dismiss error" onClick={() => setError('')}>
                  <X size={17} />
                </button>
              </div>
            )}
            {notice && (
              <div className="alert success" role="status">
                <CheckCircle2 size={18} />
                <span>{notice}</span>
              </div>
            )}
            {loading && !plan && !creating && (
              <div className="empty">
                <RefreshCw className="spin" /> Reading the plan from Stellar Testnet…
              </div>
            )}
            {creating && deployment ? (
              <CreateForm
                key={mode}
                demo={mode === 'demo'}
                deployment={deployment}
                busy={busy}
                onClose={() => setCreating(false)}
                onSubmit={async (data, metadata) => {
                  const next = await run('create', data);
                  if (next) {
                    ++refreshVersion.current;
                    setPlan(null);
                    setRefund('0');
                    setReceipts([]);
                    setMeta(metadata);
                    setId(next);
                    setCreating(false);
                    const url = new URL(location.href);
                    url.searchParams.set('plan', next);
                    url.searchParams.set('nickname', metadata.nickname);
                    url.searchParams.set('clinic', metadata.clinicName);
                    url.searchParams.delete('new');
                    history.replaceState(null, '', url);
                  }
                }}
              />
            ) : (
              plan && (
                <>
                  <div className="content-grid" data-view={view}>
                    <div className="primary-column">
                      <section className="card plan-card">
                        <div className="card-topline">
                          <span className="eyebrow">
                            CARE PLAN <span className="muted">/ {id.padStart(3, '0')}</span>
                          </span>
                          <span className={`pill ${behind || plan.paused ? 'warning' : ''}`}>
                            {expired && !['Completed', 'Cancelled'].includes(state)
                              ? 'Expired'
                              : plan.paused && !terminal
                                ? 'Release paused'
                                : behind
                                  ? 'Behind schedule'
                                  : state === 'PendingClinic'
                                    ? 'Awaiting clinic'
                                    : state === 'Active'
                                      ? 'Plan active'
                                      : state}
                          </span>
                        </div>
                        <div className="patient">
                          <div>
                            <h2>{meta.nickname}’s care fund</h2>
                            <p>{meta.clinicName}</p>
                          </div>
                        </div>
                        <div className="verified-line">
                          <ShieldCheck size={15} />
                          {state === 'PendingClinic'
                            ? 'Clinic confirmation is needed before funding.'
                            : state === 'Cancelled' || state === 'Expired'
                              ? 'This plan is closed. Check your own unreleased refund below.'
                              : 'Bill accepted by the registered clinic wallet.'}
                        </div>
                        <p className="helper">
                          Family-provided names. Check the fixed clinic address before paying.{' '}
                          <code>{plan.clinic}</code>
                        </p>
                        <div className="total-row">
                          <div>
                            <span className="label">Agreed care bill</span>
                            <div className="big-money">
                              {money(plan.total)} <span>{asset}</span>
                            </div>
                          </div>
                          <div className="right">
                            <span className="label">Instalments released</span>
                            <strong>
                              {plan.schedule.filter((x) => x.released).length}
                              <span className="muted"> / {plan.schedule.length}</span>
                            </strong>
                          </div>
                        </div>
                        <div
                          className="progress-track"
                          role="img"
                          aria-label={`${plan.schedule.filter((x) => x.released).length} of ${plan.schedule.length} instalments released`}
                        >
                          {plan.schedule.map((x, i) => (
                            <span
                              key={i}
                              className={
                                x.released ? 'released' : i === plan.current ? 'current' : ''
                              }
                            />
                          ))}
                        </div>
                        <div className="mini-stats">
                          <span>
                            <i className="dot green" />
                            {money(released)} paid to clinic
                          </span>
                          <span>
                            <i className="dot amber" />
                            {money(held > 0n ? held : 0n)}{' '}
                            {terminal ? 'unreleased / refundable' : 'held for care'}
                          </span>
                        </div>
                      </section>
                      <section className="card schedule-card">
                        <div className="section-heading">
                          <h3>The care schedule</h3>
                          <span className="muted">{plan.schedule.length} instalments</span>
                        </div>
                        <div className="schedule">
                          {plan.schedule.map((x, i) => {
                            const active = i === plan.current && !terminal;
                            return (
                              <div className={`stage ${active ? 'stage-active' : ''}`} key={i}>
                                <div className={`stage-number ${x.released ? 'done' : ''}`}>
                                  {x.released ? (
                                    <Check size={17} />
                                  ) : (
                                    String(i + 1).padStart(2, '0')
                                  )}
                                </div>
                                <div className="stage-copy">
                                  <h4>
                                    {x.label}
                                    <span>
                                      {x.released
                                        ? 'Paid to clinic'
                                        : terminal
                                          ? 'Closed'
                                          : state === 'PendingClinic'
                                            ? 'Upcoming'
                                            : active
                                              ? BigInt(x.funded) === BigInt(x.amount)
                                                ? 'Fully funded'
                                                : 'Funding now'
                                              : 'Upcoming'}
                                    </span>
                                  </h4>
                                  <p>
                                    Due {date(x.due)}
                                    {active && <> · {money(x.funded)} funded</>}
                                  </p>
                                  {active && (
                                    <div className="small-progress">
                                      <span
                                        style={{
                                          width: `${Number((BigInt(x.funded) * 100n) / BigInt(x.amount))}%`,
                                        }}
                                      />
                                    </div>
                                  )}
                                </div>
                                <div className="stage-amount">
                                  {money(x.amount)}
                                  <small>{asset}</small>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                      {plan.topup && (
                        <section className="card topup-review">
                          <span className="eyebrow">BILL CHANGE · APPROVAL NEEDED</span>
                          <h3>A top-up has been proposed</h3>
                          <p>
                            {plan.topup.label} · {money(plan.topup.amount)} {asset} · Due{' '}
                            {date(plan.topup.due)}
                          </p>
                          <p>
                            <strong>
                              New total if approved:{' '}
                              {money(BigInt(plan.total) + BigInt(plan.topup.amount))} {asset}.
                            </strong>{' '}
                            Existing instalments stay the same. No one can fund this top-up until it
                            is approved and becomes current.
                          </p>
                          {view === 'organiser' && (
                            <div className="button-row">
                              <button
                                className="btn primary"
                                disabled={busy || !isOrganiser || terminal}
                                onClick={() => void run('decide_topup', { approved: true })}
                              >
                                Approve new total
                              </button>
                              <button
                                className="btn"
                                disabled={busy || !isOrganiser || terminal}
                                onClick={() => void run('decide_topup', { approved: false })}
                              >
                                Reject top-up
                              </button>
                            </div>
                          )}
                        </section>
                      )}
                      {view === 'organiser' && (
                        <section className="card workspace">
                          <div className="section-heading">
                            <h3>Organiser actions</h3>
                            <button
                              className="text-button"
                              disabled={busy}
                              onClick={() => setCreating(true)}
                            >
                              <Plus size={15} />
                              New plan
                            </button>
                          </div>
                          <p className="next-step">
                            {terminal
                              ? 'This plan is closed. Check the payment record below for clinic payments and refunds.'
                              : state === 'PendingClinic'
                                ? 'Waiting for the clinic to accept the bill. Family contributions can begin after acceptance.'
                                : plan.paused
                                  ? plan.responded
                                    ? 'The clinic has responded. Review the response before resuming release.'
                                    : 'Release is paused. The clinic must respond before you can resume.'
                                  : !current?.organiser_ok
                                    ? 'Review this milestone, then approve when you are satisfied. Payment still needs full funding and clinic confirmation.'
                                    : !current.clinic_ok
                                      ? 'Your approval is recorded. Waiting for clinic confirmation.'
                                      : remaining > 0n
                                        ? `Both approvals are recorded. Share the family link to fund the remaining ${money(remaining)} ${asset}.`
                                        : 'This instalment is ready. Use the release button to pay the clinic.'}
                          </p>
                          {current && <ApprovalList item={current} paused={plan.paused} />}
                          <div className="button-stack">
                            <button
                              className="btn primary"
                              disabled={
                                busy ||
                                !isOrganiser ||
                                terminal ||
                                state !== 'Active' ||
                                plan.paused ||
                                current?.organiser_ok
                              }
                              onClick={() => void run('approve')}
                            >
                              Approve current instalment
                              <CheckCircle2 size={17} />
                            </button>
                            <button
                              className="btn"
                              disabled={
                                busy ||
                                !isOrganiser ||
                                terminal ||
                                state !== 'Active' ||
                                plan.paused
                              }
                              onClick={() => void run('pause')}
                            >
                              Pause release for a dispute
                              <LockKeyhole size={16} />
                            </button>
                            {plan.paused && (
                              <>
                                <p className="helper">
                                  {plan.responded
                                    ? 'The clinic has responded. You may resume. Both approvals must then be given again.'
                                    : 'Waiting for the clinic to respond. The pause moves no money. Funding may continue; refunds remain available after cancellation or expiry.'}
                                </p>
                                <button
                                  className="btn"
                                  disabled={busy || !isOrganiser || !plan.responded || terminal}
                                  onClick={() => void run('resume')}
                                >
                                  Resume after clinic response
                                </button>
                              </>
                            )}
                            <button
                              className="text-button danger"
                              disabled={busy || !isOrganiser || terminal}
                              onClick={() => setCancelConfirm(true)}
                            >
                              Cancel plan and enable refunds
                            </button>
                          </div>
                          {!isOrganiser && (
                            <p className="helper">
                              Choose the demo organiser or connect the registered organiser wallet.
                            </p>
                          )}
                        </section>
                      )}
                      {view === 'clinic' && (
                        <section className="card workspace">
                          <div className="section-heading">
                            <h3>Clinic actions</h3>
                            <span className="pill">Demo provider</span>
                          </div>
                          <p className="next-step">
                            {terminal
                              ? 'This plan is closed. Confirmed payments appear in the payment record below.'
                              : state === 'PendingClinic'
                                ? 'Check the invoice and schedule with the family, then accept or reject the bill. Acceptance fixes your receiving address.'
                                : plan.paused
                                  ? plan.responded
                                    ? 'Your response is recorded. Waiting for the organiser to resume release.'
                                    : 'The organiser paused release. Record your response after discussing the issue privately.'
                                  : !current?.clinic_ok
                                    ? 'Confirm the current milestone when it has been met. Payment also needs full funding and organiser approval.'
                                    : 'Your confirmation is recorded. Full funding and organiser approval are still required before payment.'}
                          </p>
                          <div className="clinic-address">
                            <span className="label">Registered clinic wallet</span>
                            <code>{plan.clinic}</code>
                          </div>
                          <InvoiceCheck key={id} expected={plan.invoice_hash} />
                          {state === 'PendingClinic' ? (
                            <div className="button-row">
                              <button
                                className="btn primary"
                                disabled={busy || !isClinic || expired}
                                onClick={() => void run('accept', { accepted: true })}
                              >
                                Accept bill
                                <Check size={17} />
                              </button>
                              <button
                                className="btn"
                                disabled={busy || !isClinic || expired}
                                onClick={() => void run('accept', { accepted: false })}
                              >
                                Reject bill
                              </button>
                            </div>
                          ) : (
                            <div className="button-stack">
                              <div className="clinic-totals">
                                <span>
                                  Paid
                                  <strong>
                                    {money(released)} {asset}
                                  </strong>
                                </span>
                                <span>
                                  {terminal ? 'Closed' : 'Pending'}
                                  <strong>
                                    {money(clinicPending)} {asset}
                                  </strong>
                                </span>
                              </div>
                              <button
                                className="btn primary"
                                disabled={
                                  busy ||
                                  !isClinic ||
                                  terminal ||
                                  state !== 'Active' ||
                                  plan.paused ||
                                  current?.clinic_ok
                                }
                                onClick={() => void run('confirm')}
                              >
                                Confirm current milestone
                                <CheckCircle2 size={17} />
                              </button>
                              {plan.paused && (
                                <button
                                  className="btn"
                                  disabled={busy || !isClinic || terminal || plan.responded}
                                  onClick={() => void run('respond')}
                                >
                                  Record clinic response to dispute
                                </button>
                              )}
                              {!plan.topup_used && state === 'Active' && !expired && (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    try {
                                      void run('propose_topup', {
                                        amount: units(topupAmount),
                                        due: timestamp(topupDue),
                                        label: topupLabel,
                                      });
                                    } catch (e) {
                                      setError(friendly(e));
                                    }
                                  }}
                                  className="topup-form"
                                >
                                  <h4>Propose one additional instalment</h4>
                                  <p className="helper">
                                    The organiser sees and approves the new total first. Use a
                                    future due date on or after the last instalment, before plan
                                    expiry.
                                  </p>
                                  <label>
                                    Milestone
                                    <input
                                      required
                                      maxLength={64}
                                      value={topupLabel}
                                      onChange={(e) => setTopupLabel(e.target.value)}
                                    />
                                  </label>
                                  <div className="two-fields">
                                    <label>
                                      Amount ({asset})
                                      <input
                                        required
                                        inputMode="decimal"
                                        value={topupAmount}
                                        onChange={(e) => setTopupAmount(e.target.value)}
                                      />
                                    </label>
                                    <label>
                                      Due date
                                      <input
                                        type="date"
                                        required
                                        value={topupDue}
                                        onChange={(e) => setTopupDue(e.target.value)}
                                      />
                                    </label>
                                  </div>
                                  <button className="btn" disabled={busy || !isClinic}>
                                    Propose top-up
                                    <Plus size={16} />
                                  </button>
                                </form>
                              )}
                            </div>
                          )}
                          {!isClinic && (
                            <p className="helper">
                              Choose the demo clinic or connect the registered clinic wallet.
                            </p>
                          )}
                        </section>
                      )}
                      <section className="card receipts">
                        <ServiceStatus />
                        <div className="section-heading">
                          <h3>Payment record</h3>
                          <ReceiptExport
                            plan={plan}
                            meta={meta}
                            receipts={receipts}
                            asset={asset}
                            id={id}
                          />
                        </div>
                        {receipts.length === 0 ? (
                          <div className="receipt-empty">
                            <ArrowDownLeft size={23} />
                            <p>
                              Your confirmed activity will appear here, with a verifiable testnet
                              receipt.
                            </p>
                          </div>
                        ) : (
                          receipts
                            .slice()
                            .reverse()
                            .map((r) => (
                              <a
                                href={explorer(r.hash)}
                                target="_blank"
                                rel="noreferrer"
                                className="receipt"
                                aria-haspopup={
                                  ['contribute', 'released', 'refund'].includes(r.action)
                                    ? 'dialog'
                                    : undefined
                                }
                                onClick={(event) => {
                                  if (
                                    ['contribute', 'released', 'refund'].includes(r.action) &&
                                    !event.ctrlKey &&
                                    !event.metaKey &&
                                    !event.shiftKey &&
                                    !event.altKey
                                  ) {
                                    event.preventDefault();
                                    setSelectedReceipt(r);
                                  }
                                }}
                                key={`${r.hash}-${r.action}-${r.stage ?? ''}`}
                              >
                                <div className="receipt-icon">
                                  <Check size={16} />
                                </div>
                                <div>
                                  <strong>
                                    {r.action === 'contribute'
                                      ? `${r.displayName || 'Anonymous'} contributed ${money(r.amount ?? '0')} ${asset}`
                                      : r.action === 'released' && r.stage != null
                                        ? `Paid clinic ${money(plan.schedule[r.stage]?.amount)} ${asset} · ${plan.schedule[r.stage]?.label}`
                                        : r.action === 'refund' && r.amount
                                          ? `Refunded ${money(r.amount)} ${asset}`
                                          : r.action.replaceAll('_', ' ')}
                                  </strong>
                                  <small>
                                    {new Date(r.at).toLocaleString()} · {short(r.hash)}
                                    {['contribute', 'released', 'refund'].includes(r.action) &&
                                      ' · View receipt'}
                                  </small>
                                </div>
                                <ChevronRight size={17} />
                              </a>
                            ))
                        )}
                        <p className="helper">
                          Names are optional. Wallet addresses and transfers are public on Stellar;
                          display names are never sent to the contract. This record is indexed from
                          verified contract events, including payments made outside this browser.
                          Retention gaps, if any, appear in service status.
                        </p>
                      </section>
                    </div>
                    <aside className="secondary-column">
                      <section className="card contribution-card">
                        <div className="contribute-heading">
                          <span className="label">Current instalment</span>
                        </div>
                        <h3>
                          {current
                            ? current.label
                            : state === 'Completed'
                              ? 'Care plan completed'
                              : 'This plan is closed'}
                        </h3>
                        {current && (
                          <>
                            <p className="muted">
                              Instalment {plan.current + 1} of {plan.schedule.length} · Due{' '}
                              {date(current.due)}
                            </p>
                            <div className="remaining">
                              <span className="label">Still needed for this step</span>
                              <strong>
                                {money(remaining)} <small>{asset}</small>
                              </strong>
                            </div>
                            <div className="funding-meter">
                              <span
                                style={{
                                  width: `${Number((BigInt(current.funded) * 100n) / BigInt(current.amount))}%`,
                                }}
                              />
                            </div>
                            <div className="funding-caption">
                              <span>{money(current.funded)} funded</span>
                              <span>of {money(current.amount)}</span>
                            </div>
                          </>
                        )}
                        {state === 'PendingClinic' && (
                          <div className="inline-note">
                            The clinic needs to accept the bill first. Contributions are blocked
                            until then.
                          </div>
                        )}
                        {expired && !['Completed', 'Cancelled', 'Expired'].includes(state) && (
                          <div className="inline-note warning">
                            This plan passed its expiry date. Contributions and releases are closed.
                            Contributors can claim their own unreleased funds.
                          </div>
                        )}
                        {behind && (
                          <div className="inline-note warning">
                            This instalment is behind. Its due date has passed and it still needs
                            funding. Contributions remain open until plan expiry.
                          </div>
                        )}
                        {view === 'family' && canPay && (
                          <form
                            className="pay-form"
                            onSubmit={(e) => {
                              e.preventDefault();
                              try {
                                const value = BigInt(units(payAmount));
                                if (value > remaining)
                                  throw new Error(
                                    'This is more than the remaining amount. Please lower your contribution.',
                                  );
                                setError('');
                                setPaymentConfirm(true);
                              } catch (e) {
                                setError(friendly(e));
                              }
                            }}
                          >
                            <label htmlFor="contribution">Your contribution ({asset})</label>
                            <div className="amount-input">
                              <span>{asset}</span>
                              <input
                                id="contribution"
                                inputMode="decimal"
                                placeholder="0.00"
                                required
                                value={payAmount}
                                onChange={(e) => setPayAmount(e.target.value)}
                              />
                            </div>
                            <div className="quick-amounts">
                              {['25', '50', '100'].map((v) => (
                                <button
                                  key={v}
                                  type="button"
                                  disabled={BigInt(units(v)) > remaining}
                                  className={payAmount === v ? 'selected' : ''}
                                  onClick={() => setPayAmount(v)}
                                >
                                  {v}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => setPayAmount(money(remaining).replaceAll(',', ''))}
                              >
                                Remaining
                              </button>
                            </div>
                            <label htmlFor="display-name">
                              Display name <span className="muted">(optional)</span>
                            </label>
                            <input
                              id="display-name"
                              placeholder="Anonymous is okay"
                              maxLength={40}
                              value={displayName}
                              onChange={(e) => setDisplayName(e.target.value)}
                            />
                            <p className="helper">
                              Shown only as you choose. Please don’t enter medical information.
                            </p>
                            {mode === 'wallet' && displayName && (
                              <label className="checkbox">
                                <input
                                  type="checkbox"
                                  checked={publishDisplayName}
                                  onChange={(e) => setPublishDisplayName(e.target.checked)}
                                />
                                Show this name to people with the family link. Your wallet will sign
                                a separate name permission after payment.
                              </label>
                            )}
                            <button className="btn primary wide" disabled={busy}>
                              {busy ? 'Waiting for confirmation…' : 'Review contribution'}
                              <ArrowRight size={18} />
                            </button>
                            <div className="fee-note">
                              <LockKeyhole size={13} /> Test tokens only. Network fees use test XLM.
                            </div>
                          </form>
                        )}
                        {current && state === 'Active' && !expired && (
                          <>
                            <ApprovalList item={current} paused={plan.paused} />
                            <button
                              className="btn wide"
                              disabled={
                                busy ||
                                plan.paused ||
                                remaining > 0n ||
                                !current.clinic_ok ||
                                !current.organiser_ok
                              }
                              onClick={() => void run('release')}
                            >
                              Release {money(current.amount)} to clinic
                              <ArrowRight size={16} />
                            </button>
                          </>
                        )}
                        {expired && !['Expired', 'Completed', 'Cancelled'].includes(state) && (
                          <button
                            className="btn wide"
                            disabled={busy}
                            onClick={() => void run('expire')}
                          >
                            Close expired plan & enable refunds
                          </button>
                        )}
                        {BigInt(refund) > 0n && (
                          <div className="refund-box">
                            <h4>Your refund is available</h4>
                            <p>
                              {money(refund)} {asset} belongs to this connected contributor.
                            </p>
                            <button
                              className="btn primary wide"
                              disabled={busy}
                              onClick={() => void run('refund')}
                            >
                              Claim my refund
                              <ArrowDownLeft size={17} />
                            </button>
                          </div>
                        )}
                        {terminal && BigInt(refund) === 0n && (
                          <p className="inline-note">
                            {state === 'Completed'
                              ? 'Every agreed instalment has been paid to the clinic.'
                              : 'This plan no longer accepts contributions. Select the contributor identity that paid to check and claim its refund.'}
                          </p>
                        )}
                      </section>
                      <section className="rules-card">
                        <h3>Payment rules</h3>
                        <p>
                          Only when this instalment is fully funded, the clinic confirms the
                          milestone, and the organiser approves. Then anyone can send the agreed
                          payment to the fixed clinic address.
                        </p>
                        <p>
                          If the plan is cancelled or expires, contributors can each claim their own
                          unreleased money. Money already paid to the clinic cannot be refunded
                          here.
                        </p>
                        <p className="rules-footnote">
                          No loans, interest or promise of payment. A pause stops release and moves
                          no money. Plan expires {date(plan.expiry)}.
                        </p>
                      </section>
                      <section className="card share-card">
                        <h3>Share plan</h3>
                        <input
                          className="share-link"
                          aria-label="Family link"
                          readOnly
                          value={shareUrl()}
                          onFocus={(e) => e.currentTarget.select()}
                        />
                        <div className="share-actions">
                          <button
                            className="btn"
                            aria-label="Copy family link"
                            onClick={() => void copy()}
                          >
                            <Copy size={16} />
                            Copy family link
                          </button>
                          <a
                            className="whatsapp"
                            target="_blank"
                            rel="noreferrer"
                            href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                          >
                            WhatsApp
                            <ArrowRight size={15} />
                          </a>
                        </div>
                      </section>
                      {mode === 'demo' && (
                        <details className="demo-details">
                          <summary>Demo controls & wallet error test</summary>
                          <p>
                            Demo identities are held only by the local signer. These are real
                            testnet transactions using an unbacked test asset.
                          </p>
                          <label className="checkbox">
                            <input
                              type="checkbox"
                              checked={rejectDemo}
                              onChange={(e) => setRejectDemo(e.target.checked)}
                            />
                            Reject the next demo signature
                          </label>
                          <p>
                            Use this to verify the rejection message and unchanged plan. It does not
                            simulate the actual wallet extension.
                          </p>
                        </details>
                      )}
                    </aside>
                  </div>
                  <section className="onchain-note">
                    <div>
                      <p>
                        Contract{' '}
                        <a
                          href={`https://stellar.expert/explorer/testnet/contract/${deployment?.contract}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {short(deployment?.contract || '')}
                        </a>{' '}
                        · On-chain wallet addresses are the source of truth. Display names in share
                        links are family-provided and unverified.
                      </p>
                    </div>
                  </section>
                </>
              )
            )}
            {busy && (
              <div className="pending" role="status">
                <RefreshCw className="spin" size={18} /> Waiting for testnet confirmation. Please
                keep this page open.
              </div>
            )}
          </div>
        </div>
      </main>
      <footer>
        <a className="brand" href="/">
          <Heart size={18} />
          CareSplit.
        </a>
        <span>Stellar Testnet</span>
        <span>Test tokens only</span>
      </footer>
      {selectedReceipt && plan && (
        <PaymentReceipt
          receipt={selectedReceipt}
          plan={plan}
          meta={meta}
          asset={asset}
          onClose={() => setSelectedReceipt(null)}
        />
      )}
      {paymentConfirm && current && (
        <Dialog title="review-title" onClose={() => setPaymentConfirm(false)} busy={busy}>
          <button
            className="modal-close"
            aria-label="Close payment review"
            onClick={() => setPaymentConfirm(false)}
            disabled={busy}
          >
            <X />
          </button>
          <span className="eyebrow">REVIEW BEFORE YOU CONTRIBUTE</span>
          <h2 id="review-title">Review contribution</h2>
          <dl>
            <div>
              <dt>Clinic</dt>
              <dd>{meta.clinicName}</dd>
            </div>
            <div>
              <dt>Nickname</dt>
              <dd>{meta.nickname}</dd>
            </div>
            <div>
              <dt>Bill total</dt>
              <dd>
                {money(plan!.total)} {asset}
              </dd>
            </div>
            <div>
              <dt>Current step</dt>
              <dd>
                {current.label} · {money(current.amount)} {asset}
              </dd>
            </div>
            <div>
              <dt>Funded / remaining</dt>
              <dd>
                {money(current.funded)} / {money(remaining)} {asset}
              </dd>
            </div>
            <div>
              <dt>Due</dt>
              <dd>{date(current.due)}</dd>
            </div>
            <div>
              <dt>Your contribution</dt>
              <dd>
                <strong>
                  {payAmount} {asset}
                </strong>
              </dd>
            </div>
          </dl>
          <p>
            Paid to the clinic only after full funding, clinic confirmation and organiser approval.
          </p>
          <p>
            If cancelled or expired, claim your own unreleased money. Released money is not
            refundable here.
          </p>
          <p className="helper">
            Destination: {plan!.clinic}. This is a testnet demo; {asset} has no cash value. Your
            display name will be {displayName || 'Anonymous'}. Wallet contributor names are stored
            on this device unless separately authorised for publication.
          </p>
          {error && (
            <p className="alert error" role="alert">
              {error}
            </p>
          )}
          <button
            className="btn primary wide"
            disabled={busy}
            onClick={() =>
              void run('contribute', {
                index: plan!.current,
                amount: units(payAmount),
                displayName,
              })
            }
          >
            {busy ? 'Confirming…' : 'Confirm test contribution'}
            <ArrowRight size={17} />
          </button>
        </Dialog>
      )}
      {deployment && walletOpen && walletAddress && (
        <WalletPanel
          deployment={deployment}
          address={walletAddress}
          onClose={() => setWalletOpen(false)}
          onDisconnect={() => {
            sessionStorage.removeItem('caresplit-wallet');
            setWalletAddress('');
            setMode('wallet');
          }}
        />
      )}
      {deployment && plansOpen && address && (
        <PlanDrawer deployment={deployment} address={address} onClose={() => setPlansOpen(false)} />
      )}
      {cancelConfirm && (
        <Dialog title="cancel-title" onClose={() => setCancelConfirm(false)} busy={busy}>
          <h2 id="cancel-title">Cancel this care plan?</h2>
          <p>
            This stops future contributions and releases. Each contributor can claim their own
            unreleased money. {money(released)} {asset} already paid to the clinic stays with the
            clinic.
          </p>
          {error && (
            <p className="alert error" role="alert">
              {error}
            </p>
          )}
          <div className="button-stack">
            <button className="btn danger-btn" disabled={busy} onClick={() => void run('cancel')}>
              Yes, cancel and enable refunds
            </button>
            <button className="btn" disabled={busy} onClick={() => setCancelConfirm(false)}>
              Keep the plan
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
function ApprovalList({ item, paused }: { item: Item; paused: boolean }) {
  return (
    <div className="approvals">
      {[
        [BigInt(item.funded) === BigInt(item.amount), 'Instalment fully funded'],
        [item.clinic_ok, 'Clinic milestone confirmed'],
        [item.organiser_ok, 'Organiser release approved'],
      ].map(([ok, label]) => (
        <div key={String(label)}>
          <span className={ok ? 'approval-check checked' : 'approval-check'}>
            {ok ? <Check size={12} /> : <span />}
          </span>
          {label}
        </div>
      ))}
      {paused && <p className="danger">Release paused for a dispute</p>}
    </div>
  );
}
function CreateForm({
  demo,
  deployment,
  busy,
  onSubmit,
  onClose,
}: {
  demo: boolean;
  deployment: Deployment;
  busy: boolean;
  onSubmit: (data: Payload, meta: Metadata) => Promise<void>;
  onClose: () => void;
}) {
  const [nickname, setNickname] = useState(''),
    [clinicName, setClinicName] = useState(demo ? 'Orbit Demo Clinic — not a real provider' : ''),
    [clinic, setClinic] = useState(demo ? deployment.roles.clinic : ''),
    [total, setTotal] = useState('600'),
    [invoice, setInvoice] = useState(''),
    [expiry, setExpiry] = useState(dayInput(7)),
    [error, setError] = useState('');
  const [rows, setRows] = useState([
    { amount: '150', due: dayInput(1), label: 'Deposit' },
    { amount: '150', due: dayInput(2), label: 'Procedure' },
    { amount: '150', due: dayInput(3), label: 'Follow-up' },
    { amount: '150', due: dayInput(4), label: 'Final balance' },
  ]);
  function update(i: number, key: string, value: string) {
    setRows((old) => old.map((r, j) => (j === i ? { ...r, [key]: value } : r)));
  }
  return (
    <section className="card create-form">
      <div className="section-heading">
        <div>
          <h2>Create a care plan</h2>
        </div>
        <button
          className="icon-button"
          aria-label="Close create plan"
          onClick={onClose}
          disabled={busy}
        >
          <X />
        </button>
      </div>
      <p>
        Use a nickname only. Never enter a diagnosis, medical record or identifying patient details.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError('');
          try {
            if (!StrKey.isValidEd25519PublicKey(clinic))
              throw new Error('Enter the clinic’s full Stellar account address starting with G.');
            if (![nickname, clinicName, invoice].every((x) => x.trim()))
              throw new Error('Enter a nickname, clinic name and private invoice reference.');
            const schedule = rows.map((r) => ({
              amount: units(r.amount),
              due: timestamp(r.due),
              label: r.label.trim(),
            }));
            if (
              schedule.some(
                (r, i) =>
                  !r.label ||
                  new TextEncoder().encode(r.label).length > 64 ||
                  r.due <= Date.now() / 1000 ||
                  r.due > timestamp(expiry) ||
                  (i > 0 && r.due < schedule[i - 1].due),
              )
            )
              throw new Error(
                'Use short milestone labels and future due dates in order, on or before expiry.',
              );
            const totalUnits = units(total);
            if (schedule.reduce((n, x) => n + BigInt(x.amount), 0n) !== BigInt(totalUnits))
              throw new Error('Instalments must add up exactly to the total.');
            await onSubmit(
              {
                clinic,
                total: totalUnits,
                schedule,
                invoiceReference: invoice,
                expiry: timestamp(expiry),
              },
              { nickname, clinicName },
            );
          } catch (e) {
            setError(friendly(e));
          }
        }}
      >
        <div className="two-fields">
          <label>
            Patient nickname
            <input
              required
              maxLength={40}
              value={nickname}
              placeholder="e.g. Mama T"
              onChange={(e) => setNickname(e.target.value)}
            />
          </label>
          <label>
            Clinic name
            <input
              required
              maxLength={100}
              value={clinicName}
              onChange={(e) => setClinicName(e.target.value)}
            />
          </label>
        </div>
        <label>
          Clinic Stellar address
          <input
            required
            readOnly={demo}
            value={clinic}
            onChange={(e) => setClinic(e.target.value)}
            spellCheck={false}
          />
        </label>
        {demo && (
          <p className="helper">
            Demo plans use the configured demo clinic wallet so the clinic workspace can accept the
            bill.
          </p>
        )}
        <div className="two-fields">
          <label>
            Total ({deployment.asset})
            <input
              required
              inputMode="decimal"
              value={total}
              onChange={(e) => setTotal(e.target.value)}
            />
          </label>
          <label>
            Plan expiry
            <input
              required
              type="date"
              min={dayInput(1)}
              max={dayInput(179)}
              value={expiry}
              onChange={(e) => setExpiry(e.target.value)}
            />
          </label>
        </div>
        <label>
          Private invoice reference
          <input
            required
            maxLength={300}
            value={invoice}
            onChange={(e) => setInvoice(e.target.value)}
            placeholder="A non-medical invoice reference agreed with the clinic"
          />
        </label>
        <p className="helper">
          Only its SHA-256 hash goes on-chain. The reference is not stored by the app. Nickname and
          clinic name travel in the share link. Milestone labels are public. Use generic labels
          only. Dates close at 23:59 UTC.
        </p>
        <div className="section-heading">
          <h3>Instalments</h3>
          <button
            type="button"
            className="text-button"
            disabled={rows.length >= 24}
            onClick={() =>
              setRows([
                ...rows,
                { amount: '150', due: dayInput(rows.length + 1), label: 'Recurring session' },
              ])
            }
          >
            <Plus size={16} />
            Add step
          </button>
        </div>
        {rows.map((r, i) => (
          <div className="create-row" key={i}>
            <span>{i + 1}</span>
            <label>
              Milestone
              <input
                required
                maxLength={64}
                list="milestones"
                value={r.label}
                onChange={(e) => update(i, 'label', e.target.value)}
              />
            </label>
            <label>
              Amount
              <input
                required
                inputMode="decimal"
                value={r.amount}
                onChange={(e) => update(i, 'amount', e.target.value)}
              />
            </label>
            <label>
              Due
              <input
                type="date"
                required
                value={r.due}
                onChange={(e) => update(i, 'due', e.target.value)}
              />
            </label>
            <button
              className="icon-button"
              type="button"
              aria-label={`Remove instalment ${i + 1}`}
              disabled={rows.length === 1}
              onClick={() => setRows(rows.filter((_, j) => j !== i))}
            >
              <X size={16} />
            </button>
          </div>
        ))}
        <datalist id="milestones">
          {['Deposit', 'Procedure', 'Follow-up', 'Final balance', 'Recurring session'].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </datalist>
        {error && (
          <div className="alert error" role="alert">
            {error}
          </div>
        )}
        <button className="btn primary" disabled={busy}>
          {busy ? 'Creating on testnet…' : 'Create & request clinic acceptance'}
          <ArrowRight size={17} />
        </button>
      </form>
    </section>
  );
}
