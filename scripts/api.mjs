import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import {
  Keypair,
  Asset,
  Operation,
  TransactionBuilder,
  StrKey,
  scValToNative,
} from '@stellar/stellar-sdk';
import { server, NETWORK, submit, json } from './chain.mjs';
import { db, receipts, profile } from './store.mjs';
import { syncEvents, listPlans } from './indexer.mjs';
import { demoApi } from './demo-api.mjs';

let demoHandler;
demoApi().configureServer({
  middlewares: {
    use(_path, handler) {
      demoHandler = handler;
    },
  },
});
const enabled = process.env.CARESPLIT_DEMO !== '0' && existsSync('.secrets/demo.json');
const buckets = new Map();
const loopback = (req) =>
  ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '');
let mintQueue = Promise.resolve();
const serialMint = (fn) => {
  const next = mintQueue.then(fn);
  mintQueue = next.catch(() => {});
  return next;
};
async function body(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 20000) throw new Error('Request is too large.');
  }
  return JSON.parse(text || '{}');
}
export async function apiHandler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  const reply = (data, status = 200) => {
    res.statusCode = status;
    res.end(json(data));
  };
  try {
    const url = new URL(req.url, 'http://localhost');
    const remote = req.socket.remoteAddress;
    const bucket = buckets.get(remote) || { at: Date.now(), count: 0 };
    if (Date.now() - bucket.at > 60000) {
      bucket.at = Date.now();
      bucket.count = 0;
    }
    bucket.count++;
    buckets.set(remote, bucket);
    if (bucket.count > 180)
      return reply({ error: 'Too many requests. Please wait a moment.' }, 429);
    if (req.method === 'POST' && req.headers.origin) {
      const allowed = new URL(req.headers.origin);
      if (allowed.host !== req.headers.host)
        return reply({ error: 'Use the app on this site to submit requests.' }, 403);
    }
    const d = JSON.parse(await readFile('public/deployment.json', 'utf8'));
    if (d.network !== 'TESTNET') throw new Error('This build only supports testnet.');
    if (req.method === 'GET' && url.pathname === '/config')
      return reply({ ...d, demoEnabled: enabled });
    if (req.method === 'GET' && url.pathname === '/health') {
      let connected = true;
      try {
        await syncEvents(d);
      } catch {
        connected = false;
      }
      const index = db
        .prepare('SELECT ledger,updated,gap FROM sync WHERE contract=?')
        .get(d.contract);
      return reply({
        network: 'TESTNET',
        connected,
        index: index || null,
        demoEnabled: enabled,
        version: '0.2.0',
      });
    }
    if (req.method === 'GET' && url.pathname === '/receipts') {
      if (!/^\d{1,20}$/.test(url.searchParams.get('id') || ''))
        throw new Error('Invalid plan number.');
      await syncEvents(d);
      return reply(receipts(d.contract, url.searchParams.get('id')));
    }
    if (req.method === 'GET' && url.pathname === '/plans') {
      const address = url.searchParams.get('address');
      if (!StrKey.isValidEd25519PublicKey(address))
        throw new Error('Connect a Stellar account to see its plans.');
      await syncEvents(d);
      return reply(await listPlans(d, address));
    }
    if (req.method === 'GET' && url.pathname === '/transaction') {
      const hash = url.searchParams.get('hash');
      if (!/^[a-f0-9]{64}$/.test(hash || '')) throw new Error('Invalid transaction reference.');
      const tx = await server.getTransaction(hash);
      return reply({
        hash,
        status: tx.status,
        value:
          tx.status === 'SUCCESS' && tx.returnValue ? scValToNative(tx.returnValue) : undefined,
        ledger: tx.ledger,
      });
    }
    if (req.method === 'GET' && url.pathname === '/request') {
      const id = url.searchParams.get('id');
      if (!/^[a-zA-Z0-9-]{20,80}$/.test(id || '')) throw new Error('Invalid request reference.');
      const row = db.prepare('SELECT status,result FROM requests WHERE id=?').get(id);
      if (!row) return reply({ status: 'NOT_FOUND' });
      const value = row.result ? JSON.parse(row.result) : {};
      if (row.status === 'confirmed')
        return reply({ status: 'SUCCESS', hash: value.hash, value: value.value });
      if (value.hash) {
        const tx = await server.getTransaction(value.hash);
        if (tx.status === 'SUCCESS')
          return reply({
            status: 'SUCCESS',
            hash: value.hash,
            value: tx.returnValue ? scValToNative(tx.returnValue) : undefined,
          });
        if (tx.status === 'FAILED') return reply({ status: 'FAILED', hash: value.hash });
      }
      return reply({ status: 'PENDING', hash: value.hash });
    }
    if (req.method === 'GET' && url.pathname === '/account') {
      const address = url.searchParams.get('address');
      if (!StrKey.isValidEd25519PublicKey(address)) throw new Error('Invalid Stellar account.');
      const response = await fetch(`https://horizon-testnet.stellar.org/accounts/${address}`, {
        signal: AbortSignal.timeout(15000),
      });
      if (response.status === 404)
        return reply({
          exists: false,
          xlm: '0',
          balance: '0',
          trustline: false,
          issuer: d.issuer,
          asset: d.asset,
        });
      if (!response.ok) throw new Error('Account lookup is unavailable. Try again.');
      const account = await response.json();
      const line = account.balances.find(
        (b) => b.asset_code === d.asset && b.asset_issuer === d.issuer,
      );
      return reply({
        exists: true,
        xlm: account.balances.find((b) => b.asset_type === 'native')?.balance || '0',
        balance: line?.balance || '0',
        trustline: !!line,
        issuer: d.issuer,
        asset: d.asset,
      });
    }
    if (req.method === 'POST' && url.pathname === '/faucet') {
      if (!loopback(req))
        return reply({ error: 'The test faucet is available on this computer only.' }, 403);
      const data = await body(req);
      if (!StrKey.isValidEd25519PublicKey(data.address))
        throw new Error('Invalid Stellar account.');
      if (data.kind === 'xlm') {
        const r = await fetch(`https://friendbot.stellar.org?addr=${data.address}`, {
          signal: AbortSignal.timeout(25000),
        });
        if (!r.ok)
          throw new Error(
            'Friendbot could not fund this account. It may already be funded; refresh its balance.',
          );
        return reply({ funded: true });
      }
      if (!enabled || !d.testToken || d.asset !== 'CAREUSD')
        throw new Error('This server does not issue test tokens.');
      const result = await serialMint(async () => {
        const last = db.prepare('SELECT at FROM faucet WHERE address=?').get(data.address);
        if (last && Date.now() - last.at < 600000)
          throw new Error('This account received test tokens recently. Try again in ten minutes.');
        const keys = JSON.parse(await readFile('.secrets/demo.json', 'utf8'));
        const key = Keypair.fromSecret(keys.issuer);
        if (key.publicKey() !== d.issuer) throw new Error('The configured issuer is unavailable.');
        const tx = new TransactionBuilder(await server.getAccount(key.publicKey()), {
          fee: '100000',
          networkPassphrase: NETWORK,
        })
          .addOperation(
            Operation.payment({
              destination: data.address,
              asset: new Asset(d.asset, d.issuer),
              amount: '1000',
            }),
          )
          .setTimeout(180)
          .build();
        const result = await submit(tx, key);
        db.prepare('INSERT OR REPLACE INTO faucet VALUES(?,?)').run(data.address, Date.now());
        return result;
      });
      return reply(result);
    }
    if (req.method === 'POST' && url.pathname === '/profile') {
      const data = await body(req);
      if (
        !/^[a-f0-9]{64}$/.test(data.hash || '') ||
        !StrKey.isValidEd25519PublicKey(data.address) ||
        typeof data.signature !== 'string'
      )
        throw new Error('A signed contribution receipt is required.');
      await syncEvents(d);
      const event = db
        .prepare("SELECT actor FROM events WHERE contract=? AND hash=? AND action='contribute'")
        .get(d.contract, data.hash);
      if (!event || event.actor !== data.address)
        throw new Error('This contribution does not belong to the signing wallet.');
      const name = String(data.name || 'Anonymous').slice(0, 40);
      const message = Buffer.from(`CareSplit display name\n${d.contract}\n${data.hash}\n${name}`);
      if (
        !Keypair.fromPublicKey(data.address).verifyMessage(
          message,
          Buffer.from(data.signature, 'base64'),
        )
      )
        throw new Error('Name signature could not be verified.');
      profile(d.contract, data.hash, name);
      return reply({ saved: true });
    }
    if (url.pathname === '/action' || url.pathname === '/read' || url.pathname === '/refundable') {
      if (!enabled)
        return reply({ error: 'Demo signing is disabled. Connect your own testnet wallet.' }, 403);
      return demoHandler(req, res);
    }
    return reply({ error: 'Unknown API request.' }, 404);
  } catch (e) {
    return reply({ error: e.message }, 400);
  }
}
export function apiPlugin() {
  return {
    name: 'caresplit-api',
    configureServer(vite) {
      vite.middlewares.use('/api', apiHandler);
    },
  };
}
