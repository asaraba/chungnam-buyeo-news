const { loadSettings, loadRuns } = require('./store');
const { runCollection, isCollecting } = require('./collector');

function getKstComponents(date = new Date()) {
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const dateStr = kst.toISOString().slice(0, 10);
  const hh = String(kst.getUTCHours()).padStart(2, '0');
  const mm = String(kst.getUTCMinutes()).padStart(2, '0');
  return { dateStr, timeStr: `${hh}:${mm}`, kst };
}

function getNextScheduledRunIso(dailyTimes, now = new Date()) {
  const validTimes = (dailyTimes || [])
    .filter((t) => /^\d{2}:\d{2}$/.test(t))
    .sort();
  if (validTimes.length === 0) return null;

  const { dateStr, timeStr } = getKstComponents(now);
  for (const t of validTimes) {
    if (t > timeStr) {
      return new Date(`${dateStr}T${t}:00+09:00`).toISOString();
    }
  }

  // Next day's first slot
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const tomorrowStr = getKstComponents(tomorrow).dateStr;
  return new Date(`${tomorrowStr}T${validTimes[0]}:00+09:00`).toISOString();
}

function startScheduler() {
  let lastTriggeredSlot = '';

  const tick = async () => {
    try {
      const settings = await loadSettings();
      const { dateStr, timeStr } = getKstComponents();
      const slotKey = `${dateStr} ${timeStr}`;

      if (settings.dailyTimes.includes(timeStr) && lastTriggeredSlot !== slotKey && !isCollecting()) {
        lastTriggeredSlot = slotKey;
        console.log(`[Scheduler] Triggering scheduled collection at ${slotKey} KST`);
        await runCollection('scheduled');
      }
    } catch (err) {
      console.error('[Scheduler] Error during scheduled tick:', err);
    }
  };

  const timer = setInterval(tick, 30 * 1000);
  timer.unref();

  // Optional startup catch-up if DB has no runs today
  (async () => {
    try {
      const settings = await loadSettings();
      if (!settings.autoCollectOnStart) return;
      const runs = await loadRuns();
      const todayKst = getKstComponents().dateStr;
      const ranToday = runs.some(
        (r) => r.startedAt && getKstComponents(new Date(r.startedAt)).dateStr === todayKst
      );
      if (!ranToday) {
        console.log('[Scheduler] No collection recorded today yet. Running startup collection...');
        await runCollection('startup');
      }
    } catch (err) {
      console.error('[Scheduler] Startup check error:', err);
    }
  })();

  return () => clearInterval(timer);
}

module.exports = {
  getKstComponents,
  getNextScheduledRunIso,
  startScheduler,
};
