import './index.css';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { Activity } from '@/core/types';
import { extractProvince, getActivityData } from '@/core/hooks/useActivities';
import { useTheme } from '@/core/theme';
import { useLocale } from '@/core/hooks/useLocale';
import { summarize } from '@/utils/summary';
import { Header } from '@/components/Header';
import { Goals, StatsCards } from '@/components/StatsCards';
import { ContributionHeatmap } from '@/components/ContributionHeatmap';
import { ActivityLog } from '@/components/ActivityLog';
import { RouteMap } from '@/components/RouteMap';
import { CalendarWidget } from '@/components/CalendarWidget';
import { RunDetail, ProfileCard } from '@/components/ProfileCard';
import { PersonalBest } from '@/components/PersonalBest';
import { ChinaMap } from '@/components/ChinaMap';
import { ErrorBoundary } from '@/components/ErrorBoundary';

const TracksPage = lazy(() =>
  import('@/components/TracksPage').then((module) => ({
    default: module.TracksPage,
  }))
);
const SummaryPage = lazy(() =>
  import('@/components/SummaryPage').then((module) => ({
    default: module.SummaryPage,
  }))
);

type Page = 'home' | 'tracks' | 'summary';
const snapshot = import.meta.env.MODE === 'snapshot';
function pageFromPath(): Page {
  const page = snapshot
    ? window.location.hash.slice(1)
    : window.location.pathname
        .slice(import.meta.env.BASE_URL.length)
        .replace(/\/$/, '');
  return page === 'summary' || page === 'tracks' ? page : 'home';
}

function Dashboard() {
  const [currentYear] = useState(() => new Date().getFullYear());
  const logRef = useRef<HTMLDivElement>(null);
  const activities = getActivityData();
  const { dark, toggle } = useTheme();
  const { t, locale } = useLocale();
  const zh = locale === 'zh';
  const [detail, setDetail] = useState<Activity | null>(null);
  const [date, setDate] = useState('');
  const [filterKey, setFilterKey] = useState(0);
  const [province, setProvince] = useState<string | null>(null);
  const [page, setPage] = useState<Page>(pageFromPath);
  const stats = useMemo(() => summarize(activities), [activities]);
  const latest = activities.at(-1);
  const routes = useMemo(
    () =>
      province
        ? activities.filter(
            (a) => extractProvince(a.location_country) === province
          )
        : activities,
    [province, activities]
  );
  function filterLog(day: string, region: string | null) {
    setDate(day);
    setFilterKey((k) => k + 1);
    setProvince(region);
    logRef.current?.scrollIntoView({ block: 'start' });
  }

  useEffect(() => {
    const onPopState = () => {
      setDetail(null);
      setPage(pageFromPath());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const navigate = (next: Page) => {
    if (next !== page)
      window.history.pushState(
        null,
        '',
        snapshot
          ? '#' + next
          : `${import.meta.env.BASE_URL}${next === 'home' ? '' : next}`
      );
    setPage(next);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  return (
    <div className="dashboard min-h-screen" data-filter="all">
      <Header
        dark={dark}
        toggleTheme={toggle}
        page={page}
        onNavigate={navigate}
      />

      <Suspense
        fallback={
          <main
            className="mx-auto flex min-h-[60vh] max-w-[1400px] items-center justify-center p-6 text-sm text-[var(--color-muted)]"
            role="status"
          >
            {t('loading')}
          </main>
        }
      >
        {page === 'summary' ? (
          <SummaryPage activities={activities} onSelectActivity={setDetail} />
        ) : page === 'tracks' ? (
          <TracksPage
            activities={activities}
            dark={dark}
            filter="all"
            onBack={() => navigate('home')}
          />
        ) : (
          <main className="home mx-auto max-w-[1400px] px-4 sm:px-6">
            <div className="overview-title">
              <h1>{zh ? '跑步日志' : 'Running journal'}</h1>
              <p>
                {zh ? '累计' : 'Total'}{' '}
                <b>
                  {(stats.distance / 1000).toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{' '}
                  km
                </b>{' '}
                · {stats.count} {zh ? '次' : 'runs'} · {stats.days}{' '}
                {zh ? '天' : 'days'} · {(stats.seconds / 3600).toFixed(1)} h
              </p>
              <span>
                COROS {latest && ' / ' + latest.start_date_local.slice(0, 10)}
              </span>
            </div>
            <div className="home-grid">
              <StatsCards
                activities={activities}
                onSelectDate={(day) => filterLog(day, null)}
              />
              <ProfileCard activity={latest} onSelect={setDetail} />
              <ContributionHeatmap
                activities={activities}
                onSelectActivity={setDetail}
              />
              <PersonalBest
                activities={activities}
                onSelectActivity={setDetail}
              />
              <div ref={logRef} className="log-block">
                <ActivityLog
                  key={filterKey}
                  initial={date}
                  province={province}
                  onReset={() => filterLog('', null)}
                  activities={activities}
                  onSelectActivity={setDetail}
                />
                <ErrorBoundary compact title={t('routeMapFailed')}>
                  <RouteMap activities={routes} dark={dark} />
                </ErrorBoundary>
              </div>
              <aside>
                <Goals activities={activities} />
                <ChinaMap
                  activities={activities}
                  filter="all"
                  selectedProvince={province}
                  onSelectProvince={(region) => filterLog('', region)}
                />
                <CalendarWidget
                  activities={activities}
                  onSelectActivity={setDetail}
                />
              </aside>
            </div>
          </main>
        )}
      </Suspense>
      {detail && (
        <RunDetail activity={detail} onClose={() => setDetail(null)} />
      )}
      <footer className="border-t border-[var(--color-border)] py-6 text-center text-sm text-[var(--color-muted)]">
        &copy; {currentYear} 思吉正年轻 · 跑步看板
      </footer>
    </div>
  );
}

export default Dashboard;
