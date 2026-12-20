"use client";

import { useRef, useState } from "react";
import { CheckCircle2, MessageSquarePlus, Mic, MicOff, Send, X } from "lucide-react";
import { apiUrl, stripBasePath } from "@/lib/base-path";
import type { FeedbackCategoryKo } from "@/lib/types";

const FEEDBACK_CATEGORIES: FeedbackCategoryKo[] = [
  "오류·버그",
  "기능 요청",
  "추천 내용 개선",
  "기타",
];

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

function inferStoreIdFromPath(pathname: string): string | undefined {
  const clean = stripBasePath(pathname);
  const match = clean.match(/^\/s\/([a-z0-9][a-z0-9_-]{0,47})(?:\/|$)/i);
  return match?.[1];
}

export function OwnerFeedbackButton() {
  const [open, setOpen] = useState(false);
  const [categoryKo, setCategoryKo] = useState<FeedbackCategoryKo>("기능 요청");
  const [messageKo, setMessageKo] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorKo, setErrorKo] = useState<string | null>(null);
  const [listening, setListening] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  function handleToggleVoice() {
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
      setErrorKo("이 브라우저에서는 음성 입력이 지원되지 않아 글자로 남겨 주세요.");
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
          setMessageKo((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = messageKo.trim();
    if (cleaned.length < 2 || submitting) return;

    setSubmitting(true);
    setErrorKo(null);
    try {
      const pagePath = stripBasePath(window.location.pathname || "/");
      const viewport = `${window.innerWidth}x${window.innerHeight}`;
      const storeId = inferStoreIdFromPath(pagePath);

      const res = await fetch(apiUrl("/api/owner/feedback"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryKo,
          messageKo: cleaned,
          pagePath,
          viewport,
          ...(storeId ? { storeId } : {}),
        }),
      });

      if (res.ok) {
        setSubmitted(true);
        setMessageKo("");
        setTimeout(() => {
          setSubmitted(false);
          setOpen(false);
        }, 1800);
      } else {
        setErrorKo("의견을 보내지 못했습니다. 잠시 후 다시 눌러 주세요.");
      }
    } catch {
      setErrorKo("연결에 잠시 문제가 생겼습니다. 다시 눌러 주세요.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        id="owner-feedback-open-btn"
        onClick={() => {
          setSubmitted(false);
          setErrorKo(null);
          setOpen(true);
        }}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          padding: "8px 14px",
          borderRadius: 999,
          border: "1px solid var(--owner-border)",
          background: "#ffffff",
          color: "var(--owner-green-dark)",
          fontSize: 14,
          fontWeight: 700,
          cursor: "pointer",
          marginBottom: 10,
        }}
      >
        <MessageSquarePlus size={16} />
        <span>의견 보내기</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="의견 보내기"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) setOpen(false);
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 60,
            background: "rgba(15, 23, 42, 0.48)",
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
            padding: 12,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 520,
              background: "#ffffff",
              borderRadius: 20,
              padding: "18px 18px 20px",
              boxShadow: "0 18px 40px rgba(15, 23, 42, 0.25)",
              textAlign: "left",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <strong style={{ fontSize: 20, color: "var(--owner-ink)" }}>의견 보내기</strong>
              <button
                type="button"
                aria-label="닫기"
                onClick={() => setOpen(false)}
                style={{
                  border: "none",
                  background: "var(--owner-surface-soft)",
                  borderRadius: 10,
                  width: 36,
                  height: 36,
                  display: "grid",
                  placeItems: "center",
                  cursor: "pointer",
                  color: "var(--owner-ink)",
                }}
              >
                <X size={20} />
              </button>
            </div>

            {submitted ? (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 8,
                  padding: "22px 10px",
                  textAlign: "center",
                }}
              >
                <CheckCircle2 size={40} color="var(--owner-green)" />
                <p style={{ fontSize: 18, fontWeight: 700, color: "var(--owner-ink)", margin: 0 }}>
                  소중한 의견 감사합니다!
                </p>
                <p style={{ fontSize: 15, color: "var(--owner-ink-muted)", margin: 0 }}>
                  확인 후 빠르게 개선해 반영하겠습니다.
                </p>
              </div>
            ) : (
              <form
                onSubmit={(e) => void handleSubmit(e)}
                style={{ display: "flex", flexDirection: "column", gap: 12 }}
              >
                <p style={{ fontSize: 15, color: "var(--owner-ink-muted)", margin: 0 }}>
                  불편한 점이나 바라는 기능을 편하게 남겨 주세요. 현재 화면 정보는 자동으로 함께 전달됩니다.
                </p>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {FEEDBACK_CATEGORIES.map((cat) => {
                    const active = categoryKo === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoryKo(cat)}
                        style={{
                          padding: "8px 12px",
                          borderRadius: 999,
                          fontSize: 15,
                          fontWeight: 700,
                          cursor: "pointer",
                          border: active
                            ? "1.5px solid var(--owner-green)"
                            : "1.5px solid var(--owner-border)",
                          background: active ? "var(--owner-green-soft)" : "#ffffff",
                          color: active ? "var(--owner-green-dark)" : "var(--owner-ink)",
                        }}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>

                <textarea
                  id="owner-feedback-textarea"
                  rows={4}
                  value={messageKo}
                  onChange={(e) => setMessageKo(e.target.value)}
                  placeholder="예: 날씨 글씨가 작아요, 이런 기능이 있으면 좋겠어요"
                  disabled={submitting}
                  style={{
                    width: "100%",
                    borderRadius: 12,
                    border: "1.5px solid var(--owner-border)",
                    padding: "12px 14px",
                    fontSize: 16,
                    lineHeight: 1.5,
                    color: "var(--owner-ink)",
                    resize: "vertical",
                  }}
                />

                {errorKo && (
                  <p role="alert" style={{ color: "var(--owner-red)", fontSize: 14, fontWeight: 700, margin: 0 }}>
                    {errorKo}
                  </p>
                )}

                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    onClick={handleToggleVoice}
                    disabled={submitting}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      padding: "12px 14px",
                      borderRadius: 12,
                      border: "1.5px solid var(--owner-border)",
                      background: listening ? "#fee2e2" : "var(--owner-surface-soft)",
                      color: listening ? "#b91c1c" : "var(--owner-ink)",
                      fontSize: 15,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {listening ? <MicOff size={18} /> : <Mic size={18} />}
                    <span>{listening ? "듣는 중..." : "음성 입력"}</span>
                  </button>

                  <button
                    type="submit"
                    id="owner-feedback-submit-btn"
                    className="owner-primary-btn"
                    disabled={submitting || messageKo.trim().length < 2}
                    style={{ flex: 1 }}
                  >
                    <Send size={17} />
                    <span>{submitting ? "보내는 중..." : "의견 보내기"}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
