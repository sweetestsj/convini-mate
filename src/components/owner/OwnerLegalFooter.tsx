import Link from "next/link";
import { OwnerFeedbackButton } from "./OwnerFeedbackButton";

export function OwnerLegalFooter() {
  return (
    <footer
      style={{
        textAlign: "center",
        fontSize: 13,
        lineHeight: 1.6,
        color: "var(--owner-ink-muted)",
        padding: "8px 12px 16px",
        wordBreak: "keep-all",
      }}
    >
      <div>
        <OwnerFeedbackButton />
      </div>
      <p style={{ margin: 0 }}>
        본 안내는 발주 및 매장 운영 참고용이며, 최종 판단과 책임은 매장 운영자에게 있습니다.
      </p>
      <div
        style={{
          display: "inline-flex",
          gap: 10,
          marginTop: 4,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Link href="/terms" style={{ color: "var(--owner-ink-muted)", textDecoration: "underline" }}>
          이용약관
        </Link>
        <span>·</span>
        <Link href="/privacy" style={{ color: "var(--owner-ink-muted)", textDecoration: "underline" }}>
          개인정보처리방침
        </Link>
      </div>
    </footer>
  );
}
