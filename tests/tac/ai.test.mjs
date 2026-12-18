// The computer opponent: node --test "tests/tac/*.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';
import { N, CAPTURE, STRUCTURE } from '../../js/tac/data.js';
import { newGame, apply, tileAt, unitAt, save } from '../../js/tac/rules.js';
import { nextAction } from '../../js/tac/ai.js';

const I = (x, y) => y * N + x;
function bare() { const s = newGame(); s.units = []; return s; }
function put(s, type, team, x, y, hp = 100) { const u = { id: s.nextId++, type, team, x, y, hp, done: false }; s.units.push(u); return u; }
// both sides played by the computer until someone wins or the day runs out
function play(s, days) { let n = 0; while (s.winner == null && s.day <= days) { apply(s, nextAction(s)); if (++n > 20000) throw new Error('the turn never ends'); } return n; }

test('it only ever does what the rules allow, and ends its turn', () => {
  const s = newGame(); let n = 0, ends = 0;
  while (n < 400 && s.winner == null) { const a = nextAction(s); apply(s, a); n++; if (a.a === 'end') ends++; }
  assert.ok(ends >= 4, `${ends} turns ended in ${n} actions`);
});

test('two of them playing each other reach a winner', () => {
  const s = newGame(); play(s, 60);
  assert.notEqual(s.winner, null, `no winner by day ${s.day}: ${s.units.length} units, funds ${s.funds}`);
});

test('riflemen beside a neutral town go in and start taking it', () => {
  const s = bare(), u = put(s, 'rifle', 0, 4, 0); put(s, 'rifle', 1, 15, 0);
  const a = nextAction(s);
  assert.deepEqual([a.a, a.id, a.x, a.y, a.then], ['move', u.id, 5, 0, 'capture']);
});

test('a squad half way through a capture stays and finishes it', () => {
  const s = bare(), u = put(s, 'rifle', 0, 5, 0); put(s, 'rifle', 1, 15, 0);
  tileAt(s, 5, 0).cap = 10;
  const a = nextAction(s);
  assert.deepEqual([a.x, a.y, a.then], [5, 0, 'capture']);
});

test('a tank beside weakened riflemen attacks them', () => {
  const s = bare(), u = put(s, 'tank', 0, 3, 3), d = put(s, 'rifle', 1, 5, 3, 40); put(s, 'rifle', 1, 15, 0);
  const a = nextAction(s);
  assert.deepEqual([a.a, a.id, a.then, a.tx, a.ty], ['move', u.id, 'fire', 5, 3]);
});

test('it will not throw riflemen at a tank', () => {
  const s = bare(), u = put(s, 'rifle', 0, 3, 3); put(s, 'tank', 1, 4, 3);
  const a = nextAction(s);
  assert.notEqual(a.then, 'fire');
});

test('a howitzer in range fires rather than moves', () => {
  const s = bare(), g = put(s, 'arty', 0, 3, 3); put(s, 'rifle', 1, 6, 3);
  const a = nextAction(s);
  assert.deepEqual([a.id, a.x, a.y, a.then, a.tx, a.ty], [g.id, 3, 3, 'fire', 6, 3]);
});

test('with nothing better to shoot, a howitzer shells a town the enemy holds, and leaves neutral ones standing', () => {
  const s = bare(), g = put(s, 'arty', 0, 3, 0); put(s, 'rifle', 1, 15, 15);
  assert.notEqual(nextAction(s).then, 'fire', 'the town at (5, 0) is nobody\'s yet');
  tileAt(s, 5, 0).owner = 1;
  const a = nextAction(s);
  assert.deepEqual([a.id, a.then, a.tx, a.ty], [g.id, 'fire', 5, 0]);
});

test('it buys riflemen first, and a tank when it can pay', () => {
  const s = newGame(); for (const u of s.units) u.done = true;
  assert.deepEqual(nextAction(s), { a: 'build', x: 3, y: 14, type: 'rifle' });
  s.funds[0] = 7000; put(s, 'rifle', 0, 0, 0).done = true;
  assert.deepEqual(nextAction(s), { a: 'build', x: 3, y: 14, type: 'tank' });
});

test('it answers tanks with rockets', () => {
  const s = newGame(); for (const u of s.units) u.done = true;
  put(s, 'rifle', 0, 0, 0).done = true; put(s, 'tank', 1, 15, 0); s.funds[0] = 3000;
  assert.deepEqual(nextAction(s), { a: 'build', x: 3, y: 14, type: 'rocket' });
});

test('with everything moved and nothing to buy it ends the turn', () => {
  const s = newGame(); for (const u of s.units) u.done = true; s.funds[0] = 0;
  assert.deepEqual(nextAction(s), { a: 'end' });
});

test('the same position always gets the same answer, and thinking changes nothing', () => {
  const s = newGame(); play(s, 4);
  const before = save(s), a = nextAction(s), b = nextAction(s);
  assert.deepEqual(a, b); assert.equal(save(s), before);
});
