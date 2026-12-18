// Keeping a game between visits: node --test "tests/tac/*.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, apply } from '../../js/tac/rules.js';
import { nextAction } from '../../js/tac/ai.js';
import { pack, unpack } from '../../js/tac/store.js';

test('a game and how it is being played come back as they went in', () => {
  const s = newGame(); for (let i = 0; i < 40; i++) apply(s, nextAction(s));
  assert.deepEqual(unpack(pack(s, '2p')), { state: s, mode: '2p' });
  assert.deepEqual(unpack(pack(s, 'ai')), { state: s, mode: 'ai' });
});

test('a town that fell stays fallen', () => {
  const s = newGame(); s.tiles[5] = { t: 'rubble', owner: -1, cap: 20, st: 0 };
  assert.equal(unpack(pack(s, 'ai')).state.tiles[5].t, 'rubble');
});

test('a damaged save, or one from another version, is no game at all', () => {
  const s = newGame(), good = pack(s, 'ai');
  for (const bad of [null, undefined, '', 'junk', '{}', '[]', 'null', good.slice(0, good.length >> 1), JSON.stringify({ v: 2, mode: 'ai', state: s }),
    JSON.stringify({ v: 1, mode: 'ai', state: { ...s, v: 9 } }), JSON.stringify({ v: 1, mode: 'ai', state: { ...s, units: [{ id: 1 }] } }), JSON.stringify({ v: 1, mode: 'ai' })]) assert.equal(unpack(bad), null, String(bad).slice(0, 30));
});

test('an unknown way of playing falls back to the computer', () => {
  const s = newGame(), o = JSON.parse(pack(s, 'ai')); o.mode = 'hotseat';
  assert.equal(unpack(JSON.stringify(o)).mode, 'ai');
});
