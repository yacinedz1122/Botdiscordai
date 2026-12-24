import { getSetting, setSetting } from './db.ts';
import { runNewsDiscoveryCycle } from './aiEngine.ts';
import { hasAnyConfiguredAiProvider } from './aiCascade.ts';

let timerHandle: ReturnType<typeof setInterval> | null = null;
let startupTimer: ReturnType<typeof setTimeout> | null = null;
let isScanning = false;

export function getSchedulerStatus() {
  const intervalMinutes = Number(getSetting('scan_interval_minutes') || '5');
  const autoPublishEnabled = getSetting('auto_publish_enabled') !== 'false';
  const lastRunAt = getSetting('last_scheduled_run_at') || null;
  const nextRunAt = getSetting('next_scheduled_run_at') || null;

  return {
    active: timerHandle !== null,
    isScanning,
    intervalMinutes: Number.isFinite(intervalMinutes) && intervalMinutes >= 5 ? intervalMinutes : 5,
    autoPublishEnabled,
    lastRunAt,
    nextRunAt,
  };
}

async function executeScheduledTick(jobType: 'scheduled_scan' | 'manual_scan', focusTopic?: string) {
  if (isScanning) {
    throw new Error('A discovery and verification scan is already in progress.');
  }
  isScanning = true;
  try {
    const result = await runNewsDiscoveryCycle(jobType, focusTopic);
    return result;
  } finally {
    const now = new Date();
    const intervalMinutes = getSchedulerStatus().intervalMinutes;
    const next = new Date(now.getTime() + intervalMinutes * 60 * 1000);
    setSetting('last_scheduled_run_at', now.toISOString());
    setSetting('next_scheduled_run_at', next.toISOString());
    isScanning = false;
  }
}

export function startScheduler(): void {
  if (timerHandle) {
    clearInterval(timerHandle);
  }
  if (startupTimer) {
    clearTimeout(startupTimer);
  }

  const { intervalMinutes, lastRunAt } = getSchedulerStatus();
  const intervalMs = intervalMinutes * 60 * 1000;
  const nextRun = new Date(Date.now() + intervalMs);
  setSetting('next_scheduled_run_at', nextRun.toISOString());

  // True server-side background job: runs continuously every N minutes regardless of open tabs
  timerHandle = setInterval(() => {
    if (!hasAnyConfiguredAiProvider()) {
      return;
    }
    executeScheduledTick('scheduled_scan').catch((err) => {
      console.warn('[STAR VICE Scheduler] Scheduled scan notice:', err instanceof Error ? err.message : err);
    });
  }, intervalMs);

  // Trigger a startup check after 8s only if at least one full interval elapsed since last run and AI isn't in backoff
  const lastRunMs = lastRunAt ? new Date(lastRunAt).getTime() : 0;
  const backoffUntil = Number(getSetting('ai_scheduled_backoff_until') || '0');
  const inBackoff = Number.isFinite(backoffUntil) && backoffUntil > Date.now();

  if (!inBackoff && (!lastRunMs || Date.now() - lastRunMs > intervalMs)) {
    startupTimer = setTimeout(() => {
      if (!hasAnyConfiguredAiProvider()) {
        return;
      }
      executeScheduledTick('scheduled_scan').catch((err) => {
        console.warn('[STAR VICE Scheduler] Startup discovery notice:', err instanceof Error ? err.message : err);
      });
    }, 8000);
  }

  console.log(`[STAR VICE Scheduler] Server-side autonomous multi-game discovery active (every ${intervalMinutes} min).`);
}

export function restartSchedulerInterval(minutes: number): void {
  const clamped = Math.max(5, Math.min(1440, Math.round(minutes)));
  setSetting('scan_interval_minutes', String(clamped));
  startScheduler();
}

export async function triggerScanNow(focusTopic?: string) {
  return executeScheduledTick('manual_scan', focusTopic);
}
