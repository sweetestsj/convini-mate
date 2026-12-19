import { listUpcomingLocalEvents, upsertLocalEvent } from "../db";
import type { LocalEventCategoryKo, LocalEventItem } from "../types";
import { buildCalendarRetailEvents } from "./calendar-events";
import { containsEnglishLetters, DEFAULT_GEMINI_MODEL, sanitizeKoreanCopy } from "./llm";
import { fetchNeisSchoolEvents } from "./neis";

const KST_WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export function addDaysToDateStr(dateStr: string, offsetDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utcMs = Date.UTC(y, m - 1, d) + offsetDays * 86_400_000;
  const next = new Date(utcMs);
  const yy = next.getUTCFullYear();
  const mm = String(next.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(next.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function getDayOfWeekFromDateStr(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
}

export function formatRelativeEventDateKo(baseDateStr: string, eventDateStr: string): string {
  const [by, bm, bd] = baseDateStr.split("-").map(Number);
  const [ey, em, ed] = eventDateStr.split("-").map(Number);
  const diffDays = Math.round(
    (Date.UTC(ey, em - 1, ed) - Date.UTC(by, bm - 1, bd)) / 86_400_000
  );
  const dow = KST_WEEKDAYS[getDayOfWeekFromDateStr(eventDateStr)];
  if (diffDays === 0) return `오늘 (${dow})`;
  if (diffDays === 1) return `내일 (${dow})`;
  if (diffDays === 2) return `모레 (${dow})`;
  return `${em}월 ${ed}일 (${dow})`;
}

/**
 * Deterministic rule for 하남시 위례도서관 (경기도 하남시 위례대로 230, 도보 3분):
 * Regularly closed every Thursday (매주 목요일 정기 휴관).
 */
export function buildLibraryClosureEvents(
  baseDateStr: string,
  daysAhead = 3
): Omit<LocalEventItem, "id" | "created_at">[] {
  const out: Omit<LocalEventItem, "id" | "created_at">[] = [];
  for (let i = 0; i <= daysAhead; i++) {
    const dateStr = addDaysToDateStr(baseDateStr, i);
    if (getDayOfWeekFromDateStr(dateStr) === 4) {
      out.push({
        event_date: dateStr,
        end_date: null,
        category_ko: "도서관",
        place_ko: "하남시 위례도서관",
        title_ko: "정기 휴관일 (매주 목요일)",
        summary_ko:
          "도보 3분 거리 위례도서관 휴관일로 낮 시간대 공부·가족 방문객 음료와 간식 수요가 평소보다 줄 수 있습니다.",
        priority: 1,
        source_type: "library_rule",
        link: null,
      });
    }
  }
  return out;
}

/**
 * Deterministic rule for 이마트 트레이더스 위례점 (스타필드시티 위례 내, 도보 2분):
 * Regularly closed on the 2nd and 4th Wednesday of every month (매월 2, 4째주 수요일 휴무).
 */
export function buildTradersClosureEvents(
  baseDateStr: string,
  daysAhead = 4
): Omit<LocalEventItem, "id" | "created_at">[] {
  const out: Omit<LocalEventItem, "id" | "created_at">[] = [];
  for (let i = 0; i <= daysAhead; i++) {
    const dateStr = addDaysToDateStr(baseDateStr, i);
    if (getDayOfWeekFromDateStr(dateStr) !== 3) continue; // 3 = Wednesday
    const dayOfMonth = Number(dateStr.slice(8, 10));
    const nthWednesday = Math.ceil(dayOfMonth / 7);
    if (nthWednesday === 2 || nthWednesday === 4) {
      out.push({
        event_date: dateStr,
        end_date: null,
        category_ko: "스타필드",
        place_ko: "이마트 트레이더스 위례점",
        title_ko: "정기 휴무일 (둘째·넷째 수요일)",
        summary_ko:
          "인근 대형마트 휴무일로 생수·음료·간식·주류·간편식 대체 구매 손님이 평소보다 크게 늘 수 있습니다.",
        priority: 1,
        source_type: "traders_rule",
        link: null,
      });
    }
  }
  return out;
}

const VALID_CATEGORIES = new Set<LocalEventCategoryKo>([
  "학교",
  "도서관",
  "스타필드",
  "공원·하남시",
  "기념일",
  "경기",
  "동네행사",
]);

function inferPriorityForVenue(category: LocalEventCategoryKo, placeKo: string): 1 | 2 | 3 {
  if (category === "스타필드" || category === "도서관" || category === "기념일") return 1;
  if (/위례중|위례고|위례초|지웰|스타필드|트레이더스|위례도서관/.test(placeKo)) return 1;
  if (category === "공원·하남시" || category === "학교" || category === "경기") return 2;
  if (/나래에너지/.test(placeKo)) return 2;
  return 3;
}

/**
 * Use Gemini with live Google Search Grounding to discover upcoming 7-day hyper-local
 * events around GS25 위례지웰점 (스타필드시티 위례, 하남시 위례도서관 문화프로그램,
 * 인근 공원·하남시 행사, 나래에너지서비스 일정, 주요 저녁 스포츠 경기, 학암동·위례 동네행사).
 */
async function fetchGeminiGroundedLocalEvents(
  fromDate: string,
  toDate: string
): Promise<Omit<LocalEventItem, "id" | "created_at">[]> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return [];

  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const prompt = [
    `경기도 하남시 위례대로 220-1(학암동 위례 지웰푸르지오) 주변에서 ${fromDate}부터 ${toDate} 사이에 실제로 예정된 공개 행사·일정을 Google 검색으로 찾아 최대 6건만 정리해 주세요.`,
    "우선 검색 대상 (발주 영향도 순):",
    "1순위 (도보 2~3분): 스타필드시티 위례 주관 행사·팝업스토어·어린이 공연·주말 이벤트·문화센터 특강, 하남시 위례도서관 독서·문화프로그램·강좌",
    "2순위 (인근 공원·시설·주요 경기): 하남시 위례동·위례근린공원·장지천 수변공원·휴먼링 행사, 나래에너지서비스(하남 위례 열병합발전소) 정비·점검·지역 행사, 한국 국가대표 축구·야구 또는 저녁 맥주·안주 수요가 크게 오르는 국내 주요 프로 스포츠 빅매치(경기)",
    "3순위 (동네행사): 학암동·위례 아파트 단지 플리마켓·장터·주민행사",
    "규칙:",
    `- 날짜(event_date)가 ${fromDate} ~ ${toDate} 사이에 확인된 공개 일정만 포함하고, 확실한 일정이 없으면 빈 배열 []을 반환하세요. 추측이나 지어낸 일정은 절대 금지입니다.`,
    "- 모든 한국어 텍스트(place_ko, title_ko, summary_ko)에는 영어 알파벳(A-Z, a-z)을 단 한 글자도 쓰지 마세요.",
    "- summary_ko는 편의점 발주에 참고할 수 있도록 1문장으로 간결하게 작성하세요 (주요 경기의 경우 저녁 맥주·안주·컵라면·얼음컵 수요 증가 언급).",
    '반드시 다음 JSON 배열 형식으로만 응답하세요: [{"event_date":"YYYY-MM-DD","category_ko":"스타필드|도서관|공원·하남시|경기|동네행사|학교","place_ko":"...","title_ko":"...","summary_ko":"..."}]',
  ].join("\n");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
        generationConfig: {
          temperature: 0.2,
        },
      }),
    });
    clearTimeout(timeout);
    if (!res.ok) return [];

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const jsonMatch = rawText.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return [];

    const parsed = JSON.parse(jsonMatch[0]) as Array<{
      event_date?: string;
      end_date?: string;
      category_ko?: string;
      place_ko?: string;
      title_ko?: string;
      summary_ko?: string;
    }>;

    const out: Omit<LocalEventItem, "id" | "created_at">[] = [];
    for (const item of parsed) {
      const eventDate = item.event_date?.trim() ?? "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) continue;
      if (eventDate < fromDate || eventDate > toDate) continue;

      const placeKo = item.place_ko ? sanitizeKoreanCopy(item.place_ko) : "";
      const titleKo = item.title_ko ? sanitizeKoreanCopy(item.title_ko) : "";
      const summaryKo = item.summary_ko ? sanitizeKoreanCopy(item.summary_ko) : "";
      if (!placeKo || !titleKo || !summaryKo) continue;
      if (
        containsEnglishLetters(placeKo) ||
        containsEnglishLetters(titleKo) ||
        containsEnglishLetters(summaryKo)
      ) {
        continue;
      }

      const categoryKo: LocalEventCategoryKo = VALID_CATEGORIES.has(
        item.category_ko as LocalEventCategoryKo
      )
        ? (item.category_ko as LocalEventCategoryKo)
        : /스타필드|트레이더스/.test(placeKo)
        ? "스타필드"
        : /도서관/.test(placeKo)
        ? "도서관"
        : /축구|야구|농구|배구|경기|국가대표|결승/.test(`${placeKo} ${titleKo}`)
        ? "경기"
        : /공원|하남시|휴먼링|장지천|나래에너지/.test(placeKo)
        ? "공원·하남시"
        : /초등|중학교|고등|학교/.test(placeKo)
        ? "학교"
        : "동네행사";

      const endDate =
        item.end_date && /^\d{4}-\d{2}-\d{2}$/.test(item.end_date.trim())
          ? item.end_date.trim()
          : null;

      out.push({
        event_date: eventDate,
        end_date: endDate,
        category_ko: categoryKo,
        place_ko: placeKo,
        title_ko: titleKo,
        summary_ko: summaryKo,
        priority: inferPriorityForVenue(categoryKo, placeKo),
        source_type: "gemini_search",
        link: null,
      });
    }
    return out.slice(0, 6);
  } catch {
    clearTimeout(timeout);
    return [];
  }
}

export function sortAndPrioritizeLocalEvents(
  events: LocalEventItem[],
  maxItems = 8
): LocalEventItem[] {
  const seen = new Set<string>();
  const sorted = [...events].sort((a, b) => {
    if (a.event_date !== b.event_date) return a.event_date.localeCompare(b.event_date);
    if (a.priority !== b.priority) return a.priority - b.priority;
    return (a.id ?? 0) - (b.id ?? 0);
  });

  const out: LocalEventItem[] = [];
  for (const ev of sorted) {
    const key = `${ev.event_date}|${ev.place_ko.replace(/\s+/g, "")}|${ev.title_ko.replace(/\s+/g, "").slice(0, 14)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ev);
    if (out.length >= maxItems) break;
  }
  return out;
}

/**
 * Fetch upcoming 7-day local events from NEIS (exact school calendars),
 * deterministic library/Traders closure & Korean holiday/retail calendar rules,
 * and daily-cached Gemini Search Grounding, persist into SQLite local_events,
 * and merge with owner_chat / admin events.
 */
export async function fetchAndMergeUpcomingLocalEvents(
  baseDateStr: string,
  forceRefresh = false
): Promise<LocalEventItem[]> {
  const toDate = addDaysToDateStr(baseDateStr, 7);
  const existingUpcoming = listUpcomingLocalEvents(baseDateStr, toDate);
  const hasCachedGeminiToday = existingUpcoming.some(
    (e) =>
      e.source_type === "gemini_search" &&
      (e.created_at?.slice(0, 10) === baseDateStr || !forceRefresh)
  );

  const libraryEvents = buildLibraryClosureEvents(baseDateStr, 3);
  const tradersEvents = buildTradersClosureEvents(baseDateStr, 4);
  const calendarEvents = buildCalendarRetailEvents(baseDateStr, 7);

  const [neisEvents, geminiEvents] = await Promise.all([
    fetchNeisSchoolEvents(baseDateStr, toDate),
    hasCachedGeminiToday && !forceRefresh
      ? Promise.resolve([])
      : fetchGeminiGroundedLocalEvents(baseDateStr, toDate),
  ]);

  for (const ev of [
    ...libraryEvents,
    ...tradersEvents,
    ...calendarEvents,
    ...neisEvents,
    ...geminiEvents,
  ]) {
    try {
      upsertLocalEvent(ev);
    } catch {
      // Ignore individual persistence failures so briefing still generates
    }
  }

  const merged = listUpcomingLocalEvents(baseDateStr, toDate);
  return sortAndPrioritizeLocalEvents(merged, 8);
}

/**
 * Extract a dated local event from 사장님's Korean copilot chat message
 * (e.g. "토요일에 단지 플리마켓 열린대", "내일 위례초 운동회 있어")
 * so it is saved in local_events and surfaced in upcoming briefings.
 */
export function extractDatedEventFromOwnerChat(
  briefingDate: string,
  message: string
): Omit<LocalEventItem, "id" | "created_at"> | null {
  const trimmed = sanitizeKoreanCopy(message);
  if (!trimmed || containsEnglishLetters(trimmed)) return null;

  const isEventMention =
    /운동회|체육대회|방학|개학|시험|졸업|입학|행사|장터|플리마켓|바자회|축제|공연|버스킹|문화프로그램|휴관|팝업|이벤트/.test(
      trimmed
    );
  if (!isEventMention) return null;

  // Resolve target date from Korean relative words
  let targetDate: string | null = null;
  if (/오늘/.test(trimmed)) {
    targetDate = briefingDate;
  } else if (/내일/.test(trimmed)) {
    targetDate = addDaysToDateStr(briefingDate, 1);
  } else if (/모레/.test(trimmed)) {
    targetDate = addDaysToDateStr(briefingDate, 2);
  } else {
    const dowMatch = trimmed.match(/(월|화|수|목|금|토|일)요일/);
    if (dowMatch) {
      const targetDow = KST_WEEKDAYS.indexOf(dowMatch[1]);
      if (targetDow >= 0) {
        const currentDow = getDayOfWeekFromDateStr(briefingDate);
        let delta = (targetDow - currentDow + 7) % 7;
        if (delta === 0) delta = 7;
        targetDate = addDaysToDateStr(briefingDate, delta);
      }
    }
  }

  if (!targetDate) return null;

  let categoryKo: LocalEventCategoryKo = "동네행사";
  let placeKo = "위례 지웰 주변";
  if (/위례중|위례고|위례초|위례숲초|덕수고|위례솔중|학교|운동회|방학|개학|시험/.test(trimmed)) {
    categoryKo = "학교";
    const schoolMatch = trimmed.match(
      /(위례중학교|위례중|위례고등학교|위례고|위례초등학교|위례초|위례숲초등학교|위례숲초|덕수고등학교|덕수고|위례솔중학교|위례솔중)/
    );
    placeKo = schoolMatch ? schoolMatch[1] : "인근 학교";
  } else if (/스타필드/.test(trimmed)) {
    categoryKo = "스타필드";
    placeKo = "스타필드시티 위례";
  } else if (/도서관/.test(trimmed)) {
    categoryKo = "도서관";
    placeKo = "하남시 위례도서관";
  } else if (/공원|휴먼링|장지천|하남시/.test(trimmed)) {
    categoryKo = "공원·하남시";
    placeKo = "인근 공원·하남시";
  }

  const titleKo = trimmed.length > 26 ? `${trimmed.slice(0, 26)}...` : trimmed;

  return {
    event_date: targetDate,
    end_date: null,
    category_ko: categoryKo,
    place_ko: placeKo,
    title_ko: titleKo,
    summary_ko: "사장님께서 직접 알려 주신 주변 일정으로 발주 추천에 반영합니다.",
    priority: 1,
    source_type: "owner_chat",
    link: null,
  };
}
