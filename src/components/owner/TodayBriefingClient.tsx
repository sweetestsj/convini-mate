"use client";

import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  CloudSun,
  MessageCircle,
  Mic,
  MicOff,
  Newspaper,
  RotateCcw,
  Send,
  Sparkles,
} from "lucide-react";
import { formatKoreanDate, RATING_LABELS_KO } from "@/lib/date";
import type { CopilotMessage, DailyBriefing } from "@/lib/types";

const QUICK_PROMPTS_KO = [
  "김밥 3개 줄여줘",
  "우산 재고 충분해",
  "호빵 4개 더 늘려줘",
  "내일 위례초 행사 있어",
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
  if (status === "finalized") return { label: "발주 확정됨", cls: "finalized" };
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

export function TodayBriefingClient() {
  const [briefing, setBriefing] = useState<DailyBriefing | null>(null);
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [chatInput, setChatInput] = useState("");
  const [sendingChat, setSendingChat] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [finalizing, setFinalizing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [memo, setMemo] = useState("");
  const [savingEval, setSavingEval] = useState(false);
  const [toastKo, setToastKo] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch("/api/briefings/today?trackOpen=1", { cache: "no-store" });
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
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  function showToast(text: string) {
    setToastKo(text);
    setTimeout(() => {
      setToastKo((curr) => (curr === text ? null : curr));
    }, 5000);
  }

  async function handleStepQty(itemId: string, nextQty: number) {
    if (!briefing) return;
    const clamped = Math.max(0, nextQty);
    const res = await fetch(`/api/briefings/${briefing.briefing_date}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId, newQty: clamped }),
    });
    if (res.ok) {
      const data = (await res.json()) as { briefing: DailyBriefing };
      setBriefing(data.briefing);
    }
  }

  async function handleSendChat(overrideText?: string, mode: "text" | "voice" = "text") {
    if (!briefing) return;
    const text = (overrideText ?? chatInput).trim();
    if (!text || sendingChat) return;

    setSendingChat(true);
    setChatInput("");
    try {
      const res = await fetch(`/api/briefings/${briefing.briefing_date}/chat`, {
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
      const res = await fetch(`/api/briefings/${briefing.briefing_date}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "finalize" }),
      });
      if (res.ok) {
        const data = (await res.json()) as { briefing: DailyBriefing };
        setBriefing(data.briefing);
        showToast("오늘 발주 계획이 확정되었습니다. 변경하신 내용도 매장 기억에 잘 저장했습니다.");
      }
    } finally {
      setFinalizing(false);
    }
  }

  async function handleSaveEvaluation() {
    if (!briefing || !rating || savingEval) return;
    setSavingEval(true);
    try {
      const res = await fetch(`/api/briefings/${briefing.briefing_date}/evaluate`, {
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
      const res = await fetch("/api/briefings/today/reset", { method: "POST" });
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
          <p className="owner-summary-text">오늘 위례중앙광장 날씨와 발주 안내를 준비하고 있습니다...</p>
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
          <span className="owner-store-name">위례중앙광장 편의점</span>
          <span className={`owner-status-pill ${statusInfo.cls}`}>
            <CheckCircle2 size={16} />
            {statusInfo.label}
          </span>
        </div>
        <h1 className="owner-date-title">{formatKoreanDate(briefing.briefing_date)} 발주 안내</h1>
        <div className="owner-header-actions">
          <p className="owner-cutoff-note">
            <Clock size={16} />
            <span>아침 발주 마감: 오전 10시 전까지 확인해 주세요</span>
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

      {toastKo && <div className="owner-toast" role="status">{toastKo}</div>}

      {/* Daily Summary Card */}
      <section className="owner-card" aria-label="오늘의 한눈에 정리">
        <h2 className="owner-card-title">
          <span>오늘의 한눈에 정리</span>
        </h2>
        <p className="owner-summary-text">{briefing.summary_ko}</p>
        <div className="owner-memory-badge">
          <Sparkles size={15} />
          <span>우리 매장 지난 기억 {briefing.context_snapshot.length}건 반영됨</span>
        </div>
      </section>

      {/* Weather & Fine Dust + Local Wirye News */}
      <section className="owner-card" aria-label="위례광장 날씨와 동네 소식">
        <h2 className="owner-card-title">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <CloudSun size={22} color="var(--owner-green)" />
            위례광장 날씨·미세먼지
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

        <div className="air-row">
          <span>오늘 미세먼지</span>
          <span className={`air-grade ${getAirClass(briefing.weather.airQuality.gradeKo)}`}>
            {briefing.weather.airQuality.gradeKo}
          </span>
        </div>

        {briefing.news.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: 16,
                fontWeight: 700,
                color: "var(--owner-ink-muted)",
              }}
            >
              <Newspaper size={18} />
              <span>위례 동네 소식</span>
            </div>
            <div className="news-list">
              {briefing.news.slice(0, 3).map((item, idx) => (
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
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Structured Ordering Plan */}
      <section className="owner-card" aria-label="오늘의 발주 계획">
        <h2 className="owner-card-title">
          <span>오늘의 발주 계획</span>
          {briefing.plan_diff.changedCount > 0 && (
            <span className="adjusted-tag">초안에서 {briefing.plan_diff.changedCount}건 조정됨</span>
          )}
        </h2>

        <div className="plan-list">
          {briefing.current_plan.map((item) => {
            const dirClass =
              item.directionKo === "늘리기"
                ? "up"
                : item.directionKo === "줄이기"
                ? "down"
                : "flat";
            return (
              <div
                key={item.id}
                className={`plan-row ${item.ownerAdjusted ? "adjusted" : ""}`}
              >
                <div className="plan-row-top">
                  <div className="plan-cat-wrap">
                    <span className="plan-cat-name">{item.categoryKo}</span>
                    <span className={`dir-badge ${dirClass}`}>{item.directionKo}</span>
                    {item.ownerAdjusted && <span className="adjusted-tag">직접 조정</span>}
                  </div>
                </div>
                <p className="plan-reason">{item.reasonKo}</p>
                <div className="plan-controls">
                  <span className="plan-base-note">
                    평소 {item.baseQty}
                    {item.unitKo}
                  </span>
                  <div className="qty-stepper">
                    <button
                      type="button"
                      id={`qty-minus-${item.id}`}
                      className="qty-btn"
                      aria-label={`${item.categoryKo} 수량 줄이기`}
                      onClick={() => handleStepQty(item.id, item.suggestedQty - 1)}
                    >
                      −
                    </button>
                    <span className="qty-value">
                      {item.suggestedQty}
                      {item.unitKo}
                    </span>
                    <button
                      type="button"
                      id={`qty-plus-${item.id}`}
                      className="qty-btn plus"
                      aria-label={`${item.categoryKo} 수량 늘리기`}
                      onClick={() => handleStepQty(item.id, item.suggestedQty + 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Interactive Korean Ordering Copilot */}
      <section className="owner-card" aria-label="말로 편하게 조정하기">
        <h2 className="owner-card-title">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <MessageCircle size={22} color="var(--owner-green)" />
            말로 편하게 조정하기
          </span>
        </h2>
        <p className="plan-reason">
          남은 재고나 폐기, 근처 학교·광장 행사를 말씀해 주시면 위 발주표를 바로 고쳐 드립니다.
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
                {msg.plan_mutations && msg.plan_mutations.length > 0 && (
                  <div className="chat-mutation-list">
                    {msg.plan_mutations.map((m, idx) => (
                      <span key={`${m.itemId}-${idx}`} className="chat-mutation-pill">
                        {m.categoryKo} {m.draftQty}개 → {m.currentQty}개
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
        )}

        {voiceNotice && <p className="plan-reason" style={{ color: "var(--owner-red)" }}>{voiceNotice}</p>}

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
            placeholder="예: 어제 김밥 3개 남았어, 줄여줘"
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

      {/* Finalize Plan CTA */}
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
            ? "수정한 발주 계획 다시 확정하기"
            : "오늘 발주 계획 확정하기"}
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
          placeholder="예: 호빵이 오후에 다 팔렸어, 도시락은 2개 남아서 조금 줄이면 좋겠어"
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
    </div>
  );
}
