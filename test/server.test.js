// Malformed messages from one phone must not take the server down.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { WebSocket } = globalThis;

const PORT = 3987, BASE = `http://127.0.0.1:${PORT}`;
const srv = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'ignore'] });
after(() => srv.kill());

/** A minimal socket.io client over a plain WebSocket. */
function client() {
  const ws = new WebSocket(`${BASE.replace('http', 'ws')}/socket.io/?EIO=4&transport=websocket`);
  const acks = new Map(), last = {}; let n = 0;
  const ready = new Promise((ok, no) => {
    ws.onerror = no;
    ws.onmessage = ({ data }) => {
      if (data[0] === '0') ws.send('40'); else if (data === '2') ws.send('3');
      else if (data.startsWith('40')) ok();
      else if (data.startsWith('42')) { const [ev, d] = JSON.parse(data.slice(2)); last[ev] = d; }
      else if (data.startsWith('43')) { const i = data.indexOf('['); acks.get(data.slice(2, i))?.(JSON.parse(data.slice(i))[0]); }
    };
  });
  return {
    ready, last, close: () => ws.close(),
    emit: (...a) => ws.send('42' + JSON.stringify(a)),
    ask: (...a) => new Promise(ok => { acks.set(String(n), ok); ws.send('42' + n++ + JSON.stringify(a)); }),
  };
}
const wait = ms => new Promise(r => setTimeout(r, ms));

test('bad messages are ignored and the game still runs', { skip: !WebSocket && 'needs Node 22' }, async () => {
  await new Promise(r => srv.stdout.once('data', r));
  const host = client(), phone = client();
  await Promise.all([host.ready, phone.ready]);
  const { code } = await host.ask('host:create', {});
  assert.ok((await phone.ask('join', { code, name: 'سامي' })).ok);
  const evil = { toString: 1, valueOf: 1 };
  phone.emit('pick', { game: '__proto__' }); phone.emit('pick', { game: 'constructor' }); phone.emit('begin');
  phone.emit('join', { code: evil }); phone.emit('set', { teamNames: [evil] }); phone.emit('host:create', { code: evil });
  for (const ev of ['pick', 'set', 'level', 'side', 'team', 'in', 'join']) { phone.emit(ev, null); phone.emit(ev, 5); }
  await wait(300);
  assert.equal(srv.exitCode, null);
  assert.equal(phone.last.p.phase, 'lobby');
  phone.emit('pick', { game: 'knock' }); await wait(150);
  assert.equal(phone.last.p.phase, 'teams');
  phone.emit('begin'); await wait(150); phone.emit('skip'); await wait(150);
  assert.equal(phone.last.p.phase, 'play');
  host.close(); phone.close();
});

test('knowing the room code does not make a screen the host', { skip: !WebSocket && 'needs Node 22' }, async () => {
  const host = client(), phone = client(), thief = client(), back = client();
  await Promise.all([host, phone, thief, back].map(c => c.ready));
  const { code, key } = await host.ask('host:create', {});
  assert.ok(key.length >= 20);
  await phone.ask('join', { code, name: 'سامي' });
  for (const k of [undefined, 'x', null, {}]) { const r = await thief.ask('host:create', { code, key: k }); assert.equal(r.code, code); assert.equal(r.key, undefined); }
  thief.emit('pick', { game: 'knock' }); await wait(150);
  assert.equal(phone.last.p.phase, 'lobby');
  assert.ok(!JSON.stringify(thief.last).includes(key) && !JSON.stringify(phone.last).includes(key));
  assert.equal((await back.ask('host:create', { code, key })).key, key);       // the real screen after a reload
  back.emit('pick', { game: 'knock' }); await wait(150);
  assert.equal(phone.last.p.phase, 'teams');
  for (const c of [host, phone, thief, back]) c.close();
});

test('one address cannot fill the server with rooms', { skip: !WebSocket && 'needs Node 22' }, async () => {
  const c = client(); await c.ready;
  let refused = 0;
  for (let i = 0; i < 30; i++) if ((await c.ask('host:create', {})).error) refused++;
  assert.ok(refused >= 10); c.close();
});
