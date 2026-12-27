import { memo } from 'react';
import type { Activity } from '../core/types';
import { useLocale } from '../core/hooks/useLocale';

interface PersonalBestProps {
  activities: Activity[];
  onSelectActivity?: (a: Activity | null) => void;
}

function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0)
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// start_date_local 形如 "2026-05-31 06:57:19"，只取日期部分。
function formatDate(d: string): string {
  return d.slice(0, 10);
}

const DISTANCES = [
  { key: '5k', zh: '5公里', en: '5K' },
  { key: '10k', zh: '10公里', en: '10K' },
  { key: 'half', zh: '半程马拉松', en: 'Half Marathon' },
  { key: 'marathon', zh: '全程马拉松', en: 'Marathon' },
] as const;

export const PersonalBest = memo(function PersonalBest({
  activities,
  onSelectActivity,
}: PersonalBestProps) {
  const { locale } = useLocale();

  // 按高驰口径取「最好分段」：成绩由 sync 从 FIT 逐点记录算好放进 best_efforts。
  // 这样马拉松里跑出的最快 21.0975km 会算作半马成绩，和手表 App 显示一致。
  const bests = DISTANCES.map(({ key }) => {
    let pick: { activity: Activity; time: number } | null = null;
    for (const a of activities) {
      const t = a.best_efforts?.[key];
      if (t && (!pick || t < pick.time)) pick = { activity: a, time: t };
    }
    return { key, activity: pick?.activity ?? null, time: pick?.time ?? 0 };
  });

  return (
    <section className="panel bests">
      <div className="panel-head">
        <h2>{locale === 'zh' ? '个人最佳' : 'Personal bests'}</h2>
        <span>{locale === 'zh' ? 'FIT 最快分段' : 'Best FIT splits'}</span>
      </div>
      {bests.map(({ key, activity, time }, i) => (
        <button
          key={key}
          disabled={!activity}
          onClick={() => onSelectActivity?.(activity)}
        >
          <span>{DISTANCES[i][locale]}</span>
          <time>{activity ? formatDate(activity.start_date_local) : '—'}</time>
          <b>{activity ? formatTime(time) : '—'}</b>
        </button>
      ))}
    </section>
  );
});
