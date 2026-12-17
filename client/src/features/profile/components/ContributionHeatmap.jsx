import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Flame, FolderOpen, CheckCircle2, Clock, Layers, X, ExternalLink, BarChart2 } from 'lucide-react';
import { fetchActivityByDateAPI } from '../services/profileAPI.js';

const DEFAULT_WEEKS = Array.from({ length: 52 }, () => Array.from({ length: 7 }, () => ({ count: 0 })));

const formatDisplayDate = (dateStr) => {
  if (!dateStr) return '';
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
};

export const ContributionHeatmap = ({
  contributions,
  totalContributions = 0,
  dayStreak = 0,
  activityByDate = {},
  featureSummary = null,
  allowRemoteFetch = true,
}) => {
  const weeks = useMemo(
    () => (Array.isArray(contributions) && contributions.length > 0 ? contributions : DEFAULT_WEEKS),
    [contributions]
  );

  const [selectedKey, setSelectedKey] = useState(null); // null | 'SUMMARY' | 'YYYY-MM-DD'
  const [activeModuleFilter, setActiveModuleFilter] = useState('ALL');
  const [remoteDayCache, setRemoteDayCache] = useState({});
  const [loadingDate, setLoadingDate] = useState(false);

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  const handleSelectDay = async (dateStr) => {
    if (!dateStr) return;
    setActiveModuleFilter('ALL');
    if (selectedKey === dateStr) {
      setSelectedKey(null);
      return;
    }
    setSelectedKey(dateStr);

    if (allowRemoteFetch && !activityByDate?.[dateStr] && !remoteDayCache[dateStr]) {
      setLoadingDate(true);
      try {
        const res = await fetchActivityByDateAPI(dateStr);
        const dayData = res?.data || res;
        if (dayData && dayData.date) {
          setRemoteDayCache((prev) => ({ ...prev, [dateStr]: dayData }));
        }
      } catch {
        // Keep empty state gracefully
      } finally {
        setLoadingDate(false);
      }
    }
  };

  const handleSelectSummary = () => {
    setActiveModuleFilter('ALL');
    setSelectedKey((prev) => (prev === 'SUMMARY' ? null : 'SUMMARY'));
  };

  const activeBucket = useMemo(() => {
    if (!selectedKey) return null;
    if (selectedKey === 'SUMMARY') {
      return featureSummary || { totalCount: 0, openedCount: 0, doneCount: 0, modules: [], items: [], events: [] };
    }
    return (
      remoteDayCache[selectedKey] ||
      activityByDate?.[selectedKey] || {
        date: selectedKey,
        totalCount: 0,
        openedCount: 0,
        doneCount: 0,
        modules: [],
        items: [],
        events: [],
      }
    );
  }, [selectedKey, featureSummary, remoteDayCache, activityByDate]);

  const filteredItems = useMemo(() => {
    if (!activeBucket?.items) return [];
    if (activeModuleFilter === 'ALL') return activeBucket.items;
    return activeBucket.items.filter((it) => it.module === activeModuleFilter);
  }, [activeBucket, activeModuleFilter]);

  const filteredEvents = useMemo(() => {
    if (!activeBucket?.events) return [];
    if (activeModuleFilter === 'ALL') return activeBucket.events;
    return activeBucket.events.filter((ev) => ev.module === activeModuleFilter);
  }, [activeBucket, activeModuleFilter]);

  const openedItems = useMemo(
    () => filteredItems.filter((it) => it.category === 'opened'),
    [filteredItems]
  );

  const doneItems = useMemo(
    () => filteredItems.filter((it) => it.category !== 'opened'),
    [filteredItems]
  );

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm flex flex-col gap-3 font-mono">
      {/* Header Row */}
      <div className="flex justify-between items-center flex-wrap gap-2">
        <div className="flex items-center gap-3 flex-wrap">
          <h4 className="text-xs font-black uppercase text-slate-900 dark:text-white tracking-wider flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-500 fill-amber-500" />
            2026 Coding Contributions & Activity
          </h4>
          <button
            type="button"
            onClick={() => handleSelectDay(todayStr)}
            className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-all cursor-pointer flex items-center gap-1 ${
              selectedKey === todayStr
                ? 'bg-amber-500 text-white border-amber-500'
                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 hover:bg-amber-500/20'
            }`}
            title="Click to view today's streak and opened features"
          >
            <Flame className="w-3 h-3" />
            {dayStreak} Day Streak
          </button>
          <button
            type="button"
            onClick={handleSelectSummary}
            className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-all cursor-pointer flex items-center gap-1 ${
              selectedKey === 'SUMMARY'
                ? 'bg-[#04AA6D] text-white border-[#04AA6D]'
                : 'bg-[#04AA6D]/10 text-[#04AA6D] dark:text-emerald-400 border-[#04AA6D]/30 hover:bg-[#04AA6D]/20'
            }`}
          >
            <BarChart2 className="w-3 h-3" />
            All Features Opened
          </button>
        </div>

        <span className="text-[10px] text-slate-400 font-mono">
          {totalContributions} total contribution{totalContributions === 1 ? '' : 's'} • Click any day box to inspect
        </span>
      </div>

      {/* 52-week Heatmap */}
      <div className="flex gap-1.5 overflow-x-auto py-2">
        {weeks.map((week, weekIdx) => (
          <div key={weekIdx} className="flex flex-col gap-1">
            {week.map((day, dayIdx) => {
              const dayInfo = day.date ? activityByDate?.[day.date] : null;
              const count = Math.max(day.count || 0, dayInfo?.totalCount || 0);
              const isSelected = Boolean(day.date && selectedKey === day.date);
              const bgClass = count === 0
                ? 'bg-slate-100 dark:bg-slate-950 border border-slate-200/40 dark:border-slate-800/40 hover:border-slate-400'
                : count === 1
                ? 'bg-emerald-900/40 border border-emerald-700/30 hover:brightness-110'
                : count === 2
                ? 'bg-emerald-600 hover:brightness-110'
                : 'bg-[#04AA6D] shadow-xs hover:brightness-110';

              const topMods = dayInfo?.modules?.slice(0, 3).map((m) => `${m.module} (${m.count}x)`).join(', ');
              const tooltip = day.date
                ? `${day.date}: ${count} ${count === 1 ? 'activity' : 'activities'}${topMods ? ` — ${topMods}` : ''} (Click for details)`
                : `Week ${weekIdx + 1}, Day ${dayIdx + 1}: 0 contributions`;

              return (
                <button
                  key={dayIdx}
                  type="button"
                  onClick={() => day.date && handleSelectDay(day.date)}
                  disabled={!day.date}
                  title={tooltip}
                  className={`w-3.5 h-3.5 rounded-xs transition-all ${day.date ? 'cursor-pointer' : 'cursor-default'} ${bgClass} ${
                    isSelected ? 'ring-2 ring-amber-500 ring-offset-1 dark:ring-offset-slate-900 scale-110' : ''
                  }`}
                />
              );
            })}
          </div>
        ))}
      </div>

      {/* Inline Clickable Breakdown Panel (shown right inside card on click) */}
      {selectedKey && activeBucket && (
        <div className="mt-2 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-4 animate-fade-in">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h5 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-[#04AA6D]" />
                {selectedKey === 'SUMMARY'
                  ? 'Overall Features & Activity Breakdown'
                  : `Activity Details — ${formatDisplayDate(selectedKey)} (${selectedKey})`}
              </h5>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-sans">
                {activeBucket.totalCount || 0} total interaction{activeBucket.totalCount === 1 ? '' : 's'} ({activeBucket.openedCount || 0} opened, {activeBucket.doneCount || 0} actions done)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedKey(null)}
              className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              title="Close details"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {loadingDate ? (
            <div className="py-6 text-center text-xs text-slate-400">Loading activity details...</div>
          ) : activeBucket.totalCount === 0 ? (
            <div className="py-6 px-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 text-center text-xs text-slate-500 font-sans">
              No recorded features opened or actions on this date.
            </div>
          ) : (
            <>
              {/* Feature Count Pills (What All & How Many Times) */}
              <div className="flex flex-col gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Features Opened & Used (Click to filter)
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveModuleFilter('ALL')}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                      activeModuleFilter === 'ALL'
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-400'
                    }`}
                  >
                    All Features ({activeBucket.totalCount})
                  </button>
                  {(activeBucket.modules || []).map((mod) => (
                    <button
                      key={mod.module}
                      type="button"
                      onClick={() => setActiveModuleFilter(mod.module)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                        activeModuleFilter === mod.module
                          ? 'bg-[#04AA6D] text-white border-[#04AA6D]'
                          : 'bg-emerald-500/10 text-[#04AA6D] dark:text-emerald-400 border-[#04AA6D]/25 hover:bg-emerald-500/20'
                      }`}
                    >
                      <span>{mod.module}</span>
                      <span className="px-1.5 py-0.2 rounded-md bg-black/10 dark:bg-white/10 text-[10px]">
                        {mod.count}×
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Split Panels: What He Opened vs What He Did */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-sans">
                {/* What He Opened (Grouped with counts) */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 flex flex-col gap-2.5">
                  <h6 className="text-[11px] font-black uppercase font-mono text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <FolderOpen className="w-3.5 h-3.5 text-sky-500" />
                    What Was Opened ({openedItems.reduce((sum, i) => sum + i.count, 0)})
                  </h6>
                  {openedItems.length === 0 ? (
                    <p className="text-xs text-slate-400 py-2">No feature/page visits logged for this filter.</p>
                  ) : (
                    <div className="flex flex-col gap-2 max-h-60 overflow-y-auto pr-1">
                      {openedItems.map((item) => (
                        <div
                          key={item.key}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase bg-sky-500/10 text-sky-600 dark:text-sky-400">
                                {item.module}
                              </span>
                              <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                                {item.title}
                              </span>
                            </div>
                            {item.path && (
                              <Link
                                to={item.path}
                                className="text-[10px] font-mono text-[#04AA6D] hover:underline inline-flex items-center gap-1 mt-0.5"
                              >
                                {item.path}
                                <ExternalLink className="w-2.5 h-2.5" />
                              </Link>
                            )}
                          </div>
                          <span className="shrink-0 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-mono font-extrabold text-[11px]">
                            {item.count}×
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* What He Did (Actions & Chronological Log) */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 flex flex-col gap-2.5">
                  <h6 className="text-[11px] font-black uppercase font-mono text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#04AA6D]" />
                    Actions & Timeline ({doneItems.length > 0 ? `${doneItems.reduce((sum, i) => sum + i.count, 0)} done · ` : ''}{filteredEvents.length} events)
                  </h6>
                  {filteredEvents.length === 0 ? (
                    <p className="text-xs text-slate-400 py-2">No actions recorded for this filter.</p>
                  ) : (
                    <div className="flex flex-col gap-2 max-h-60 overflow-y-auto pr-1">
                      {filteredEvents.map((ev, idx) => (
                        <div
                          key={ev._id || idx}
                          className="flex items-start justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase ${
                                  ev.category === 'opened'
                                    ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400'
                                    : 'bg-emerald-500/10 text-[#04AA6D] dark:text-emerald-400'
                                }`}
                              >
                                {ev.category === 'opened' ? 'Opened' : 'Done'}
                              </span>
                              <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                                {ev.title}
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {ev.sub || ev.module}
                            </p>
                          </div>
                          <span className="shrink-0 text-[10px] font-mono text-slate-400 flex items-center gap-1">
                            <Clock className="w-2.5 h-2.5" />
                            {ev.createdAt
                              ? new Date(ev.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                              : ev.date}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
