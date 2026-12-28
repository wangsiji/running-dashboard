import { useEffect, useMemo, useState } from 'react';
import type { Activity } from '../core/types';
import {
  formatPace,
  extractProvince,
  getAvailableYears,
} from '../core/hooks/useActivities';
import { useLocale } from '../core/hooks/useLocale';
import { clockTime, parseMovingTime } from '../utils/time';
import { summarize } from '../utils/summary';
import { dateRangeError, inDateRange } from '../utils/dateRange';
import { place } from './ProfileCard';

const PAGE_SIZE = 14;
function exportCSV(rows: Activity[], zh: boolean) {
  const header = zh
    ? '日期,地点,距离(km),用时(s),配速(/km),心率(bpm),爬升(m)'
    : 'Date,Place,Distance(km),Time(s),Pace(/km),HR(bpm),Ascent(m)';
  const lines = rows.map((a) =>
    [
      a.start_date_local,
      place(a, zh),
      a.distance / 1000,
      parseMovingTime(a.moving_time),
      formatPace(a.average_speed),
      a.average_heartrate,
      a.elevation_gain,
    ]
      .map(
        (value) =>
          '"' +
          String(value ?? '')
            .replace(/^[=+@-]/, "'$&")
            .replaceAll('"', '""') +
          '"'
      )
      .join(',')
  );
  const link = document.createElement('a');
  link.download = 'runs.csv';
  link.href = URL.createObjectURL(
    new Blob(['\uFEFF' + [header, ...lines].join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    })
  );
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export function ActivityLog({
  activities,
  initial,
  province,
  onReset,
  onSelectActivity,
  onFilterChange,
}: {
  activities: Activity[];
  initial: string;
  province: string | null;
  onReset: () => void;
  onSelectActivity: (a: Activity) => void;
  onFilterChange: (rows: Activity[]) => void;
}) {
  const { t, locale } = useLocale();
  const zh = locale === 'zh';
  const [page, setPage] = useState(0);
  const [year, setYear] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const rangeError = dateRangeError(from, to);
  const [query, setQuery] = useState(initial);
  const [distance, setDistance] = useState(0);
  const [sort, setSort] = useState('date');
  const rows = useMemo(
    () =>
      activities
        .filter(
          (a) =>
            (!province || extractProvince(a.location_country) === province) &&
            a.start_date_local.startsWith(year) &&
            inDateRange(a.start_date_local.slice(0, 10), from, to) &&
            a.distance >= distance * 1000 &&
            [a.start_date_local, a.location_country, a.name, place(a, zh)]
              .join(' ')
              .toLowerCase()
              .includes(query.trim().toLowerCase())
        )
        .sort((a, b) =>
          sort === 'date'
            ? b.start_date_local.localeCompare(a.start_date_local)
            : sort === 'distance'
              ? b.distance - a.distance
              : sort === 'pace'
                ? b.average_speed - a.average_speed
                : parseMovingTime(b.moving_time) -
                  parseMovingTime(a.moving_time)
        ),
    [activities, province, year, distance, query, sort, zh, from, to]
  );
  useEffect(() => {
    onFilterChange(rows);
  }, [rows, onFilterChange]);
  const stats = summarize(rows);
  const total = Math.ceil(rows.length / PAGE_SIZE);
  const currentPage = Math.min(page, Math.max(0, total - 1));
  function reset() {
    setQuery('');
    setDistance(0);
    setYear('');
    setFrom('');
    setTo('');
    setPage(0);
    onReset();
  }
  return (
    <section className="panel activity-log-card" aria-label={t('activityLog')}>
      <div className="panel-head">
        <h2>{t('activityLog')}</h2>
        <button onClick={() => exportCSV(rows, zh)} disabled={!rows.length}>
          {zh ? '导出 CSV' : 'Export CSV'} ↓
        </button>
      </div>
      <div className="filters" onChange={() => setPage(0)}>
        <input
          className="field"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={zh ? '搜索记录' : 'Search log'}
          placeholder={zh ? '搜索城市、省份或日期' : 'City, province or date'}
        />
        <select
          className="field"
          aria-label={zh ? '记录年份' : 'Year'}
          value={year}
          onChange={(e) => setYear(e.target.value)}
        >
          <option value="">{zh ? '全部年份' : 'Year'}</option>
          {getAvailableYears(activities).map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
        <select
          className="field"
          aria-label={zh ? '距离筛选' : 'Distance'}
          value={distance}
          onChange={(e) => setDistance(Number(e.target.value))}
        >
          <option value="0">{zh ? '全部距离' : 'Distance'}</option>
          {[5, 10, 20, 40].map((n) => (
            <option value={n} key={n}>
              {n} km+
            </option>
          ))}
        </select>
        <select
          className="field"
          aria-label={zh ? '排序' : 'Sort'}
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          {['date', 'distance', 'pace', 'time'].map((s, i) => (
            <option key={s} value={s}>
              {
                (zh
                  ? ['最新', '最远', '最快', '最久']
                  : ['Latest', 'Longest', 'Fastest', 'Time'])[i]
              }
            </option>
          ))}
        </select>
      </div>
      <div className="date-filters" onChange={() => setPage(0)}>
        <label>
          {zh ? '开始日期' : 'From date'}
          <input
            className="field"
            type="date"
            value={from}
            max={to || undefined}
            aria-invalid={!!rangeError}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          {zh ? '结束日期' : 'To date'}
          <input
            className="field"
            type="date"
            value={to}
            min={from || undefined}
            aria-invalid={!!rangeError}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
      </div>
      {rangeError && (
        <p className="date-error" role="alert">
          {rangeError === 'reversed'
            ? zh
              ? '开始日期不能晚于结束日期'
              : 'The start date must not be after the end date'
            : zh
              ? '请输入有效日期'
              : 'Enter a valid date'}
        </p>
      )}
      <div className="result-count" aria-live="polite">
        {province} {rows.length} {zh ? '次' : 'runs'} ·{' '}
        {(stats.distance / 1000).toFixed(2)} km · {formatPace(stats.speed)} /km
        {query || distance || year || province || from || to ? (
          <button onClick={reset}>{zh ? '清除筛选' : 'Clear'}</button>
        ) : null}
      </div>
      <div className="log-row labels">
        {['date', 'location', 'distance', 'duration', 'pace', 'hr'].map((k) => (
          <span key={k}>{t(k)}</span>
        ))}
      </div>
      {rows
        .slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE)
        .map((a) => (
          <button
            className="log-row"
            key={a.run_id}
            onClick={() => onSelectActivity(a)}
          >
            <time>
              {a.start_date_local.slice(0, 10)}{' '}
              <small>{a.start_date_local.slice(11, 16)}</small>
            </time>
            <span>{place(a, zh)}</span>
            <b>
              {(a.distance / 1000).toFixed(2)} <small>km</small>
            </b>
            <span>{clockTime(parseMovingTime(a.moving_time))}</span>
            <span>
              {formatPace(a.average_speed)} <small>/km</small>
            </span>
            <span>
              {a.average_heartrate ? Math.round(a.average_heartrate) : '—'}{' '}
              <small>bpm</small>
            </span>
          </button>
        ))}
      {!rows.length && (
        <p className="p-8 text-center">
          {zh ? '没有符合条件的记录' : 'No matching runs'}
        </p>
      )}
      {total > 1 && (
        <div className="pagination">
          <button
            onClick={() => setPage(currentPage - 1)}
            disabled={!currentPage}
          >
            {zh ? '上一页' : 'Previous'}
          </button>
          {currentPage + 1} / {total}
          <button
            onClick={() => setPage(currentPage + 1)}
            disabled={currentPage >= total - 1}
          >
            {zh ? '下一页' : 'Next'}
          </button>
        </div>
      )}
    </section>
  );
}
