# Judge walkthrough

## Start

From the project folder, run `npm ci` then `npm run judge`. Open http://127.0.0.1:5173 and choose Start judge walkthrough. Every successful guided action submits a real Stellar Testnet transaction through generated local demo identities. CAREUSD has no cash value and Orbit Demo Clinic is not a real provider.

The preseeded bill totals 600 CAREUSD in four 150 instalments. It starts awaiting clinic acceptance. These are test quantities, not USD or naira prices.

## Main flow

1. Open Clinic workspace, review the fixed clinic wallet and the schedule, then Accept bill.
2. Open Family & contributors. As Auntie Ada, review and contribute 60 CAREUSD. Set an optional name only if desired.
3. Switch Demo identity to Uncle Emeka and contribute the remaining 90. The instalment becomes fully funded; release remains blocked.
4. Open Clinic workspace and Confirm current milestone. Release still needs organiser approval.
5. Open Organiser workspace and Approve current instalment. Release 150 to clinic becomes available.
6. Execute release. Check that the next stage is current and 150 is shown paid to the clinic. In Payment record, open the clinic payment: the receipt shows the amount, milestone, fixed clinic address and transaction hash. Copy receipt copies those details and the real Testnet explorer link.
7. Copy family link and paste it into another tab. The shared route uses the wallet product by default; it never silently signs as a demo contributor. The WhatsApp link opens a prepared message but sends nothing automatically.
8. Export receipts to download the plan's indexed transaction history.

## Changes and refunds

In the clinic workspace propose one additional 50 instalment with a due date at or after the last existing due date and before expiry. The organiser sees the proposed new total 650 before approving. The original steps remain unchanged.

As organiser, pause release for a dispute. The clinic records a response; the organiser resumes, and both approvals must be given again. The pause transfers no funds.

Contribute 25 to the second step, then cancel as organiser with confirmation. Return to the contributing identity and claim its own 25 refund. Open the refund in Payment record to inspect its amount and transaction. The previously released 150 stays with the clinic.

The one top-up can be rejected instead. Once cancelled, the plan cannot be reopened. Use New plan or rerun seed for another walkthrough.

## Wallet flow

Connect a Varial/Freighter account set to Stellar Testnet. The account panel can request free test XLM, sign a CAREUSD trustline and request local test tokens. Never import or provide a private key to CareSplit.

Open an accepted shared plan, choose an amount, review its destination and rules, then sign in the wallet. A chosen public display name requires a second message signature after payment; rejecting it leaves the payment confirmed and the public receipt anonymous.

Pending status survives refresh and confirmed receipts can be read from a fresh browser through the indexer. Plan ownership actions require the registered organiser or clinic wallet.

## Evidence and boundaries

The automated suite executes these flows against Testnet. See [verification](VERIFICATION.md) and public JSON evidence. The wallet integration uses a test messaging bridge for real signatures; the installed extension UI has not been exercised. No lending, insurance, payment guarantee, naira payout or real clinic is involved.
