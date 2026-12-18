// The rules of Voxel Front: Tactics, with no board and no browser: node --test "tests/tac/*.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';
import { N, TERRAIN, UNITS, ORDER, BASE, MAPS, INCOME, CAPTURE, STRUCTURE } from '../../js/tac/data.js';
import { newGame, shown, tileAt, unitAt, reach, pathTo, targets, preview, canCapture, canBuild, apply, save, load } from '../../js/tac/rules.js';

const I = (x, y) => y * N + x;
// an empty board to set pieces on: the real map with no units, everything undone
function bare() { const s = newGame(); s.units = []; return s; }
function put(s, type, team, x, y, hp = 100) { const u = { id: s.nextId++, type, team, x, y, hp, done: false }; s.units.push(u); return u; }
function setTile(s, x, y, t, owner = -1) { s.tiles[I(x, y)] = { t, owner, cap: CAPTURE, st: STRUCTURE }; }
const ev = (es, name) => es.filter(e => e.e === name);

test('the map is 16 by 16 and the same turned half round', () => {
  const rows = MAPS[0].rows;
  assert.equal(rows.length, N);
  for (const r of rows) assert.equal(r.length, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) assert.equal(rows[y][x], rows[N - 1 - y][N - 1 - x], `(${x}, ${y})`);
});

test('a new game: blue to move on day 1 with its first income, four buildings and two squads a side', () => {
  const s = newGame();
  assert.equal(s.day, 1); assert.equal(s.turn, 0); assert.equal(s.winner, null);
  assert.deepEqual(s.funds, [4 * INCOME, 0]);
  for (const t of [0, 1]) {
    const own = s.tiles.filter(q => q.owner === t).map(q => q.t).sort();
    assert.deepEqual(own, ['factory', 'hq', 'town', 'town']);
    assert.deepEqual(s.units.filter(u => u.team === t).map(u => u.type), ['rifle', 'rifle']);
  }
  assert.equal(s.tiles.filter(q => q.t === 'town').length, 16);
});

test('strength is shown rounded up', () => {
  assert.equal(shown(100), 10); assert.equal(shown(91), 10); assert.equal(shown(90), 9); assert.equal(shown(1), 1);
});

test('riflemen reach every square within three and stop there', () => {
  const s = bare(), u = put(s, 'rifle', 0, 0, 0), r = reach(s, u);
  const got = [...r.keys()].sort((a, b) => a - b), want = [];
  for (let y = 0; y < 4; y++) for (let x = 0; x + y < 4; x++) want.push(I(x, y));
  assert.deepEqual(got, want.sort((a, b) => a - b));
  assert.equal(r.get(I(0, 0)).cost, 0);
  assert.deepEqual(pathTo(r, I(2, 1)).at(-1), [2, 1]);
  assert.equal(pathTo(r, I(2, 1)).length, 4);
  assert.deepEqual(pathTo(r, I(2, 1))[0], [0, 0]);
});

test('nobody enters the river', () => {
  const s = bare(), u = put(s, 'rifle', 0, 6, 0), r = reach(s, u);
  assert.equal(tileAt(s, 7, 0).t, 'river');
  assert.ok(!r.has(I(7, 0))); assert.ok(!r.has(I(8, 0)));
});

test('an enemy blocks the way; a friend can be passed but not stopped on', () => {
  const s = bare(), u = put(s, 'rifle', 0, 0, 0); put(s, 'rifle', 1, 1, 0);
  let r = reach(s, u);
  assert.ok(!r.has(I(1, 0)), 'the enemy square'); assert.ok(!r.has(I(2, 0)), 'beyond it is four away round');
  const s2 = bare(), v = put(s2, 'rifle', 0, 0, 0); put(s2, 'rifle', 0, 1, 0);
  r = reach(s2, v);
  assert.equal(r.get(I(1, 0)).stop, false); assert.equal(r.get(I(2, 0)).stop, true); assert.equal(r.get(I(2, 0)).cost, 2);
});

test('tracks pay two for woods, wheels three', () => {
  const s = bare();
  assert.equal(tileAt(s, 2, 0).t, 'woods');
  assert.equal(reach(s, put(s, 'tank', 0, 1, 0)).get(I(2, 0)).cost, 2);
  const s2 = bare(), g = put(s2, 'arty', 0, 1, 0);
  assert.equal(reach(s2, g).get(I(2, 0)).cost, 3);
  assert.ok(!reach(s2, g).has(I(3, 0)), 'three moves are spent');
});

test('what can be fired on: next door for most, two away for snipers, two or three for a howitzer that has not moved', () => {
  const s = bare(), near = put(s, 'rifle', 1, 4, 3), two = put(s, 'rifle', 1, 5, 3), three = put(s, 'rifle', 1, 6, 3);
  const ids = (type, x = 3, y = 3) => { const u = put(s, type, 0, 3, 3); const r = targets(s, u, x, y).filter(t => t.id != null).map(t => t.id).sort(); s.units.pop(); return r; };   // units only: a howitzer can also reach the town at (1, 3)
  assert.deepEqual(ids('rifle'), [near.id]);
  assert.deepEqual(ids('tank'), [near.id]);
  assert.deepEqual(ids('sniper'), [two.id]);
  assert.deepEqual(ids('arty'), [two.id, three.id].sort());
  assert.deepEqual(ids('arty', 2, 3), [], 'a howitzer that would move has no targets');
});

test('snipers cannot fire on tanks', () => {
  const s = bare(), u = put(s, 'sniper', 0, 3, 3); put(s, 'tank', 1, 5, 3);
  assert.deepEqual(targets(s, u, 3, 3), []);
});

test('every cell of the damage table, at full strength on a road', () => {
  for (const a of ORDER) for (const d of ORDER) {
    if (!BASE[a][d]) continue;
    const s = bare(), dist = UNITS[a].range[0], u = put(s, a, 0, 3, 3); put(s, d, 1, 3 + dist, 3);
    assert.equal(tileAt(s, 3 + dist, 3).cover ?? TERRAIN[tileAt(s, 3 + dist, 3).t].cover, 0);
    assert.equal(preview(s, u, 3, 3, 3 + dist, 3).dmg, BASE[a][d], `${a} on ${d}`);
  }
  assert.deepEqual([BASE.rifle.tank, BASE.rocket.tank, BASE.sniper.tank, BASE.tank.rifle, BASE.arty.tank, BASE.sniper.arty], [5, 55, 0, 75, 60, 20]);
});

test('cover and a weakened attacker both cut the damage', () => {
  const s = bare(), u = put(s, 'tank', 0, 4, 0); put(s, 'rifle', 1, 5, 0);
  assert.equal(tileAt(s, 5, 0).t, 'town');
  assert.equal(preview(s, u, 4, 0, 5, 0).dmg, 53, '75 × (1 − 3 × 10 ÷ 100) = 52.5, rounded');
  u.hp = 45;
  assert.equal(preview(s, u, 4, 0, 5, 0).dmg, 26, '75 × 5 ÷ 10 × 0.7 = 26.25');
});

test('the defender fires back with what it has left, from the cover the attacker stands in', () => {
  const s = bare(), u = put(s, 'rifle', 0, 3, 3), d = put(s, 'rifle', 1, 4, 3);
  const p = preview(s, u, 3, 3, 4, 3);
  assert.deepEqual([p.dmg, p.left, p.back, p.mine], [55, 45, 28, 72]);   // 55 × 5 ÷ 10 = 27.5
  const es = apply(s, { a: 'move', id: u.id, x: 3, y: 3, then: 'fire', tx: 4, ty: 3 });
  assert.deepEqual([d.hp, u.hp, u.done], [45, 72, true]);
  assert.equal(ev(es, 'fire').length, 2); assert.equal(ev(es, 'fire')[1].back, true);
});

test('no fire comes back from a howitzer, from out of range, or from a unit that cannot hurt the attacker', () => {
  let s = bare(), u = put(s, 'tank', 0, 3, 3); put(s, 'arty', 1, 4, 3);
  assert.equal(preview(s, u, 3, 3, 4, 3).back, 0);
  s = bare(); u = put(s, 'sniper', 0, 3, 3); put(s, 'rifle', 1, 5, 3);
  assert.equal(preview(s, u, 3, 3, 5, 3).back, 0);
  s = bare(); u = put(s, 'sniper', 0, 3, 3); put(s, 'sniper', 1, 5, 3);
  assert.ok(preview(s, u, 3, 3, 5, 3).back > 0, 'another sniper can answer');
  s = bare(); u = put(s, 'arty', 0, 3, 3); put(s, 'tank', 1, 5, 3);
  assert.equal(preview(s, u, 3, 3, 5, 3).back, 0);
  s = bare(); u = put(s, 'tank', 0, 3, 3); put(s, 'sniper', 1, 4, 3);
  assert.equal(preview(s, u, 3, 3, 4, 3).back, 0, 'a sniper cannot hurt a tank, nor reach next door');
});

test('an attacker can die to return fire, and if it was the last of its side the other side wins', () => {
  const s = bare(), u = put(s, 'rifle', 0, 3, 3, 5), d = put(s, 'tank', 1, 4, 3);
  const es = apply(s, { a: 'move', id: u.id, x: 3, y: 3, then: 'fire', tx: 4, ty: 3 });
  assert.ok(d.hp > 90); assert.equal(s.units.length, 1);
  assert.deepEqual(ev(es, 'die').map(e => e.id), [u.id]);
  assert.deepEqual(ev(es, 'win').map(e => [e.team, e.why]), [[1, 'rout']]);
  assert.equal(s.winner, 1);
  assert.throws(() => apply(s, { a: 'end' }));
});

test('destroying the last enemy unit wins', () => {
  const s = bare(), u = put(s, 'tank', 0, 3, 3); put(s, 'rifle', 1, 4, 3, 20);
  const es = apply(s, { a: 'move', id: u.id, x: 3, y: 3, then: 'fire', tx: 4, ty: 3 });
  assert.equal(s.winner, 0); assert.equal(ev(es, 'win')[0].why, 'rout');
});

test('capturing: strength off twenty each turn, then the building changes hands', () => {
  const s = bare(), u = put(s, 'rifle', 0, 5, 0); put(s, 'rifle', 1, 15, 15);
  assert.ok(canCapture(s, u, 5, 0)); assert.ok(!canCapture(s, u, 4, 0));
  let es = apply(s, { a: 'move', id: u.id, x: 5, y: 0, then: 'capture' });
  assert.equal(tileAt(s, 5, 0).cap, 10); assert.equal(tileAt(s, 5, 0).owner, -1); assert.equal(ev(es, 'capture')[0].cap, 10);
  apply(s, { a: 'end' }); apply(s, { a: 'end' });
  es = apply(s, { a: 'move', id: u.id, x: 5, y: 0, then: 'capture' });
  assert.equal(tileAt(s, 5, 0).owner, 0); assert.equal(tileAt(s, 5, 0).cap, CAPTURE); assert.equal(ev(es, 'capture')[0].owner, 0);
  assert.ok(!canCapture(s, u, 5, 0), 'it is theirs now');
});

test('a weakened squad captures more slowly, and moving off starts the count again', () => {
  const s = bare(), u = put(s, 'rocket', 0, 5, 0, 61); put(s, 'rifle', 1, 15, 15);
  apply(s, { a: 'move', id: u.id, x: 5, y: 0, then: 'capture' });
  assert.equal(tileAt(s, 5, 0).cap, 13);
  apply(s, { a: 'end' }); apply(s, { a: 'end' });
  apply(s, { a: 'move', id: u.id, x: 4, y: 0, then: 'wait' });
  assert.equal(tileAt(s, 5, 0).cap, CAPTURE);
});

test('a capturer killed on the building resets the count', () => {
  const s = bare(), u = put(s, 'rifle', 0, 5, 0, 10); put(s, 'rifle', 0, 0, 15); const t = put(s, 'tank', 1, 4, 0);
  apply(s, { a: 'move', id: u.id, x: 5, y: 0, then: 'capture' });
  assert.equal(tileAt(s, 5, 0).cap, 19);
  apply(s, { a: 'end' });
  apply(s, { a: 'move', id: t.id, x: 4, y: 0, then: 'fire', tx: 5, ty: 0 });
  assert.equal(unitAt(s, 5, 0), null); assert.equal(tileAt(s, 5, 0).cap, CAPTURE);
});

test('snipers, tanks and howitzers cannot capture', () => {
  const s = bare();
  for (const t of ['sniper', 'tank', 'arty']) assert.ok(!canCapture(s, put(s, t, 0, 5, 0), 5, 0));
});

test('taking the enemy headquarters wins', () => {
  const s = bare(), u = put(s, 'rifle', 0, 14, 1); put(s, 'rifle', 1, 0, 0);
  assert.equal(tileAt(s, 14, 1).t, 'hq'); assert.equal(tileAt(s, 14, 1).owner, 1);
  tileAt(s, 14, 1).cap = 4;
  const es = apply(s, { a: 'move', id: u.id, x: 14, y: 1, then: 'capture' });
  assert.equal(s.winner, 0); assert.deepEqual(ev(es, 'win').map(e => e.why), ['hq']);
});

test('income and repairs at the start of a turn', () => {
  const s = newGame();
  const es = apply(s, { a: 'end' });
  assert.equal(s.turn, 1); assert.equal(s.day, 1); assert.deepEqual(s.funds, [4000, 4000]);
  assert.deepEqual(ev(es, 'turn').map(e => [e.team, e.day, e.income]), [[1, 1, 4000]]);
  apply(s, { a: 'end' });
  assert.equal(s.turn, 0); assert.equal(s.day, 2); assert.deepEqual(s.funds, [8000, 4000]);

  const b = bare(), hurt = put(b, 'rifle', 0, 1, 14, 35), nearly = put(b, 'rifle', 0, 3, 14, 95), field = put(b, 'rifle', 0, 5, 5, 35), foe = put(b, 'rifle', 1, 6, 14, 35);
  assert.equal(tileAt(b, 6, 14).owner, 0, 'red stands on a blue town');
  apply(b, { a: 'end' }); const e2 = apply(b, { a: 'end' });
  assert.deepEqual([hurt.hp, nearly.hp, field.hp, foe.hp], [55, 100, 35, 35]);
  assert.deepEqual(ev(e2, 'turn')[0].repaired.map(r => r.id).sort(), [hurt.id, nearly.id].sort());
});

test('units act once a turn, and only on their own side\'s turn', () => {
  const s = bare(), u = put(s, 'rifle', 0, 0, 0), e = put(s, 'rifle', 1, 9, 9);
  assert.throws(() => apply(s, { a: 'move', id: e.id, x: 9, y: 9, then: 'wait' }), /turn/);
  apply(s, { a: 'move', id: u.id, x: 1, y: 0, then: 'wait' });
  assert.deepEqual([u.x, u.y, u.done], [1, 0, true]);
  assert.throws(() => apply(s, { a: 'move', id: u.id, x: 2, y: 0, then: 'wait' }), /already/);
  apply(s, { a: 'end' }); apply(s, { a: 'end' });
  assert.equal(u.done, false);
});

test('illegal moves are refused and change nothing', () => {
  const s = bare(), u = put(s, 'rifle', 0, 0, 0); put(s, 'rifle', 0, 1, 0); put(s, 'rifle', 1, 9, 9);
  const before = save(s);
  assert.throws(() => apply(s, { a: 'move', id: u.id, x: 5, y: 5, then: 'wait' }));
  assert.throws(() => apply(s, { a: 'move', id: u.id, x: 1, y: 0, then: 'wait' }), 'onto a friend');
  assert.throws(() => apply(s, { a: 'move', id: u.id, x: 0, y: 1, then: 'fire', tx: 9, ty: 9 }), 'out of range');
  assert.throws(() => apply(s, { a: 'move', id: u.id, x: 0, y: 1, then: 'capture' }), 'nothing to capture');
  assert.throws(() => apply(s, { a: 'move', id: 999, x: 0, y: 1, then: 'wait' }));
  assert.throws(() => apply(s, { a: 'dance' }));
  assert.equal(save(s), before);
});

test('a unit with nowhere to go can still wait where it stands', () => {
  const s = bare(), u = put(s, 'rifle', 0, 0, 0); put(s, 'rifle', 1, 1, 0); put(s, 'rifle', 1, 0, 1);
  assert.deepEqual([...reach(s, u).keys()], [I(0, 0)]);
  apply(s, { a: 'move', id: u.id, x: 0, y: 0, then: 'wait' });
  assert.equal(u.done, true);
});

test('a town takes two hits from tanks and rockets and falls on the third; a howitzer counts double', () => {
  const s = bare(), a = put(s, 'tank', 0, 4, 0), b = put(s, 'rocket', 0, 6, 0), c = put(s, 'tank', 0, 5, 1); put(s, 'rifle', 1, 15, 15);
  const blocks = () => tileAt(s, 5, 0);
  assert.deepEqual(targets(s, a, 4, 0), [{ x: 5, y: 0, id: null }]);
  let es = apply(s, { a: 'move', id: a.id, x: 4, y: 0, then: 'fire', tx: 5, ty: 0 });
  assert.equal(blocks().st, 2); assert.deepEqual(ev(es, 'shell').map(e => e.st), [2]);
  apply(s, { a: 'move', id: b.id, x: 6, y: 0, then: 'fire', tx: 5, ty: 0 });
  assert.equal(blocks().st, 1);
  assert.equal(preview(s, c, 5, 1, 5, 0).collapse, true);
  es = apply(s, { a: 'move', id: c.id, x: 5, y: 1, then: 'fire', tx: 5, ty: 0 });
  assert.deepEqual([blocks().t, blocks().owner], ['rubble', -1]);
  assert.equal(ev(es, 'collapse').length, 1);
  assert.deepEqual(targets(s, a, 4, 0), [], 'rubble is not a target');

  const h = bare(), g = put(h, 'arty', 0, 3, 0); put(h, 'rifle', 1, 15, 15);
  apply(h, { a: 'move', id: g.id, x: 3, y: 0, then: 'fire', tx: 5, ty: 0 });
  assert.equal(tileAt(h, 5, 0).st, 1);
});

test('a town that falls on a unit costs it two more strength, and it fires back with what is left', () => {
  const s = bare(), u = put(s, 'tank', 0, 4, 0), d = put(s, 'rocket', 1, 5, 0);
  tileAt(s, 5, 0).st = 1; tileAt(s, 5, 0).owner = 1;
  const p = preview(s, u, 4, 0, 5, 0);
  assert.deepEqual(p, { dmg: 49, left: 31, back: 20, mine: 80, shell: 1, st: 0, collapse: true, extra: 20 });
  apply(s, { a: 'move', id: u.id, x: 4, y: 0, then: 'fire', tx: 5, ty: 0 });
  assert.deepEqual([d.hp, u.hp, tileAt(s, 5, 0).t], [31, 80, 'rubble']);
});

test('the falling town can finish a unit off', () => {
  const s = bare(), u = put(s, 'tank', 0, 4, 0); put(s, 'rocket', 1, 5, 0, 60); put(s, 'rifle', 1, 15, 15);
  tileAt(s, 5, 0).st = 1;
  const p = preview(s, u, 4, 0, 5, 0);
  assert.equal(p.left, 0); assert.equal(p.back, 0);
  const es = apply(s, { a: 'move', id: u.id, x: 4, y: 0, then: 'fire', tx: 5, ty: 0 });
  assert.equal(unitAt(s, 5, 0), null); assert.equal(ev(es, 'die').length, 1); assert.equal(u.hp, 100);
});

test('rifle and sniper fire does nothing to a town; factories and headquarters never come down', () => {
  let s = bare(), u = put(s, 'rifle', 0, 4, 0); put(s, 'rifle', 1, 5, 0);
  assert.equal(preview(s, u, 4, 0, 5, 0).shell, 0);
  s = bare(); u = put(s, 'rifle', 0, 4, 0);
  assert.deepEqual(targets(s, u, 4, 0), [], 'riflemen cannot shell an empty town');
  s = bare(); u = put(s, 'tank', 0, 12, 2); put(s, 'rifle', 1, 12, 1);
  assert.equal(tileAt(s, 12, 1).t, 'factory');
  const p = preview(s, u, 12, 2, 12, 1);
  assert.deepEqual([p.shell, p.collapse], [0, false]);
  s = bare(); u = put(s, 'tank', 0, 12, 2);
  assert.deepEqual(targets(s, u, 12, 2), [], 'an empty factory is not a target');
});

test('a side cannot shell its own town, but can shell a neutral or an enemy one', () => {
  const s = bare(), u = put(s, 'tank', 0, 4, 0);
  tileAt(s, 5, 0).owner = 0; assert.deepEqual(targets(s, u, 4, 0), []);
  tileAt(s, 5, 0).owner = 1; assert.equal(targets(s, u, 4, 0).length, 1);
  tileAt(s, 5, 0).owner = -1; assert.equal(targets(s, u, 4, 0).length, 1);
});

test('building: the factory takes the money and the new unit waits a turn', () => {
  const s = newGame();
  assert.ok(canBuild(s, 3, 14, 'rifle')); assert.ok(canBuild(s, 3, 14, 'rocket')); assert.ok(!canBuild(s, 3, 14, 'tank'), 'cannot pay');
  assert.ok(!canBuild(s, 12, 1, 'rifle'), 'not ours'); assert.ok(!canBuild(s, 5, 5, 'rifle'), 'not a factory');
  const es = apply(s, { a: 'build', x: 3, y: 14, type: 'rifle' });
  const u = unitAt(s, 3, 14);
  assert.deepEqual([u.type, u.team, u.hp, u.done], ['rifle', 0, 100, true]);
  assert.equal(s.funds[0], 3000); assert.equal(ev(es, 'build')[0].id, u.id);
  assert.throws(() => apply(s, { a: 'build', x: 3, y: 14, type: 'rifle' }));
  assert.throws(() => apply(s, { a: 'build', x: 3, y: 14, type: 'tank' }));
  assert.throws(() => apply(s, { a: 'build', x: 3, y: 14, type: 'spaceship' }));
});

test('one build a factory a turn, even once the new unit has gone', () => {
  const s = newGame(); s.funds[0] = 9000;
  apply(s, { a: 'build', x: 3, y: 14, type: 'rifle' });
  s.units = s.units.filter(u => !(u.x === 3 && u.y === 14));
  assert.ok(!canBuild(s, 3, 14, 'rifle'));
  apply(s, { a: 'end' }); apply(s, { a: 'end' });
  assert.ok(canBuild(s, 3, 14, 'rifle'));
});

test('the preview is what happens', () => {
  let n = 0;
  const spots = [[3, 3], [0, 0], [2, 0], [5, 0], [14, 1]];   // road, grass, woods, town, headquarters
  for (const a of ORDER) for (const d of ORDER) for (const [ah, dh, k] of [[100, 100, 0], [63, 88, 3], [27, 41, 4], [100, 12, 1], [8, 100, 2]]) {
    if (!BASE[a][d]) continue;
    const s = bare(), dist = UNITS[a].range[0], [tx, ty] = spots[k];
    const ax = tx - dist < 0 || tileAt(s, tx - dist, ty).t === 'river' ? tx + dist : tx - dist;
    const u = put(s, a, 0, ax, ty, ah), v = put(s, d, 1, tx, ty, dh); put(s, 'rifle', 0, 0, 15); put(s, 'rifle', 1, 15, 14);
    const p = preview(s, u, ax, ty, tx, ty), st0 = tileAt(s, tx, ty).st;
    apply(s, { a: 'move', id: u.id, x: ax, y: ty, then: 'fire', tx, ty });
    const u2 = s.units.find(q => q.id === u.id), v2 = s.units.find(q => q.id === v.id);
    assert.equal(v2 ? v2.hp : 0, p.left, `${a} ${ah} on ${d} ${dh} at ${tx},${ty}: defender`);
    assert.equal(u2 ? u2.hp : 0, p.mine, `${a} ${ah} on ${d} ${dh} at ${tx},${ty}: attacker`);
    assert.equal(dh - p.dmg - p.extra, p.left);
    if (tileAt(s, tx, ty).t === 'town') assert.equal(tileAt(s, tx, ty).st, st0 - p.shell);
    n++;
  }
  assert.ok(n >= 100, `${n} attacks`);
});

test('a game survives saving and loading; anything else loads as nothing', () => {
  const s = newGame();
  apply(s, { a: 'build', x: 3, y: 14, type: 'rocket' }); apply(s, { a: 'end' });
  assert.deepEqual(load(save(s)), s);
  for (const junk of ['junk', '{}', '{"v":2}', 'null', '', '[]', JSON.stringify({ ...s, tiles: s.tiles.slice(3) }), JSON.stringify({ ...s, turn: 7 })]) assert.equal(load(junk), null, junk.slice(0, 20));
  assert.equal(load(undefined), null); assert.equal(load(null), null);
});

test('a tank standing on a town that is not its side\'s can step off and shell it', () => {
  const s = bare(), u = put(s, 'tank', 0, 5, 0); put(s, 'rifle', 1, 15, 15);
  assert.deepEqual(targets(s, u, 4, 0), [{ x: 5, y: 0, id: null }], 'from next door, the square it is leaving is an empty town');
  assert.deepEqual(targets(s, u, 5, 0), [], 'but it cannot shell the town it stands in');
  apply(s, { a: 'move', id: u.id, x: 4, y: 0, then: 'fire', tx: 5, ty: 0 });
  assert.equal(tileAt(s, 5, 0).st, 2);
});

test('a save that reads as a game but could not be one is refused', () => {
  const ok = () => JSON.parse(save(newGame()));
  const bad = {
    'two units on a square': s => { s.units[1].x = s.units[0].x; s.units[1].y = s.units[0].y; },
    'a unit in the river': s => { s.units[0].x = 7; s.units[0].y = 0; },
    'a unit between squares': s => { s.units[0].x = 3.5; },
    'a square as text': s => { s.units[0].x = '3'; },
    'two units with one number': s => { s.units[1].id = s.units[0].id; },
    'a next number already used': s => { s.nextId = 1; },
    'an owner who is not playing': s => { s.tiles[5].owner = 7; },
    'capture points below nothing': s => { s.tiles[5].cap = -50; },
    'capture points above the full count': s => { s.tiles[5].cap = 21; },
    'more structure than a town has': s => { s.tiles[5].st = 99; },
    'structure below nothing': s => { s.tiles[5].st = -1; },
    'a factory list of junk': s => { s.built = ['x']; },
    'a factory list off the board': s => { s.built = [999]; },
    'money that is not a number of coins': s => { s.funds[0] = -5; },
    'a day before the first': s => { s.day = 0; },
    'a unit with no strength': s => { s.units[0].hp = 0; },
  };
  assert.notEqual(load(JSON.stringify(ok())), null, 'the untouched save loads');
  for (const [name, f] of Object.entries(bad)) { const s = ok(); f(s); assert.equal(load(JSON.stringify(s)), null, name); }
});
