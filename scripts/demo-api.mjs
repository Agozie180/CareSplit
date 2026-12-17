import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { Keypair, nativeToScVal, xdr, StrKey } from '@stellar/stellar-sdk';
import { invoke, read, addr, amount, u64, u32, item, json } from './chain.mjs';
import { server as rpcServer } from './chain.mjs';
import { db, profile } from './store.mjs';
let queue = Promise.resolve();
const serial = (fn) => {
  const next = queue.then(fn);
  queue = next.catch(() => {});
  return next;
};
const scalar = (n) => {
  const v = BigInt(n);
  if (v <= 0n || v > 1000000000000000000n)
    throw new Error('Enter a positive amount within the demo limit.');
  return amount(v);
};
export function demoApi() {
  return {
    name: 'caresplit-local-demo',
    configureServer(server) {
      server.middlewares.use('/api', async (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        try {
          const remote = req.socket.remoteAddress;
          if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote))
            throw new Error('Demo signing is available on this computer only.');
          if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)
            throw new Error('This request must come from the local CareSplit app.');
          const d = JSON.parse(await readFile('public/deployment.json', 'utf8'));
          if (d.network !== 'TESTNET') throw new Error('Only testnet is supported.');
          const url = new URL(req.url, 'http://localhost');
          if (req.method === 'GET' && url.pathname === '/config') {
            res.end(json(d));
            return;
          }
          if (req.method === 'GET' && url.pathname === '/receipts') {
            let data = [];
            try {
              data = JSON.parse(await readFile('.secrets/receipts.json', 'utf8'));
            } catch {
              /* first receipt */
            }
            res.end(json(data.filter((r) => r.planId === url.searchParams.get('id'))));
            return;
          }
          if (req.method !== 'POST') throw new Error('Unknown request.');
          let body = '';
          for await (const chunk of req) {
            body += chunk;
            if (body.length > 16000) throw new Error('Request too large.');
          }
          const data = JSON.parse(body);
          const secrets = JSON.parse(await readFile('.secrets/demo.json', 'utf8'));
          if (!['organiser', 'clinic', 'auntie', 'uncle'].includes(data.role))
            throw new Error('Choose a demo identity.');
          const key = Keypair.fromSecret(secrets[data.role]);
          const who = addr(key.publicKey());
          const rawId = data.id == null || data.id === '' ? d.planId : String(data.id);
          if (!/^\d{1,20}$/.test(rawId)) throw new Error('Invalid plan number.');
          const id = u64(rawId);
          if (url.pathname === '/read') {
            res.end(json(await read(key.publicKey(), d.contract, 'plan', [id])));
            return;
          }
          if (url.pathname === '/refundable') {
            res.end(json(await read(key.publicKey(), d.contract, 'refundable', [id, who])));
            return;
          }
          if (url.pathname !== '/action') throw new Error('Unknown request.');
          if (!/^[a-zA-Z0-9-]{20,80}$/.test(data.requestId || ''))
            throw new Error('A unique payment request ID is required. Refresh and try again.');
          const fingerprint = createHash('sha256').update(json(data)).digest('hex');
          const existing = db.prepare('SELECT * FROM requests WHERE id=?').get(data.requestId);
          if (existing) {
            if (existing.fingerprint !== fingerprint)
              throw new Error('This request ID belongs to a different action.');
            if (existing.status === 'confirmed') {
              res.end(existing.result);
              return;
            }
            if (existing.status === 'pending' && existing.result) {
              const pending = JSON.parse(existing.result);
              const status = await rpcServer.getTransaction(pending.hash);
              if (status.status === 'SUCCESS') {
                const result = {
                  hash: pending.hash,
                  value: status.returnValue
                    ? String(
                        (await import('@stellar/stellar-sdk')).scValToNative(status.returnValue),
                      )
                    : undefined,
                };
                db.prepare('UPDATE requests SET status=?,result=?,updated=? WHERE id=?').run(
                  'confirmed',
                  json(result),
                  new Date().toISOString(),
                  data.requestId,
                );
                res.end(json(result));
                return;
              }
              if (status.status === 'FAILED') {
                db.prepare('UPDATE requests SET status=?,updated=? WHERE id=?').run(
                  'failed',
                  new Date().toISOString(),
                  data.requestId,
                );
                res.statusCode = 409;
                res.end(
                  json({
                    error:
                      'This transaction failed on testnet. Check its receipt before trying again.',
                    hash: pending.hash,
                  }),
                );
                return;
              }
              res.statusCode = 409;
              res.end(
                json({
                  error:
                    'This transaction is still unresolved. Check its receipt before making another payment.',
                  hash: pending.hash,
                  pending: true,
                }),
              );
              return;
            }
            throw new Error(
              'This action is already being processed. Check its receipt before retrying.',
            );
          }
          let method = data.action,
            args;
          if (method === 'create') {
            if (data.role !== 'organiser')
              throw new Error('Use the organiser identity to create a plan.');
            if (!StrKey.isValidEd25519PublicKey(data.clinic))
              throw new Error('Enter a valid clinic Stellar address.');
            if (!Array.isArray(data.schedule) || data.schedule.length > 24)
              throw new Error('Use 1–24 instalments.');
            args = [
              who,
              addr(data.clinic),
              scalar(data.total),
              xdr.ScVal.scvVec(
                data.schedule.map((x) =>
                  item(BigInt(x.amount), Number(x.due), String(x.label).slice(0, 64)),
                ),
              ),
              nativeToScVal(createHash('sha256').update(String(data.invoiceReference)).digest()),
              u64(data.expiry),
            ];
          } else if (method === 'contribute') {
            if (!['auntie', 'uncle'].includes(data.role))
              throw new Error('Use a contributor identity.');
            args = [id, u32(data.index), who, scalar(data.amount)];
          } else if (method === 'accept') {
            if (data.role !== 'clinic') throw new Error('Clinic identity required.');
            args = [id, who, nativeToScVal(Boolean(data.accepted))];
          } else if (method === 'confirm') {
            if (data.role !== 'clinic') throw new Error('Clinic identity required.');
            args = [id, u32(data.index), who];
          } else if (method === 'approve') {
            if (data.role !== 'organiser') throw new Error('Organiser identity required.');
            args = [id, u32(data.index), who];
          } else if (['respond'].includes(method)) {
            if (data.role !== 'clinic') throw new Error('Clinic identity required.');
            args = [id, who];
          } else if (['cancel', 'pause', 'resume'].includes(method)) {
            if (data.role !== 'organiser') throw new Error('Organiser identity required.');
            args = [id, who];
          } else if (method === 'decide_topup') {
            if (data.role !== 'organiser') throw new Error('Organiser identity required.');
            args = [id, who, nativeToScVal(Boolean(data.approved))];
          } else if (method === 'propose_topup') {
            if (data.role !== 'clinic') throw new Error('Clinic identity required.');
            args = [
              id,
              who,
              item(BigInt(data.amount), Number(data.due), String(data.label).slice(0, 64)),
            ];
          } else if (method === 'release') args = [id, u32(data.index)];
          else if (method === 'expire') args = [id];
          else if (method === 'refund') args = [id, who];
          else throw new Error('Unsupported action.');
          const result = await serial(async () => {
            if (db.prepare('SELECT id FROM requests WHERE id=?').get(data.requestId))
              throw new Error('This action is already being processed.');
            db.prepare('INSERT INTO requests VALUES(?,?,?,?,?)').run(
              data.requestId,
              fingerprint,
              'preparing',
              null,
              new Date().toISOString(),
            );
            let result;
            try {
              result = await invoke(key, d.contract, method, args, (signed) => {
                db.prepare('UPDATE requests SET status=?,result=?,updated=? WHERE id=?').run(
                  'pending',
                  json(signed),
                  new Date().toISOString(),
                  data.requestId,
                );
              });
            } catch (e) {
              const row = db
                .prepare('SELECT status,result FROM requests WHERE id=?')
                .get(data.requestId);
              if (row?.status === 'preparing')
                db.prepare('DELETE FROM requests WHERE id=?').run(data.requestId);
              if (row?.result) {
                const pending = JSON.parse(row.result);
                e.hash = pending.hash;
                e.pending = true;
              }
              throw e;
            }
            db.prepare('UPDATE requests SET status=?,result=?,updated=? WHERE id=?').run(
              'confirmed',
              json(result),
              new Date().toISOString(),
              data.requestId,
            );
            let receipts = [];
            try {
              receipts = JSON.parse(await readFile('.secrets/receipts.json', 'utf8'));
            } catch {
              /* first receipt */
            }
            const receipt = {
              action: method,
              planId: String(method === 'create' ? result.value : (data.id ?? d.planId)),
              hash: result.hash,
              at: new Date().toISOString(),
              amount: data.amount ?? null,
              displayName:
                method === 'contribute'
                  ? String(data.displayName || 'Anonymous').slice(0, 40)
                  : undefined,
            };
            receipts.push(receipt);
            if (method === 'contribute') profile(d.contract, result.hash, data.displayName);
            await mkdir('.secrets', { recursive: true });
            await writeFile('.secrets/receipts.json', json(receipts));
            return result;
          });
          res.end(json(result));
        } catch (e) {
          res.statusCode = 400;
          res.end(json({ error: e.message, hash: e.hash, pending: e.pending }));
        }
      });
    },
  };
}
