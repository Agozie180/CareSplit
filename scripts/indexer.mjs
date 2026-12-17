import { scValToNative } from '@stellar/stellar-sdk';
import { server, read, u64 } from './chain.mjs';
import { db, putEvent } from './store.mjs';
let running;
export function decodeEvent(e) {
  const topics = e.topic.map(scValToNative),
    value = scValToNative(e.value);
  if (!['plan', 'paid', 'refund'].includes(topics[0])) return null;
  return {
    id: e.id,
    planId: String(topics[1]),
    hash: e.txHash,
    action:
      topics[0] === 'plan' ? value.transition : topics[0] === 'paid' ? 'contribute' : 'refund',
    at: e.ledgerClosedAt,
    amount: value.amount == null ? null : String(value.amount),
    actor: value.contributor ?? null,
    stage: topics[0] === 'paid' ? Number(topics[2]) : (value.index ?? null),
    ledger: e.ledger,
  };
}
export function syncEvents(d) {
  if (running) return running;
  running = (async () => {
    const health = await server.getHealth();
    const previous = db.prepare('SELECT * FROM sync WHERE contract=?').get(d.contract);
    let start = previous ? previous.ledger + 1 : d.startLedger;
    if (!start) {
      const seedHash = d.seedTransactions?.[0]?.hash;
      if (seedHash) {
        try {
          const tx = await server.getTransaction(seedHash);
          start = tx.ledger || health.oldestLedger;
        } catch {
          start = health.oldestLedger;
        }
      } else start = health.oldestLedger;
    }
    const gap = start < health.oldestLedger;
    start = Math.max(start, health.oldestLedger);
    if (start > health.latestLedger) return;
    let cursor;
    do {
      const filters = [{ type: 'contract', contractIds: [d.contract] }];
      const result = await server.getEvents(
        cursor
          ? { cursor, filters, limit: 1000 }
          : { startLedger: start, endLedger: health.latestLedger + 1, filters, limit: 1000 },
      );
      db.exec('BEGIN');
      try {
        for (const raw of result.events) {
          const event = decodeEvent(raw);
          if (event) putEvent(d.contract, event);
        }
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
      if (result.events.length < 1000) break;
      if (cursor === result.cursor) throw new Error('Event cursor did not advance.');
      cursor = result.cursor;
    } while (cursor);
    db.prepare(
      'INSERT INTO sync VALUES(?,?,?,?) ON CONFLICT(contract) DO UPDATE SET ledger=excluded.ledger,updated=excluded.updated,gap=MAX(sync.gap,excluded.gap)',
    ).run(d.contract, health.latestLedger, new Date().toISOString(), gap ? 1 : 0);
  })().finally(() => {
    running = undefined;
  });
  return running;
}
export async function listPlans(d, address) {
  const rows = db
    .prepare(
      'SELECT DISTINCT plan_id FROM events WHERE contract=? ORDER BY CAST(plan_id AS INTEGER) DESC LIMIT 200',
    )
    .all(d.contract);
  const all = [];
  for (let i = 0; i < rows.length; i += 6) {
    const batch = await Promise.allSettled(
      rows.slice(i, i + 6).map(async (row) => {
        const p = await read(d.roles.organiser, d.contract, 'plan', [u64(row.plan_id)]);
        const paid = db
          .prepare(
            "SELECT 1 FROM events WHERE contract=? AND plan_id=? AND actor=? AND action='contribute' LIMIT 1",
          )
          .get(d.contract, row.plan_id, address);
        if (p.organiser !== address && p.clinic !== address && !paid) return null;
        return {
          id: row.plan_id,
          state: p.state[0],
          total: String(p.total),
          current: p.current,
          count: p.schedule.length,
          clinic: p.clinic,
          organiser: p.organiser,
          role:
            p.organiser === address ? 'organiser' : p.clinic === address ? 'clinic' : 'contributor',
          expiry: String(p.expiry),
        };
      }),
    );
    for (const result of batch)
      if (result.status === 'fulfilled' && result.value) all.push(result.value);
  }
  return all;
}
