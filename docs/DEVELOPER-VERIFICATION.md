# Verify CareSplit independently

This guide separates local source checks, read-only deployment inspection and fresh Testnet transactions. A collaborator with access to the private repository can reproduce every command. No supplied wallet, private key or trust in screenshots is required for the local demo.

## 1. Clean checkout and local checks

Use Node 26.15.0 (minimum 24.15), npm and Git. Record the commit you review:

```sh
git clone https://github.com/Agozie180/CareSplit.git
cd CareSplit
git rev-parse HEAD
npm ci
npm run verify:local
```

`verify:local` runs TypeScript, ESLint, the production build and offline artifact checks. All must exit zero. Offline inspection compares the bundled WASM SHA-256 with the deployment manifest; it does not establish that source compiles to those bytes or that the contract is live. A missing network connection is never reported as a successful live check.

On the existing Windows checkout, `./scripts/run.ps1 verify:local` selects its project-local runtime. That runtime is ignored by Git; new developers install Node themselves.

## 2. Inspect the deployed contract without signing

```sh
npm run verify:deployment
```

This command does not read `.secrets`, sign, submit transactions or alter contract state. It checks the official Testnet network passphrase, downloads deployed contract WASM and compares its SHA-256 with the bundled bytes, checks the configured token, then simulates a read of the seed plan. It checks immutable actors, invoice hash, exact schedule sum, four 150 instalments and the 600 total. It prints actual current state and expiry; it does not assume the seed remains pending forever.

Results are saved locally in `.data/review/deployment-live.json`, with an observation time and individual successful checks. An RPC outage, archived contract, reset or mismatch fails the command. Historical transaction hashes can fall outside RPC retention; use fresh verification below when that happens.

The published `public/deployment.json` identifies the deployed artifact built with Rust 1.98.1. Rust 1.100.1 produces a different compiler output for the same source. Matching deployed and bundled bytes establishes artifact identity; source review and rebuilding are separate checks.

## 3. Check contract source

Install Rust stable and the Protocol 30-compatible Stellar CLI. Commands from repository root:

```sh
cargo fmt --all -- --check
cargo test --workspace --locked
stellar contract build
```

The recorded native suite has 32 tests. Review `contracts/caresplit/src/` and its tests directly: authorisation, integer accounting, current-index protection, release gates, cancellation/expiry, refunds, top-up and dispute behavior. A test pass is not an independent security audit. Building alone does not deploy the replacement artifact.

## 4. Run your own complete Testnet flow

From the clean checkout:

```sh
npx playwright install chromium
npm run seed
npm run build
npm run test:app
npm run verify:chain
```

Run the browser suite and chain verifier sequentially because they spend through the same demo accounts. Seed generates new local identities, funds them through Friendbot and deploys the checksum-verified artifact. Never copy another developer's `.secrets`. Fresh deployment addresses differ from the published demonstration.

The browser suite starts the local server automatically when necessary. Its 11 scenarios exercise creation, clinic acceptance, two-contributor funding, release, cancellation, refunds, top-up/dispute, copy, receipts, narrow layout, accessibility, restart persistence and wallet error/recovery behavior. The direct verifier checks 10 actual balance/state assertions across 21 confirmed transactions.

Reports:

- `public/browser-verification.json`: public hashes and indexed contract events from the fresh run.
- `public/wallet-verification.json`: signed wallet-route evidence and test scope.
- `public/verification.json`: direct balance/state assertions and transaction hashes.
- `playwright-report/index.html`: browser results; failure traces remain in `test-results/`.

Open the actual hashes in Stellar Expert Testnet and inspect the contract events. The wallet automation uses a test-only Freighter messaging bridge with real signatures; it does not test the installed extension interface. `npm start` serves the app at http://127.0.0.1:5173 for manual review. Follow [the demo script](DEMO.md).

## Review boundaries

CAREUSD is an unbacked test token. The clinic is synthetic. No real USDC, naira payout, medical records, lending or guarantee is implemented. No mainnet transaction is required. Keep `.secrets/`, `.data/` and local signer endpoints private. [Verification report](VERIFICATION.md) records observed results and untested areas. The repository remains private; reviewers need repository access.
