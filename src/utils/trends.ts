import type { Activity } from '../core/types';
import { summarize } from './summary';

// Treat calendar keys as UTC midnights for arithmetic only. A day is always
// one step here, including across DST and ISO week-year boundaries.
export function shift(day: string, n: number) {
  const d = new Date(day + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function monday(day: string) {
  return shift(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7));
}
export function localToday() {
  const now = new Date();
  return new Date(now.valueOf() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
export type Period = 'week' | 'month' | 'year' | 'recent';

export function trend(activities: Activity[], today: string, period: Period) {
  const [year, month] = today.split('-').map(Number);
  const start = {
    week: monday(today),
    recent: shift(today, -27),
    month: today.slice(0, 7) + '-01',
    year: year + '-01-01',
  }[period];
  const lastMonth = shift(today.slice(0, 7) + '-01', -1);
  const previousStart = {
    week: shift(start, -7),
    recent: shift(start, -28),
    month: lastMonth.slice(0, 7) + '-01',
    year: year - 1 + '-01-01',
  }[period];
  const previousEnd = {
    week: shift(today, -7),
    recent: shift(today, -28),
    month: previousStart.slice(0, 8) + today.slice(-2),
    year: year - 1 + today.slice(4),
  }[period];
  const current: Activity[] = [];
  const previous: Activity[] = [];
  const buckets = new Map<string, Activity[]>();
  const monthly = period === 'year';
  const end = monthly
    ? year + '-12-31'
    : period === 'week'
      ? shift(start, 6)
      : period === 'month'
        ? new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
        : today;
  for (let d = start; d <= end; d = shift(d, 1)) {
    const key = monthly ? d.slice(0, 7) : d;
    if (!buckets.has(key)) buckets.set(key, []);
  }
  for (const a of activities) {
    const day = a.start_date_local.slice(0, 10);
    if (day >= start && day <= today) {
      current.push(a);
      buckets.get(monthly ? day.slice(0, 7) : day)?.push(a);
    }
    if (day >= previousStart && day <= previousEnd) previous.push(a);
  }
  return {
    start,
    stats: summarize(current),
    previous: summarize(previous),
    bars: [...buckets].map(([key, runs]) => ({
      key,
      runs,
      km: summarize(runs).distance / 1000,
    })),
  };
}

function streak(keys: string[], step: number, today: string) {
  const ordered = [...new Set(keys)].sort();
  let current = 0,
    longest = 0;
  for (const [i, day] of ordered.entries()) {
    current = i && shift(ordered[i - 1], step) === day ? current + 1 : 1;
    longest = Math.max(longest, current);
  }
  if (ordered.length && ordered[ordered.length - 1] < shift(today, -step))
    current = 0;
  return { current, longest };
}

export function consistency(activities: Activity[], today: string) {
  const days = activities
    .map((a) => a.start_date_local.slice(0, 10))
    .filter((d) => d <= today);
  return {
    days: streak(days, 1, today),
    weeks: streak(days.map(monday), 7, monday(today)),
  };
}
