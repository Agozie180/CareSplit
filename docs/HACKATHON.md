# Stellar Hacks: Full Orbit research

Reviewed December 15, 2026. Primary sources:

- [Details](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail)
- [Official rules](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules), last updated December 9, 2026
- [Resources](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/resources)
- [Ideas](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/ideas)

The Details, Rules, Resources and Ideas tabs were fetched and read in full; plain-text snapshots are in `research/`. Ideas are optional inspiration, not additional eligibility rules. The listed frequently built categories include mixers, paywalls, agent marketplaces and common games; CareSplit follows its own care-payment problem. No registration or submission has been made.

## What judges need

Submission opens December 14, 2026 and closes December 29 at 20:00 UTC. DoraHacks' countdown is authoritative. Only work done during the submission period is scored. No required theme or required feature beyond building on Stellar.

1. Public GitHub/GitLab/Bitbucket repository with full source and a clear README; license third-party work appropriately and expose no secrets.
2. Something running on Stellar, with real contract IDs or transaction hashes. Testnet is eligible.
3. Clone/build/run instructions, environment variables without secrets, and one command to start the demo or a live link.
4. Optional demo video. Unfinished or mocked work must be disclosed; unverifiable claims count as not done.

Scores: working product 30, innovation 25, market fit 25, code quality 20. Ties favor working product. No fake/borrowed evidence or attempts to influence judging. Each project may win one prize.

$10,000 total in XLM: $3,000 / $2,000 / $1,250 / $1,000 / $750, then $400 for places 6–10. Prize dollars are converted at a public rate on payment day; no prize rate is used in CareSplit.

Entrants must be adults, eligible under the official geographic/sanctions and employment restrictions, and comply with local law and existing agreements. Prize payees must complete Didit identity verification, screening, tax forms and confirmation within 14 days of notice. Teams name one payee and handle sharing themselves. Work remains yours; submission grants promotional use. Review the complete linked rules before entering.

## Technical findings

Resources specify Protocol 30, CLI 30.0.1, Rust SDK 30.0.0, JS SDK 17.4.0+, Node 22.12+. Installed package registry returned JS SDK 17.5.0. Freighter is now Varial; the current Freighter API package remains available.

Core CareSplit uses Soroban and configurable Stellar asset contracts. Passkeys, sponsored fees, CCTP and reminders are stretch work and have not been added. There is no yield, lending, guarantee, marketplace, chat or medical-record feature.

## Official development references consulted

- [Environment setup](https://developers.stellar.org/docs/build/smart-contracts/getting-started/setup)
- [Hello World, testing and Protocol 30 build requirements](https://developers.stellar.org/docs/build/smart-contracts/getting-started/hello-world)
- [Deploy to testnet](https://developers.stellar.org/docs/build/smart-contracts/getting-started/deploy-to-testnet)
- [Current SDK source](https://github.com/stellar/js-stellar-sdk)
- [Current Rust SDK](https://docs.rs/soroban-sdk/30.0.0/soroban_sdk/)
- Installed SDK type definitions and CLI `--help` were checked before invoking APIs.

SDK 28+ requires `stellar contract build`, not a bare WASM cargo build, because contract specification sections must be processed. CLI major version must match or exceed SDK major version. SDK 30 test event collections describe the last invocation, not all previous invocations.

## Submission work still external to the local product

Source is at https://github.com/Agozie180/CareSplit and is private at the owner's request. The rules require publicly accessible source for judging; repository visibility must be addressed before submission. No hosted app URL exists yet. Local demo signer keys must never be published.
