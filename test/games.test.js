// Plays every game on every stage with random (and hostile) input: it must
// always finish, never throw, and never put NaN on a screen.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const GAMES = require('../server/games');

const pick = a => a[Math.floor(Math.random() * a.length)];
const int = n => Math.floor(Math.random() * n);
const inputs = [
  () => ({ tilt: Math.random() * 2 - 1 }), () => ({ d: int(6) }), () => ({ door: int(4) }), () => ({ wall: int(5), door: int(4) }),
  () => ({ ready: 1 }), () => ({ fire: 1 }), () => ({ roll: 1 }), () => ({ cyl: int(5) }), () => ({ x: Math.random(), y: Math.random() }),
  () => ({ [pick(['go', 'hit', 'tap', 'jump', 'pull', 'push', 'dodge', 'n', 'i', 'k', 'a', 'dir', 'side', 'lane', 'shape', 'pose'])]: pick([0, 1, 2, -1, true]) }),
  () => ({ tilt: NaN, d: 1e99, door: -5, wall: 'x', cyl: null, x: Infinity, y: 'a' }), () => ({ __proto__: null, constructor: 1 }), () => ({}),
];
function setup(mod, n, level) {
  const ids = Array.from({ length: n }, (_, i) => 'p' + i);
  const runnerId = mod.kind === 'runner' ? ids[0] : null;
  const G = { players: ids.map(id => ({ id, name: id })), ids, runnerId, others: ids.filter(id => id !== runnerId), level };
  if (mod.teams) { G.teams = [ids.filter((_, i) => i % 2), ids.filter((_, i) => !(i % 2))]; G.teamNames = ['أ', 'ب']; }
  return { G, s: mod.create(G) };
}
function clean(v, where) {
  if (typeof v === 'number') assert.ok(Number.isFinite(v), `${where} is ${v}`);
  else if (v && typeof v === 'object') for (const k in v) clean(v[k], `${where}.${k}`);
}

for (const mod of GAMES) {
  test(`${mod.id}: every stage, 1–6 players, random play`, () => {
    for (let level = 1; level <= 6; level++) for (const n of [1, 2, 3, 6]) {
      const { G, s } = setup(mod, n, level);
      let t = 0;
      for (; !s.over && t < 600; t += 1 / 30) {
        for (const id of G.ids) if (Math.random() < 0.15) mod.input(s, id, pick(inputs)(), G);
        if (!s.over) mod.tick(s, 1 / 30, G);
        if (int(20) === 0 || s.over) { clean(mod.view(s, G), 'view'); for (const id of G.ids) clean(mod.pview(s, id, G), 'pview'); }
      }
      assert.ok(s.over, `stage ${level} with ${n} players never ended`);
      assert.equal(typeof s.over.text, 'string');
      for (const id of Object.keys(s.over.pts || {})) assert.ok(G.ids.includes(id));
    }
  });
}

test('knock: every wall on every stage can be set by its owner', () => {
  const mod = GAMES.find(g => g.id === 'knock');
  for (let level = 1; level <= 6; level++) {
    const { G, s } = setup(mod, 3, level);
    assert.equal(mod.pview(s, 'p1', G).open.length, s.n);
    assert.equal(mod.pview(s, 'p0', G).n, s.n);
    for (let w = 0; w < s.n; w++) { mod.input(s, s.owner[w], { wall: w, door: 3 }, G); assert.equal(s.open[w], 3); }
  }
});
