import { memo, useMemo, useState } from 'react';
import type { Activity } from '../core/types';
import { formatPace } from '../core/hooks/useActivities';
import { useLocale } from '../core/hooks/useLocale';
import { DEFAULT_GOAL } from '../core/config';
import { consistency, localToday, trend, type Period } from '../utils/trends';
import { clockTime } from '../utils/time';

const periods = [
  ['week', '本周', 'Week', '上周同期', 'last week to date'],
  ['recent', '近 28 天', '28 days', '前 28 天', 'prior 28 days'],
  ['month', '本月', 'Month', '上月同期', 'last month to date'],
  ['year', '今年', 'Year', '去年同期', 'last year to date'],
] as const;

export function StatsCards({
  activities,
  onSelectDate,
}: {
  activities: Activity[];
  onSelectDate: (key: string) => void;
}) {
  const { locale } = useLocale();
  const zh = locale === 'zh';
  const [period, setPeriod] = useState<Period>('recent');
  const [hover, setHover] = useState<string | null>(null);
  const today = localToday();
  const { stats, previous, bars, start } = useMemo(
    () => trend(activities, today, period),
    [activities, today, period]
  );
  const current = periods.find((p) => p[0] === period)!;
  const diff = (stats.distance - previous.distance) / 1000;
  const max = Math.max(...bars.map((b) => b.km), 1);
  const step = max > 30 ? 10 : max > 12 ? 5 : 2;
  const ceiling = Math.ceil(max / step) * step;
  const bar = bars.find((b) => b.key === hover);
  const metrics = [
    [zh ? '跑步次数' : 'Runs', stats.count, zh ? '次' : 'runs'],
    [zh ? '跑步天数' : 'Active days', stats.days, zh ? '天' : 'days'],
    [zh ? '总时长' : 'Time', clockTime(stats.seconds), ''],
    [zh ? '平均配速' : 'Avg pace', formatPace(stats.speed), '/km'],
    [
      zh ? '平均心率' : 'Avg HR',
      stats.heartRate ? Math.round(stats.heartRate) : '—',
      'bpm',
    ],
  ];
  return (
    <section className="panel trend-panel">
      <div className="panel-head">
        <h2>{zh ? '跑量趋势' : 'Distance'}</h2>
        <div
          className="segments"
          role="group"
          aria-label={zh ? '跑量周期' : 'Period'}
        >
          {periods.map(([id, cn, en]) => (
            <button
              key={id}
              aria-pressed={period === id}
              onClick={() => {
                setPeriod(id);
                setHover(null);
              }}
            >
              {zh ? cn : en}
            </button>
          ))}
        </div>
      </div>
      <div className="trend-figures">
        <div className="main-total">
          <strong>{(stats.distance / 1000).toFixed(2)}</strong> km
        </div>
        <dl className="trend-metrics">
          {metrics.map(([name, value, unit]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                {value} <small>{unit}</small>
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="trend-caption">
        {bar ? (
          <b>
            {bar.key} · {bar.km.toFixed(2)} km · {bar.runs.length}{' '}
            {zh ? '次' : 'runs'}
          </b>
        ) : (
          <span>
            {start.slice(5).replace('-', '/')} –{' '}
            {today.slice(5).replace('-', '/')}
          </span>
        )}
        <span>
          {zh ? '较 ' : ''}
          {current[zh ? 3 : 4]}{' '}
          {previous.count ? (
            <strong>
              {diff > 0 ? '+' : ''}
              {diff.toFixed(2)} km
            </strong>
          ) : (
            '—'
          )}
        </span>
      </div>
      <div className="chart" onMouseLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((x) => (
          <div key={x} className="chart-rule" style={{ bottom: x * 100 + '%' }}>
            <span>{ceiling * x}</span>
          </div>
        ))}
        {bars.map(({ key, runs, km }, i) => {
          const title = key + ' · ' + km.toFixed(2) + ' km';
          const label =
            period === 'week'
              ? zh
                ? '一二三四五六日'[i]
                : ['M', 'T', 'W', 'T', 'F', 'S', 'S'][i]
              : period === 'year'
                ? String(i + 1)
                : i === bars.length - 1 ||
                    (i % 5 === 0 && bars.length - 1 - i >= 5)
                  ? key.slice(5).replace('-', '/')
                  : '';
          const future = key > today;
          return (
            <button
              key={key}
              className="chart-bar"
              aria-label={title}
              title={title}
              disabled={!runs.length}
              onClick={() => onSelectDate(key)}
              onMouseEnter={() => setHover(key)}
              onFocus={() => setHover(key)}
              onBlur={() => setHover(null)}
            >
              <i
                style={{
                  height: (km / ceiling) * 100 + '%',
                  opacity: future ? 0 : 1,
                }}
              />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export const Goals = memo(function Goals({
  activities,
}: {
  activities: Activity[];
}) {
  const zh = useLocale().locale === 'zh';
  const today = localToday();
  const { days, weeks } = consistency(activities, today);
  const time = DEFAULT_GOAL.unit === 'time';
  return (
    <section className="panel">
      <h2>{zh ? '里程与坚持' : 'Goals & streaks'}</h2>
      {(
        [
          ['week', DEFAULT_GOAL.weekly],
          ['month', DEFAULT_GOAL.monthly],
          ['year', DEFAULT_GOAL.yearly],
        ] as const
      ).map(([period, goal]) => {
        const stats = trend(activities, today, period).stats;
        const value = time ? stats.seconds / 60 : stats.distance / 1000;
        return (
          <div key={period} className="goal">
            <div>
              {periods.find((x) => x[0] === period)![zh ? 1 : 2]}
              <span>
                <b>{value.toFixed(1)}</b> / {goal} {time ? 'min' : 'km'}
              </span>
            </div>
            {goal > 0 && (
              <progress
                value={Math.min(value, goal)}
                max={goal}
                aria-label={period}
              />
            )}
          </div>
        );
      })}
      <p className="streak">
        {zh ? '连续' : 'Current'} {days.current} {zh ? '天' : 'days'} ·{' '}
        {weeks.current} {zh ? '周' : 'weeks'}{' '}
        <span>
          {zh ? '最长' : 'Best'} {days.longest} {zh ? '天' : 'd'} ·{' '}
          {weeks.longest} {zh ? '周' : 'wk'}
        </span>
      </p>
    </section>
  );
});
