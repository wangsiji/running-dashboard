import { memo, useRef, useState, useEffect } from 'react';
import type { Activity } from '../core/types';
import { getAvailableYears } from '../core/hooks/useActivities';
import { useLocale } from '../core/hooks/useLocale';
import { exportCard } from '../utils/exportCard';
import { summarize } from '../utils/summary';
import { shift, monday } from '../utils/trends';

function YearGrid({
  year,
  runs,
  select,
  split,
}: {
  year: number;
  runs: Activity[];
  split: boolean;
  select: (a: Activity[]) => void;
}) {
  const zh = useLocale().locale === 'zh';
  const days = new Map<string, Activity[]>();
  for (const a of runs) {
    const key = a.start_date_local.slice(0, 10);
    if (!days.has(key)) days.set(key, []);
    days.get(key)!.push(a);
  }
  const cells = [];
  const january = monday(year + '-01-01');
  const july = monday(year + '-07-01');
  let columns = 0;

  for (let i = 0; ; i++) {
    const key = shift(january, i);
    if (key > year + '-12-31') break;
    if (key < year + '-01-01') continue;
    const list = days.get(key) ?? [];
    const km = list.reduce((sum, a) => sum + a.distance, 0) / 1000;
    const title = key + ' · ' + km.toFixed(2) + ' km';
    const second = split && key >= year + '-07-01';
    const col =
      2 +
      Math.floor(
        (Date.parse(key) - Date.parse(second ? july : january)) / 604800000
      );
    const offset = second ? 8 : 0;
    columns = Math.max(columns, col - 1);
    if (key.endsWith('-01')) {
      const month = Number(key.slice(5, 7));
      cells.push(
        <span
          className={second ? 'second-half' : ''}
          key={'m' + month}
          style={{ gridRow: 1 + offset, gridColumn: col }}
        >
          {zh
            ? month + '月'
            : 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[
                month - 1
              ]}
        </span>
      );
    }
    cells.push(
      <button
        key={key}
        className="heatmap-day"
        style={{ gridRow: (i % 7) + 2 + offset, gridColumn: col }}
        data-level={!km ? 0 : km < 5 ? 1 : km < 10 ? 2 : km < 20 ? 3 : 4}
        title={title}
        aria-label={title}
        disabled={!list.length}
        onClick={() => select(list)}
      />
    );
  }
  return (
    <div
      className="heat-grid"
      style={{
        gridTemplateColumns: `17px repeat(${columns},minmax(0,1fr))`,
      }}
    >
      {(split ? [0, 8] : [0]).map((offset) =>
        (zh ? ['一', '三', '五', '日'] : ['M', 'W', 'F', 'S']).map((d, i) => (
          <span
            key={d + offset}
            style={{ gridColumn: 1, gridRow: i * 2 + 2 + offset }}
          >
            {d}
          </span>
        ))
      )}
      {cells}
    </div>
  );
}

export const ContributionHeatmap = memo(function ContributionHeatmap({
  activities,
  onSelectActivity,
}: {
  activities: Activity[];
  onSelectActivity: (a: Activity) => void;
}) {
  const { t, locale } = useLocale();
  const zh = locale === 'zh';
  const years = getAvailableYears(activities);
  const [year, setYear] = useState<number | null>(years[0] ?? null);
  const [choices, setChoices] = useState<Activity[]>([]);
  const ref = useRef<HTMLElement>(null);
  const [split, setSplit] = useState(false);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setSplit(entry.contentRect.width < 660)
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState('');
  async function save() {
    if (!ref.current) return;
    setBusy(true);
    try {
      setUrl(
        await exportCard(ref.current, 'heatmap-' + (year ?? 'all') + '.png')
      );
    } catch {
      setUrl('error');
    } finally {
      setBusy(false);
    }
  }
  const stats = summarize(
    activities.filter(
      (a) => !year || a.start_date_local.startsWith(String(year))
    )
  );
  return (
    <section ref={ref} className="panel heatmap-card">
      <div className="panel-head">
        <h2>{zh ? '跑步热力图' : 'Run heatmap'}</h2>
        <span className="export-year">{year ?? t('all')}</span>
        <div data-export-hidden className="flex items-center gap-2">
          <select
            className="field"
            value={year ?? ''}
            aria-label={zh ? '热力图年份' : 'Heatmap year'}
            onChange={(e) => {
              setYear(Number(e.target.value) || null);
              setChoices([]);
              setUrl('');
            }}
          >
            <option value="">{t('all')}</option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
          <button
            data-export-hidden
            disabled={busy}
            onClick={save}
            title={zh ? '导出图片' : 'Export image'}
            aria-label={zh ? '导出图片' : 'Export image'}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5" />
            </svg>
          </button>
        </div>
      </div>
      <div
        className="heat-scroll"

        key={year ?? 'all'}
      >
        {(year ? [year] : years).map((y) => {
          const runs = activities.filter((a) =>
            a.start_date_local.startsWith(String(y))
          );
          return (
            <div key={y}>
              {!year && (
                <p>
                  {y} · {(summarize(runs).distance / 1000).toFixed(1)} km
                </p>
              )}
              <YearGrid
                split={split}
                runs={runs}
                year={y}
                select={(list) => {
                  setChoices(list.length > 1 ? list : []);
                  if (list.length === 1) onSelectActivity(list[0]);
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="heat-info">
        <span>
          {stats.days} {zh ? '天' : 'days'} · {stats.count} {zh ? '次' : 'runs'}{' '}
          · {(stats.distance / 1000).toFixed(1)} km
        </span>
        <div className="heat-legend">
          {[0, 1, 2, 3, 4].map((n) => (
            <span key={n}>
              <i data-level={n} />
              {['0', '<5', '5+', '10+', '20+'][n]}
            </span>
          ))}{' '}
          km
        </div>
      </div>
      {choices.length > 1 && (
        <div className="efforts" data-export-hidden>
          {choices.map((a) => (
            <button key={a.run_id} onClick={() => onSelectActivity(a)}>
              {a.start_date_local.slice(5, 16).replace('T', ' ')} ·{' '}
              {(a.distance / 1000).toFixed(2)} km
            </button>
          ))}
        </div>
      )}
      {url && (
        <div data-export-hidden role="status">
          {url === 'error' ? (
            zh ? (
              '导出失败，请重试'
            ) : (
              'Export failed'
            )
          ) : (
            <a href={url} download="heatmap.png">
              {zh ? '下载图片' : 'Download image'}
            </a>
          )}
        </div>
      )}
    </section>
  );
});
