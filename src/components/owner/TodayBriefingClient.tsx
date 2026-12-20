"use client";

import { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  CloudSun,
  Flame,
  MessageCircle,
  Mic,
  MicOff,
  Newspaper,
  RotateCcw,
  Send,
  Sparkles,
} from "lucide-react";
import { apiUrl } from "@/lib/base-path";
import { formatKoreanDate, formatRelativeKoreanEventDate, RATING_LABELS_KO } from "@/lib/date";
import type { CopilotMessage, DailyBriefing, NewsSectionKo } from "@/lib/types";
import { OwnerLegalFooter } from "./OwnerLegalFooter";

const NEWS_TABS_KO: NewsSectionKo[] = ["위례·지역이슈", "편의점·본사", "사회·경제"];

function normalizeNewsSection(section?: NewsSectionKo): NewsSectionKo {
  if (!section) return "위례·지역이슈";
  if (section === "사회 이슈") return "사회·경제";
  return section;
}

const QUICK_PROMPTS_KO = [
  "오늘 꼭 더 챙길 간식 뭐야?",
  "요즘 유행하는 편의점 신상 알려줘",
  "비 오는 날 폐기 줄이는 팁 알려줘",
  "내일 위례초 행사 있는데 뭐 준비할까?",
];

const RATING_OPTIONS = [
  { value: 5, label: "매우 좋음", cls: "r5" },
  { value: 4, label: "좋음", cls: "r4" },
  { value: 3, label: "보통", cls: "r3" },
  { value: 2, label: "아쉬움", cls: "r2" },
  { value: 1, label: "매우 아쉬움", cls: "r1" },
];

function getStatusKorean(status: DailyBriefing["status"]): { label: string; cls: string } {
  if (status === "evaluated") return { label: "하루 평가 완료", cls: "evaluated" };
  if (status === "finalized") return { label: "발주 확인 완료", cls: "finalized" };
  return { label: "발주 준비 중", cls: "ready" };
}

function getAirClass(gradeKo: string): string {
  if (gradeKo === "좋음") return "good";
  if (gradeKo === "보통") return "moderate";
  return "poor";
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

interface TodayBriefingClientProps {
  initialBriefing?: DailyBriefing | null;
  initialMessages?: CopilotMessage[];
  storeId?: string;
  storeNameKo?: string;
  cutoffTimeKo?: string;
}

export function TodayBriefingClient({
  initialBriefing = null,
  initialMessages = [],
  storeId,
  storeNameKo = "위례지웰 편의점",
  cutoffTimeKo = "오전 10시",
}: TodayBriefingClientProps) {
  const storeQuery = storeId ? `storeId=${encodeURIComponent(storeId)}` : "";
  const [briefing, setBriefing] = useState<DailyBriefing | null>(initialBriefing);
  const [messages, setMessages] = useState<CopilotMessage[]>(initialMessages);
  const [loading, setLoading] = useState(!initialBriefing);
  const [chatInput, setChatInput] = useState("");
  const [sendingChat, setSendingChat] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [finalizing, setFinalizing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [rating, setRating] = useState<number | null>(initialBriefing?.rating ?? null);
  const [memo, setMemo] = useState(initialBriefing?.evaluation_memo ?? "");
  const [savingEval, setSavingEval] = useState(false);
  const [toastKo, setToastKo] = useState<string | null>(null);
  const [activeNewsTab, setActiveNewsTab] = useState<NewsSectionKo>("위례·지역이슈");

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const suffix = storeQuery ? `&${storeQuery}` : "";
        const res = await fetch(apiUrl(`/api/briefings/today?trackOpen=1${suffix}`), {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          briefing: DailyBriefing;
          messages: CopilotMessage[];
        };
        if (!active) return;
        setBriefing(data.briefing);
        setMessages(data.messages);
        if (data.briefing.rating) setRating(data.briefing.rating);
        if (data.briefing.evaluation_memo) setMemo(data.briefing.evaluation_memo);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [storeQuery]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  function showToast(text: string) {
    setToastKo(text);
    setTimeout(() => {
      setToastKo((curr) => (curr === text ? null : curr));
    }, 5000);
  }

  async function handleSendChat(overrideText?: string, mode: "text" | "voice" = "text") {
    if (!briefing) return;
    const text = (overrideText ?? chatInput).trim();
    if (!text || sendingChat) return;

    setSendingChat(true);
    setChatInput("");
    try {
      const qs = storeQuery ? `?${storeQuery}` : "";
      const res = await fetch(apiUrl(`/api/briefings/${briefing.briefing_date}/chat${qs}`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, inputMode: mode }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          ownerMessage: CopilotMessage;
          assistantMessage: CopilotMessage;
          briefing: DailyBriefing;
        };
        setMessages((prev) => [...prev, data.ownerMessage, data.assistantMessage]);
        setBriefing(data.briefing);
      }
    } finally {
      setSendingChat(false);
    }
  }

  function handleToggleVoice() {
    setVoiceNotice(null);
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceNotice("이 기기에서는 음성 입력이 지원되지 않아 글자로 입력해 주세요.");
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = "ko-KR";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setChatInput(transcript);
          void handleSendChat(transcript, "voice");
        }
      };
      rec.onerror = () => {
        setListening(false);
        setVoiceNotice("음성을 잘 듣지 못했습니다. 다시 눌러 말씀해 주세요.");
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setVoiceNotice("음성 입력을 시작할 수 없어 글자로 입력해 주세요.");
    }
  }

  async function handleFinalize() {
    if (!briefing || finalizing) return;
    setFinalizing(true);
    try {
      const qs = storeQuery ? `?${storeQuery}` : "";
      const res = await fetch(apiUrl(`/api/briefings/${briefing.briefing_date}${qs}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "finalize" }),
      });
      if (res.ok) {
        const data = (await res.json()) as { briefing: DailyBriefing };
        setBriefing(data.briefing);
        showToast("오늘 발주 확인을 마쳤습니다. 좋은 하루 보내세요!");
      }
    } finally {
      setFinalizing(false);
    }
  }

  async function handleSaveEvaluation() {
    if (!briefing || !rating || savingEval) return;
    setSavingEval(true);
    try {
      const qs = storeQuery ? `?${storeQuery}` : "";
      const res = await fetch(apiUrl(`/api/briefings/${briefing.briefing_date}/evaluate${qs}`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, memo }),
      });
      if (res.ok) {
        const data = (await res.json()) as { briefing: DailyBriefing };
        setBriefing(data.briefing);
        showToast(
          `오늘 평가(${RATING_LABELS_KO[rating]})를 저장했습니다. 남겨 주신 내용은 내일 발주 추천부터 자동 반영됩니다.`
        );
      }
    } finally {
      setSavingEval(false);
    }
  }

  async function handleResetToday() {
    if (resetting) return;
    const confirmed = window.confirm(
      "오늘 발주 내용과 대화, 평가를 모두 지우고 처음부터 다시 시작할까요?"
    );
    if (!confirmed) return;

    setResetting(true);
    try {
      const qs = storeQuery ? `?${storeQuery}` : "";
      const res = await fetch(apiUrl(`/api/briefings/today/reset${qs}`), { method: "POST" });
      if (res.ok) {
        const data = (await res.json()) as {
          briefing: DailyBriefing;
          messages: CopilotMessage[];
        };
        setBriefing(data.briefing);
        setMessages(data.messages);
        setRating(null);
        setMemo("");
        setChatInput("");
        showToast("오늘 발주 안내를 처음부터 새로 준비했습니다.");
      }
    } finally {
      setResetting(false);
    }
  }

  if (loading || !briefing) {
    return (
      <div className="owner-container">
        <div className="owner-card">
          <p className="owner-summary-text">오늘 매장 주변 날씨와 발주 안내를 준비하고 있습니다...</p>
        </div>
      </div>
    );
  }

  const statusInfo = getStatusKorean(briefing.status);

  return (
    <div className="owner-container">
      {/* Header */}
      <header className="owner-header">
        <div className="owner-header-top">
          <span className="owner-store-name">{storeNameKo}</span>
          <span className={`owner-status-pill ${statusInfo.cls}`}>
            <CheckCircle2 size={16} />
            {statusInfo.label}
          </span>
        </div>
        <h1 className="owner-date-title">{formatKoreanDate(briefing.briefing_date)} 발주 안내</h1>
        <div className="owner-header-actions">
          <p className="owner-cutoff-note">
            <Clock size={16} />
            <span>아침 발주 마감: {cutoffTimeKo} 전까지 확인해 주세요</span>
          </p>
          <button
            type="button"
            id="owner-reset-today-btn"
            className="owner-reset-btn"
            onClick={() => void handleResetToday()}
            disabled={resetting}
          >
            <RotateCcw size={16} />
            <span>{resetting ? "초기화 중..." : "오늘 발주 초기화"}</span>
          </button>
        </div>
      </header>

      {toastKo && (
        <div className="owner-toast" role="status">
          {toastKo}
        </div>
      )}

      {/* Daily Summary & Free-Text Ordering Recommendations */}
      <section className="owner-card" aria-label="오늘의 한눈에 정리">
        <h2 className="owner-card-title">
          <span>오늘의 한눈에 정리</span>
        </h2>
        <p className="owner-summary-text">{briefing.summary_ko}</p>

        {briefing.recommendations_ko.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 4 }}>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: "var(--owner-green-dark)" }}>
              오늘 발주 핵심 추천
            </h3>
            <ul
              style={{
                listStyle: "none",
                display: "flex",
                flexDirection: "column",
                gap: 10,
                padding: 0,
              }}
            >
              {briefing.recommendations_ko.map((rec, idx) => (
                <li
                  key={idx}
                  style={{
                    background: "var(--owner-surface-soft)",
                    borderRadius: 12,
                    padding: "12px 14px",
                    fontSize: 17,
                    lineHeight: 1.6,
                    color: "var(--owner-ink)",
                    wordBreak: "keep-all",
                  }}
                >
                  • {rec}
                </li>
              ))}
            </ul>
          </div>
        )}

        {briefing.tomorrow_notes_ko && briefing.tomorrow_notes_ko.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: "var(--owner-ink)" }}>
              내일 발주 참고사항
              {briefing.weather.days[1]?.date
                ? ` · ${formatKoreanDate(briefing.weather.days[1].date)}`
                : ""}
            </h3>
            <ul
              style={{
                listStyle: "none",
                display: "flex",
                flexDirection: "column",
                gap: 8,
                padding: 0,
              }}
            >
              {briefing.tomorrow_notes_ko.map((note, idx) => (
                <li
                  key={idx}
                  style={{
                    background: "var(--owner-green-soft)",
                    borderRadius: 12,
                    padding: "12px 14px",
                    fontSize: 16,
                    lineHeight: 1.6,
                    color: "var(--owner-ink)",
                    wordBreak: "keep-all",
                  }}
                >
                  • {note}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="owner-memory-badge">
          <Sparkles size={15} />
          <span>우리 매장 지난 기억 {briefing.context_snapshot.length}건 반영됨</span>
        </div>
      </section>

      {/* Weather & Fine Dust + Fresh Local Wirye News */}
      <section className="owner-card" aria-label="위례 지웰 날씨와 동네 소식">
        <h2 className="owner-card-title">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <CloudSun size={22} color="var(--owner-green)" />
            위례 지웰 날씨·미세먼지
          </span>
        </h2>

        <div className="weather-grid">
          {briefing.weather.days.map((day, idx) => (
            <div key={day.date} className={`weather-day-box ${idx === 0 ? "today" : ""}`}>
              <span className="weather-day-label">{day.labelKo}</span>
              <span className="weather-day-cond">{day.conditionKo}</span>
              <span className="weather-day-temp">
                {day.tempMin}° / {day.tempMax}°
              </span>
              <span className="weather-day-rain">비 {day.precipProb}%</span>
            </div>
          ))}
        </div>

        {briefing.weather.hourly && briefing.weather.hourly.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: "var(--owner-ink-muted)" }}>
              오늘 시간대별 날씨
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
                gap: 6,
              }}
            >
              {briefing.weather.hourly.map((slot) => (
                <div
                  key={slot.hourKo}
                  style={{
                    background: "var(--owner-surface-soft)",
                    borderRadius: 10,
                    padding: "8px 4px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 2,
                    textAlign: "center",
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 700, color: "var(--owner-ink-muted)" }}>
                    {slot.hourKo}
                  </span>
                  <span style={{ fontSize: 16, fontWeight: 800, color: "var(--owner-ink)" }}>
                    {slot.temp}°
                  </span>
                  <span style={{ fontSize: 12, color: "var(--owner-ink-muted)" }}>
                    {slot.conditionKo}
                  </span>
                  <span style={{ fontSize: 11, color: "var(--owner-green-dark)", fontWeight: 600 }}>
                    비 {slot.precipProb}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="air-row">
          <span>오늘 미세먼지</span>
          <span className={`air-grade ${getAirClass(briefing.weather.airQuality.gradeKo)}`}>
            {briefing.weather.airQuality.gradeKo}
          </span>
        </div>
      </section>

      {/* Categorized Tabbed News Digest (위례·지역이슈 / 편의점·본사 / 사회 이슈) */}
      {briefing.news.length > 0 && (
        <section className="owner-card" aria-label="오늘의 주요 소식">
          <h2 className="owner-card-title">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <Newspaper size={22} color="var(--owner-green)" />
              오늘의 주요 소식
            </span>
          </h2>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} role="tablist">
            {NEWS_TABS_KO.map((tab) => {
              const count = briefing.news.filter(
                (item) => normalizeNewsSection(item.sectionKo) === tab
              ).length;
              const selected = activeNewsTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveNewsTab(tab)}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 999,
                    border: selected
                      ? "1.5px solid var(--owner-green)"
                      : "1px solid var(--owner-border)",
                    background: selected ? "var(--owner-green)" : "var(--owner-surface-soft)",
                    color: selected ? "#ffffff" : "var(--owner-ink)",
                    fontSize: 15,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {tab} {count > 0 ? `(${count})` : ""}
                </button>
              );
            })}
          </div>

          <div className="news-list">
            {(() => {
              const filtered = briefing.news.filter(
                (item) => normalizeNewsSection(item.sectionKo) === activeNewsTab
              );
              if (filtered.length === 0) {
                return (
                  <p className="plan-reason" style={{ padding: "8px 4px" }}>
                    최근 며칠 사이 새로 올라온 관련 소식이 없습니다.
                  </p>
                );
              }
              return filtered.slice(0, 4).map((item, idx) => (
                <a
                  key={`${item.title}-${idx}`}
                  href={item.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="news-item"
                >
                  <span className="news-tag">{item.impactTagKo}</span>
                  <span className="news-title">{item.title}</span>
                </a>
              ));
            })()}
          </div>
        </section>
      )}

      {/* Upcoming Local Events (Schools, Library, Starfield, Parks, Neighborhood) */}
      {briefing.local_events && briefing.local_events.length > 0 && (
        <section className="owner-card" aria-label="이번 주 주변 일정">
          <h2 className="owner-card-title">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <CalendarDays size={22} color="var(--owner-green)" />
              이번 주 주변 일정
            </span>
          </h2>
          <p className="plan-reason">
            매장 주변 학교·위례도서관·스타필드·공원 일정 중 발주에 참고할 소식입니다.
          </p>
          <div className="news-list">
            {briefing.local_events.slice(0, 5).map((ev, idx) => (
              <div
                key={`${ev.event_date}-${ev.place_ko}-${ev.title_ko}-${idx}`}
                className="news-item"
                style={{ alignItems: "flex-start" }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 4, flexShrink: 0 }}>
                  <span
                    className="news-tag"
                    style={
                      ev.priority === 1
                        ? {
                            background: "var(--owner-green-soft)",
                            color: "var(--owner-green-dark)",
                          }
                        : undefined
                    }
                  >
                    {ev.category_ko}
                  </span>
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: "var(--owner-ink-muted)",
                      textAlign: "center",
                    }}
                  >
                    {formatRelativeKoreanEventDate(briefing.briefing_date, ev.event_date)}
                  </span>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  <span className="news-title" style={{ fontWeight: 700 }}>
                    {ev.place_ko} · {ev.title_ko}
                  </span>
                  <span
                    style={{
                      fontSize: 15,
                      color: "var(--owner-ink-muted)",
                      wordBreak: "keep-all",
                    }}
                  >
                    {ev.summary_ko}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Trending Characters / Viral Items / Snacks / Celebrity Collabs */}
      {briefing.trends.length > 0 && (
        <section className="owner-card" aria-label="요즘 뜨는 캐릭터와 인기 신상 소식">
          <h2 className="owner-card-title">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <Flame size={22} color="var(--owner-red)" />
              요즘 뜨는 캐릭터·인기 신상 소식
            </span>
          </h2>
          <p className="plan-reason">
            최근 손님들이 많이 찾는 인기 캐릭터·온라인 화제 상품과 편의점 신상 소식입니다.
          </p>
          <div className="news-list">
            {briefing.trends.slice(0, 6).map((trend, idx) => {
              const inner = (
                <>
                  <span className="news-tag">{trend.tagKo}</span>
                  <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    <span className="news-title" style={{ fontWeight: 700 }}>
                      {trend.titleKo}
                    </span>
                    <span style={{ fontSize: 15, color: "var(--owner-ink-muted)", wordBreak: "keep-all" }}>
                      {trend.summaryKo}
                    </span>
                  </div>
                </>
              );

              return trend.link ? (
                <a
                  key={`${trend.titleKo}-${idx}`}
                  href={trend.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="news-item"
                >
                  {inner}
                </a>
              ) : (
                <div key={`${trend.titleKo}-${idx}`} className="news-item">
                  {inner}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Interactive Korean Ordering Copilot */}
      <section className="owner-card" aria-label="말로 편하게 물어보기">
        <h2 className="owner-card-title">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <MessageCircle size={22} color="var(--owner-green)" />
            말로 편하게 물어보기
          </span>
        </h2>
        <p className="plan-reason">
          오늘 날씨에 맞는 발주 조언이나 유행 신상, 동네 학교·광장 행사 이야기를 편하게 물어보시거나 남겨 주세요.
        </p>

        <div className="copilot-chips">
          {QUICK_PROMPTS_KO.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="copilot-chip"
              onClick={() => void handleSendChat(prompt, "text")}
            >
              “{prompt}”
            </button>
          ))}
        </div>

        {messages.length > 0 && (
          <div className="chat-thread">
            {messages.map((msg) => (
              <div key={msg.id} className={`chat-bubble ${msg.role}`}>
                <div>{msg.content}</div>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
        )}

        {voiceNotice && (
          <p className="plan-reason" style={{ color: "var(--owner-red)" }}>
            {voiceNotice}
          </p>
        )}

        <form
          className="chat-input-row"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSendChat();
          }}
        >
          <button
            type="button"
            id="owner-voice-btn"
            className={`voice-btn ${listening ? "listening" : ""}`}
            aria-label={listening ? "음성 입력 멈추기" : "음성으로 말하기"}
            onClick={handleToggleVoice}
          >
            {listening ? <MicOff size={22} /> : <Mic size={22} />}
          </button>
          <input
            id="owner-chat-input"
            type="text"
            className="chat-input"
            placeholder="예: 오늘 간식 뭐 더 챙기면 좋을까?"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            disabled={sendingChat}
          />
          <button
            type="submit"
            id="owner-chat-send"
            className="send-btn"
            disabled={sendingChat || !chatInput.trim()}
          >
            <Send size={18} />
          </button>
        </form>
      </section>

      {/* Confirm Morning Briefing CTA */}
      <button
        type="button"
        id="owner-finalize-btn"
        className="owner-primary-btn"
        onClick={() => void handleFinalize()}
        disabled={finalizing}
      >
        <CheckCircle2 size={24} />
        <span>
          {briefing.status === "finalized" || briefing.status === "evaluated"
            ? "오늘 발주 확인 다시 저장하기"
            : "오늘 발주 확인 완료"}
        </span>
      </button>

      {/* End-of-Day 5-Point Evaluation & Memo */}
      <section className="owner-card" aria-label="오늘 하루 평가하기">
        <h2 className="owner-card-title">
          <span>오늘 하루 평가하기</span>
          {briefing.rating && (
            <span className="adjusted-tag">
              {briefing.rating}점 · {RATING_LABELS_KO[briefing.rating]}
            </span>
          )}
        </h2>
        <p className="plan-reason">
          저녁에 오늘 발주가 어땠는지 눌러 주시면 다음 발주 추천이 우리 매장에 더 잘 맞게 바뀝니다.
        </p>

        <div className="rating-grid" role="radiogroup" aria-label="오늘 발주 만족도">
          {RATING_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              id={`owner-rate-${opt.value}`}
              className={`rating-btn ${opt.cls} ${rating === opt.value ? "selected" : ""}`}
              onClick={() => setRating(opt.value)}
            >
              <span className="rating-num">{opt.value}</span>
              <span className="rating-lbl">{opt.label}</span>
            </button>
          ))}
        </div>

        <textarea
          id="owner-eval-memo"
          className="memo-textarea"
          placeholder="예: 호빵이 오후에 다 팔렸어, 도시락은 좀 남아서 다음엔 덜 시켜야겠어"
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
        />

        <button
          type="button"
          id="owner-save-eval-btn"
          className="owner-primary-btn"
          style={{ background: "var(--owner-ink)" }}
          onClick={() => void handleSaveEvaluation()}
          disabled={!rating || savingEval}
        >
          <span>{savingEval ? "저장하는 중..." : "오늘 평가와 메모 저장하기"}</span>
        </button>
      </section>

      <OwnerLegalFooter />
    </div>
  );
}
