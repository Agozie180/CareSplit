# Verification report

Verified on December 15, 2026. All network writes use Stellar Testnet. No mainnet transaction was submitted.

## Deployment

- [CareSplit contract](https://stellar.expert/explorer/testnet/contract/CBENEDNWXKX6ROMC4L64OXBUR7CWUYVY7DDIAKDV6BMHD46CEV2NATDM)
- [Deployment transaction](https://stellar.expert/explorer/testnet/tx/69fcd56a06c15128dfbe0813c18e22cbe6bab5ad9e9e31faebba0e9e6e1cade1): queried from RPC, status SUCCESS and returned contract ID matches.
- [Seed plan 0](https://stellar.expert/explorer/testnet/tx/cb604066de3ec9b8d3f3970ca65aa38620fa35a41e494172bb0e63231998f0f5): pending clinic, 600 CAREUSD in four 150 stages. Browser tests use separate plans.
- Asset contract: `CAHGYHQX77SSKDE7MY6QMZO7K3WGN5YQHGFQ4ETFBXT6EKHJCIPLYHDY`.
- CAREUSD is an unbacked test asset, not USDC, dollars or naira. Clinic is a synthetic demo provider.

The bundled/deployed WASM hash is `ff7ed2684167cb0ae75a347c2273e956edc85747d1d71f3afe169e033b837008`, built with Rust 1.98.1. Rebuilding identical source using upgraded Rust 1.100.1 passes and produces `f9009b502200b78dae1c712891502d077f73b747e159dbb0a1ceb3478230c5cd`. This compiler-generated replacement has not been deployed; the published manifest identifies the original artifact.

A separate isolated fresh-identity quickstart run uploaded and deployed the bundled artifact using the JS SDK, without Rust or CLI at runtime:
[contract](https://stellar.expert/explorer/testnet/contract/CD54LLMXAAGEKPO7U5YUEN7TOMAE6JQ5VBSX2DUNU7VJ4QBK5NBG3O63),
[deployment](https://stellar.expert/explorer/testnet/tx/894d12bcb16261a791712d1d648980b1d2d1fb5d2a1f673c5da8f0c2375d9081),
[seed creation](https://stellar.expert/explorer/testnet/tx/06512067f8ee2b5035ebe46ed343ece7f7870db8330eaa189fb3f4aacc3d8dbc).
It did not replace the main deployment.

## Checks

| Check | Actual result |
| --- | --- |
| Contract native tests | 32 passed, 0 failed on Rust 1.100.1 GNU |
| Rust formatting | Passed |
| Protocol 30 WASM build | Passed with CLI 30.0.1; 20 exports; 15,876 bytes on upgraded compiler |
| Strict TypeScript | Passed |
| ESLint | Passed after excluding generated reports |
| Production build | Passed on Node 26.15.0 / npm 12.2.3 |
| npm audit | 0 known vulnerabilities |
| Clean lockfile install | `npm ci` in an isolated directory passed, 209 packages installed, 0 known vulnerabilities |
| Direct Testnet verifier | 10 balance/state assertions across 21 confirmed transactions |
| Browser suite | 11 passed, 0 failed in one combined run (5.7 minutes), Node 26.15.0, after the compact UI revision |
| Narrow mobile accessibility | Passed at 360 px: no horizontal overflow and no axe WCAG A/AA violations in home, shared plan and create form |
| Keyboard dialogs | Focus and Escape dismissal passed |
| Invoice check | Matching and nonmatching references verified locally |
| Compact layout | Family, organiser, clinic and create screens fit 390 x 844 and 1440 x 1000 viewports without horizontal overflow; current instalment starts in the first viewport; demo guide starts collapsed |
| Copy family link | Actual clipboard contents verified |
| Wallet integration | Passed in the combined 11-test run using real Testnet signatures through a test-only bridge |
| Service restart | Receipt history/checkpoint survives restart; signing disabled mode rejects demo actions |

Contract coverage includes sum/schedule validation, preacceptance block, wrong actor and required authorisation, partial accumulation, zero/overpayment rejection, current-only funding, all release gates, exact payout and stage advance, stale transaction index guards, double release prevention, cancellation, one-time exact own refunds, unauthorised refund rejection, released funds excluded, expiry, top-up approval/rejection/order, dispute response/resume, events, transfer rollback, overflow, completion and cross-plan isolation.

## End-to-end flows

The browser flows execute actual Testnet transactions: create, accept, two contributors funding 60 + 90, clinic confirmation, organiser approval, release 150, stage advancement, next-stage contribution, cancel with confirmation and claim unreleased refund.

The top-up flow proposes 50, displays a 650 total for approval, appends the stage, pauses release, records clinic response, resumes and cancels. Behind schedule is verified by advancing only the browser clock; no chain timestamp is falsified.

The wallet route uses a test-only Freighter messaging bridge with real testnet signatures. It covers wrong network, a new Friendbot account, classic trustline signing, test-token faucet, rejected signature, contribution despite a corrupt optional receipt cache, separate display-name message signature, reload recovery, a fresh browser's indexed receipt, CSV export, refund and plan discovery. **The installed wallet extension UI has not been tested.**

[Direct chain evidence](../public/verification.json), [wallet evidence](../public/wallet-verification.json), and [browser evidence](../public/browser-verification.json) contain real public hashes. The final combined browser run used plans 17 and 18 for the main/demo flows and plan 20 for wallet integration. Browser evidence records 18 confirmed transactions and their contract events. Generated accounts are ephemeral test identities; no private keys are included.

[Home](screenshots/home.png), [pending](screenshots/mobile-pending.png), [released](screenshots/mobile-released.png), and [desktop](screenshots/desktop.png) screenshots show actual rendered states. The compact revision uses system fonts, smaller headings, plain divided sections and a collapsed walkthrough. [Mobile family](screenshots/mobile-family.png), [mobile create](screenshots/mobile-create.png) and [desktop clinic](screenshots/desktop-clinic.png) screenshots were inspected for text fit and layout. No contract behavior changed during this visual revision; the 32 native contract results above are from the earlier dependency-upgrade run.

## Failures investigated

The previous ten-test run had eight passes and two failures. One wallet assertion still expected the removed marketing heading and was corrected. A top-up approval timed out during a long connection interruption: RPC later returned SUCCESS for `2558b83f3a894a28414c37cf797cff47f35effe76aadc9158d9f16de5fe83216`, and plan 10 showed total 650 with five stages. It was not a failed or duplicate payout. Browser RPC/API requests now have explicit timeouts, and top-up verification waits for confirmed transaction status before reading state.

An earlier dispute test switched roles before its response transaction settled. Role switches now remain locked during submission; the corrected isolated dispute run passed. Historical failed attempts are not presented as successful suite runs.

## Not tested or delivered

- Real installed Varial/Freighter extension UI, Safari/Firefox, screen-reader/manual accessibility review and field usability.
- Real Testnet USDC, actual naira quotes or payouts, production stablecoin or banking integration.
- Expiry by waiting until real Testnet wall-clock expiry; native tests cover exact expiry.
- Independent audit, property fuzzing, malicious token behavior, issuer freeze/clawback recovery, archive restoration or long-term keeper operations.
- Exhaustive network crash/rebroadcast behavior; unresolved requests remain pending conservatively. Receipt history after RPC retention gaps is visibly incomplete.
- Docker execution: configuration exists, but the local Docker daemon is unavailable.
- Public hosting and DoraHacks submission. Local judge setup is the runnable delivery. [Source repository](https://github.com/Agozie180/CareSplit) is private at the owner's request; GitHub CI is configured separately from the checks run on this Windows machine.
- Passkeys, sponsored fees, CCTP, WhatsApp reminders and a real clinic pilot.

## Next three improvements

1. Independent contract review, conservation/property testing and storage restoration exercises.
2. Installed-wallet walkthrough and interrupted-network recovery tests with longer-lived indexed history.
3. Verified Nigerian clinic pilot with lawful stablecoin-to-naira payout and explicit privacy responsibilities.
