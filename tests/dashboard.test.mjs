import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: 'custom',
});
after(() => server.close());
const { summarize, summaryKey } = await server.ssrLoadModule(
  '/src/utils/summary.ts'
);
const { trend, consistency } = await server.ssrLoadModule(
  '/src/utils/trends.ts'
);
const { parseMovingTime, clockTime } =
  await server.ssrLoadModule('/src/utils/time.ts');
const { inDateRange, dateRangeError } = await server.ssrLoadModule(
  '/src/utils/dateRange.ts'
);
const run = (date, seconds = 300, heart = 150, distance = 1000) => ({
  start_date_local: date + ' 12:00:00',
  moving_time: seconds,
  average_heartrate: heart,
  distance,
});

test('Aggregation uses moving time, skips missing observations, preserves fractions', () => {
  const s = summarize([
    run('2026-10-01', 60, 120),
    run('2026-10-01', 180, 160),
    run('2026-10-02', 60, null),
    run('2026-10-03', 0, 190),
  ]);
  assert.equal(s.count, 4);
  assert.equal(s.days, 3);
  assert.equal(s.speed, 10);
  assert.equal(s.heartRate, 150);
  assert.equal(parseMovingTime('1 day, 01:02:03.5'), 90123.5);
  assert.equal(clockTime(3599.9), '1:00:00');
  assert.equal(summarize([]).heartRate, null);
});

test('ISO weeks spanning New Year are counted once and weeks begin on Monday', () => {
  const runs = [
    '2025-12-28',
    '2025-12-29',
    '2026-01-01',
    '2026-01-04',
    '2026-01-05',
  ].map((d) => run(d));
  assert.equal(summaryKey('2025-12-29', 'week'), '2026-W01');
  assert.deepEqual(consistency(runs, '2026-01-05').weeks, {
    current: 3,
    longest: 3,
  });
  assert.deepEqual(consistency(runs, '2026-01-19').weeks, {
    current: 0,
    longest: 3,
  });
  const week = trend(runs, '2026-01-01', 'week');
  assert.equal(week.start, '2025-12-29');
  assert.equal(week.stats.count, 2);
  assert.equal(week.previous.count, 0);
  assert.equal(week.bars.length, 7);
});

test('Calendar comparisons include leap days and no future activities', () => {
  const runs = [
    '2024-02-29',
    '2024-03-01',
    '2024-03-02',
    '2025-03-01',
    '2025-03-02',
  ].map((d) => run(d));
  assert.equal(trend(runs, '2025-03-01', 'year').previous.count, 2);
  assert.equal(trend(runs, '2024-03-31', 'month').previous.count, 1);
  assert.equal(trend(runs, '2024-02-29', 'month').bars.length, 29);
  assert.equal(trend(runs, '2025-03-01', 'recent').stats.count, 1);
  assert.equal(trend(runs, '2025-03-01', 'recent').bars.length, 28);
});

test('Published archive contains unique ordered runs, without synthetic indoor routes or street addresses', () => {
  const runs = JSON.parse(readFileSync('data/activities.json', 'utf8'));
  assert.ok(runs.length);
  assert.equal(new Set(runs.map((a) => a.run_id)).size, runs.length);
  for (const [i, a] of runs.entries()) {
    assert.equal(a.type, 'Run');
    assert.ok(a.distance > 0 && parseMovingTime(a.moving_time) > 0);
    if (i) assert.ok(a.start_date_local >= runs[i - 1].start_date_local);
    if (a.subtype === 'indoor')
      assert.ok(!a.summary_polyline && !a.location_country);
    for (const part of (a.location_country || '').split(', ').filter(Boolean))
      assert.match(
        part,
        /^[\u4e00-\u9fff]{1,14}(市|省|自治区|自治州|特别行政区)$/
      );
  }
});

test('Date ranges include both endpoints and preserve recorded local calendar days', () => {
  assert.equal(inDateRange('2024-02-29', '2024-02-01', '2024-02-29'), true);
  assert.equal(inDateRange('2024-03-01', '2024-02-01', '2024-02-29'), false);
  assert.equal(inDateRange('2024-02-01', '2024-02-01', ''), true);
  assert.equal(inDateRange('2024-01-31', '2024-02-01', ''), false);
  assert.equal(inDateRange('2024-02-29', '', '2024-02-29'), true);
  assert.equal(inDateRange('2024-02-29', '', ''), true);
  assert.equal(inDateRange('2025-02-29', '', ''), false);
  assert.equal(dateRangeError('2025-03-01', '2025-02-28'), 'reversed');
  assert.equal(dateRangeError('2025-02-29', ''), 'invalid');
  assert.equal(inDateRange('2025-02-28', '2025-03-01', '2025-02-28'), false);
});
