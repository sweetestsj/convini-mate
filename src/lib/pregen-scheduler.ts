import { ensureDailyBriefing } from "./briefing-engine";
import { getKstDateString } from "./date";
import { getBriefingByDate } from "./db";

const DEFAULT_PREGEN_KST_HOUR = 6; // 06:00 KST (4 hours before 오전 10시 발주 cutoff)
const CHECK_INTERVAL_MS = 10 * 60 * 1000; // Check every 10 minutes
const STARTUP_DELAY_MS = 2000;

let schedulerStarted = false;

export function getKstHour(baseDate = new Date()): number {
  const kstMs = baseDate.getTime() + 9 * 60 * 60 * 1000;
  return new Date(kstMs).getUTCHours();
}

export function getConfiguredPregenKstHour(): number {
  const raw = process.env.PREGEN_KST_HOUR;
  if (!raw) return DEFAULT_PREGEN_KST_HOUR;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 23) {
    return DEFAULT_PREGEN_KST_HOUR;
  }
  return parsed;
}

/**
 * Determine whether the scheduler should pre-generate today's briefing right now.
 * - On server startup/restart (`reason === "startup"`): always pre-generate if today's briefing is missing.
 * - On periodic ticks (`reason === "interval"`): pre-generate once KST hour >= PREGEN_KST_HOUR (default 06:00 KST).
 */
export function shouldRunPregenNow(params: {
  reason: "startup" | "interval";
  briefingExists: boolean;
  kstHour: number;
  targetKstHour?: number;
}): boolean {
  if (params.briefingExists) return false;
  if (params.reason === "startup") return true;
  const target = params.targetKstHour ?? DEFAULT_PREGEN_KST_HOUR;
  return params.kstHour >= target;
}

async function runPregenCheck(reason: "startup" | "interval"): Promise<void> {
  try {
    const today = getKstDateString(0);
    const exists = Boolean(getBriefingByDate(today));
    const kstHour = getKstHour();
    const targetKstHour = getConfiguredPregenKstHour();

    if (!shouldRunPregenNow({ reason, briefingExists: exists, kstHour, targetKstHour })) {
      return;
    }

    console.log(
      `[convini-mate/pregen] Pre-generating briefing for ${today} (reason=${reason}, kstHour=${kstHour})...`
    );
    const startMs = Date.now();
    await ensureDailyBriefing(today, false);
    console.log(
      `[convini-mate/pregen] Briefing for ${today} ready in ${Date.now() - startMs}ms.`
    );
  } catch (err) {
    console.warn("[convini-mate/pregen] Pre-generation failed (will retry next cycle):", err);
  }
}

/**
 * Start the in-process daily pre-generation scheduler once per Node.js server instance.
 * Skips during Next.js build phase and in-memory test runs.
 */
export function startBriefingPregenScheduler(): void {
  if (schedulerStarted) return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.NODE_ENV === "test" || process.env.CONVINI_DB_PATH === ":memory:") return;
  if (process.env.DISABLE_BRIEFING_PREGEN === "1") return;

  schedulerStarted = true;
  const targetHour = getConfiguredPregenKstHour();
  console.log(
    `[convini-mate/pregen] Scheduler active (startup check + daily at ${String(targetHour).padStart(
      2,
      "0"
    )}:00 KST).`
  );

  // Populate today's briefing automatically on server startup/restart if missing
  const startupTimer = setTimeout(() => {
    void runPregenCheck("startup");
  }, STARTUP_DELAY_MS);
  startupTimer.unref?.();

  // Periodically check so every morning at 06:00 KST today's briefing is pre-generated before visits
  const intervalTimer = setInterval(() => {
    void runPregenCheck("interval");
  }, CHECK_INTERVAL_MS);
  intervalTimer.unref?.();
}
