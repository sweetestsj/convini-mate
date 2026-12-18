import type { LocalEventItem } from "../types";
import { addDaysToDateStr } from "./local-events";

interface CalendarRule {
  mmdd: string; // MM-DD
  titleKo: string;
  summaryKo: string;
  priority: 1 | 2;
}

/**
 * Fixed solar Korean public holidays & high-impact convenience-store retail event days.
 */
const FIXED_SOLAR_CALENDAR_RULES: CalendarRule[] = [
  {
    mmdd: "01-01",
    titleKo: "신정 (새해 첫날)",
    summaryKo: "공휴일로 가족 단위 방문과 해장 음료·숙취해소제·간편식 수요가 늘어납니다.",
    priority: 1,
  },
  {
    mmdd: "02-14",
    titleKo: "발렌타인데이",
    summaryKo: "초콜릿·선물용 과자·디저트 수요가 크게 올라가는 날이므로 미리 매대 재고를 챙겨 두세요.",
    priority: 1,
  },
  {
    mmdd: "03-01",
    titleKo: "삼일절 (공휴일)",
    summaryKo: "공휴일 나들이와 동네 산책객 증가로 생수·음료·간식 수요가 올라갈 수 있습니다.",
    priority: 2,
  },
  {
    mmdd: "03-14",
    titleKo: "화이트데이",
    summaryKo: "사탕·젤리·초콜릿·선물 기획 상품 수요가 크게 늘어나는 대표 행사일입니다.",
    priority: 1,
  },
  {
    mmdd: "04-14",
    titleKo: "블랙데이",
    summaryKo: "짜장 컵라면·짜장 봉지라면 등 짜장면류 간편식 수요가 반짝 올라갈 수 있습니다.",
    priority: 2,
  },
  {
    mmdd: "05-05",
    titleKo: "어린이날 (공휴일)",
    summaryKo: "가족 나들이와 아이들 캐릭터 간식·아이스크림·음료 수요가 크게 증가합니다.",
    priority: 1,
  },
  {
    mmdd: "05-08",
    titleKo: "어버이날",
    summaryKo: "가족 모임 전후로 음료·주류·디저트·간단한 선물용 간식 수요가 늘어납니다.",
    priority: 2,
  },
  {
    mmdd: "05-14",
    titleKo: "로즈데이",
    summaryKo: "달콤한 디저트와 음료·선물용 간식 수요가 소폭 올라갈 수 있습니다.",
    priority: 2,
  },
  {
    mmdd: "05-15",
    titleKo: "스승의날",
    summaryKo: "오전 등교 시간대 커피·음료·간단한 간식 선물 수요가 생길 수 있습니다.",
    priority: 2,
  },
  {
    mmdd: "06-06",
    titleKo: "현충일 (공휴일)",
    summaryKo: "공휴일 야외 활동과 산책객 증가로 시원한 음료·생수·아이스크림 수요가 올라갑니다.",
    priority: 2,
  },
  {
    mmdd: "08-15",
    titleKo: "광복절 (공휴일)",
    summaryKo: "한여름 공휴일로 얼음컵·시원한 음료·아이스크림·주류 수요가 크게 늘어납니다.",
    priority: 1,
  },
  {
    mmdd: "10-03",
    titleKo: "개천절 (공휴일)",
    summaryKo: "가을 공휴일 나들이객 증가로 생수·간식·김밥류 수요가 올라갈 수 있습니다.",
    priority: 2,
  },
  {
    mmdd: "10-09",
    titleKo: "한글날 (공휴일)",
    summaryKo: "가을 연휴 산책·가족 방문객 증가로 음료와 간편 간식 수요가 늘어납니다.",
    priority: 2,
  },
  {
    mmdd: "10-31",
    titleKo: "할로윈 데이",
    summaryKo: "어린이와 학생층 중심으로 사탕·젤리·초콜릿·파티 간식 수요가 올라갑니다.",
    priority: 1,
  },
  {
    mmdd: "11-11",
    titleKo: "빼빼로데이",
    summaryKo: "연중 최대 과자 행사일 중 하나로 막대과자·기획 상품 재고를 넉넉히 준비해 두세요.",
    priority: 1,
  },
  {
    mmdd: "12-24",
    titleKo: "크리스마스 이브",
    summaryKo: "홈파티와 가족 모임으로 케이크·디저트·와인·맥주·안주류 수요가 크게 늘어납니다.",
    priority: 1,
  },
  {
    mmdd: "12-25",
    titleKo: "성탄절 (공휴일)",
    summaryKo: "공휴일 가족·연인 방문과 스타필드 나들이객으로 음료·디저트·간식·주류 수요가 높습니다.",
    priority: 1,
  },
  {
    mmdd: "12-31",
    titleKo: "연말·송년일",
    summaryKo: "연말 모임과 야식으로 주류·안주·숙취해소제·컵라면 수요가 크게 올라갑니다.",
    priority: 1,
  },
];

/**
 * Major floating/lunar Korean holidays & retail peak days (2026-2028).
 */
const FLOATING_CALENDAR_EVENTS: Record<
  string,
  { titleKo: string; summaryKo: string; priority: 1 | 2 }
> = {
  // 2026
  "2026-02-16": {
    titleKo: "설날 연휴 시작",
    summaryKo: "명절 연휴로 간편식·선물세트·음료·주류·상비약 수요가 늘어납니다.",
    priority: 1,
  },
  "2026-02-17": {
    titleKo: "설날",
    summaryKo: "주변 식당 휴무가 많아 도시락·컵라면·간편식·주류·음료 수요가 크게 올라갑니다.",
    priority: 1,
  },
  "2026-05-24": {
    titleKo: "부처님오신날",
    summaryKo: "공휴일 나들이객 증가로 시원한 음료·생수·간식 수요가 올라갑니다.",
    priority: 2,
  },
  "2026-07-15": {
    titleKo: "초복",
    summaryKo: "무더위 보양식·시원한 음료·얼음컵·아이스크림 수요가 크게 늘어납니다.",
    priority: 2,
  },
  "2026-07-25": {
    titleKo: "중복",
    summaryKo: "한여름 복날로 얼음컵·생수·시원한 음료·맥주 수요가 높아집니다.",
    priority: 2,
  },
  "2026-08-14": {
    titleKo: "말복",
    summaryKo: "막바지 무더위로 시원한 음료·아이스크림·주류 수요가 이어집니다.",
    priority: 2,
  },
  "2026-09-24": {
    titleKo: "추석 연휴 시작",
    summaryKo: "명절 연휴 시작일로 간편식·음료·주류·상비약·배터리 등 생활용품 수요를 챙겨 두세요.",
    priority: 1,
  },
  "2026-09-25": {
    titleKo: "추석",
    summaryKo: "주변 음식점 휴무로 도시락·삼각김밥·컵라면·주류·음료 수요가 크게 올라갑니다.",
    priority: 1,
  },
  "2026-11-19": {
    titleKo: "대학수학능력시험일",
    summaryKo: "수험생 응원 초콜릿·엿·따뜻한 음료와 오전 간편식 수요가 늘어납니다.",
    priority: 1,
  },
  // 2027
  "2027-02-06": {
    titleKo: "설날 연휴 시작",
    summaryKo: "명절 연휴로 간편식·음료·주류·상비약 수요가 늘어납니다.",
    priority: 1,
  },
  "2027-02-07": {
    titleKo: "설날",
    summaryKo: "주변 식당 휴무가 많아 도시락·컵라면·간편식·주류·음료 수요가 크게 올라갑니다.",
    priority: 1,
  },
  "2027-05-13": {
    titleKo: "부처님오신날",
    summaryKo: "공휴일 나들이객 증가로 시원한 음료·생수·간식 수요가 올라갑니다.",
    priority: 2,
  },
  "2027-09-14": {
    titleKo: "추석 연휴 시작",
    summaryKo: "명절 연휴 시작일로 간편식·음료·주류·상비약 수요를 미리 챙겨 두세요.",
    priority: 1,
  },
  "2027-09-15": {
    titleKo: "추석",
    summaryKo: "주변 음식점 휴무로 도시락·삼각김밥·컵라면·주류·음료 수요가 크게 올라갑니다.",
    priority: 1,
  },
  "2027-11-18": {
    titleKo: "대학수학능력시험일",
    summaryKo: "수험생 응원 초콜릿·따뜻한 음료와 오전 간편식 수요가 늘어납니다.",
    priority: 1,
  },
};

/**
 * Deterministic Korean public holiday & convenience-store retail event calendar
 * with 7-day advance lookahead so 사장님 can order seasonal items in time.
 */
export function buildCalendarRetailEvents(
  baseDateStr: string,
  daysAhead = 7
): Omit<LocalEventItem, "id" | "created_at">[] {
  const out: Omit<LocalEventItem, "id" | "created_at">[] = [];
  const fixedMap = new Map(FIXED_SOLAR_CALENDAR_RULES.map((r) => [r.mmdd, r]));

  for (let i = 0; i <= daysAhead; i++) {
    const dateStr = addDaysToDateStr(baseDateStr, i);
    const mmdd = dateStr.slice(5);

    const fixed = fixedMap.get(mmdd);
    if (fixed) {
      out.push({
        event_date: dateStr,
        end_date: null,
        category_ko: "기념일",
        place_ko: "달력·행사일",
        title_ko: fixed.titleKo,
        summary_ko: fixed.summaryKo,
        priority: fixed.priority,
        source_type: "calendar_rule",
        link: null,
      });
    }

    const floating = FLOATING_CALENDAR_EVENTS[dateStr];
    if (floating) {
      out.push({
        event_date: dateStr,
        end_date: null,
        category_ko: "기념일",
        place_ko: "달력·행사일",
        title_ko: floating.titleKo,
        summary_ko: floating.summaryKo,
        priority: floating.priority,
        source_type: "calendar_rule",
        link: null,
      });
    }
  }

  return out;
}
