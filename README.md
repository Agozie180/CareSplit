# CareSplit

![CareSplit home](docs/screenshots/desktop-home.png)

Families fund a clinic-confirmed bill together, one agreed instalment at a time. Soroban escrow pays the fixed clinic address only after full funding, clinic confirmation and organiser approval.

Built for [Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail). Stellar Testnet only. CAREUSD is an unbacked test asset with no cash value. The demo clinic is not a real provider.

**Public repository:** [github.com/Agozie180/CareSplit](https://github.com/Agozie180/CareSplit) · MIT license.

**Quick links:** [How to run](#judge-quickstart) · [Live Testnet evidence](#live-testnet-evidence) · [Money rules](#money-rules-and-state-machine) · [Developer verification](docs/DEVELOPER-VERIFICATION.md) · [Judge walkthrough](docs/DEMO.md)

For independent source, artifact and Testnet checks, follow [Developer verification](docs/DEVELOPER-VERIFICATION.md). `npm run verify:local` checks source/build and the bundled artifact; `npm run verify:deployment` inspects the deployed WASM and seed plan without a signer.

## Why CareSplit

Family medical fundraising usually sends pooled money to one organiser's account. Contributors have to trust that person to pay the clinic, and clinics have no on-chain proof that a promised instalment is funded. CareSplit closes that gap with a small, non-custodial Soroban escrow:

- **Clinic-first consent.** A plan starts `PendingClinic`; nobody can contribute until the clinic wallet accepts the bill.
- **One milestone at a time.** Only the current instalment can be funded. Release requires full funding, clinic confirmation **and** organiser approval, and pays only the immutable clinic address.
- **No organiser withdrawal path.** There is no admin key, no lending, no interest, no yield and no hidden fee. Anyone can execute an already-authorised release so a stalled organiser cannot block a completed milestone.
- **Contributors keep their exit.** After cancellation or expiry each contributor signs to reclaim exactly their own unreleased money, once, with released funds excluded.
- **Bounded edge cases.** One clinic-proposed top-up requires organiser approval of the new total; a dispute pause clears approvals and requires a clinic response before the organiser can resume.

## What is real and what is mocked

| Part | Status |
| --- | --- |
| Soroban escrow contract | Real Rust source, 32 native tests, deployed on Stellar Testnet; bundled WASM matches deployed bytes |
| Frontend and local API | Real React app, Node server, SQLite receipt indexer; runs locally from this repo |
| Stellar transactions | Real Testnet transactions submitted through generated local demo identities or a connected wallet |
| CAREUSD | Unbacked Testnet asset with no cash value, not USDC, dollars or naira |
| Clinic | Synthetic demo provider; no real clinic partnership or pilot is claimed |
| Wallet integration | Freighter/Varial API; automated test uses a test-only messaging bridge with real signatures, not the installed extension UI |
| Hosting | Local judge demo only; there is no public hosted app URL |
| Independent audit | Not performed; see [Verification](docs/VERIFICATION.md) for boundaries |

## Nigeria context

Families often assemble care money from savings, borrowing and relatives under time pressure. Deposits and growing bills leave families and clinics uncertain whether the next stage is funded. CareSplit coordinates contributions and approvals; it cannot verify treatment delivery or guarantee care.

World Bank / WHO reports **71.90% of Nigeria's current health expenditure was paid out of pocket in 2023**, the latest nonempty observation returned on December 15, 2026. [Indicator](https://data.worldbank.org/indicator/SH.XPD.OOPC.CH.ZS?locations=NG), [API](https://api.worldbank.org/v2/country/NGA/indicator/SH.XPD.OOPC.CH.ZS?format=json&per_page=5&mrnev=1). This is health expenditure context, not an FX rate. No naira estimate appears in the app.

## Judge quickstart

Node **26.15.0 LTS** is recommended. The application requires Node 24.15+ for its SQLite service. No existing wallet or private key is needed for the guided local demo.

```sh
npm ci
npm run judge
```

Open **http://127.0.0.1:5173** and select **Start judge walkthrough**. Setup generates local testnet identities, funds them with Friendbot, creates trustlines and CAREUSD balances, uploads the bundled verified WASM, deploys a contract and creates a 600 CAREUSD plan in four 150 instalments. A fresh clone creates its own deployment. Setup depends on public Testnet RPC, Horizon and Friendbot.

After setup, `npm start` starts the production frontend, HTTP API and receipt indexer. To rebuild frontend changes, run `npm run build` before starting. `npm run dev` runs Vite with the same API during development.

On this Windows checkout, `./scripts/run.ps1 start` automatically selects the project-local Node 26.15.0 runtime. `./scripts/run.ps1 judge` runs the complete setup with that runtime. `.node-version` selects it for Node version managers on other machines.

The bundled [WASM](artifacts/caresplit.wasm) has SHA-256 `ff7ed2684167cb0ae75a347c2273e956edc85747d1d71f3afe169e033b837008`. The seed script checks this checksum. Build instructions from Rust source appear below. Rerunning seed reuses matching local identities and contract, tops up demo balances, and creates a fresh pending plan. `npm run seed -- --redeploy` requests a fresh contract.

| Mobile plan | Mobile payment receipt |
| --- | --- |
| ![Mobile plan](docs/screenshots/mobile-pending.png) | ![Mobile payment receipt](docs/screenshots/mobile-payment-receipt.png) |

Public configuration is in [deployment.json](public/deployment.json). Generated keys stay in ignored `.secrets/`; durable local history and request status stay in ignored `.data/`. Keep both out of source control. Never host the local signer publicly. The demo action API accepts only loopback clients.

## Live Testnet evidence

- [Deployed CareSplit contract](https://stellar.expert/explorer/testnet/contract/CBENEDNWXKX6ROMC4L64OXBUR7CWUYVY7DDIAKDV6BMHD46CEV2NATDM)
- [Deployment transaction](https://stellar.expert/explorer/testnet/tx/69fcd56a06c15128dfbe0813c18e22cbe6bab5ad9e9e31faebba0e9e6e1cade1)
- [Seed plan 0 creation](https://stellar.expert/explorer/testnet/tx/cb604066de3ec9b8d3f3970ca65aa38620fa35a41e494172bb0e63231998f0f5)
- [Direct chain verification](public/verification.json), [wallet integration evidence](public/wallet-verification.json), [verification report](docs/VERIFICATION.md).

The configured asset contract is `CAHGYHQX77SSKDE7MY6QMZO7K3WGN5YQHGFQ4ETFBXT6EKHJCIPLYHDY`. It is CAREUSD, not USDC or dollars. Explorer indexing can lag; hashes and Stellar RPC are authoritative. Testnet resets, expired plans and archived storage can require reseeding or restoration. Source: [github.com/Agozie180/CareSplit](https://github.com/Agozie180/CareSplit). There is no publicly hosted app URL; the local judge demo is runnable from this repository.

## Money rules and state machine

```mermaid
stateDiagram-v2
    [*] --> PendingClinic
    PendingClinic --> Active: clinic accepts
    PendingClinic --> Cancelled: clinic rejects or organiser cancels
    PendingClinic --> Expired: expiry
    Active --> Active: fund / approve / release next instalment
    Active --> Completed: last instalment released
    Active --> Cancelled: organiser cancels
    Active --> Expired: expiry
```

Instalments derive their state as Upcoming, Funding, Funded, Released or Refundable. Behind schedule means the current instalment is underfunded after its due date. Funding stays open until plan expiry.

- Amounts use checked integer base units; initial instalments must sum exactly to the total. UI conversion supports seven decimal places and rejects zero and overpayment.
- Clinic acceptance precedes all contributions. Only the current instalment can receive funds.
- Release requires exact full funding plus both approvals. Anyone may execute an authorised release, always to the immutable clinic address. Transactions include an instalment index, so stale approvals and releases cannot affect the next step.
- Cancellation and expiry stop releases and funding. Each contributor signs to claim only their own unreleased contributions, exactly once. Released money is excluded. Refunds after expiry can mark the plan Expired atomically.
- One clinic-proposed top-up may be appended after organiser approval of its new total. Original amounts never change. Rejection consumes the one proposal. A plan completed before approval discards its pending proposal.
- Dispute pause moves no money and clears both approvals. Clinic response and organiser resume are required before new approvals and release. Funding may continue during a pause.
- No lending, BNPL, interest, yield, insurance, admin withdrawal, hidden fee or payment guarantee. Actors and token configuration are immutable. Initial schedule limit: 24 steps; maximum initial term: 180 days.

## Architecture and stack

React 19.3.1 / Vite 8.4.4 / TypeScript 6.0.3 provide mobile organiser, contributor and clinic workspaces. Stellar JS SDK 17.5.0 submits actual transactions; Freighter API 6.0.1 connects Varial/Freighter wallets. Soroban SDK 30.0.0 implements escrow. CLI 30.0.1 builds its Protocol 30 WASM. [Dependency review](docs/DEPENDENCIES.md) records current registry versions and compatibility exceptions.

The browser reads plan state directly from Stellar RPC. Node's production HTTP server serves the built app and API. An RPC event indexer persists receipts and its checkpoint in SQLite WAL. Only separately authorised display names are stored alongside receipt hashes; nickname and clinic display name stay in the family link. Browser refresh polls plan state every 15 seconds. API health exposes indexing gaps. Indexed history can be incomplete after RPC retention expires.

Clinic and organiser screens put the current action before the schedule, with guidance for acceptance, approvals and disputes. Payment record opens contribution, clinic payment and refund receipts. Copy receipt includes the amount, fixed clinic address and Testnet transaction link; clinic display names remain unverified. CSV export retains the complete available indexed history.

The local demo signer uses generated identities and an allowlisted action set. Its durable request IDs prevent replay from submitting the same action twice. Signed transaction hashes are persisted before submission; pending status can be recovered after refresh. The wallet path signs in the wallet, and sends transactions directly to Stellar.

Home opens useful plan actions and the seeded plan's real state. Wallet onboarding covers Friendbot XLM, the exact asset trustline and the local test-token faucet. Contribution review shows the destination, amount, funding, rules and due date. Receipts have real explorer links and CSV export. Share uses the clipboard and a WhatsApp-ready URL; it sends no automatic messages.

## Development and checks

```sh
npm ci
npm run typecheck
npm run lint
npm run build
npx playwright install chromium
npm run test:app
npm run verify:chain
```

Run the chain verifier and browser tests sequentially; both spend test tokens through the same demo accounts. Browser tests use fresh plans and leave the seeded plan available. Counts and actual results belong in [VERIFICATION.md](docs/VERIFICATION.md).

For contract source development, install Rust stable, a native C/linker toolchain and Stellar CLI 30.0.1+ following [official setup](https://developers.stellar.org/docs/build/smart-contracts/getting-started/setup):

```sh
rustup target add wasm32v1-none
cargo fmt --all -- --check
cargo test --workspace
stellar contract build
```

To seed a locally built artifact, set `CARESPLIT_WASM=target/wasm32v1-none/release/caresplit.wasm` in the process environment before seeding. On this Windows machine, the CLI is `tools/stellar.exe`, and GNU Rust linking needs `C:\\msys64\\mingw64\\bin` prepended to PATH.

See [.env.example](.env.example) for server configuration and [judge walkthrough](docs/DEMO.md). Docker configuration runs the wallet service with demo signing disabled and a persistent SQLite volume; Docker execution is not verified on this machine because its daemon is unavailable.

## Privacy, security and limitations

Use a patient nickname only and generic milestones. Invoice reference becomes a SHA-256 hash; it is not a medical document store. The clinic can hash its private reference locally to compare it with the plan. A predictable sensitive reference can still be guessed; use a random private reference. Demo references reach the local signer only to be hashed and are not stored in receipts.

The chain exposes addresses, amounts, dates, generic milestone labels and relationships. Contributor names never go on-chain. Optional published names require a separate wallet message signature tied to the specific contribution. Family links disclose nickname and clinic display name, which are unverified; the on-chain clinic wallet is the payment authority.

An issuer can freeze or claw back a configurable asset. No independent contract audit, property fuzzing, malicious token review, storage restoration exercise, real clinic pilot or installed-extension walkthrough is claimed. The automated wallet test uses a test-only messaging bridge with real signatures; it does not test the extension UI. Exact expiry is tested in the Soroban environment; real time Testnet expiry is not yet exercised.

Local request recovery is conservative: unresolved transactions remain pending until RPC confirms an outcome. Check a receipt before trying again. Plan discovery checks the latest 200 indexed plans; older plans can be opened by number. Testnet history retention limits recovery after a long outage.

USDC denomination and clinic payout to naira are future work. No real provider partnership or production stablecoin/bank payout is claimed. Passkeys, sponsored fees, CCTP and reminders were left outside the verified core.

## Next three improvements

1. Independent accounting audit, conservation/property tests, adversarial asset tests and storage restoration.
2. An installed-wallet usability run plus network interruption/recovery and longer-lived event history.
3. A verified Nigerian clinic pilot with a lawful stablecoin-to-naira payout partner and explicit privacy responsibilities.

[Hackathon research](docs/HACKATHON.md). Source is public at [github.com/Agozie180/CareSplit](https://github.com/Agozie180/CareSplit). A public hosted demo URL and demo video are not included; the local judge setup is the runnable delivery. MIT license; dependencies retain their licenses.
