"use client";

import { useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  MapPin,
  ShieldAlert,
} from "lucide-react";
import { formatKoreanDate, getKstDateString } from "@/lib/date";
import {
  getDailyQuiz,
  getDailyStoreTerms,
  NEIGHBORHOOD_REF_KO,
  SAFETY_GUIDES_KO,
} from "@/lib/store-guide-data";
import { OwnerLegalFooter } from "./OwnerLegalFooter";

export function StoreGuideClient() {
  const todayStr = getKstDateString(0);
  const dailyTerms = getDailyStoreTerms(todayStr, 3);
  const dailyQuiz = getDailyQuiz(todayStr);

  const [memorizedIds, setMemorizedIds] = useState<string[]>([]);
  const [openSafetyId, setOpenSafetyId] = useState<string | null>(SAFETY_GUIDES_KO[0]?.id ?? null);
  const [showQuizAnswer, setShowQuizAnswer] = useState(false);

  function toggleMemorized(id: string) {
    setMemorizedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  return (
    <div className="owner-container">
      <header className="owner-header">
        <div className="owner-header-top">
          <span className="owner-store-name">위례지웰 편의점</span>
          <span className="owner-status-pill ready">매장 수첩</span>
        </div>
        <h1 className="owner-date-title">{formatKoreanDate(todayStr)} 매장 안내</h1>
        <p className="owner-cutoff-note">
          <span>하루 3개 매장 용어, 안전 대처법, 우리 매장 주변 안내를 한눈에 확인하세요.</span>
        </p>
      </header>

      {/* 1. Daily 3 Store Equipment & Zone Terms */}
      <section className="owner-card" aria-label="오늘의 매장 용어 암기노트">
        <h2 className="owner-card-title">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <BookOpen size={22} color="var(--owner-green)" />
            오늘의 매장 용어 3개
          </span>
        </h2>
        <p className="plan-reason">
          매장 내부 구역과 기기·기물 명칭을 매일 3개씩 가볍게 익혀 보세요.
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {dailyTerms.map((card) => {
            const done = memorizedIds.includes(card.id);
            return (
              <div
                key={card.id}
                style={{
                  background: done ? "var(--owner-green-soft)" : "var(--owner-surface-soft)",
                  borderRadius: 14,
                  padding: "14px 16px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span className="news-tag">{card.zoneKo}</span>
                    <strong style={{ fontSize: 18, color: "var(--owner-ink)" }}>
                      {card.termKo}
                    </strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleMemorized(card.id)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "6px 10px",
                      borderRadius: 999,
                      border: "1px solid var(--owner-green)",
                      background: done ? "var(--owner-green)" : "#ffffff",
                      color: done ? "#ffffff" : "var(--owner-green-dark)",
                      fontSize: 14,
                      fontWeight: 700,
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    <CheckCircle2 size={15} />
                    <span>{done ? "확인함" : "외웠어요"}</span>
                  </button>
                </div>
                <p style={{ fontSize: 16, lineHeight: 1.6, color: "var(--owner-ink)", wordBreak: "keep-all" }}>
                  {card.meaningKo}
                </p>
                <p style={{ fontSize: 15, lineHeight: 1.5, color: "var(--owner-green-dark)", wordBreak: "keep-all" }}>
                  실전 요령: {card.tipKo}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Safety & Emergency Action Manual */}
      <section className="owner-card" aria-label="안전사고 비상 대처 안내">
        <h2 className="owner-card-title">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <ShieldAlert size={22} color="var(--owner-red)" />
            안전사고·비상 대처 안내
          </span>
        </h2>
        <p className="plan-reason">
          급한 상황이 생겼을 때 항목을 눌러 바로 대처 순서를 확인하세요.
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {SAFETY_GUIDES_KO.map((guide) => {
            const isOpen = openSafetyId === guide.id;
            return (
              <div
                key={guide.id}
                style={{
                  border: "1px solid var(--owner-border)",
                  borderRadius: 12,
                  overflow: "hidden",
                  background: "#ffffff",
                }}
              >
                <button
                  type="button"
                  onClick={() => setOpenSafetyId(isOpen ? null : guide.id)}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "14px 14px",
                    background: isOpen ? "var(--owner-surface-soft)" : "#ffffff",
                    border: "none",
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <span style={{ fontSize: 17, fontWeight: 700, color: "var(--owner-ink)" }}>
                      {guide.titleKo}
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 700, color: "var(--owner-red)" }}>
                      {guide.urgencyKo}
                    </span>
                  </div>
                  {isOpen ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                </button>
                {isOpen && (
                  <ol
                    style={{
                      margin: 0,
                      padding: "12px 16px 14px 32px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      fontSize: 16,
                      lineHeight: 1.6,
                      color: "var(--owner-ink)",
                      wordBreak: "keep-all",
                    }}
                  >
                    {guide.stepsKo.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ol>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Nearby Store Map & Hanam Wirye-dong Welfare Center Reference */}
      <section className="owner-card" aria-label="우리 매장 주변 안내와 지도">
        <h2 className="owner-card-title">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <MapPin size={22} color="var(--owner-green)" />
            우리 매장 지도·위례동 행정복지센터
          </span>
        </h2>

        <div
          style={{
            background: "var(--owner-surface-soft)",
            borderRadius: 12,
            padding: "12px 14px",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <strong style={{ fontSize: 17, color: "var(--owner-ink)" }}>
            {NEIGHBORHOOD_REF_KO.storeNameKo}
          </strong>
          <span style={{ fontSize: 15, color: "var(--owner-ink-muted)", wordBreak: "keep-all" }}>
            {NEIGHBORHOOD_REF_KO.storeAddressKo}
          </span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <a
              href={NEIGHBORHOOD_REF_KO.naverMapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="quick-chip"
              style={{ textDecoration: "none", fontWeight: 700 }}
            >
              네이버 지도로 주변 보기
            </a>
            <a
              href={NEIGHBORHOOD_REF_KO.kakaoMapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="quick-chip"
              style={{ textDecoration: "none", fontWeight: 700 }}
            >
              카카오맵으로 주변 보기
            </a>
          </div>
        </div>

        <div
          style={{
            background: "var(--owner-surface-soft)",
            borderRadius: 12,
            padding: "12px 14px",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <strong style={{ fontSize: 17, color: "var(--owner-ink)" }}>
            {NEIGHBORHOOD_REF_KO.welfareCenter.nameKo}
          </strong>
          <span style={{ fontSize: 15, color: "var(--owner-ink-muted)" }}>
            {NEIGHBORHOOD_REF_KO.welfareCenter.addressKo} · {NEIGHBORHOOD_REF_KO.welfareCenter.hoursKo}
          </span>
          <ul
            style={{
              margin: "4px 0 0",
              paddingLeft: 18,
              display: "flex",
              flexDirection: "column",
              gap: 4,
              fontSize: 15,
              lineHeight: 1.5,
              color: "var(--owner-ink)",
              wordBreak: "keep-all",
            }}
          >
            {NEIGHBORHOOD_REF_KO.welfareCenter.servicesKo.map((svc, idx) => (
              <li key={idx}>{svc}</li>
            ))}
          </ul>
        </div>
      </section>

      {/* 4. Optional Daily 1-Question Quiz */}
      <section className="owner-card" aria-label="오늘의 상식 퀴즈">
        <h2 className="owner-card-title">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <HelpCircle size={22} color="var(--owner-green)" />
            오늘의 한 문제 상식 퀴즈
          </span>
        </h2>
        <p style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.6, color: "var(--owner-ink)", wordBreak: "keep-all" }}>
          {dailyQuiz.questionKo}
        </p>
        <button
          type="button"
          onClick={() => setShowQuizAnswer((prev) => !prev)}
          className="quick-chip"
          style={{ alignSelf: "flex-start", fontWeight: 700 }}
        >
          {showQuizAnswer ? "정답 숨기기" : "정답 보기"}
        </button>
        {showQuizAnswer && (
          <div
            style={{
              background: "var(--owner-green-soft)",
              borderRadius: 12,
              padding: "12px 14px",
              display: "flex",
              flexDirection: "column",
              gap: 4,
            }}
          >
            <strong style={{ fontSize: 17, color: "var(--owner-green-dark)" }}>
              정답: {dailyQuiz.answerKo}
            </strong>
            <span style={{ fontSize: 15, lineHeight: 1.6, color: "var(--owner-ink)", wordBreak: "keep-all" }}>
              {dailyQuiz.explanationKo}
            </span>
          </div>
        )}
      </section>

      <OwnerLegalFooter />
    </div>
  );
}
