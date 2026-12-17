import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Heart,
  Link2,
  ShieldCheck,
  Wallet,
  Users,
  LockKeyhole,
  Check,
} from 'lucide-react';
import { api, connect, friendly, short, getPlan, money } from './lib';
import type { Deployment, Plan } from './lib';
import { PlanDrawer, WalletPanel } from './Product';
export default function Home() {
  const [d, setD] = useState<(Deployment & { demoEnabled: boolean }) | null>(null),
    [address, setAddress] = useState(() => sessionStorage.getItem('caresplit-wallet') || ''),
    [walletOpen, setWalletOpen] = useState(false),
    [plansOpen, setPlansOpen] = useState(false),
    [preview, setPreview] = useState<Plan | null>(null),
    [previewError, setPreviewError] = useState(''),
    [error, setError] = useState(''),
    [plan, setPlan] = useState('');
  useEffect(() => {
    api<Deployment & { demoEnabled: boolean }>('config')
      .then((config) => {
        setD(config);
        return getPlan(config, config.planId)
          .then(setPreview)
          .catch((e) => setPreviewError(friendly(e)));
      })
      .catch((e) => setError(friendly(e)));
  }, []);
  async function wallet() {
    try {
      const a = await connect();
      sessionStorage.setItem('caresplit-wallet', a);
      setAddress(a);
      setWalletOpen(true);
    } catch (e) {
      setError(friendly(e));
    }
  }
  return (
    <>
      <div className="test-banner">
        <span className="status-dot" />
        STELLAR TESTNET / Unbacked test tokens · No real money
      </div>
      <header className="header">
        <a href="/" className="brand">
          <span className="brand-mark">
            <Heart size={23} />
          </span>
          CareSplit.
        </a>
        <div className="header-right">
          <button
            className="text-button"
            onClick={() => (address ? setPlansOpen(true) : void wallet())}
          >
            My plans
          </button>
          <button
            className="btn wallet-btn"
            onClick={() => (address ? setWalletOpen(true) : void wallet())}
          >
            <Wallet size={16} />
            {address ? short(address) : 'Connect wallet'}
          </button>
        </div>
      </header>
      <main className="home">
        <section className="care-hero">
          <div className="hero-copy">
            <div className="hero-eyebrow">
              <span /> Family-funded care · Stellar
            </div>
            <h1>
              Fund care.
              <br />
              <em>One step at a time.</em>
            </h1>
            <p>
              A clinic-confirmed bill. A shared family link. Pay each instalment together, with
              everyone clear on when money reaches the clinic.
            </p>
            <div className="hero-actions">
              <a className="btn primary" href="/?new=1">
                Create a care plan
                <ArrowRight size={17} />
              </a>
              <a className="text-button" href="#care-demo">
                Explore the demo
                <ArrowRight size={15} />
              </a>
            </div>
            <div className="hero-network">
              <span className="status-dot" />
              <Wallet size={13} /> Stellar Testnet <span>Test tokens only</span>
            </div>
          </div>
          <div className="care-visual" aria-label="Live demo bill and current instalment">
            <div className="care-orbit" />
            <div className="bill-visual">
              <span className="mono-label">DEMO CARE BILL</span>
              <strong>{d?.demo.nickname || 'Demo family'}’s care plan</strong>
              <p>{d?.demo.clinicName || 'Demo clinic · not a real provider'}</p>
              {preview ? (
                preview.schedule.slice(0, 4).map((step, i) => (
                  <div key={i}>
                    <span>{step.label}</span>
                    <b>{money(step.amount)}</b>
                  </div>
                ))
              ) : (
                <p>{previewError || 'Reading the live testnet schedule…'}</p>
              )}
              <small>{d?.asset || 'CAREUSD'} · no cash value</small>
            </div>
            <div className="step-visual">
              <span className="step-seal">
                <ShieldCheck size={24} />
              </span>
              <span className="mono-label">CURRENT INSTALMENT</span>
              <strong>
                {preview?.schedule[preview.current]?.label ||
                  (preview ? 'Plan complete' : 'Loading…')}
              </strong>
              <p>
                {preview
                  ? preview.schedule[preview.current]
                    ? `${money(preview.schedule[preview.current].funded)} funded`
                    : 'Every instalment released'
                  : 'Live state from Stellar Testnet'}
              </p>
              <span className="visual-rule">Full funding + both approvals</span>
            </div>
          </div>
        </section>
        <section className="care-signals" aria-label="How CareSplit works">
          <article>
            <Users size={20} />
            <div>
              <strong>Fund together</strong>
              <p>Relatives contribute to the current instalment through one family link.</p>
            </div>
          </article>
          <article>
            <Check size={20} />
            <div>
              <strong>Release by agreement</strong>
              <p>Full funding, clinic confirmation and organiser approval are all required.</p>
            </div>
          </article>
          <article>
            <LockKeyhole size={20} />
            <div>
              <strong>Reclaim unreleased funds</strong>
              <p>Each contributor claims their own refund if the plan is cancelled or expires.</p>
            </div>
          </article>
        </section>
        {error && (
          <div className="alert error" role="alert">
            {error}
          </div>
        )}
        <section className="home-open" id="find-plan">
          <div>
            <Link2 size={22} />
            <div>
              <h2>Find a family plan</h2>
              <p>Enter the plan number from your family link.</p>
            </div>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              location.href = `/?plan=${encodeURIComponent(plan)}`;
            }}
          >
            <input
              aria-label="Plan number"
              required
              pattern="[0-9]+"
              inputMode="numeric"
              placeholder="Plan number"
              value={plan}
              onChange={(e) => setPlan(e.target.value)}
            />
            <button className="btn">
              Open plan
              <ArrowRight size={16} />
            </button>
          </form>
        </section>
        {d && (
          <section className="home-preview" id="care-demo">
            <div className="section-heading">
              <span className="eyebrow">DEMO PLAN / {d.planId.padStart(3, '0')}</span>
              <a className="text-button" href={`/?plan=${d.planId}`}>
                View plan <ArrowRight size={16} />
              </a>
            </div>
            <h2>{d.demo.nickname}’s care fund</h2>
            <p>{d.demo.clinicName}</p>
            {preview ? (
              <>
                <div className="preview-total">
                  <strong>
                    {money(preview.total)} {d.asset}
                  </strong>
                  <span>
                    {preview.current} of {preview.schedule.length} paid to clinic
                  </span>
                </div>
                <ol className="preview-steps">
                  {preview.schedule.map((step, i) => (
                    <li
                      key={i}
                      className={step.released ? 'paid' : i === preview.current ? 'next' : ''}
                    >
                      <span>{step.label}</span>
                      <strong>{money(step.amount)}</strong>
                      <small>{step.released ? 'Released' : `${money(step.funded)} funded`}</small>
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <p>{previewError || 'Loading the schedule from Stellar Testnet…'}</p>
            )}
            {d.demoEnabled && (
              <a className="btn primary" href="/?demo=1">
                Start judge walkthrough <ArrowRight size={17} />
              </a>
            )}
          </section>
        )}
        <section className="home-rules">
          <ShieldCheck size={25} />
          <div>
            <h2>When the clinic gets paid</h2>
            <p>
              Each instalment needs full funding, clinic confirmation and organiser approval.
              Payment goes only to the agreed clinic address. If a plan is cancelled or expires,
              each contributor can reclaim their own unreleased funds.
            </p>
            <p>
              Test tokens have no cash value. CareSplit offers no loan, insurance or payment
              guarantee.
            </p>
          </div>
        </section>
        <details className="developer-checks">
          <summary>Developer verification</summary>
          <p>
            Inspect the deployed contract and reproduce the checks from the public source
            repository.
          </p>
          <code>
            npm ci
            <br />
            npm run verify:local
            <br />
            npm run verify:deployment
          </code>
          <div>
            <a
              href="https://github.com/Agozie180/CareSplit/blob/main/docs/DEVELOPER-VERIFICATION.md"
              target="_blank"
              rel="noreferrer"
            >
              Verification guide
              <ArrowRight size={14} />
            </a>
            {d && (
              <a
                href={`https://stellar.expert/explorer/testnet/contract/${d.contract}`}
                target="_blank"
                rel="noreferrer"
              >
                Testnet contract
                <ArrowRight size={14} />
              </a>
            )}
            <a href="/deployment-verification.json" target="_blank" rel="noreferrer">
              Recorded deployment checks
              <ArrowRight size={14} />
            </a>
          </div>
          <p>
            Live verification reads RPC and compares deployed WASM bytes. Recorded evidence is
            dated; rerun the commands to check current state.
          </p>
        </details>
      </main>
      <footer>
        <a className="brand" href="/">
          <Heart size={18} />
          CareSplit.
        </a>
        <span>Stellar Testnet</span>
        <a
          href="https://github.com/Agozie180/CareSplit"
          target="_blank"
          rel="noreferrer"
        >
          GitHub source
        </a>
        <a
          href="https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail"
          target="_blank"
          rel="noreferrer"
        >
          Full Orbit 2026
        </a>
      </footer>
      {d && walletOpen && address && (
        <WalletPanel
          deployment={d}
          address={address}
          onClose={() => setWalletOpen(false)}
          onDisconnect={() => {
            sessionStorage.removeItem('caresplit-wallet');
            setAddress('');
          }}
        />
      )}
      {d && plansOpen && address && (
        <PlanDrawer deployment={d} address={address} onClose={() => setPlansOpen(false)} />
      )}
    </>
  );
}
