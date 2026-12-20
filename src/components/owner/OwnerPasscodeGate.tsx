"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { apiUrl } from "@/lib/base-path";

interface OwnerPasscodeGateProps {
  children: React.ReactNode;
  initialUnlocked?: boolean;
  storeId?: string;
  storeNameKo?: string;
}

export function OwnerPasscodeGate({
  children,
  initialUnlocked = false,
  storeId,
  storeNameKo = "위례지웰 편의점",
}: OwnerPasscodeGateProps) {
  const [checked, setChecked] = useState(initialUnlocked);
  const [unlocked, setUnlocked] = useState(initialUnlocked);
  const [passcode, setPasscode] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorKo, setErrorKo] = useState<string | null>(null);

  useEffect(() => {
    if (initialUnlocked) return;
    let active = true;
    async function check() {
      try {
        const query = storeId ? `?storeId=${encodeURIComponent(storeId)}` : "";
        const res = await fetch(apiUrl(`/api/owner/auth${query}`), { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { enabled: boolean; authenticated: boolean };
        if (!active) return;
        setUnlocked(!data.enabled || data.authenticated);
      } finally {
        if (active) setChecked(true);
      }
    }
    void check();
    return () => {
      active = false;
    };
  }, [initialUnlocked, storeId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = passcode.trim();
    if (!cleaned || submitting) return;
    if (!acceptedTerms) {
      setErrorKo("이용약관과 개인정보처리방침에 동의해 주세요.");
      return;
    }

    setSubmitting(true);
    setErrorKo(null);
    try {
      const res = await fetch(apiUrl("/api/owner/auth"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passcode: cleaned,
          acceptedTerms: true,
          ...(storeId ? { storeId } : {}),
        }),
      });
      if (res.ok) {
        setUnlocked(true);
        setPasscode("");
      } else {
        setErrorKo("비밀번호가 맞지 않습니다. 다시 입력해 주세요.");
      }
    } catch {
      setErrorKo("연결에 잠시 문제가 생겼습니다. 다시 눌러 주세요.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!checked) {
    return (
      <div className="owner-shell">
        <div className="owner-container" style={{ paddingTop: 64 }}>
          <div className="owner-card">
            <p className="owner-summary-text" style={{ textAlign: "center" }}>
              화면을 열고 있습니다...
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!unlocked) {
    return (
      <div className="owner-shell">
        <div className="owner-container" style={{ paddingTop: 56 }}>
          <section className="owner-card" aria-label="비밀번호 입력">
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 16,
                  background: "var(--owner-green-soft)",
                  color: "var(--owner-green)",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                <Lock size={28} />
              </div>
              <span className="owner-store-name">{storeNameKo}</span>
              <h1 className="owner-date-title" style={{ textAlign: "center" }}>
                오늘의 발주 안내
              </h1>
              <p className="plan-reason" style={{ textAlign: "center" }}>
                전용 화면입니다. 비밀번호를 입력해 주세요.
              </p>
            </div>

            <form
              onSubmit={(e) => void handleSubmit(e)}
              style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 6 }}
            >
              <input
                id="owner-passcode-input"
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="비밀번호 입력"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                disabled={submitting}
                style={{
                  width: "100%",
                  minHeight: 58,
                  fontSize: 24,
                  fontWeight: 700,
                  letterSpacing: "0.25em",
                  textAlign: "center",
                  borderRadius: 14,
                  border: "1.5px solid var(--owner-border)",
                  background: "#ffffff",
                  color: "var(--owner-ink)",
                  padding: "12px 16px",
                }}
              />

              <label
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 10,
                  background: "var(--owner-surface-soft)",
                  borderRadius: 12,
                  padding: "12px 14px",
                  fontSize: 15,
                  lineHeight: 1.5,
                  color: "var(--owner-ink)",
                  cursor: "pointer",
                  wordBreak: "keep-all",
                }}
              >
                <input
                  id="owner-terms-checkbox"
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  style={{ width: 20, height: 20, marginTop: 2, accentColor: "var(--owner-green)" }}
                />
                <span>
                  <Link
                    href="/terms"
                    style={{ color: "var(--owner-green-dark)", fontWeight: 700, textDecoration: "underline" }}
                  >
                    이용약관
                  </Link>{" "}
                  및{" "}
                  <Link
                    href="/privacy"
                    style={{ color: "var(--owner-green-dark)", fontWeight: 700, textDecoration: "underline" }}
                  >
                    개인정보처리방침
                  </Link>
                  에 동의합니다. (본 서비스는 발주 참고용입니다)
                </span>
              </label>

              {errorKo && (
                <p
                  role="alert"
                  style={{
                    color: "var(--owner-red)",
                    fontSize: 16,
                    fontWeight: 700,
                    textAlign: "center",
                  }}
                >
                  {errorKo}
                </p>
              )}

              <button
                type="submit"
                id="owner-passcode-submit"
                className="owner-primary-btn"
                disabled={submitting || !passcode.trim() || !acceptedTerms}
              >
                <span>{submitting ? "확인 중..." : "들어가기"}</span>
              </button>
            </form>
          </section>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
