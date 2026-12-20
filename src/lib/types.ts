export type BriefingStatus =
  | "generated"
  | "delivered"
  | "opened"
  | "in_progress"
  | "finalized"
  | "evaluated";

export interface DailyWeatherDay {
  date: string; // YYYY-MM-DD
  labelKo: string; // 오늘, 내일, 모레
  tempMin: number;
  tempMax: number;
  precipProb: number; // %
  precipMm: number;
  weatherCode: number;
  conditionKo: string; // 맑음, 구름 많음, 비, 눈 등
  conditionEn: string;
}

export interface AirQualityInfo {
  pm10: number;
  pm25: number;
  gradeKo: "좋음" | "보통" | "나쁨" | "매우 나쁨";
  gradeEn: "Good" | "Moderate" | "Poor" | "Very Poor";
  source: string;
}

export interface HourlyWeatherSlot {
  hourKo: string; // 오전 9시, 낮 12시, 오후 3시, 오후 6시, 밤 9시
  temp: number;
  precipProb: number; // %
  conditionKo: string;
}

export interface WeatherBundle {
  locationKo: string;
  locationEn: string;
  fetchedAt: string;
  source: string;
  days: DailyWeatherDay[];
  hourly?: HourlyWeatherSlot[];
  airQuality: AirQualityInfo;
}

export type NewsSectionKo = "위례·지역이슈" | "편의점·본사" | "사회·경제" | "사회 이슈";

export interface LocalNewsItem {
  title: string;
  link: string;
  publishedAt: string;
  sourceName: string;
  sectionKo?: NewsSectionKo;
  impactTagKo:
    | "행사"
    | "학교"
    | "날씨"
    | "동네소식"
    | "지역이슈"
    | "본사·업계"
    | "사회·경제"
    | "사회이슈";
  impactTagEn: "event" | "school" | "weather" | "local" | "civic" | "industry" | "society";
}

export interface OrderPlanItem {
  id: string;
  categoryKo: string;
  categoryEn: string;
  baseQty: number;
  suggestedQty: number;
  unitKo: string; // 개, 묶음, 박스
  deltaPercent: number; // e.g., +20, 0, -15
  directionKo: "늘리기" | "평소대로" | "줄이기";
  reasonKo: string;
  appliedMemoryIds: number[];
  ownerAdjusted?: boolean;
}

export interface PlanDiffEntry {
  itemId: string;
  categoryKo: string;
  categoryEn: string;
  draftQty: number;
  currentQty: number;
  deltaQty: number;
  draftDirectionKo: string;
  currentDirectionKo: string;
}

export interface PlanDiffSummary {
  changedCount: number;
  totalItems: number;
  overrideRate: number; // 0..1
  entries: PlanDiffEntry[];
}

export type MemoryCategory =
  | "weather_rule"
  | "waste_pattern"
  | "local_event"
  | "category_preference"
  | "owner_correction"
  | "store_fact";

export type MemorySourceType =
  | "seed"
  | "evaluation"
  | "chat_correction"
  | "plan_override"
  | "admin"
  | "swarm_synthesis";

export interface ContextMemory {
  id: number;
  category: MemoryCategory;
  product_category: string | null;
  rule_ko: string;
  rule_en: string;
  adjustment_hint: string | null;
  source_type: MemorySourceType;
  source_date: string | null;
  confidence: number;
  evidence_count: number;
  active: number; // 1 or 0
  created_at: string;
  updated_at: string;
}

export interface CopilotMessage {
  id: number;
  briefing_date: string;
  role: "owner" | "assistant";
  content: string;
  input_mode: "text" | "voice";
  plan_mutations: PlanDiffEntry[] | null;
  extracted_memories: Array<{ id: number; rule_ko: string; rule_en: string }> | null;
  created_at: string;
}

export type StateEventType =
  | "generated"
  | "delivered"
  | "opened"
  | "copilot_turn"
  | "plan_override"
  | "finalized"
  | "evaluated"
  | "memory_ingested"
  | "swarm_evaluated";

export interface StateEvent {
  id: number;
  briefing_date: string;
  event_type: StateEventType;
  actor: "system" | "owner" | "admin" | "swarm";
  payload: Record<string, unknown>;
  created_at: string;
}

export type DeliveryChannel = "console_preview" | "webhook" | "kakao_alimtalk" | "sms";

export type DeliveryStatus = "pending" | "sent" | "failed";

export interface DeliveryReceipt {
  status: DeliveryStatus;
  provider: string;
  channel: DeliveryChannel;
  deliveredAt: string;
  messagePreviewKo: string;
  externalId: string | null;
  error?: string;
}

export type LocalEventCategoryKo =
  | "학교"
  | "도서관"
  | "스타필드"
  | "공원·하남시"
  | "기념일"
  | "경기"
  | "동네행사";

export type LocalEventSourceType =
  | "neis"
  | "library_rule"
  | "traders_rule"
  | "calendar_rule"
  | "gemini_search"
  | "owner_chat"
  | "admin";

export interface LocalEventItem {
  id?: number;
  event_date: string; // YYYY-MM-DD
  end_date?: string | null; // YYYY-MM-DD
  category_ko: LocalEventCategoryKo;
  place_ko: string;
  title_ko: string;
  summary_ko: string;
  priority: 1 | 2 | 3; // 1 = Tier 1 (doorstep/core), 2 = Tier 2, 3 = Tier 3
  source_type: LocalEventSourceType;
  link?: string | null;
  created_at?: string;
}

export interface TrendingItem {
  titleKo: string;
  summaryKo: string;
  tagKo: "신상" | "캐릭터·굿즈" | "온라인화제" | "유행간식" | "연예인·방송" | "인기음료";
  sourceName: string;
  link?: string;
  publishedAt: string;
  origin: "rss" | "gemini_search";
}

export const DEFAULT_STORE_ID = "wirye-gwell";

export type StorePlanTier = "free_forever" | "trial" | "pro";

export interface StoreProfile {
  id: string;
  store_name_ko: string;
  store_name_en: string;
  chain_ko: string;
  address_ko: string;
  lat: number;
  lon: number;
  cutoff_time_ko: string;
  passcode: string;
  plan_tier: StorePlanTier;
  news_query_ko: string | null;
  active: number; // 1 or 0
  updated_at: string;
}

export interface DailyBriefing {
  id: string;
  store_id?: string;
  briefing_date: string;
  status: BriefingStatus;
  weather: WeatherBundle;
  news: LocalNewsItem[];
  trends: TrendingItem[];
  local_events: LocalEventItem[];
  summary_ko: string;
  recommendations_ko: string[];
  tomorrow_notes_ko: string[];
  context_snapshot: Array<{
    id: number;
    category: MemoryCategory;
    rule_ko: string;
    rule_en: string;
    confidence: number;
  }>;
  draft_plan: OrderPlanItem[];
  current_plan: OrderPlanItem[];
  final_plan: OrderPlanItem[] | null;
  plan_diff: PlanDiffSummary;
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

export interface CanonicalEpisode {
  schema_version: "1.0.0";
  episode_id: string;
  store_id: string;
  briefing_date: string;
  lifecycle: {
    status: BriefingStatus;
    delivered_at: string | null;
    delivery_channel: DeliveryChannel | null;
    delivery_status: DeliveryStatus | null;
    first_opened_at: string | null;
    last_opened_at: string | null;
    open_count: number;
    finalized_at: string | null;
    evaluated_at: string | null;
  };
  environment: {
    weather: WeatherBundle;
    local_news: LocalNewsItem[];
    trends: TrendingItem[];
    local_events: LocalEventItem[];
  };
  injected_context: DailyBriefing["context_snapshot"];
  draft_plan: OrderPlanItem[];
  final_plan: OrderPlanItem[] | null;
  plan_diff: PlanDiffSummary;
  conversation_trace: CopilotMessage[];
  state_events: StateEvent[];
  outcome: {
    rating: number | null;
    rating_label_ko: string | null;
    evaluation_memo: string | null;
  };
}

export interface SwarmAgentFinding {
  agentName: string;
  role: string;
  severity: "info" | "warning" | "high";
  summary: string;
  evidenceDates: string[];
  recommendedAction: string;
}

export interface SwarmMemoryProposal {
  category: MemoryCategory;
  product_category: string | null;
  rule_ko: string;
  rule_en: string;
  adjustment_hint: string | null;
  confidence: number;
  applied?: boolean;
}

export interface SwarmRunReport {
  id: number;
  episode_count: number;
  avg_rating: number | null;
  override_rate: number;
  read_rate: number;
  findings: SwarmAgentFinding[];
  memory_proposals: SwarmMemoryProposal[];
  prompt_patch_suggestions: string[];
  created_at: string;
}

export type FeedbackCategoryKo = "오류·버그" | "기능 요청" | "추천 내용 개선" | "기타";

export type FeedbackTriageType =
  | "bug"
  | "feature_request"
  | "content_quality"
  | "out_of_scope"
  | "other";

export type FeedbackStatus =
  | "new"
  | "triaged"
  | "issue_created"
  | "resolved"
  | "dismissed";

export interface OwnerFeedbackItem {
  id: number;
  store_id: string;
  category_ko: FeedbackCategoryKo;
  message_ko: string;
  page_path: string;
  viewport: string | null;
  user_agent: string | null;
  triage_type: FeedbackTriageType;
  triage_summary_en: string;
  triage_priority: "high" | "medium" | "low";
  status: FeedbackStatus;
  github_issue_number: number | null;
  github_issue_url: string | null;
  created_at: string;
  updated_at: string;
}
