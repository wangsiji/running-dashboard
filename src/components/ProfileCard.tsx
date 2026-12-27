import { useMemo, useRef, useEffect, useState } from 'react';
import * as polyline from '@mapbox/polyline';
import type { Activity } from '../core/types';
import { formatPace, formatPlace } from '../core/hooks/useActivities';
import { useLocale } from '../core/hooks/useLocale';
import { clockTime, parseMovingTime } from '../utils/time';
import { RouteMap } from './RouteMap';
import { ErrorBoundary } from './ErrorBoundary';
import { useTheme } from '../core/theme';

export function place(a: Activity, zh: boolean) {
  return a.subtype === 'indoor'
    ? zh
      ? '室内跑'
      : 'Indoor run'
    : formatPlace(a.location_country) || (zh ? '跑步' : 'Run');
}
export function RouteSketch({ activity }: { activity: Activity }) {
  const zh = useLocale().locale === 'zh';
  const line = useMemo(() => {
    if (!activity.summary_polyline) return [];
    const coords = polyline.decode(activity.summary_polyline);
    if (coords.length < 2) return [];
    const cos = Math.cos((coords[0][0] * Math.PI) / 180);
    const xs = coords.map((c) => c[1] * cos),
      ys = coords.map((c) => -c[0]);
    const left = Math.min(...xs),
      top = Math.min(...ys);
    const w = Math.max(...xs) - left,
      h = Math.max(...ys) - top;
    const scale = Math.min(285 / (w || 1e-8), 132 / (h || 1e-8));
    return coords.map((_, i) => [
      (170 + (xs[i] - left - w / 2) * scale).toFixed(1),
      (82 + (ys[i] - top - h / 2) * scale).toFixed(1),
    ]);
  }, [activity]);
  return (
    <div className="sketch">
      {line.length ? (
        <svg viewBox="0 0 340 164" aria-hidden="true">
          <polyline
            points={line.join(' ')}
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            cx={line[0][0]}
            cy={line[0][1]}
            r="5"
            fill="var(--color-card)"
            stroke="currentColor"
            strokeWidth="3"
          />
          <circle
            cx={line[line.length - 1][0]}
            cy={line[line.length - 1][1]}
            r="4"
            fill="currentColor"
            stroke="var(--color-card)"
            strokeWidth="1.5"
          />
        </svg>
      ) : (
        <span>{zh ? '无公开轨迹' : 'No public route'}</span>
      )}
    </div>
  );
}
function RunMetrics({ a, full = false }: { a: Activity; full?: boolean }) {
  const { locale, t } = useLocale();
  const metrics = [
    [t('distance'), (a.distance / 1000).toFixed(2), 'km'],
    [t('pace'), formatPace(a.average_speed), '/km'],
    [t('duration'), clockTime(parseMovingTime(a.moving_time)), ''],
  ];
  if (full)
    metrics.push(
      [
        t('hr'),
        a.average_heartrate ? String(Math.round(a.average_heartrate)) : '—',
        'bpm',
      ],
      [
        locale === 'zh' ? '累计爬升' : 'Ascent',
        a.elevation_gain == null ? '—' : String(a.elevation_gain),
        'm',
      ]
    );
  return (
    <dl className="run-metrics">
      {metrics.map(([label, value, unit]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            {value} <small>{unit}</small>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function ProfileCard({
  activity: a,
  onSelect,
}: {
  activity?: Activity;
  onSelect: (a: Activity) => void;
}) {
  const zh = useLocale().locale === 'zh';
  if (!a)
    return (
      <section className="panel">{zh ? '暂无跑步记录' : 'No runs yet'}</section>
    );
  return (
    <section className="panel latest">
      <div className="panel-head">
        <h2>{zh ? '最近一次跑步' : 'Latest run'}</h2>
        <button onClick={() => onSelect(a)}>
          {zh ? '查看详情' : 'Details'} ↗
        </button>
      </div>
      <div className="recent-label">
        <b>{place(a, zh)}</b>
        <span>{a.start_date_local.slice(0, 16).replace('T', ' ')}</span>
      </div>
      <button
        className="sketch-button"
        aria-label={zh ? '打开跑步详情' : 'Open run'}
        onClick={() => onSelect(a)}
      >
        <RouteSketch activity={a} />
      </button>
      <RunMetrics a={a} />
    </section>
  );
}

export function RunDetail({
  activity: a,
  onClose,
}: {
  activity: Activity;
  onClose: () => void;
}) {
  const { locale, t } = useLocale();
  const zh = locale === 'zh';
  const { dark } = useTheme();
  const ref = useRef<HTMLDialogElement>(null);
  const [map, setMap] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="run-detail panel"
      aria-labelledby="detail-title"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const { left, right, top, bottom } =
          e.currentTarget.getBoundingClientRect();
        if (
          e.clientX < left ||
          e.clientX > right ||
          e.clientY < top ||
          e.clientY > bottom
        )
          onClose();
      }}
    >
      <div className="panel-head">
        <h2 id="detail-title">
          {place(a, zh)} · {a.start_date_local.slice(0, 16).replace('T', ' ')}
        </h2>
        <button
          aria-label={zh ? '关闭详情' : 'Close details'}
          onClick={onClose}
        >
          ✕
        </button>
      </div>
      <RunMetrics a={a} full />
      {a.best_efforts && (
        <div className="efforts">
          <b>{zh ? 'FIT 最快分段' : 'Best FIT splits'}</b>
          {Object.entries(a.best_efforts).map(([k, v]) => (
            <span key={k}>
              {k === 'half'
                ? zh
                  ? '半马'
                  : 'Half'
                : k === 'marathon'
                  ? zh
                    ? '全马'
                    : 'Marathon'
                  : k.toUpperCase()}{' '}
              · {clockTime(v)}
            </span>
          ))}
        </div>
      )}
      {map ? (
        <ErrorBoundary compact title={t('routeMapFailed')}>
          <RouteMap activities={[a]} selectedActivity={a} dark={dark} />
        </ErrorBoundary>
      ) : (
        <RouteSketch activity={a} />
      )}
      {a.summary_polyline && (
        <div className="detail-note">
          <span>
            {zh
              ? '仅展示部分轨迹，里程按原记录统计。'
              : 'Partial route. Distance is from the original run.'}
          </span>
          {import.meta.env.MODE !== 'snapshot' && (
            <button onClick={() => setMap(!map)}>
              {map ? (zh ? '轨迹图' : 'Sketch') : zh ? '加载地图' : 'Load map'}
            </button>
          )}
        </div>
      )}
    </dialog>
  );
}
