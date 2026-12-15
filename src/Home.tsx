import { useEffect, useState } from 'react';
import { ArrowRight, Plus, Heart, Link2, ShieldCheck, Wallet } from 'lucide-react';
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
        <div className="home-heading">
          <div>
            <h1>Care plans</h1>
            <p>Organise a clinic bill or help fund the next instalment.</p>
          </div>
          <a className="btn primary" href="/?new=1">
            <Plus size={17} />
            Create a care plan
          </a>
        </div>
        {error && (
          <div className="alert error" role="alert">
            {error}
          </div>
        )}
        <section className="home-open">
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
          <section className="home-preview">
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
      </main>
      <footer>
        <a className="brand" href="/">
          <Heart size={18} />
          CareSplit.
        </a>
        <span>Built for families. Verifiable on Stellar.</span>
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
