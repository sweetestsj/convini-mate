import type { LocalEventItem } from "../types";
import { containsEnglishLetters, sanitizeKoreanCopy } from "./llm";

export interface TrackedSchool {
  nameKo: string;
  officeCode: string; // J10 = 경기도교육청, B10 = 서울특별시교육청
  priority: 1 | 2;
  distanceNoteKo: string;
  approxStudents: number;
}

/**
 * Nearby schools around GS25 위례지웰점 (경기도 하남시 위례대로 220-1),
 * ranked by walking proximity x convenience-store foot-traffic footprint.
 */
export const TRACKED_WIRYE_SCHOOLS: TrackedSchool[] = [
  // Tier 1: ~500-600m (1 bus stop on 위례대로/위례순환로, ~3,805 students total)
  {
    nameKo: "위례중학교",
    officeCode: "J10",
    priority: 1,
    distanceNoteKo: "도보 8분",
    approxStudents: 1368,
  },
  {
    nameKo: "위례고등학교",
    officeCode: "J10",
    priority: 1,
    distanceNoteKo: "도보 9분",
    approxStudents: 897,
  },
  {
    nameKo: "위례초등학교",
    officeCode: "J10",
    priority: 1,
    distanceNoteKo: "도보 8분",
    approxStudents: 1540,
  },
  // Tier 2: ~750m-1km (북위례 / 송파 위례 버스 생활권 spillover)
  {
    nameKo: "위례숲초등학교",
    officeCode: "J10",
    priority: 2,
    distanceNoteKo: "북위례 생활권",
    approxStudents: 1481,
  },
  {
    nameKo: "덕수고등학교",
    officeCode: "B10",
    priority: 2,
    distanceNoteKo: "인근 송파 위례",
    approxStudents: 904,
  },
  {
    nameKo: "위례솔중학교",
    officeCode: "B10",
    priority: 2,
    distanceNoteKo: "인근 송파 위례",
    approxStudents: 837,
  },
];

export interface NeisRuntimeStatus {
  configured: boolean;
  trackedSchoolsCount: number;
  tier1Schools: string[];
  tier2Schools: string[];
}

export function getNeisRuntimeStatus(): NeisRuntimeStatus {
  return {
    configured: Boolean(process.env.NEIS_API_KEY?.trim()),
    trackedSchoolsCount: TRACKED_WIRYE_SCHOOLS.length,
    tier1Schools: TRACKED_WIRYE_SCHOOLS.filter((s) => s.priority === 1).map((s) => s.nameKo),
    tier2Schools: TRACKED_WIRYE_SCHOOLS.filter((s) => s.priority === 2).map((s) => s.nameKo),
  };
}

const NOISE_EVENT_PATTERN =
  /토요휴업|일요일|공휴일|관공서|정기휴일|현충일|광복절|개천절|한글날|신정|설날|추석/;

const TIER1_SIGNAL_PATTERN =
  /방학|개학|시험|고사|평가|모의고사|수능|운동회|체육|체험학습|소풍|수련|수학여행|재량휴업|휴업|졸업|입학|종업|단축|축제|학예|발표회|상담|공개수업/;

const TIER2_HIGH_IMPACT_PATTERN =
  /방학|개학|시험|고사|모의고사|수능|운동회|체육|재량휴업|졸업|입학|종업|축제/;

export function isHighSignalSchoolEvent(eventName: string, priority: 1 | 2): boolean {
  const cleaned = eventName.trim();
  if (!cleaned) return false;
  if (NOISE_EVENT_PATTERN.test(cleaned) && !/대체공휴일|재량휴업/.test(cleaned)) {
    return false;
  }
  return priority === 1
    ? TIER1_SIGNAL_PATTERN.test(cleaned)
    : TIER2_HIGH_IMPACT_PATTERN.test(cleaned);
}

export function buildSchoolImpactSummaryKo(
  schoolName: string,
  eventName: string,
  priority: 1 | 2
): string {
  if (/시험|고사|평가|모의고사|수능/.test(eventName)) {
    return `${schoolName} 시험 일정으로 조기 하교 시 점심 시간대 삼각김밥·컵라면·음료 수요가 늘 수 있습니다.`;
  }
  if (/방학|종업/.test(eventName)) {
    return `${schoolName} 방학 일정으로 평일 낮 시간대 학생 유동 패턴이 달라질 수 있습니다.`;
  }
  if (/개학|입학/.test(eventName)) {
    return `${schoolName} 개학·입학으로 등하교 시간대 간편식·간식 수요가 다시 올라갈 전망입니다.`;
  }
  if (/운동회|체육|축제|학예|발표회/.test(eventName)) {
    return `${schoolName} 행사로 학생과 학부모 방문이 늘어 간식·생수·음료 수요가 올라갈 수 있습니다.`;
  }
  if (/재량휴업|휴업/.test(eventName)) {
    return `${schoolName} 휴업일로 평일 오전 등교 수요가 줄고 낮 시간대 동네 유동이 바뀔 수 있습니다.`;
  }
  if (/체험학습|소풍|수련|수학여행/.test(eventName)) {
    return `${schoolName} 야외 일정으로 오전 김밥·간식·생수 수요가 일시적으로 늘어날 수 있습니다.`;
  }
  if (/졸업/.test(eventName)) {
    return `${schoolName} 졸업식으로 가족 방문객과 오후 간식·음료 수요가 늘어날 수 있습니다.`;
  }
  return priority === 1
    ? `${schoolName} 주요 학사일정으로 주변 학생 유동 변화가 예상됩니다.`
    : `${schoolName} 주요 일정으로 인근 통학권 유동에 참고하세요.`;
}

export interface NeisScheduleRow {
  AA_YMD?: string; // YYYYMMDD
  EVENT_NM?: string;
  EVENT_CNTNT?: string;
  SBTR_DD_SC_NM?: string; // 휴업일 / 공휴일 / 해당없음
}

export function formatNeisYmd(ymd: string): string | null {
  const digits = ymd.replace(/\D/g, "");
  if (digits.length !== 8) return null;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
}

export function parseNeisScheduleRows(
  school: TrackedSchool,
  rows: NeisScheduleRow[]
): Omit<LocalEventItem, "id" | "created_at">[] {
  const seen = new Set<string>();
  const out: Omit<LocalEventItem, "id" | "created_at">[] = [];

  for (const row of rows) {
    const eventDate = row.AA_YMD ? formatNeisYmd(row.AA_YMD) : null;
    const rawTitle = row.EVENT_NM ? sanitizeKoreanCopy(row.EVENT_NM) : "";
    if (!eventDate || !rawTitle) continue;
    if (containsEnglishLetters(rawTitle)) continue;
    if (!isHighSignalSchoolEvent(rawTitle, school.priority)) continue;

    const dedupeKey = `${eventDate}|${rawTitle}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const summaryKo = sanitizeKoreanCopy(
      buildSchoolImpactSummaryKo(school.nameKo, rawTitle, school.priority)
    );
    if (containsEnglishLetters(summaryKo)) continue;

    out.push({
      event_date: eventDate,
      end_date: null,
      category_ko: "학교",
      place_ko: school.nameKo,
      title_ko: rawTitle,
      summary_ko: summaryKo,
      priority: school.priority,
      source_type: "neis",
      link: null,
    });
  }

  return out;
}

// In-memory cache of resolved NEIS SD_SCHUL_CODE per school ("J10:위례중학교" -> "7530...")
const schoolCodeCache = new Map<string, string>();

async function resolveNeisSchoolCode(
  apiKey: string,
  school: TrackedSchool
): Promise<string | null> {
  const cacheKey = `${school.officeCode}:${school.nameKo}`;
  const cached = schoolCodeCache.get(cacheKey);
  if (cached) return cached;

  const params = new URLSearchParams({
    KEY: apiKey,
    Type: "json",
    pIndex: "1",
    pSize: "10",
    ATPT_OFCDC_SC_CODE: school.officeCode,
    SCHUL_NM: school.nameKo,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`https://open.neis.go.kr/hub/schoolInfo?${params.toString()}`, {
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timeout);
    if (!res.ok) return null;

    const data = (await res.json()) as {
      schoolInfo?: Array<{
        row?: Array<{ SCHUL_NM?: string; SD_SCHUL_CODE?: string; ORG_RDNMA?: string }>;
      }>;
    };
    const rows = data.schoolInfo?.[1]?.row ?? [];
    // Prefer exact name match; if multiple, prefer 하남/송파/위례 address
    const exactMatches = rows.filter((r) => r.SCHUL_NM?.trim() === school.nameKo);
    const preferred =
      exactMatches.find((r) => /하남|위례|송파/.test(r.ORG_RDNMA ?? "")) ??
      exactMatches[0] ??
      rows[0];

    const code = preferred?.SD_SCHUL_CODE?.trim() ?? null;
    if (code) {
      schoolCodeCache.set(cacheKey, code);
    }
    return code;
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

async function fetchSingleSchoolSchedule(
  apiKey: string,
  school: TrackedSchool,
  fromYmd: string,
  toYmd: string
): Promise<Omit<LocalEventItem, "id" | "created_at">[]> {
  const schoolCode = await resolveNeisSchoolCode(apiKey, school);
  if (!schoolCode) return [];

  const params = new URLSearchParams({
    KEY: apiKey,
    Type: "json",
    pIndex: "1",
    pSize: "50",
    ATPT_OFCDC_SC_CODE: school.officeCode,
    SD_SCHUL_CODE: schoolCode,
    AA_FROM_YMD: fromYmd,
    AA_TO_YMD: toYmd,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`https://open.neis.go.kr/hub/SchoolSchedule?${params.toString()}`, {
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timeout);
    if (!res.ok) return [];

    const data = (await res.json()) as {
      SchoolSchedule?: Array<{ row?: NeisScheduleRow[] }>;
    };
    const rows = data.SchoolSchedule?.[1]?.row ?? [];
    return parseNeisScheduleRows(school, rows);
  } catch {
    clearTimeout(timeout);
    return [];
  }
}

/**
 * Fetch exact academic calendar events for nearby Wirye schools via NEIS Open API.
 * Gracefully returns [] if NEIS_API_KEY is not configured or if NEIS is unreachable.
 */
export async function fetchNeisSchoolEvents(
  fromDate: string,
  toDate: string
): Promise<Omit<LocalEventItem, "id" | "created_at">[]> {
  const apiKey = process.env.NEIS_API_KEY?.trim();
  if (!apiKey) return [];

  const fromYmd = fromDate.replace(/-/g, "");
  const toYmd = toDate.replace(/-/g, "");
  if (fromYmd.length !== 8 || toYmd.length !== 8) return [];

  const results = await Promise.all(
    TRACKED_WIRYE_SCHOOLS.map((school) =>
      fetchSingleSchoolSchedule(apiKey, school, fromYmd, toYmd)
    )
  );

  return results.flat();
}
