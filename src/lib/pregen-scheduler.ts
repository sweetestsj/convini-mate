import { ensureDailyBriefing } from "./briefing-engine";
import { getKstDateString } from "./date";
import { getBriefingByDate, listStores } from "./db";
import { DEFAULT_STORE_ID } from "./types";

const DEFAULT_REFRESH_KST_HOUR = 6; // 06:00 KST morning freshness refresh
const CHECK_INTERVAL_MS = 5 * 60 * 1000; // Check every 5 minutes
const STARTUP_DELAY_MS = 1500;

let schedulerStarted = false;

export function getKstHour(baseDate = new Date()): number {
  const kstMs = baseDate.getTime() + 9 * 60 * 60 * 1000;
  return new Date(kstMs).getUTCHours();
}

export function getConfiguredPregenKstHour(): number {
  const raw = process.env.PREGEN_KST_HOUR;
  if (!raw) return DEFAULT_REFRESH_KST_HOUR;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 23) {
    return DEFAULT_REFRESH_KST_HOUR;
  }
  return parsed;
}

export type PregenAction = "none" | "generate" | "morning_refresh";

/**
 * Decide whether the background scheduler should pre-generate or refresh today's briefing:
 * 1. If today's briefing is missing -> ALWAYS `"generate"` immediately (both on startup/restart
 *    AND right after midnight KST, so there is never a 00:00-05:59 KST cold-start wait).
 * 2. If today's briefing exists, was created before targetKstHour (e.g. 00:05 KST), has NOT been
 *    opened/edited by the owner yet, and current KST hour >= targetKstHour -> `"morning_refresh"`
 *    quietly in the background so morning weather/news/events are fresh.
 */
export function decidePregenAction(params: {
  briefingExists: boolean;
  briefingCreatedAtIso?: string | null;
  briefingOpenCount?: number;
  briefingStatus?: string | null;
  kstHour: number;
  targetKstHour?: number;
}): PregenAction {
  if (!params.briefingExists) {
    return "generate";
  }

  const target = params.targetKstHour ?? DEFAULT_REFRESH_KST_HOUR;
  if (
    params.kstHour >= target &&
    (params.briefingOpenCount ?? 0) === 0 &&
    params.briefingStatus === "delivered" &&
    params.briefingCreatedAtIso
  ) {
    const createdDate = new Date(params.briefingCreatedAtIso);
    if (!Number.isNaN(createdDate.getTime())) {
      const createdKstHour = getKstHour(createdDate);
      if (createdKstHour < target) {
        return "morning_refresh";
      }
    }
  }

  return "none";
}

async function runPregenCheck(reason: "startup" | "interval"): Promise<void> {
  try {
    const today = getKstDateString(0);
    const kstHour = getKstHour();
    const targetKstHour = getConfiguredPregenKstHour();
    const activeStores = listStores(true);
    const storeIds =
      activeStores.length > 0 ? activeStores.map((s) => s.id) : [DEFAULT_STORE_ID];

    for (const storeId of storeIds) {
      try {
        const existing = getBriefingByDate(today, storeId);
        const action = decidePregenAction({
          briefingExists: Boolean(existing),
          briefingCreatedAtIso: existing?.created_at ?? null,
          briefingOpenCount: existing?.open_count ?? 0,
          briefingStatus: existing?.status ?? null,
          kstHour,
          targetKstHour,
        });

        if (action === "none") continue;

        const forceRegenerate = action === "morning_refresh";
        console.log(
          `[convini-mate/pregen] Running ${action} for ${storeId}/${today} (reason=${reason}, kstHour=${kstHour})...`
        );
        const startMs = Date.now();
        await ensureDailyBriefing(today, forceRegenerate, storeId);
        console.log(
          `[convini-mate/pregen] Briefing for ${storeId}/${today} (${action}) ready in ${Date.now() - startMs}ms.`
        );
      } catch (storeErr) {
        console.warn(`[convini-mate/pregen] Pre-generation failed for ${storeId}:`, storeErr);
      }
    }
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
    `[convini-mate/pregen] Scheduler active (startup + every 5m gap-fill + ${String(
      targetHour
    ).padStart(2, "0")}:00 KST morning refresh).`
  );

  // Immediately populate today's briefing on server startup/restart if missing
  const startupTimer = setTimeout(() => {
    void runPregenCheck("startup");
  }, STARTUP_DELAY_MS);
  startupTimer.unref?.();

  // Check every 5 minutes so midnight rollover and 06:00 KST refresh happen automatically
  const intervalTimer = setInterval(() => {
    void runPregenCheck("interval");
  }, CHECK_INTERVAL_MS);
  intervalTimer.unref?.();
}
