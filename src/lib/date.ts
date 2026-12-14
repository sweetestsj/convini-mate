/**
 * Date helpers anchored to Asia/Seoul (KST, UTC+9) so daily briefings
 * always match the store's local morning ordering schedule in Wirye.
 */

export function getKstDateString(offsetDays = 0, baseDate = new Date()): string {
  const kstMs = baseDate.getTime() + 9 * 60 * 60 * 1000 + offsetDays * 86400 * 1000;
  const d = new Date(kstMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatKoreanDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
  const wd = weekdays[dt.getUTCDay()];
  return `${m}월 ${d}일 (${wd})`;
}

export function formatRelativeKoreanEventDate(baseDateStr: string, eventDateStr: string): string {
  const [by, bm, bd] = baseDateStr.split("-").map(Number);
  const [ey, em, ed] = eventDateStr.split("-").map(Number);
  if (!by || !bm || !bd || !ey || !em || !ed) return eventDateStr;
  const diffDays = Math.round(
    (Date.UTC(ey, em - 1, ed) - Date.UTC(by, bm - 1, bd)) / 86_400_000
  );
  const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
  const wd = weekdays[new Date(Date.UTC(ey, em - 1, ed)).getUTCDay()];
  if (diffDays === 0) return `오늘 (${wd})`;
  if (diffDays === 1) return `내일 (${wd})`;
  if (diffDays === 2) return `모레 (${wd})`;
  return `${em}월 ${ed}일 (${wd})`;
}

export function formatKoreanTime(isoStr: string | null): string {
  if (!isoStr) return "";
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return "";
  const kst = new Date(dt.getTime() + 9 * 60 * 60 * 1000);
  const h = kst.getUTCHours();
  const min = String(kst.getUTCMinutes()).padStart(2, "0");
  const period = h < 12 ? "오전" : "오후";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${period} ${h12}시 ${min}분`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export const RATING_LABELS_KO: Record<number, string> = {
  5: "매우 좋음",
  4: "좋음",
  3: "보통",
  2: "아쉬움",
  1: "매우 아쉬움",
};
