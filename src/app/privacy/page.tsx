import Link from "next/link";
import { CURRENT_TERMS_VERSION, PRIVACY_SECTIONS_KO } from "@/lib/legal-content";

export default function PrivacyPage() {
  return (
    <main className="owner-shell">
      <div className="owner-container" style={{ paddingBottom: 40 }}>
        <header className="owner-header">
          <div className="owner-header-top">
            <span className="owner-store-name">오늘의 발주 도우미</span>
            <Link
              href="/"
              className="quick-chip"
              style={{ textDecoration: "none", fontWeight: 700 }}
            >
              돌아가기
            </Link>
          </div>
          <h1 className="owner-date-title">개인정보처리방침</h1>
          <p className="owner-cutoff-note">
            <span>시행 버전: {CURRENT_TERMS_VERSION}</span>
          </p>
        </header>

        <section className="owner-card" aria-label="개인정보처리방침 본문">
          {PRIVACY_SECTIONS_KO.map((sec) => (
            <div
              key={sec.headingKo}
              style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 8 }}
            >
              <h2 style={{ fontSize: 18, fontWeight: 700, color: "var(--owner-ink)" }}>
                {sec.headingKo}
              </h2>
              {sec.bodyKo.map((p, idx) => (
                <p
                  key={idx}
                  style={{
                    fontSize: 16,
                    lineHeight: 1.65,
                    color: "var(--owner-ink-muted)",
                    wordBreak: "keep-all",
                  }}
                >
                  {p}
                </p>
              ))}
            </div>
          ))}
        </section>

        <div style={{ display: "flex", gap: 12, justifyContent: "center", fontSize: 15 }}>
          <Link href="/terms" style={{ color: "var(--owner-green-dark)", fontWeight: 700 }}>
            서비스 이용약관 보기
          </Link>
          <span style={{ color: "var(--owner-ink-muted)" }}>·</span>
          <Link href="/" style={{ color: "var(--owner-ink-muted)", fontWeight: 600 }}>
            오늘 발주로 돌아가기
          </Link>
        </div>
      </div>
    </main>
  );
}
