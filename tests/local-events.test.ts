import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deleteLocalEvent, listUpcomingLocalEvents, upsertLocalEvent } from "../src/lib/db";
import { containsEnglishLetters } from "../src/lib/providers/llm";
import {
  buildLibraryClosureEvents,
  extractDatedEventFromOwnerChat,
  sortAndPrioritizeLocalEvents,
} from "../src/lib/providers/local-events";
import {
  isHighSignalSchoolEvent,
  parseNeisScheduleRows,
  TRACKED_WIRYE_SCHOOLS,
} from "../src/lib/providers/neis";

describe("NEIS school schedule parsing & prioritization", () => {
  it("filters routine noise and keeps ordering-relevant events by tier", () => {
    assert.equal(isHighSignalSchoolEvent("토요휴업일", 1), false);
    assert.equal(isHighSignalSchoolEvent("기말고사", 1), true);
    assert.equal(isHighSignalSchoolEvent("학부모 상담주간", 1), true);
    // Tier 2 only keeps high-impact events (exams, vacations, sports day, closures)
    assert.equal(isHighSignalSchoolEvent("학부모 상담주간", 2), false);
    assert.equal(isHighSignalSchoolEvent("겨울방학식", 2), true);
    assert.equal(isHighSignalSchoolEvent("기말고사", 2), true);
  });

  it("parses NEIS rows into pure-Korean prioritized LocalEventItems", () => {
    const wiryeMiddle = TRACKED_WIRYE_SCHOOLS.find((s) => s.nameKo === "위례중학교")!;
    const events = parseNeisScheduleRows(wiryeMiddle, [
      { AA_YMD: "20261215", EVENT_NM: "기말고사" },
      { AA_YMD: "20261219", EVENT_NM: "토요휴업일" },
      { AA_YMD: "20261224", EVENT_NM: "겨울방학식" },
    ]);

    assert.equal(events.length, 2);
    assert.equal(events[0].event_date, "2026-12-15");
    assert.equal(events[0].place_ko, "위례중학교");
    assert.equal(events[0].priority, 1);
    assert.equal(events[0].source_type, "neis");
    for (const ev of events) {
      assert.equal(containsEnglishLetters(ev.title_ko), false);
      assert.equal(containsEnglishLetters(ev.summary_ko), false);
    }
  });
});

describe("Hyper-local venue rules, sorting, chat extraction & DB persistence", () => {
  it("detects 하남시 위례도서관 regular Thursday closure within 3 days", () => {
    // 2026-12-14 is Monday; +3 days is 2026-12-17 (Thursday)
    const events = buildLibraryClosureEvents("2026-12-14", 3);
    assert.equal(events.length, 1);
    assert.equal(events[0].event_date, "2026-12-17");
    assert.equal(events[0].category_ko, "도서관");
    assert.equal(events[0].priority, 1);
    assert.equal(containsEnglishLetters(events[0].summary_ko), false);
  });

  it("sorts by date ASC then priority Tier 1 -> Tier 2 -> Tier 3", () => {
    const sorted = sortAndPrioritizeLocalEvents([
      {
        event_date: "2026-12-16",
        category_ko: "동네행사",
        place_ko: "위례 지웰푸르지오",
        title_ko: "단지 장터",
        summary_ko: "오후 가족 방문객 증가 예상",
        priority: 3,
        source_type: "gemini_search",
      },
      {
        event_date: "2026-12-16",
        category_ko: "학교",
        place_ko: "위례중학교",
        title_ko: "기말고사",
        summary_ko: "조기 하교로 점심 간식 수요 증가",
        priority: 1,
        source_type: "neis",
      },
      {
        event_date: "2026-12-15",
        category_ko: "스타필드",
        place_ko: "스타필드시티 위례",
        title_ko: "겨울 팝업 행사",
        summary_ko: "주변 방문객 유입 증가",
        priority: 1,
        source_type: "gemini_search",
      },
    ]);

    assert.equal(sorted[0].event_date, "2026-12-15");
    assert.equal(sorted[1].place_ko, "위례중학교");
    assert.equal(sorted[2].place_ko, "위례 지웰푸르지오");
  });

  it("extracts dated local events from owner Korean chat messages", () => {
    const ev = extractDatedEventFromOwnerChat("2026-12-14", "토요일에 단지 플리마켓 열린대");
    assert.ok(ev);
    assert.equal(ev.event_date, "2026-12-19"); // Saturday after Mon 2026-12-14
    assert.equal(ev.category_ko, "동네행사");
    assert.equal(ev.source_type, "owner_chat");
    assert.equal(ev.priority, 1);

    const schoolEv = extractDatedEventFromOwnerChat("2026-12-14", "내일 위례초 운동회 있어");
    assert.ok(schoolEv);
    assert.equal(schoolEv.event_date, "2026-12-15");
    assert.equal(schoolEv.category_ko, "학교");
    assert.equal(schoolEv.place_ko, "위례초");
  });

  it("persists, deduplicates, lists, and deletes local_events in SQLite", () => {
    const saved = upsertLocalEvent({
      event_date: "2026-12-20",
      end_date: null,
      category_ko: "스타필드",
      place_ko: "스타필드시티 위례",
      title_ko: "주말 크리스마스 마켓",
      summary_ko: "주말 방문객 증가로 음료와 간식 수요가 늘어날 수 있습니다.",
      priority: 1,
      source_type: "admin",
      link: null,
    });
    assert.ok(saved.id);

    const upcoming = listUpcomingLocalEvents("2026-12-19", "2026-12-22");
    assert.ok(upcoming.some((e) => e.id === saved.id));

    assert.equal(deleteLocalEvent(saved.id!), true);
  });

  it("builds pure-Korean 내일 발주 참고사항 combining tomorrow weather and tomorrow local events", async () => {
    const { buildDeterministicTomorrowNotesKo } = await import("../src/lib/briefing-engine");
    const notes = buildDeterministicTomorrowNotesKo(
      {
        locationKo: "위례 지웰푸르지오",
        locationEn: "Wirye Gwell",
        fetchedAt: "2026-12-16T06:00:00Z",
        source: "open-meteo",
        days: [
          {
            date: "2026-12-16",
            labelKo: "오늘",
            tempMin: 1,
            tempMax: 8,
            precipProb: 10,
            precipMm: 0,
            weatherCode: 0,
            conditionKo: "맑음",
            conditionEn: "Clear",
          },
          {
            date: "2026-12-17",
            labelKo: "내일",
            tempMin: -2,
            tempMax: 3,
            precipProb: 70,
            precipMm: 5.0,
            weatherCode: 61,
            conditionKo: "비",
            conditionEn: "Rain",
          },
        ],
        airQuality: { pm10: 25, pm25: 12, gradeKo: "좋음", gradeEn: "Good", source: "open-meteo" },
      },
      [
        {
          event_date: "2026-12-17",
          category_ko: "도서관",
          place_ko: "하남시 위례도서관",
          title_ko: "정기 휴관일 (매주 목요일)",
          summary_ko: "도서관 휴관일로 낮 시간대 음료와 간식 수요가 줄 수 있습니다.",
          priority: 1,
          source_type: "library_rule",
        },
      ]
    );

    assert.ok(notes.length >= 2);
    assert.ok(notes[0].includes("내일"));
    assert.ok(notes.some((n) => n.includes("하남시 위례도서관")));
    for (const note of notes) {
      assert.equal(containsEnglishLetters(note), false);
    }
  });

  it("detects 이마트 트레이더스 위례점 2nd and 4th Wednesday closures deterministically", async () => {
    const { buildTradersClosureEvents } = await import("../src/lib/providers/local-events");
    // Dec 2026: Wednesdays are Dec 2 (1st), Dec 9 (2nd), Dec 16 (3rd), Dec 23 (4th), Dec 30 (5th)
    const hit2nd = buildTradersClosureEvents("2026-12-07", 4);
    assert.equal(hit2nd.length, 1);
    assert.equal(hit2nd[0].event_date, "2026-12-09");
    assert.equal(hit2nd[0].source_type, "traders_rule");
    assert.equal(hit2nd[0].priority, 1);

    const miss3rd = buildTradersClosureEvents("2026-12-14", 4);
    assert.equal(miss3rd.length, 0);

    const hit4th = buildTradersClosureEvents("2026-12-21", 4);
    assert.equal(hit4th.length, 1);
    assert.equal(hit4th[0].event_date, "2026-12-23");
  });

  it("generates deterministic Korean holiday & convenience-store retail event alerts 7 days ahead", async () => {
    const { buildCalendarRetailEvents } = await import("../src/lib/providers/calendar-events");
    const decEvents = buildCalendarRetailEvents("2026-12-18", 7);
    assert.ok(decEvents.some((e) => e.event_date === "2026-12-24" && e.title_ko.includes("크리스마스")));
    assert.ok(decEvents.some((e) => e.event_date === "2026-12-25" && e.title_ko.includes("성탄절")));
    for (const ev of decEvents) {
      assert.equal(ev.category_ko, "기념일");
      assert.equal(containsEnglishLetters(ev.title_ko), false);
      assert.equal(containsEnglishLetters(ev.summary_ko), false);
    }
  });

  it("extracts today's 5 key hourly weather slots in pure Korean", async () => {
    const { extractKeyHourlySlots } = await import("../src/lib/providers/weather");
    const slots = extractKeyHourlySlots("2026-12-18", {
      time: [
        "2026-12-18T09:00",
        "2026-12-18T12:00",
        "2026-12-18T15:00",
        "2026-12-18T18:00",
        "2026-12-18T21:00",
      ],
      temperature_2m: [-1.2, 3.6, 5.4, 2.1, -0.8],
      precipitation_probability: [10, 20, 60, 40, 10],
      weather_code: [0, 2, 61, 3, 0],
    });
    assert.equal(slots.length, 5);
    assert.equal(slots[0].hourKo, "오전 9시");
    assert.equal(slots[2].conditionKo, "비");
    assert.equal(slots[2].precipProb, 60);
    for (const s of slots) {
      assert.equal(containsEnglishLetters(s.hourKo), false);
      assert.equal(containsEnglishLetters(s.conditionKo), false);
    }
  });
});
