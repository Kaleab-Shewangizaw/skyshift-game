import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from '../day.ts';
import {
  TARGET,
  boardStats,
  formatBoard,
  generateBoard,
  generateDetailed,
  parseBoard,
} from './board.ts';
import { cellAt, simulate, type Board } from './sim.ts';

const at = (x: number, y: number) => cellAt(x, y)!;
const order = (board: Board, tap: number) =>
  simulate(board, tap).events.map((e) => [e.t, e.cell]);
const hit = (board: Board, tap: number) =>
  new Set(simulate(board, tap).events.map((e) => e.cell));

void test('domino topples into the next cell in its facing only', () => {
  const b = parseBoard(['D> D> D> Dv', '.  .  .  D<', 'D> .  .  . ']);
  assert.deepEqual(order(b, at(0, 0)), [
    [0, at(0, 0)],
    [1, at(1, 0)],
    [2, at(2, 0)],
    [3, at(3, 0)],
    [4, at(3, 1)],
  ]);
  // (3,1) faces west into empty cells: the chain ends there.
  const r = simulate(b, at(0, 0));
  assert.equal(r.triggered, 5);
  assert.equal(r.total, 6);
  assert.equal(r.percent, 83);
  // A domino facing away doesn't pass the chain back.
  assert.equal(simulate(b, at(1, 0)).triggered, 4);
});

void test('a fallen domino blocks and is not triggered twice', () => {
  const b = parseBoard(['D> D<']);
  const r = simulate(b, at(0, 0));
  assert.equal(r.triggered, 2);
  assert.equal(r.events.length, 2);
});

void test('barrel explodes all 8 neighbours', () => {
  const b = parseBoard(['D^ D^ D^', 'D^ B  D^', 'D^ D^ D^', '.  .  .  D^']);
  const r = simulate(b, at(1, 1));
  assert.equal(r.triggered, 9);
  assert.ok(r.events.slice(1).every((e) => e.t === 1));
  assert.ok(!hit(b, at(1, 1)).has(at(3, 3)));
});

void test('barrels chain into barrels', () => {
  const b = parseBoard(['B  B  .  B']);
  assert.equal(simulate(b, at(0, 0)).triggered, 2);
});

void test('ball rolls until blocked and triggers what it hits', () => {
  const b = parseBoard(['O> .  .  .  B', '.  .  .  .  .  D>']);
  const r = simulate(b, at(0, 0));
  const ball = r.events[0];
  assert.equal(ball?.kind, 'ball');
  assert.ok(ball?.kind === 'ball' && ball.to === at(3, 0));
  assert.ok(ball?.kind === 'ball' && ball.until === 4);
  // Barrel goes off the tick after the ball stops, and catches the domino.
  assert.deepEqual(
    r.events.slice(1).map((e) => [e.t, e.cell]),
    [
      [5, at(4, 0)],
      [6, at(5, 1)],
    ]
  );
});

void test('ball stops at the edge, at crates and at fallen pieces', () => {
  const edge = simulate(parseBoard(['.  O<']), at(1, 0));
  assert.ok(edge.events[0]?.kind === 'ball' && edge.events[0].to === at(0, 0));
  const crate = parseBoard(['O> .  C  B']);
  assert.equal(simulate(crate, at(0, 0)).triggered, 1);
});

void test('ball rolls through cleared cells', () => {
  // The barrel clears (2,0) and triggers the ball, which rolls past the crater.
  const b = parseBoard(['.  O> B  .  .  D>', '.  .  .  .  .  . ']);
  const r = simulate(b, at(2, 0));
  assert.equal(r.triggered, 3);
  const ball = r.events.find((e) => e.kind === 'ball');
  assert.ok(ball?.kind === 'ball' && ball.to === at(4, 0));
});

void test('fuse burns along connected fuse cells and lights what it touches', () => {
  const b = parseBoard(['F  F  F  .  .', '.  .  F  .  . ', '.  .  F  D> B']);
  assert.deepEqual(order(b, at(0, 0)), [
    [0, at(0, 0)],
    [1, at(1, 0)],
    [2, at(2, 0)],
    [3, at(2, 1)],
    [4, at(2, 2)],
    [5, at(3, 2)],
    [6, at(4, 2)],
  ]);
});

void test('crate is inert: never triggered and not counted', () => {
  const b = parseBoard(['B  C  D>']);
  const r = simulate(b, at(0, 0));
  assert.equal(r.triggered, 1);
  assert.equal(r.total, 2);
  assert.equal(simulate(b, at(1, 0)).triggered, 0);
});

void test('glass breaks and passes the chain straight through', () => {
  const b = parseBoard(['D> G  G  B']);
  assert.equal(simulate(b, at(0, 0)).triggered, 4);
  // Diagonal pass-through from a barrel blast.
  const d = parseBoard(['B  .  .', '.  G  .', '.  .  D>']);
  assert.equal(simulate(d, at(0, 0)).triggered, 3);
  // Lit directly, glass just breaks.
  assert.equal(simulate(parseBoard(['G  B']), at(0, 0)).triggered, 1);
});

void test('tapping an empty cell or a crate does nothing', () => {
  const b = parseBoard(['C  .  B']);
  assert.equal(simulate(b, at(0, 0)).percent, 0);
  assert.equal(simulate(b, at(1, 0)).percent, 0);
});

void test('the same date always gives the same board', () => {
  for (const d of ['2026-11-25', '2026-12-08', '2027-03-01'])
    assert.deepEqual(
      formatBoard(generateBoard(d)),
      formatBoard(generateDetailed(d).board)
    );
  assert.notDeepEqual(
    formatBoard(generateBoard('2026-11-25')),
    formatBoard(generateBoard('2026-11-26'))
  );
});

void test('daily boards meet the puzzle targets', () => {
  for (let i = 0; i < 60; i++) {
    const d = addDays('2026-11-25', i);
    const s = boardStats(generateBoard(d));
    const where = `${d}: best ${s.best}, mean ${s.mean.toFixed(1)}, ${s.bestTaps.length} best taps`;
    assert.ok(s.best >= TARGET.minBest, where);
    assert.ok(s.mean >= TARGET.meanLow && s.mean <= TARGET.meanHigh, where);
    assert.ok(s.bestTaps.length <= TARGET.maxBestTaps, where);
  }
});
