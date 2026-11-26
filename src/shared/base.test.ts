import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, dayNumber, isDateKey, utcDateKey } from './day.ts';
import { parsePostMeta, postTitle } from './games.ts';
import { shareText } from './share.ts';
import { parseSubmitRequest } from './validate.ts';

void test('date keys are UTC days', () => {
  assert.equal(utcDateKey(Date.UTC(2026, 10, 25, 23, 59)), '2026-11-25');
  assert.equal(utcDateKey(Date.UTC(2026, 10, 26, 0, 0)), '2026-11-26');
  assert.ok(isDateKey('2026-02-28'));
  assert.ok(!isDateKey('2026-02-30'));
  assert.ok(!isDateKey('2026-2-3'));
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

void test('day numbers and titles', () => {
  assert.equal(dayNumber('2026-11-25'), 1);
  assert.equal(dayNumber('2026-12-05'), 11);
  assert.equal(
    postTitle('highwater', '2026-11-25'),
    'Highwater · Day 1 · 👤 Shadow Day'
  );
});

void test('post meta parsing', () => {
  assert.deepEqual(
    parsePostMeta({ game: 'highwater', dateKey: '2026-11-25' }),
    {
      game: 'highwater',
      dateKey: '2026-11-25',
    }
  );
  assert.equal(parsePostMeta({ game: 'chess', dateKey: '2026-11-25' }), null);
  assert.equal(parsePostMeta(undefined), null);
});

void test('submit requests are validated', () => {
  const ok = parseSubmitRequest({
    dateKey: '2026-11-25',
    input: { game: 'highwater', dropTimes: [0, 700, 1500] },
  });
  assert.deepEqual(ok?.input, { game: 'highwater', dropTimes: [0, 700, 1500] });
  for (const dropTimes of [
    [0, 0],
    [500, 100],
    [1.5],
    [-1],
    Array.from({ length: 26 }, (_, i) => i * 1000),
  ])
    assert.equal(
      parseSubmitRequest({
        dateKey: '2026-11-25',
        input: { game: 'highwater', dropTimes },
      }),
      null,
      JSON.stringify(dropTimes)
    );
  assert.equal(
    parseSubmitRequest({
      dateKey: 'x',
      input: { game: 'highwater', dropTimes: [] },
    }),
    null
  );
});

void test('share text', () => {
  assert.equal(
    shareText(
      '2026-11-25',
      {
        game: 'highwater',
        dropTimes: [],
        outcome: 'survived',
        height: 51.6,
        score: 52.1,
        bestCombo: 7,
        standing: 22,
        dropped: 25,
      },
      { rank: 4, players: 40, beatPct: 92 }
    ),
    'Highwater · Day 1 · 👤 shadow · Pip climbed 52m · survived · #4'
  );
});
