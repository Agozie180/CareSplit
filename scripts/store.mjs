import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const path = process.env.CARESPLIT_DB || '.data/caresplit.sqlite';
mkdirSync(dirname(path), { recursive: true });
export const db = new DatabaseSync(path);
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS events (contract TEXT NOT NULL,id TEXT NOT NULL,plan_id TEXT NOT NULL,hash TEXT NOT NULL,action TEXT NOT NULL,at TEXT NOT NULL,amount TEXT,actor TEXT,stage INTEGER,ledger INTEGER NOT NULL,PRIMARY KEY(contract,id));
CREATE INDEX IF NOT EXISTS events_plan ON events(contract,plan_id,ledger);
CREATE TABLE IF NOT EXISTS sync (contract TEXT PRIMARY KEY,ledger INTEGER NOT NULL,updated TEXT NOT NULL,gap INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS profiles (contract TEXT NOT NULL,hash TEXT NOT NULL,name TEXT NOT NULL,PRIMARY KEY(contract,hash));
CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY,fingerprint TEXT NOT NULL,status TEXT NOT NULL,result TEXT,updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS faucet (address TEXT PRIMARY KEY,at INTEGER NOT NULL);
`);
export function receipts(contract, planId) {
  return db
    .prepare(
      `SELECT e.action,e.plan_id AS planId,e.hash,e.at,e.amount,e.stage,e.ledger,COALESCE(p.name,'Anonymous') AS displayName FROM events e LEFT JOIN profiles p ON p.contract=e.contract AND p.hash=e.hash WHERE e.contract=? AND e.plan_id=? ORDER BY e.ledger,e.id`,
    )
    .all(contract, planId);
}
export function putEvent(contract, event) {
  db.prepare(
    'INSERT OR IGNORE INTO events (contract,id,plan_id,hash,action,at,amount,actor,stage,ledger) VALUES(?,?,?,?,?,?,?,?,?,?)',
  ).run(
    contract,
    event.id,
    event.planId,
    event.hash,
    event.action,
    event.at,
    event.amount ?? null,
    event.actor ?? null,
    event.stage ?? null,
    event.ledger,
  );
}
export function profile(contract, hash, name) {
  db.prepare('INSERT OR REPLACE INTO profiles VALUES(?,?,?)').run(
    contract,
    hash,
    String(name || 'Anonymous').slice(0, 40),
  );
}
