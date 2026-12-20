import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getKstDateString, nowIso } from "./date";
import { computePlanDiff } from "./plan-diff";
import { normalizeSpelledOutKoreanTemperatures } from "./providers/llm";
import {
  DEFAULT_STORE_ID,
  type BriefingStatus,
  type ContextMemory,
  type CopilotMessage,
  type DailyBriefing,
  type DeliveryChannel,
  type DeliveryStatus,
  type FeedbackCategoryKo,
  type FeedbackStatus,
  type FeedbackTriageType,
  type LocalEventCategoryKo,
  type LocalEventItem,
  type LocalEventSourceType,
  type LocalNewsItem,
  type MemoryCategory,
  type MemorySourceType,
  type OrderPlanItem,
  type OwnerFeedbackItem,
  type StateEvent,
  type StateEventType,
  type StorePlanTier,
  type StoreProfile,
  type SwarmRunReport,
  type WeatherBundle,
} from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const DEFAULT_DB_PATH = path.join(DATA_DIR, "convini-mate.db");

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dbPath = process.env.CONVINI_DB_PATH || DEFAULT_DB_PATH;
  if (dbPath !== ":memory:") {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }
  db.exec("PRAGMA foreign_keys = ON;");

  initSchema(db);
  seedInitialDataIfEmpty(db);

  dbInstance = db;
  return db;
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS store_profile (
      id TEXT PRIMARY KEY,
      store_name_ko TEXT NOT NULL,
      store_name_en TEXT NOT NULL,
      address_ko TEXT NOT NULL,
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      cutoff_time_ko TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS daily_briefings (
      id TEXT PRIMARY KEY,
      briefing_date TEXT UNIQUE NOT NULL,
      status TEXT NOT NULL,
      weather_json TEXT NOT NULL,
      news_json TEXT NOT NULL,
      summary_ko TEXT NOT NULL,
      context_snapshot_json TEXT NOT NULL,
      draft_plan_json TEXT NOT NULL,
      current_plan_json TEXT NOT NULL,
      final_plan_json TEXT,
      plan_diff_json TEXT NOT NULL,
      delivered_at TEXT,
      delivery_channel TEXT,
      delivery_status TEXT,
      first_opened_at TEXT,
      last_opened_at TEXT,
      open_count INTEGER NOT NULL DEFAULT 0,
      finalized_at TEXT,
      rating INTEGER,
      evaluation_memo TEXT,
      evaluated_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS copilot_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      briefing_date TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      input_mode TEXT NOT NULL DEFAULT 'text',
      plan_mutations_json TEXT,
      extracted_memories_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_copilot_date ON copilot_messages (briefing_date, id);

    CREATE TABLE IF NOT EXISTS state_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      briefing_date TEXT NOT NULL,
      event_type TEXT NOT NULL,
      actor TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_events_date ON state_events (briefing_date, id);

    CREATE TABLE IF NOT EXISTS context_memories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      product_category TEXT,
      rule_ko TEXT NOT NULL,
      rule_en TEXT NOT NULL,
      adjustment_hint TEXT,
      source_type TEXT NOT NULL,
      source_date TEXT,
      confidence REAL NOT NULL DEFAULT 0.7,
      evidence_count INTEGER NOT NULL DEFAULT 1,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS swarm_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      episode_count INTEGER NOT NULL,
      avg_rating REAL,
      override_rate REAL NOT NULL,
      report_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_date TEXT NOT NULL,
      end_date TEXT,
      category_ko TEXT NOT NULL,
      place_ko TEXT NOT NULL,
      title_ko TEXT NOT NULL,
      summary_ko TEXT NOT NULL,
      priority INTEGER NOT NULL DEFAULT 2,
      source_type TEXT NOT NULL,
      link TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(event_date, place_ko, title_ko)
    );

    CREATE INDEX IF NOT EXISTS idx_local_events_date ON local_events (event_date, priority, id);

    CREATE TABLE IF NOT EXISTS terms_consents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      store_id TEXT NOT NULL DEFAULT 'wirye-gwell',
      terms_version TEXT NOT NULL,
      accepted_at TEXT NOT NULL,
      user_agent TEXT
    );

    CREATE TABLE IF NOT EXISTS owner_feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      store_id TEXT NOT NULL DEFAULT 'wirye-gwell',
      category_ko TEXT NOT NULL,
      message_ko TEXT NOT NULL,
      page_path TEXT NOT NULL DEFAULT '/',
      viewport TEXT,
      user_agent TEXT,
      triage_type TEXT NOT NULL DEFAULT 'other',
      triage_summary_en TEXT NOT NULL DEFAULT '',
      triage_priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'new',
      github_issue_number INTEGER,
      github_issue_url TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_owner_feedback_created ON owner_feedback (created_at DESC, id DESC);
  `);

  // Idempotent migration for existing databases
  const cols = db.prepare("PRAGMA table_info(daily_briefings)").all() as Array<{ name: string }>;
  const colNames = new Set(cols.map((c) => c.name));
  if (!colNames.has("delivered_at")) {
    db.exec("ALTER TABLE daily_briefings ADD COLUMN delivered_at TEXT;");
  }
  if (!colNames.has("delivery_channel")) {
    db.exec("ALTER TABLE daily_briefings ADD COLUMN delivery_channel TEXT;");
  }
  if (!colNames.has("delivery_status")) {
    db.exec("ALTER TABLE daily_briefings ADD COLUMN delivery_status TEXT;");
  }
  if (!colNames.has("trends_json")) {
    db.exec("ALTER TABLE daily_briefings ADD COLUMN trends_json TEXT;");
  }
  if (!colNames.has("recommendations_ko_json")) {
    db.exec("ALTER TABLE daily_briefings ADD COLUMN recommendations_ko_json TEXT;");
  }
  if (!colNames.has("local_events_json")) {
    db.exec("ALTER TABLE daily_briefings ADD COLUMN local_events_json TEXT;");
  }
  if (!colNames.has("tomorrow_notes_ko_json")) {
    db.exec("ALTER TABLE daily_briefings ADD COLUMN tomorrow_notes_ko_json TEXT;");
  }

  // Multi-tenancy columns on store_profile
  const storeCols = new Set(
    (db.prepare("PRAGMA table_info(store_profile)").all() as Array<{ name: string }>).map(
      (c) => c.name
    )
  );
  if (!storeCols.has("chain_ko")) {
    db.exec("ALTER TABLE store_profile ADD COLUMN chain_ko TEXT NOT NULL DEFAULT 'GS25';");
  }
  if (!storeCols.has("passcode")) {
    db.exec("ALTER TABLE store_profile ADD COLUMN passcode TEXT NOT NULL DEFAULT '1247';");
  }
  if (!storeCols.has("plan_tier")) {
    db.exec("ALTER TABLE store_profile ADD COLUMN plan_tier TEXT NOT NULL DEFAULT 'free_forever';");
  }
  if (!storeCols.has("news_query_ko")) {
    db.exec("ALTER TABLE store_profile ADD COLUMN news_query_ko TEXT;");
  }
  if (!storeCols.has("active")) {
    db.exec("ALTER TABLE store_profile ADD COLUMN active INTEGER NOT NULL DEFAULT 1;");
  }

  // Multi-tenancy store_id column on child tables
  const addStoreIdIfMissing = (table: string) => {
    const tCols = new Set(
      (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map(
        (c) => c.name
      )
    );
    if (!tCols.has("store_id")) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN store_id TEXT NOT NULL DEFAULT 'wirye-gwell';`);
    }
  };
  addStoreIdIfMissing("copilot_messages");
  addStoreIdIfMissing("state_events");
  addStoreIdIfMissing("context_memories");
  addStoreIdIfMissing("local_events");

  // Rebuild daily_briefings once (preserving 100% of existing rows) to change
  // UNIQUE(briefing_date) -> UNIQUE(store_id, briefing_date) for true multi-tenancy.
  if (!colNames.has("store_id")) {
    db.exec(`
      BEGIN TRANSACTION;
      CREATE TABLE daily_briefings_v2 (
        id TEXT PRIMARY KEY,
        store_id TEXT NOT NULL DEFAULT 'wirye-gwell',
        briefing_date TEXT NOT NULL,
        status TEXT NOT NULL,
        weather_json TEXT NOT NULL,
        news_json TEXT NOT NULL,
        trends_json TEXT,
        local_events_json TEXT,
        summary_ko TEXT NOT NULL,
        recommendations_ko_json TEXT,
        tomorrow_notes_ko_json TEXT,
        context_snapshot_json TEXT NOT NULL,
        draft_plan_json TEXT NOT NULL,
        current_plan_json TEXT NOT NULL,
        final_plan_json TEXT,
        plan_diff_json TEXT NOT NULL,
        delivered_at TEXT,
        delivery_channel TEXT,
        delivery_status TEXT,
        first_opened_at TEXT,
        last_opened_at TEXT,
        open_count INTEGER NOT NULL DEFAULT 0,
        finalized_at TEXT,
        rating INTEGER,
        evaluation_memo TEXT,
        evaluated_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(store_id, briefing_date)
      );
      INSERT INTO daily_briefings_v2 (
        id, store_id, briefing_date, status, weather_json, news_json, trends_json, local_events_json,
        summary_ko, recommendations_ko_json, tomorrow_notes_ko_json, context_snapshot_json,
        draft_plan_json, current_plan_json, final_plan_json, plan_diff_json,
        delivered_at, delivery_channel, delivery_status,
        first_opened_at, last_opened_at, open_count, finalized_at,
        rating, evaluation_memo, evaluated_at, created_at, updated_at
      )
      SELECT
        id, 'wirye-gwell', briefing_date, status, weather_json, news_json, trends_json, local_events_json,
        summary_ko, recommendations_ko_json, tomorrow_notes_ko_json, context_snapshot_json,
        draft_plan_json, current_plan_json, final_plan_json, plan_diff_json,
        delivered_at, delivery_channel, delivery_status,
        first_opened_at, last_opened_at, open_count, finalized_at,
        rating, evaluation_memo, evaluated_at, created_at, updated_at
      FROM daily_briefings;
      DROP TABLE daily_briefings;
      ALTER TABLE daily_briefings_v2 RENAME TO daily_briefings;
      CREATE INDEX IF NOT EXISTS idx_briefings_store_date ON daily_briefings (store_id, briefing_date DESC);
      COMMIT;
    `);
  }
}

function migrateStoreLocationToWiryeGwell(db: DatabaseSync) {
  const oldStore = db
    .prepare("SELECT id FROM store_profile WHERE id = 'wirye-central-plaza'")
    .get();
  if (!oldStore) return;

  const ts = nowIso();
  db.prepare(
    `UPDATE store_profile
     SET id = 'wirye-gwell',
         store_name_ko = '위례지웰 편의점',
         store_name_en = 'GS25 Wirye Gwell',
         address_ko = '경기도 하남시 위례대로 220-1 (학암동 654, 위례 지웰푸르지오)',
         lat = 37.4814,
         lon = 127.1493,
         updated_at = ?
     WHERE id = 'wirye-central-plaza'`
  ).run(ts);

  // Refresh old seeded location memories while preserving all owner-learned memories
  db.prepare(
    `UPDATE context_memories
     SET rule_ko = '위례 지웰푸르지오 784세대 입주민과 도보 3분 위례도서관 이용객이 많아 오후 간식·삼각김밥·커피 수요가 꾸준합니다.',
         rule_en = '784-unit Wirye Gwell Prugio residents and nearby Wirye Library visitors (3 min walk) drive steady afternoon snack, kimbap, and coffee demand.',
         updated_at = ?
     WHERE source_type = 'seed' AND rule_ko LIKE '%위례중앙광장 학원가%'`
  ).run(ts);

  db.prepare(
    `UPDATE context_memories
     SET rule_ko = '주말 휴먼링 산책객과 인근 스타필드시티 위례·도서관 방문객이 몰리는 날에는 생수와 간편 음료가 빨리 소진됩니다.',
         rule_en = 'Weekend Human Ring walkers and nearby Starfield City Wirye / library visitors rapidly deplete bottled water and RTD drinks.',
         updated_at = ?
     WHERE source_type = 'seed' AND rule_ko LIKE '%위례중앙광장 주말 행사%'`
  ).run(ts);
}

function seedInitialDataIfEmpty(db: DatabaseSync) {
  const countRow = db.prepare("SELECT COUNT(*) as cnt FROM store_profile").get() as { cnt: number };
  if (countRow.cnt > 0) {
    migrateStoreLocationToWiryeGwell(db);
    return;
  }

  const ts = nowIso();
  db.prepare(
    `INSERT INTO store_profile (id, store_name_ko, store_name_en, address_ko, lat, lon, cutoff_time_ko, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    "wirye-gwell",
    "위례지웰 편의점",
    "GS25 Wirye Gwell",
    "경기도 하남시 위례대로 220-1 (학암동 654, 위례 지웰푸르지오)",
    37.4814,
    127.1493,
    "오전 10시",
    ts
  );

  // Seed initial store memories in Context Database
  const seedMemories: Array<{
    category: MemoryCategory;
    product_category: string | null;
    rule_ko: string;
    rule_en: string;
    adjustment_hint: string | null;
    source_type: MemorySourceType;
    source_date: string | null;
    confidence: number;
    evidence_count: number;
  }> = [
    {
      category: "store_fact",
      product_category: "간식·과자",
      rule_ko: "위례 지웰푸르지오 784세대 입주민과 도보 3분 위례도서관 이용객이 많아 오후 간식·삼각김밥·커피 수요가 꾸준합니다.",
      rule_en: "784-unit Wirye Gwell Prugio residents and nearby Wirye Library visitors (3 min walk) drive steady afternoon snack, kimbap, and coffee demand.",
      adjustment_hint: "+15%",
      source_type: "seed",
      source_date: getKstDateString(-14),
      confidence: 0.9,
      evidence_count: 5,
    },
    {
      category: "weather_rule",
      product_category: "우산·우비",
      rule_ko: "비 예보가 50% 이상이면 우산과 따뜻한 음료 판매가 빠르게 올라갑니다.",
      rule_en: "When precipitation probability exceeds 50%, umbrella and warm beverage sales spike.",
      adjustment_hint: "boost_rain",
      source_type: "seed",
      source_date: getKstDateString(-10),
      confidence: 0.85,
      evidence_count: 4,
    },
    {
      category: "waste_pattern",
      product_category: "도시락·샌드위치",
      rule_ko: "비가 오거나 기온이 뚝 떨어지는 날에는 도시락 폐기가 남기 쉬워 평소보다 조금 줄이는 편이 안전합니다.",
      rule_en: "On rainy or sudden cold-snap days, bento/sandwich waste tends to rise; trimming slightly prevents spoilage.",
      adjustment_hint: "-15%",
      source_type: "evaluation",
      source_date: getKstDateString(-3),
      confidence: 0.82,
      evidence_count: 2,
    },
    {
      category: "local_event",
      product_category: "시원한 음료·생수",
      rule_ko: "주말 휴먼링 산책객과 인근 스타필드시티 위례·도서관 방문객이 몰리는 날에는 생수와 간편 음료가 빨리 소진됩니다.",
      rule_en: "Weekend Human Ring walkers and nearby Starfield City Wirye / library visitors rapidly deplete bottled water and RTD drinks.",
      adjustment_hint: "+25%",
      source_type: "seed",
      source_date: getKstDateString(-7),
      confidence: 0.88,
      evidence_count: 3,
    },
    {
      category: "owner_correction",
      product_category: "김밥·삼각김밥",
      rule_ko: "위례대로 평일 아침 출근길 손님은 참치마요·전주비빔 삼각김밥을 가장 먼저 찾습니다.",
      rule_en: "Weekday morning commuters along Wirye-daero prioritize tuna-mayo and Jeonju bibim triangle kimbap first.",
      adjustment_hint: "+10%",
      source_type: "chat_correction",
      source_date: getKstDateString(-2),
      confidence: 0.78,
      evidence_count: 2,
    },
  ];

  const insertMem = db.prepare(
    `INSERT INTO context_memories
      (category, product_category, rule_ko, rule_en, adjustment_hint, source_type, source_date, confidence, evidence_count, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );

  for (const m of seedMemories) {
    insertMem.run(
      m.category,
      m.product_category,
      m.rule_ko,
      m.rule_en,
      m.adjustment_hint,
      m.source_type,
      m.source_date,
      m.confidence,
      m.evidence_count,
      ts,
      ts
    );
  }

  // Seed 3 historical days so both Owner History and Admin Audit Console are rich on first load
  seedHistoricalDay(db, -3, {
    status: "evaluated",
    tempMin: -2,
    tempMax: 4,
    precipProb: 70,
    conditionKo: "비",
    conditionEn: "Rain",
    pm10: 28,
    pm25: 14,
    gradeKo: "좋음",
    gradeEn: "Good",
    summaryKo:
      "오늘은 비 소식이 있고 낮에도 쌀쌀합니다. 우산과 따뜻한 음료를 넉넉히 준비하시고, 비 오는 날 남기 쉬운 도시락은 평소보다 조금 줄여 보시는 것을 권해 드립니다.",
    rating: 4,
    memo: "우산이랑 따뜻한 캔커피가 잘 나갔어. 도시락은 추천대로 줄였더니 폐기가 하나도 안 남아서 좋았네.",
    chatOwner: "어제 우산이 아직 창고에 5개 남아 있어서 우산은 3개만 더 넣을게.",
    chatAssistant:
      "네, 창고 재고 반영해서 우산·우비 발주 수량을 8개에서 3개로 줄여 드렸습니다. 따뜻한 음료는 그대로 넉넉히 유지했습니다.",
    overrideCategoryId: "umbrella",
    overrideQty: 3,
  });

  seedHistoricalDay(db, -2, {
    status: "evaluated",
    tempMin: -4,
    tempMax: 5,
    precipProb: 10,
    conditionKo: "맑음",
    conditionEn: "Clear sky",
    pm10: 88,
    pm25: 42,
    gradeKo: "나쁨",
    gradeEn: "Poor",
    summaryKo:
      "오늘은 맑지만 미세먼지가 나쁨 수준입니다. 마스크와 생수를 평소보다 넉넉히 챙기시고, 학원가 하교 시간대에 맞춰 삼각김밥과 간식을 충분히 준비해 주세요.",
    rating: 3,
    memo: "삼각김밥은 딱 맞았는데 호빵이 생각보다 빨리 다 팔려서 오후에 조금 아쉬웠어.",
    chatOwner: "미세먼지 나쁘면 생수랑 마스크 조금 더 늘려줘.",
    chatAssistant:
      "알겠습니다. 미세먼지 나쁨에 맞춰 마스크·휴지를 10개, 시원한 음료·생수를 28개로 늘려 반영했습니다.",
    overrideCategoryId: "mask",
    overrideQty: 10,
  });

  seedHistoricalDay(db, -1, {
    status: "finalized",
    tempMin: -3,
    tempMax: 6,
    precipProb: 20,
    conditionKo: "구름 조금",
    conditionEn: "Partly cloudy",
    pm10: 45,
    pm25: 23,
    gradeKo: "보통",
    gradeEn: "Moderate",
    summaryKo:
      "어제 호빵이 빨리 팔렸던 기록을 반영해 오늘은 따뜻한 간식을 평소보다 넉넉히 잡았습니다. 날씨는 큰 무리 없이 선선한 편이라 출근길 삼각김밥과 하교 간식 위주로 준비하시면 좋겠습니다.",
    rating: null,
    memo: null,
    chatOwner: "내일 위례초 쪽에 작은 행사가 있어서 간식이 좀 더 나갈 것 같아.",
    chatAssistant:
      "위례초 인근 행사 소식 반영했습니다. 간식·과자 수량을 24개에서 30개로 늘리고, 매장 기억에도 남겨 두었습니다.",
    overrideCategoryId: "snacks",
    overrideQty: 30,
  });
}

function seedHistoricalDay(
  db: DatabaseSync,
  offsetDays: number,
  cfg: {
    status: BriefingStatus;
    tempMin: number;
    tempMax: number;
    precipProb: number;
    conditionKo: string;
    conditionEn: string;
    pm10: number;
    pm25: number;
    gradeKo: "좋음" | "보통" | "나쁨" | "매우 나쁨";
    gradeEn: "Good" | "Moderate" | "Poor" | "Very Poor";
    summaryKo: string;
    rating: number | null;
    memo: string | null;
    chatOwner: string;
    chatAssistant: string;
    overrideCategoryId: string;
    overrideQty: number;
  }
) {
  const dateStr = getKstDateString(offsetDays);
  const nextDateStr = getKstDateString(offsetDays + 1);
  const next2DateStr = getKstDateString(offsetDays + 2);
  const baseTime = new Date(Date.now() + offsetDays * 86400 * 1000);
  const createdAt = new Date(baseTime.getTime() - 4 * 3600 * 1000).toISOString();
  const openedAt = new Date(baseTime.getTime() - 3 * 3600 * 1000).toISOString();
  const finalizedAt = new Date(baseTime.getTime() - 2 * 3600 * 1000).toISOString();
  const evaluatedAt = cfg.rating ? new Date(baseTime.getTime() + 6 * 3600 * 1000).toISOString() : null;

  const weather: WeatherBundle = {
    locationKo: "위례 지웰푸르지오 일대",
    locationEn: "Wirye Gwell Prugio, Hakam-dong, Hanam-si",
    fetchedAt: createdAt,
    source: "open-meteo",
    days: [
      {
        date: dateStr,
        labelKo: "오늘",
        tempMin: cfg.tempMin,
        tempMax: cfg.tempMax,
        precipProb: cfg.precipProb,
        precipMm: cfg.precipProb >= 50 ? 6.2 : 0,
        weatherCode: cfg.precipProb >= 50 ? 61 : 2,
        conditionKo: cfg.conditionKo,
        conditionEn: cfg.conditionEn,
      },
      {
        date: nextDateStr,
        labelKo: "내일",
        tempMin: cfg.tempMin - 1,
        tempMax: cfg.tempMax + 1,
        precipProb: 20,
        precipMm: 0,
        weatherCode: 2,
        conditionKo: "구름 조금",
        conditionEn: "Partly cloudy",
      },
      {
        date: next2DateStr,
        labelKo: "모레",
        tempMin: cfg.tempMin,
        tempMax: cfg.tempMax + 2,
        precipProb: 10,
        precipMm: 0,
        weatherCode: 0,
        conditionKo: "맑음",
        conditionEn: "Clear sky",
      },
    ],
    airQuality: {
      pm10: cfg.pm10,
      pm25: cfg.pm25,
      gradeKo: cfg.gradeKo,
      gradeEn: cfg.gradeEn,
      source: "open-meteo-air",
    },
  };

  const news: LocalNewsItem[] = [
    {
      title: "하남 위례도서관 주말 독서 프로그램 및 학암동 주변 유동인구 증가",
      link: "https://news.google.com/search?q=%ED%95%98%EB%82%A8+%EC%9C%84%EB%A1%80&hl=ko&gl=KR",
      publishedAt: createdAt,
      sourceName: "하남 지역소식",
      impactTagKo: "동네소식",
      impactTagEn: "local",
    },
  ];

  const draftPlan: OrderPlanItem[] = [
    {
      id: "kimbap",
      categoryKo: "김밥·삼각김밥",
      categoryEn: "Kimbap & Triangle Kimbap",
      baseQty: 24,
      suggestedQty: 26,
      unitKo: "개",
      deltaPercent: 8,
      directionKo: "늘리기",
      reasonKo: "출근길과 학원가 하교 수요를 반영했습니다.",
      appliedMemoryIds: [1, 5],
    },
    {
      id: "bento",
      categoryKo: "도시락·샌드위치",
      categoryEn: "Bento & Sandwiches",
      baseQty: 14,
      suggestedQty: cfg.precipProb >= 50 ? 12 : 14,
      unitKo: "개",
      deltaPercent: cfg.precipProb >= 50 ? -14 : 0,
      directionKo: cfg.precipProb >= 50 ? "줄이기" : "평소대로",
      reasonKo:
        cfg.precipProb >= 50
          ? "비 오는 날 폐기 예방 기록을 반영해 조금 줄였습니다."
          : "평소 판매량에 맞춰 유지했습니다.",
      appliedMemoryIds: cfg.precipProb >= 50 ? [3] : [],
    },
    {
      id: "warm_snack",
      categoryKo: "따뜻한 음료·호빵",
      categoryEn: "Warm Drinks & Steamed Buns",
      baseQty: 16,
      suggestedQty: cfg.tempMax <= 6 ? 20 : 16,
      unitKo: "개",
      deltaPercent: cfg.tempMax <= 6 ? 25 : 0,
      directionKo: cfg.tempMax <= 6 ? "늘리기" : "평소대로",
      reasonKo: "낮 기온이 쌀쌀해 따뜻한 상품 수요가 높습니다.",
      appliedMemoryIds: [2],
    },
    {
      id: "cold_drink",
      categoryKo: "시원한 음료·생수",
      categoryEn: "Cold Drinks & Water",
      baseQty: 24,
      suggestedQty: 24,
      unitKo: "개",
      deltaPercent: 0,
      directionKo: "평소대로",
      reasonKo: "기본 수요를 유지합니다.",
      appliedMemoryIds: [],
    },
    {
      id: "umbrella",
      categoryKo: "우산·우비",
      categoryEn: "Umbrellas & Raincoats",
      baseQty: 2,
      suggestedQty: cfg.precipProb >= 50 ? 8 : 2,
      unitKo: "개",
      deltaPercent: cfg.precipProb >= 50 ? 300 : 0,
      directionKo: cfg.precipProb >= 50 ? "늘리기" : "평소대로",
      reasonKo: cfg.precipProb >= 50 ? "비 예보에 맞춰 넉넉히 잡았습니다." : "비 소식이 적어 최소 수량만 유지합니다.",
      appliedMemoryIds: cfg.precipProb >= 50 ? [2] : [],
    },
    {
      id: "mask",
      categoryKo: "마스크·휴지",
      categoryEn: "Masks & Tissues",
      baseQty: 6,
      suggestedQty: cfg.gradeKo === "나쁨" ? 8 : 6,
      unitKo: "개",
      deltaPercent: cfg.gradeKo === "나쁨" ? 33 : 0,
      directionKo: cfg.gradeKo === "나쁨" ? "늘리기" : "평소대로",
      reasonKo: cfg.gradeKo === "나쁨" ? "미세먼지 나쁨 예보를 반영했습니다." : "평소 수준 유지입니다.",
      appliedMemoryIds: [],
    },
    {
      id: "snacks",
      categoryKo: "간식·과자",
      categoryEn: "Snacks & Confectionery",
      baseQty: 22,
      suggestedQty: 24,
      unitKo: "개",
      deltaPercent: 9,
      directionKo: "늘리기",
      reasonKo: "위례중앙광장 학원가 오후 수요를 반영했습니다.",
      appliedMemoryIds: [1],
    },
  ];

  const finalPlan: OrderPlanItem[] = draftPlan.map((item) => {
    if (item.id !== cfg.overrideCategoryId) return item;
    return {
      ...item,
      suggestedQty: cfg.overrideQty,
      deltaPercent: Math.round(((cfg.overrideQty - item.baseQty) / Math.max(item.baseQty, 1)) * 100),
      directionKo:
        cfg.overrideQty > item.baseQty
          ? "늘리기"
          : cfg.overrideQty < item.baseQty
          ? "줄이기"
          : "평소대로",
      ownerAdjusted: true,
    };
  });

  const planDiff = computePlanDiff(draftPlan, finalPlan);

  const contextSnapshot = [
    {
      id: 1,
      category: "store_fact",
      rule_ko: "위례중앙광장 학원가 하교 시간(오후 3~6시)에 삼각김밥과 간식 수요가 크게 늘어납니다.",
      rule_en: "After-school academy rush (3-6 PM) around Wirye Central Plaza drives strong demand for triangle kimbap and snacks.",
      confidence: 0.9,
    },
    {
      id: 2,
      category: "weather_rule",
      rule_ko: "비 예보가 50% 이상이면 우산과 따뜻한 음료 판매가 빠르게 올라갑니다.",
      rule_en: "When precipitation probability exceeds 50%, umbrella and warm beverage sales spike.",
      confidence: 0.85,
    },
  ];

  db.prepare(
    `INSERT INTO daily_briefings (
      id, briefing_date, status, weather_json, news_json, summary_ko, context_snapshot_json,
      draft_plan_json, current_plan_json, final_plan_json, plan_diff_json,
      first_opened_at, last_opened_at, open_count, finalized_at, rating, evaluation_memo, evaluated_at,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    dateStr,
    dateStr,
    cfg.status,
    JSON.stringify(weather),
    JSON.stringify(news),
    cfg.summaryKo,
    JSON.stringify(contextSnapshot),
    JSON.stringify(draftPlan),
    JSON.stringify(finalPlan),
    JSON.stringify(finalPlan),
    JSON.stringify(planDiff),
    openedAt,
    finalizedAt,
    2,
    finalizedAt,
    cfg.rating,
    cfg.memo,
    evaluatedAt,
    createdAt,
    evaluatedAt ?? finalizedAt
  );

  // Seed chat messages
  const insertMsg = db.prepare(
    `INSERT INTO copilot_messages (briefing_date, role, content, input_mode, plan_mutations_json, extracted_memories_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  insertMsg.run(dateStr, "owner", cfg.chatOwner, "text", null, null, openedAt);
  insertMsg.run(
    dateStr,
    "assistant",
    cfg.chatAssistant,
    "text",
    JSON.stringify(planDiff.entries),
    null,
    finalizedAt
  );

  // Seed append-only state events
  const insertEvt = db.prepare(
    `INSERT INTO state_events (briefing_date, event_type, actor, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?)`
  );
  insertEvt.run(dateStr, "generated", "system", JSON.stringify({ source: "seed" }), createdAt);
  insertEvt.run(dateStr, "delivered", "system", JSON.stringify({ channel: "morning_briefing" }), createdAt);
  insertEvt.run(dateStr, "opened", "owner", JSON.stringify({ openCount: 1 }), openedAt);
  insertEvt.run(dateStr, "copilot_turn", "owner", JSON.stringify({ message: cfg.chatOwner }), openedAt);
  insertEvt.run(dateStr, "finalized", "owner", JSON.stringify({ changedCount: planDiff.changedCount }), finalizedAt);
  if (cfg.rating && evaluatedAt) {
    insertEvt.run(
      dateStr,
      "evaluated",
      "owner",
      JSON.stringify({ rating: cfg.rating, memo: cfg.memo }),
      evaluatedAt
    );
  }
}

// ---------- Row Mappers ----------

interface BriefingRow {
  id: string;
  briefing_date: string;
  status: BriefingStatus;
  weather_json: string;
  news_json: string;
  trends_json?: string | null;
  local_events_json?: string | null;
  summary_ko: string;
  recommendations_ko_json?: string | null;
  tomorrow_notes_ko_json?: string | null;
  context_snapshot_json: string;
  draft_plan_json: string;
  current_plan_json: string;
  final_plan_json: string | null;
  plan_diff_json: string;
  delivered_at: string | null;
  delivery_channel: DeliveryChannel | null;
  delivery_status: DeliveryStatus | null;
  first_opened_at: string | null;
  last_opened_at: string | null;
  open_count: number;
  finalized_at: string | null;
  rating: number | null;
  evaluation_memo: string | null;
  evaluated_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapBriefingRow(row: BriefingRow & { store_id?: string }): DailyBriefing {
  return {
    id: row.id,
    store_id: row.store_id ?? DEFAULT_STORE_ID,
    briefing_date: row.briefing_date,
    status: row.status,
    weather: JSON.parse(row.weather_json),
    news: JSON.parse(row.news_json),
    trends: row.trends_json ? JSON.parse(row.trends_json) : [],
    local_events: row.local_events_json ? JSON.parse(row.local_events_json) : [],
    summary_ko: normalizeSpelledOutKoreanTemperatures(row.summary_ko),
    recommendations_ko: row.recommendations_ko_json
      ? (JSON.parse(row.recommendations_ko_json) as string[]).map(
          normalizeSpelledOutKoreanTemperatures
        )
      : [],
    tomorrow_notes_ko: row.tomorrow_notes_ko_json
      ? (JSON.parse(row.tomorrow_notes_ko_json) as string[]).map(
          normalizeSpelledOutKoreanTemperatures
        )
      : [],
    context_snapshot: JSON.parse(row.context_snapshot_json),
    draft_plan: JSON.parse(row.draft_plan_json),
    current_plan: JSON.parse(row.current_plan_json),
    final_plan: row.final_plan_json ? JSON.parse(row.final_plan_json) : null,
    plan_diff: JSON.parse(row.plan_diff_json),
    delivered_at: row.delivered_at ?? null,
    delivery_channel: row.delivery_channel ?? null,
    delivery_status: row.delivery_status ?? null,
    first_opened_at: row.first_opened_at,
    last_opened_at: row.last_opened_at,
    open_count: row.open_count,
    finalized_at: row.finalized_at,
    rating: row.rating,
    evaluation_memo: row.evaluation_memo,
    evaluated_at: row.evaluated_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

// ---------- Query Helpers ----------

export function getBriefingByDate(
  dateStr: string,
  storeId = DEFAULT_STORE_ID
): DailyBriefing | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM daily_briefings WHERE store_id = ? AND briefing_date = ?")
    .get(storeId, dateStr) as (BriefingRow & { store_id?: string }) | undefined;
  return row ? mapBriefingRow(row) : null;
}

export function listBriefings(limit = 30, storeId = DEFAULT_STORE_ID): DailyBriefing[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM daily_briefings WHERE store_id = ? ORDER BY briefing_date DESC LIMIT ?")
    .all(storeId, limit) as unknown as Array<BriefingRow & { store_id?: string }>;
  return rows.map(mapBriefingRow);
}

export function appendStateEvent(
  briefingDate: string,
  eventType: StateEventType,
  actor: StateEvent["actor"],
  payload: Record<string, unknown>,
  storeId = DEFAULT_STORE_ID
): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO state_events (store_id, briefing_date, event_type, actor, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(storeId, briefingDate, eventType, actor, JSON.stringify(payload), nowIso());
}

export function listStateEvents(briefingDate: string, storeId = DEFAULT_STORE_ID): StateEvent[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM state_events WHERE store_id = ? AND briefing_date = ? ORDER BY id ASC")
    .all(storeId, briefingDate) as unknown as Array<{
    id: number;
    briefing_date: string;
    event_type: StateEventType;
    actor: StateEvent["actor"];
    payload_json: string;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    briefing_date: r.briefing_date,
    event_type: r.event_type,
    actor: r.actor,
    payload: JSON.parse(r.payload_json),
    created_at: r.created_at,
  }));
}

export function listCopilotMessages(
  briefingDate: string,
  storeId = DEFAULT_STORE_ID
): CopilotMessage[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM copilot_messages WHERE store_id = ? AND briefing_date = ? ORDER BY id ASC"
    )
    .all(storeId, briefingDate) as unknown as Array<{
    id: number;
    briefing_date: string;
    role: "owner" | "assistant";
    content: string;
    input_mode: "text" | "voice";
    plan_mutations_json: string | null;
    extracted_memories_json: string | null;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    briefing_date: r.briefing_date,
    role: r.role,
    content: r.content,
    input_mode: r.input_mode,
    plan_mutations: r.plan_mutations_json ? JSON.parse(r.plan_mutations_json) : null,
    extracted_memories: r.extracted_memories_json ? JSON.parse(r.extracted_memories_json) : null,
    created_at: r.created_at,
  }));
}

export function insertCopilotMessage(params: {
  storeId?: string;
  briefingDate: string;
  role: "owner" | "assistant";
  content: string;
  inputMode?: "text" | "voice";
  planMutations?: unknown[] | null;
  extractedMemories?: Array<{ id: number; rule_ko: string; rule_en: string }> | null;
}): CopilotMessage {
  const db = getDb();
  const ts = nowIso();
  const storeId = params.storeId || DEFAULT_STORE_ID;
  const res = db
    .prepare(
      `INSERT INTO copilot_messages (store_id, briefing_date, role, content, input_mode, plan_mutations_json, extracted_memories_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      storeId,
      params.briefingDate,
      params.role,
      params.content,
      params.inputMode ?? "text",
      params.planMutations ? JSON.stringify(params.planMutations) : null,
      params.extractedMemories ? JSON.stringify(params.extractedMemories) : null,
      ts
    );

  return {
    id: Number(res.lastInsertRowid),
    briefing_date: params.briefingDate,
    role: params.role,
    content: params.content,
    input_mode: params.inputMode ?? "text",
    plan_mutations: (params.planMutations as CopilotMessage["plan_mutations"]) ?? null,
    extracted_memories: params.extractedMemories ?? null,
    created_at: ts,
  };
}

export function listContextMemories(
  onlyActive = false,
  storeId = DEFAULT_STORE_ID
): ContextMemory[] {
  const db = getDb();
  const sql = onlyActive
    ? "SELECT * FROM context_memories WHERE store_id = ? AND active = 1 ORDER BY confidence DESC, evidence_count DESC, id DESC"
    : "SELECT * FROM context_memories WHERE store_id = ? ORDER BY active DESC, updated_at DESC, id DESC";
  return db.prepare(sql).all(storeId) as unknown as ContextMemory[];
}

export function upsertContextMemory(input: {
  category: MemoryCategory;
  product_category: string | null;
  rule_ko: string;
  rule_en: string;
  adjustment_hint?: string | null;
  source_type: MemorySourceType;
  source_date?: string | null;
  confidence?: number;
}): ContextMemory {
  const db = getDb();
  const ts = nowIso();

  // Check for existing active memory with same rule_ko or same category+product_category+adjustment_hint
  const existing = db
    .prepare(
      `SELECT * FROM context_memories
       WHERE active = 1 AND (rule_ko = ? OR (category = ? AND COALESCE(product_category, '') = COALESCE(?, '') AND COALESCE(adjustment_hint, '') = COALESCE(?, '')))
       LIMIT 1`
    )
    .get(
      input.rule_ko,
      input.category,
      input.product_category ?? null,
      input.adjustment_hint ?? null
    ) as ContextMemory | undefined;

  if (existing) {
    const newCount = existing.evidence_count + 1;
    const newConf = Number(Math.min(0.98, existing.confidence + 0.05).toFixed(2));
    db.prepare(
      `UPDATE context_memories
       SET evidence_count = ?, confidence = ?, source_date = COALESCE(?, source_date), updated_at = ?
       WHERE id = ?`
    ).run(newCount, newConf, input.source_date ?? null, ts, existing.id);

    return {
      ...existing,
      evidence_count: newCount,
      confidence: newConf,
      source_date: input.source_date ?? existing.source_date,
      updated_at: ts,
    };
  }

  const conf = input.confidence ?? 0.72;
  const res = db
    .prepare(
      `INSERT INTO context_memories
        (category, product_category, rule_ko, rule_en, adjustment_hint, source_type, source_date, confidence, evidence_count, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`
    )
    .run(
      input.category,
      input.product_category ?? null,
      input.rule_ko,
      input.rule_en,
      input.adjustment_hint ?? null,
      input.source_type,
      input.source_date ?? getKstDateString(0),
      conf,
      ts,
      ts
    );

  return db
    .prepare("SELECT * FROM context_memories WHERE id = ?")
    .get(Number(res.lastInsertRowid)) as unknown as ContextMemory;
}

export function updateContextMemory(
  id: number,
  patch: Partial<Pick<ContextMemory, "rule_ko" | "rule_en" | "active" | "confidence" | "adjustment_hint" | "product_category">>
): ContextMemory | null {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM context_memories WHERE id = ?")
    .get(id) as ContextMemory | undefined;
  if (!existing) return null;

  const ts = nowIso();
  db.prepare(
    `UPDATE context_memories
     SET rule_ko = ?, rule_en = ?, active = ?, confidence = ?, adjustment_hint = ?, product_category = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    patch.rule_ko ?? existing.rule_ko,
    patch.rule_en ?? existing.rule_en,
    patch.active !== undefined ? patch.active : existing.active,
    patch.confidence !== undefined ? patch.confidence : existing.confidence,
    patch.adjustment_hint !== undefined ? patch.adjustment_hint : existing.adjustment_hint,
    patch.product_category !== undefined ? patch.product_category : existing.product_category,
    ts,
    id
  );

  return db.prepare("SELECT * FROM context_memories WHERE id = ?").get(id) as unknown as ContextMemory;
}

export function deleteContextMemory(id: number): boolean {
  const db = getDb();
  const res = db.prepare("DELETE FROM context_memories WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}

export function listSwarmRuns(limit = 10): SwarmRunReport[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM swarm_runs ORDER BY id DESC LIMIT ?")
    .all(limit) as unknown as Array<{
    id: number;
    episode_count: number;
    avg_rating: number | null;
    override_rate: number;
    report_json: string;
    created_at: string;
  }>;

  return rows.map((r) => {
    const parsed = JSON.parse(r.report_json) as Omit<SwarmRunReport, "id" | "created_at">;
    return {
      ...parsed,
      id: r.id,
      episode_count: r.episode_count,
      avg_rating: r.avg_rating,
      override_rate: r.override_rate,
      created_at: r.created_at,
    };
  });
}

export function saveSwarmRun(report: Omit<SwarmRunReport, "id" | "created_at">): SwarmRunReport {
  const db = getDb();
  const ts = nowIso();
  const res = db
    .prepare(
      `INSERT INTO swarm_runs (episode_count, avg_rating, override_rate, report_json, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(
      report.episode_count,
      report.avg_rating,
      report.override_rate,
      JSON.stringify(report),
      ts
    );

  return {
    ...report,
    id: Number(res.lastInsertRowid),
    created_at: ts,
  };
}

// ---------- Local Events Helpers ----------

interface LocalEventRow {
  id: number;
  event_date: string;
  end_date: string | null;
  category_ko: LocalEventCategoryKo;
  place_ko: string;
  title_ko: string;
  summary_ko: string;
  priority: number;
  source_type: LocalEventSourceType;
  link: string | null;
  created_at: string;
}

function mapLocalEventRow(row: LocalEventRow): LocalEventItem {
  const clampedPriority = row.priority === 1 ? 1 : row.priority === 3 ? 3 : 2;
  return {
    id: row.id,
    event_date: row.event_date,
    end_date: row.end_date,
    category_ko: row.category_ko,
    place_ko: row.place_ko,
    title_ko: row.title_ko,
    summary_ko: row.summary_ko,
    priority: clampedPriority,
    source_type: row.source_type,
    link: row.link,
    created_at: row.created_at,
  };
}

export function listUpcomingLocalEvents(fromDate: string, toDate: string): LocalEventItem[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM local_events
       WHERE (event_date >= ? AND event_date <= ?)
          OR (end_date IS NOT NULL AND event_date <= ? AND end_date >= ?)
       ORDER BY event_date ASC, priority ASC, id ASC`
    )
    .all(fromDate, toDate, toDate, fromDate) as unknown as LocalEventRow[];

  return rows.map(mapLocalEventRow);
}

export function listAllLocalEvents(limit = 60): LocalEventItem[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM local_events ORDER BY event_date DESC, priority ASC, id DESC LIMIT ?")
    .all(limit) as unknown as LocalEventRow[];

  return rows.map(mapLocalEventRow);
}

export function upsertLocalEvent(
  input: Omit<LocalEventItem, "id" | "created_at">
): LocalEventItem {
  const db = getDb();
  const ts = nowIso();
  db.prepare(
    `INSERT INTO local_events
      (event_date, end_date, category_ko, place_ko, title_ko, summary_ko, priority, source_type, link, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(event_date, place_ko, title_ko) DO UPDATE SET
       end_date = COALESCE(excluded.end_date, local_events.end_date),
       category_ko = excluded.category_ko,
       summary_ko = excluded.summary_ko,
       priority = MIN(local_events.priority, excluded.priority),
       link = COALESCE(excluded.link, local_events.link)`
  ).run(
    input.event_date,
    input.end_date ?? null,
    input.category_ko,
    input.place_ko,
    input.title_ko,
    input.summary_ko,
    input.priority,
    input.source_type,
    input.link ?? null,
    ts
  );

  const row = db
    .prepare(
      `SELECT * FROM local_events WHERE event_date = ? AND place_ko = ? AND title_ko = ? LIMIT 1`
    )
    .get(input.event_date, input.place_ko, input.title_ko) as unknown as LocalEventRow;

  return mapLocalEventRow(row);
}

export function deleteLocalEvent(id: number): boolean {
  const db = getDb();
  const res = db.prepare("DELETE FROM local_events WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}

export function recordTermsConsent(params: {
  storeId?: string;
  termsVersion: string;
  userAgent?: string | null;
}): { id: number; store_id: string; terms_version: string; accepted_at: string } {
  const db = getDb();
  const ts = nowIso();
  const storeId = params.storeId || "wirye-gwell";
  const res = db
    .prepare(
      `INSERT INTO terms_consents (store_id, terms_version, accepted_at, user_agent)
       VALUES (?, ?, ?, ?)`
    )
    .run(storeId, params.termsVersion, ts, params.userAgent ?? null);

  return {
    id: Number(res.lastInsertRowid),
    store_id: storeId,
    terms_version: params.termsVersion,
    accepted_at: ts,
  };
}

export function listTermsConsents(limit = 30): Array<{
  id: number;
  store_id: string;
  terms_version: string;
  accepted_at: string;
  user_agent: string | null;
}> {
  const db = getDb();
  return db
    .prepare("SELECT * FROM terms_consents ORDER BY id DESC LIMIT ?")
    .all(limit) as unknown as Array<{
    id: number;
    store_id: string;
    terms_version: string;
    accepted_at: string;
    user_agent: string | null;
  }>;
}

// ---------- Multi-Tenancy Store Profile Helpers ----------

export function listStores(onlyActive = false): StoreProfile[] {
  const db = getDb();
  const sql = onlyActive
    ? "SELECT * FROM store_profile WHERE active = 1 ORDER BY CASE WHEN id = 'wirye-gwell' THEN 0 ELSE 1 END, id ASC"
    : "SELECT * FROM store_profile ORDER BY CASE WHEN id = 'wirye-gwell' THEN 0 ELSE 1 END, id ASC";
  return db.prepare(sql).all() as unknown as StoreProfile[];
}

export function getStoreById(storeId: string): StoreProfile | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM store_profile WHERE id = ?")
    .get(storeId) as StoreProfile | undefined;
  return row ?? null;
}

export function upsertStoreProfile(input: {
  id: string;
  store_name_ko: string;
  store_name_en?: string;
  chain_ko?: string;
  address_ko?: string;
  lat?: number;
  lon?: number;
  cutoff_time_ko?: string;
  passcode?: string;
  plan_tier?: StorePlanTier;
  news_query_ko?: string | null;
  active?: number;
}): StoreProfile {
  const db = getDb();
  const ts = nowIso();
  const cleanId = input.id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
  if (!cleanId) {
    throw new Error("Store id must contain alphanumeric characters, underscores, or hyphens");
  }

  const nameKo = input.store_name_ko.trim();
  db.prepare(
    `INSERT INTO store_profile
      (id, store_name_ko, store_name_en, chain_ko, address_ko, lat, lon, cutoff_time_ko, passcode, plan_tier, news_query_ko, active, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       store_name_ko = excluded.store_name_ko,
       store_name_en = excluded.store_name_en,
       chain_ko = excluded.chain_ko,
       address_ko = excluded.address_ko,
       lat = excluded.lat,
       lon = excluded.lon,
       cutoff_time_ko = excluded.cutoff_time_ko,
       passcode = excluded.passcode,
       plan_tier = excluded.plan_tier,
       news_query_ko = excluded.news_query_ko,
       active = excluded.active,
       updated_at = excluded.updated_at`
  ).run(
    cleanId,
    nameKo,
    input.store_name_en?.trim() || nameKo,
    input.chain_ko?.trim() || "GS25",
    input.address_ko?.trim() || nameKo,
    typeof input.lat === "number" && Number.isFinite(input.lat) ? input.lat : 37.5665,
    typeof input.lon === "number" && Number.isFinite(input.lon) ? input.lon : 126.978,
    input.cutoff_time_ko?.trim() || "오전 10시",
    input.passcode?.trim() || "1247",
    input.plan_tier ?? "trial",
    input.news_query_ko?.trim() || null,
    input.active ?? 1,
    ts
  );

  return getStoreById(cleanId)!;
}

export function deleteStoreProfile(storeId: string): boolean {
  if (storeId === DEFAULT_STORE_ID) {
    return false; // Always protect the primary family store
  }
  const db = getDb();
  const res = db.prepare("DELETE FROM store_profile WHERE id = ?").run(storeId);
  return Number(res.changes) > 0;
}

function hydrateFeedback(row: Record<string, unknown>): OwnerFeedbackItem {
  return {
    id: Number(row.id),
    store_id: String(row.store_id ?? DEFAULT_STORE_ID),
    category_ko: row.category_ko as FeedbackCategoryKo,
    message_ko: String(row.message_ko ?? ""),
    page_path: String(row.page_path ?? "/"),
    viewport: (row.viewport as string | null) ?? null,
    user_agent: (row.user_agent as string | null) ?? null,
    triage_type: (row.triage_type as FeedbackTriageType) ?? "other",
    triage_summary_en: String(row.triage_summary_en ?? ""),
    triage_priority: (row.triage_priority as "high" | "medium" | "low") ?? "medium",
    status: (row.status as FeedbackStatus) ?? "new",
    github_issue_number: row.github_issue_number != null ? Number(row.github_issue_number) : null,
    github_issue_url: (row.github_issue_url as string | null) ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function insertOwnerFeedback(input: {
  store_id?: string;
  category_ko: FeedbackCategoryKo;
  message_ko: string;
  page_path?: string;
  viewport?: string | null;
  user_agent?: string | null;
  triage_type?: FeedbackTriageType;
  triage_summary_en?: string;
  triage_priority?: "high" | "medium" | "low";
  status?: FeedbackStatus;
}): OwnerFeedbackItem {
  const db = getDb();
  const ts = nowIso();
  const res = db
    .prepare(
      `INSERT INTO owner_feedback (
        store_id, category_ko, message_ko, page_path, viewport, user_agent,
        triage_type, triage_summary_en, triage_priority, status,
        github_issue_number, github_issue_url, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`
    )
    .run(
      input.store_id || DEFAULT_STORE_ID,
      input.category_ko,
      input.message_ko.trim(),
      (input.page_path || "/").slice(0, 120),
      input.viewport?.slice(0, 40) ?? null,
      input.user_agent?.slice(0, 240) ?? null,
      input.triage_type ?? "other",
      input.triage_summary_en ?? "",
      input.triage_priority ?? "medium",
      input.status ?? "triaged",
      ts,
      ts
    );

  const row = db
    .prepare("SELECT * FROM owner_feedback WHERE id = ?")
    .get(Number(res.lastInsertRowid)) as Record<string, unknown>;
  return hydrateFeedback(row);
}

export function getOwnerFeedbackById(id: number): OwnerFeedbackItem | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM owner_feedback WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? hydrateFeedback(row) : null;
}

export function listOwnerFeedback(limit = 80, storeId?: string): OwnerFeedbackItem[] {
  const db = getDb();
  const rows = storeId
    ? (db
        .prepare("SELECT * FROM owner_feedback WHERE store_id = ? ORDER BY created_at DESC, id DESC LIMIT ?")
        .all(storeId, limit) as Array<Record<string, unknown>>)
    : (db
        .prepare("SELECT * FROM owner_feedback ORDER BY created_at DESC, id DESC LIMIT ?")
        .all(limit) as Array<Record<string, unknown>>);
  return rows.map(hydrateFeedback);
}

export function updateOwnerFeedback(
  id: number,
  patch: {
    status?: FeedbackStatus;
    github_issue_number?: number | null;
    github_issue_url?: string | null;
    triage_type?: FeedbackTriageType;
    triage_summary_en?: string;
    triage_priority?: "high" | "medium" | "low";
  }
): OwnerFeedbackItem | null {
  const existing = getOwnerFeedbackById(id);
  if (!existing) return null;

  const db = getDb();
  const ts = nowIso();
  db.prepare(
    `UPDATE owner_feedback
     SET status = ?, github_issue_number = ?, github_issue_url = ?,
         triage_type = ?, triage_summary_en = ?, triage_priority = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    patch.status ?? existing.status,
    patch.github_issue_number !== undefined
      ? patch.github_issue_number
      : existing.github_issue_number,
    patch.github_issue_url !== undefined ? patch.github_issue_url : existing.github_issue_url,
    patch.triage_type ?? existing.triage_type,
    patch.triage_summary_en ?? existing.triage_summary_en,
    patch.triage_priority ?? existing.triage_priority,
    ts,
    id
  );

  return getOwnerFeedbackById(id);
}

export function deleteOwnerFeedback(id: number): boolean {
  const db = getDb();
  const res = db.prepare("DELETE FROM owner_feedback WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}

