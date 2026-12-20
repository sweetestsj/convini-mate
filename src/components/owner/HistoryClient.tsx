"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { apiUrl } from "@/lib/base-path";
import { formatKoreanDate, RATING_LABELS_KO } from "@/lib/date";
import type { DailyBriefing } from "@/lib/types";

const RATING_OPTIONS = [
  { value: 5, label: "매우 좋음", cls: "r5" },
  { value: 4, label: "좋음", cls: "r4" },
  { value: 3, label: "보통", cls: "r3" },
  { value: 2, label: "아쉬움", cls: "r2" },
  { value: 1, label: "매우 아쉬움", cls: "r1" },
];

function getRatingColor(rating: number): string {
  if (rating === 5) return "var(--rate-5)";
  if (rating === 4) return "var(--rate-4)";
  if (rating === 3) return "var(--rate-3)";
  if (rating === 2) return "var(--rate-2)";
  return "var(--rate-1)";
}

function getStatusKorean(status: DailyBriefing["status"]): string {
  if (status === "evaluated") return "평가 완료";
  if (status === "finalized") return "발주 확정";
  if (status === "in_progress") return "조정 중";
  return "확인 전";
}

export function HistoryClient() {
  const [briefings, setBriefings] = useState<DailyBriefing[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [evalDrafts, setEvalDrafts] = useState<Record<string, { rating: number; memo: string }>>({});
  const [savingDate, setSavingDate] = useState<string | null>(null);
  const [toastKo, setToastKo] = useState<string | null>(null);

  async function loadBriefings() {
    try {
      const res = await fetch(apiUrl("/api/briefings"), { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { briefings: DailyBriefing[] };
      setBriefings(data.briefings);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadBriefings();
  }, []);

  async function handleSaveHistoryEval(dateStr: string) {
    const draft = evalDrafts[dateStr];
    if (!draft?.rating) return;
    setSavingDate(dateStr);
    try {
      const res = await fetch(apiUrl(`/api/briefings/${dateStr}/evaluate`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: draft.rating, memo: draft.memo ?? "" }),
      });
      if (res.ok) {
        await loadBriefings();
        setToastKo(`${formatKoreanDate(dateStr)} 평가가 저장되어 다음 발주에 반영됩니다.`);
        setTimeout(() => setToastKo(null), 4500);
      }
    } finally {
      setSavingDate(null);
    }
  }

  return (
    <div className="owner-container">
      <header className="owner-header">
        <span className="owner-store-name">위례지웰 편의점</span>
        <h1 className="owner-date-title">지난 발주 기록</h1>
        <p className="owner-cutoff-note">
          날짜별 발주 수량과 하루 평가를 다시 보거나 아직 못 남긴 평가를 적을 수 있습니다.
        </p>
      </header>

      {toastKo && <div className="owner-toast" role="status">{toastKo}</div>}

      {loading ? (
        <div className="owner-card">
          <p className="owner-summary-text">지난 발주 기록을 불러오고 있습니다...</p>
        </div>
      ) : (
        briefings.map((b) => {
          const isOpen = expandedDate === b.briefing_date;
          const todayWeather = b.weather.days[0];
          const draft = evalDrafts[b.briefing_date] ?? {
            rating: b.rating ?? 0,
            memo: b.evaluation_memo ?? "",
          };

          return (
            <article key={b.briefing_date} className="owner-card">
              <button
                type="button"
                onClick={() => setExpandedDate(isOpen ? null : b.briefing_date)}
                style={{
                  background: "none",
                  border: "none",
                  width: "100%",
                  textAlign: "left",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  padding: 0,
                }}
              >
                <div className="owner-header-top" style={{ width: "100%" }}>
                  <span style={{ fontSize: 21, fontWeight: 700, color: "var(--owner-ink)" }}>
                    {formatKoreanDate(b.briefing_date)}
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {b.rating ? (
                      <span
                        style={{
                          background: getRatingColor(b.rating),
                          color: "#ffffff",
                          fontSize: 14,
                          fontWeight: 700,
                          padding: "4px 10px",
                          borderRadius: 999,
                        }}
                      >
                        {b.rating}점 · {RATING_LABELS_KO[b.rating]}
                      </span>
                    ) : (
                      <span className="owner-status-pill ready">{getStatusKorean(b.status)}</span>
                    )}
                    {isOpen ? <ChevronUp size={22} /> : <ChevronDown size={22} />}
                  </div>
                </div>

                {todayWeather && (
                  <p className="plan-reason">
                    날씨: {todayWeather.conditionKo} ({todayWeather.tempMin}° ~ {todayWeather.tempMax}°) · 미세먼지{" "}
                    {b.weather.airQuality.gradeKo}
                  </p>
                )}

                {b.evaluation_memo && (
                  <p
                    style={{
                      fontSize: 16,
                      color: "var(--owner-ink)",
                      background: "var(--owner-surface-soft)",
                      padding: "10px 12px",
                      borderRadius: 10,
                      wordBreak: "keep-all",
                    }}
                  >
                    “{b.evaluation_memo}”
                  </p>
                )}
              </button>

              {isOpen && (
                <div style={{ display: "flex", flexDirection: "column", gap: 14, paddingTop: 6 }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <h3 style={{ fontSize: 17, fontWeight: 700 }}>그날의 발주 안내</h3>
                    <p
                      style={{
                        fontSize: 16,
                        lineHeight: 1.6,
                        color: "var(--owner-ink)",
                        background: "var(--owner-surface-soft)",
                        padding: "12px 14px",
                        borderRadius: 10,
                        wordBreak: "keep-all",
                      }}
                    >
                      {b.summary_ko}
                    </p>
                    {b.recommendations_ko.length > 0 && (
                      <ul
                        style={{
                          listStyle: "none",
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                          padding: 0,
                        }}
                      >
                        {b.recommendations_ko.map((rec, idx) => (
                          <li
                            key={idx}
                            style={{
                              padding: "8px 12px",
                              background: "var(--owner-surface-soft)",
                              borderRadius: 10,
                              fontSize: 15,
                              wordBreak: "keep-all",
                            }}
                          >
                            • {rec}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {!b.rating && (
                    <div
                      style={{
                        borderTop: "1px solid var(--owner-border)",
                        paddingTop: 14,
                        display: "flex",
                        flexDirection: "column",
                        gap: 10,
                      }}
                    >
                      <h3 style={{ fontSize: 17, fontWeight: 700 }}>이 날의 평가 남기기</h3>
                      <div className="rating-grid">
                        {RATING_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            className={`rating-btn ${opt.cls} ${
                              draft.rating === opt.value ? "selected" : ""
                            }`}
                            onClick={() =>
                              setEvalDrafts((prev) => ({
                                ...prev,
                                [b.briefing_date]: { ...draft, rating: opt.value },
                              }))
                            }
                          >
                            <span className="rating-num">{opt.value}</span>
                            <span className="rating-lbl">{opt.label}</span>
                          </button>
                        ))}
                      </div>
                      <textarea
                        className="memo-textarea"
                        placeholder="잘 팔린 상품이나 남았던 품목을 적어 주세요"
                        value={draft.memo}
                        onChange={(e) =>
                          setEvalDrafts((prev) => ({
                            ...prev,
                            [b.briefing_date]: { ...draft, memo: e.target.value },
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="owner-primary-btn"
                        disabled={!draft.rating || savingDate === b.briefing_date}
                        onClick={() => void handleSaveHistoryEval(b.briefing_date)}
                      >
                        {savingDate === b.briefing_date ? "저장 중..." : "평가 저장하기"}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })
      )}
    </div>
  );
}
