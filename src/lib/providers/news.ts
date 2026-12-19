import type { LocalNewsItem, NewsSectionKo } from "../types";
import { containsEnglishLetters, sanitizeKoreanCopy } from "./llm";

export interface LocalNewsProvider {
  name: string;
  fetchLocalNews(): Promise<LocalNewsItem[]>;
}

const MAX_NEWS_AGE_DAYS = 14;
const MAX_NEWS_ITEMS_PER_QUERY = 5;

function classifyNewsImpact(
  title: string,
  sectionKo: NewsSectionKo
): {
  impactTagKo: LocalNewsItem["impactTagKo"];
  impactTagEn: LocalNewsItem["impactTagEn"];
} {
  if (sectionKo === "편의점·본사") {
    return { impactTagKo: "본사·업계", impactTagEn: "industry" };
  }
  if (sectionKo === "사회·경제" || sectionKo === "사회 이슈") {
    return { impactTagKo: "사회·경제", impactTagEn: "society" };
  }
  if (/쓰레기봉투|종량제|범죄|치안|사고|화재|단수|정전|민원|사기|주의보/.test(title)) {
    return { impactTagKo: "지역이슈", impactTagEn: "civic" };
  }
  if (/축제|행사|장터|마켓|공연|플리마켓|문화|이벤트/.test(title)) {
    return { impactTagKo: "행사", impactTagEn: "event" };
  }
  if (/초등|중학|고등|학교|개학|방학|운동회|학원|수능/.test(title)) {
    return { impactTagKo: "학교", impactTagEn: "school" };
  }
  if (/한파|폭염|비|눈|미세먼지|기온|강풍|날씨/.test(title)) {
    return { impactTagKo: "날씨", impactTagEn: "weather" };
  }
  return { impactTagKo: "동네소식", impactTagEn: "local" };
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export function parseGoogleNewsRss(
  xml: string,
  sectionKo: NewsSectionKo = "위례·지역이슈"
): LocalNewsItem[] {
  const items: LocalNewsItem[] = [];
  const seenTitles = new Set<string>();
  const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];

  for (const block of itemMatches) {
    const rawTitle = block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "";
    const rawLink = block.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? "";
    const rawPubDate = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? "";
    const rawSource = block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] ?? "지역 소식";

    const fullTitle = decodeXmlEntities(rawTitle);
    // Google News appends " - Publisher" to title; strip trailing publisher for clean Korean display
    const strippedTitle = fullTitle.replace(/\s+-\s+[^-]+$/, "").trim();
    const cleanTitle = sanitizeKoreanCopy(strippedTitle)
      .replace(/GS\s*리테일/gi, "편의점 본사")
      .replace(/GS\s*그룹/gi, "편의점 본사")
      .replace(/\bCU\b/gi, "경쟁 편의점")
      .replace(/\bPB\b/gi, "자체 브랜드");
    if (!cleanTitle || seenTitles.has(cleanTitle)) continue;

    const parsedDate = rawPubDate ? new Date(rawPubDate) : null;
    if (!parsedDate || Number.isNaN(parsedDate.getTime())) continue;

    seenTitles.add(cleanTitle);
    const tags = classifyNewsImpact(cleanTitle, sectionKo);
    items.push({
      title: cleanTitle,
      link: decodeXmlEntities(rawLink),
      publishedAt: parsedDate.toISOString(),
      sourceName: decodeXmlEntities(rawSource) || "지역 소식",
      sectionKo,
      ...tags,
    });
  }

  return items;
}

/**
 * Keep only fresh news within maxAgeDays, sorted newest first.
 */
export function filterFreshNews(
  items: LocalNewsItem[],
  now = new Date(),
  maxAgeDays = MAX_NEWS_AGE_DAYS,
  maxItems = MAX_NEWS_ITEMS_PER_QUERY
): LocalNewsItem[] {
  const cutoffMs = now.getTime() - maxAgeDays * 86400 * 1000;
  return items
    .filter((item) => {
      const ms = Date.parse(item.publishedAt);
      return !Number.isNaN(ms) && ms >= cutoffMs;
    })
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, maxItems);
}

async function fetchRssQuery(
  queryText: string,
  sectionKo: NewsSectionKo,
  maxItems = 4
): Promise<LocalNewsItem[]> {
  const query = encodeURIComponent(queryText);
  const url = `https://news.google.com/rss/search?q=${query}&hl=ko&gl=KR&ceid=KR:ko`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
      headers: { "User-Agent": "convini-mate/1.0" },
    });
    clearTimeout(timeout);
    if (!res.ok) return [];
    const xml = await res.text();
    const parsed = parseGoogleNewsRss(xml, sectionKo).filter(
      (item) => !containsEnglishLetters(item.title)
    );
    return filterFreshNews(parsed, new Date(), MAX_NEWS_AGE_DAYS, maxItems);
  } catch {
    clearTimeout(timeout);
    return [];
  }
}

export class GoogleNewsRssProvider implements LocalNewsProvider {
  name = "google-news-rss";

  async fetchLocalNews(): Promise<LocalNewsItem[]> {
    const [wiryeGeneral7d, wiryeCivic14d, conviniHq7d, society7d] = await Promise.all([
      fetchRssQuery(
        "(하남 위례 OR 위례 학암동 OR 위례도서관 OR 스타필드시티 위례 OR 위례신도시) when:7d",
        "위례·지역이슈",
        3
      ),
      fetchRssQuery(
        "(하남시 OR 위례신도시 OR 학암동) (쓰레기봉투 OR 종량제봉투 OR 치안 OR 범죄 OR 안전 OR 단수 OR 정전) when:14d",
        "위례·지역이슈",
        2
      ),
      fetchRssQuery(
        "(GS리테일 OR GS25 OR 편의점 동향 OR 편의점 업계) when:7d",
        "편의점·본사",
        4
      ),
      fetchRssQuery(
        "(한국 경제 OR 소비자 물가 OR 생활 물가 OR 소비 심리 OR 금리 OR 사회 주요 이슈) when:7d",
        "사회·경제",
        4
      ),
    ]);

    let wiryeLocal = [...wiryeCivic14d, ...wiryeGeneral7d];
    if (wiryeLocal.length < 2) {
      const wirye14d = await fetchRssQuery(
        "(하남시 위례동 OR 학암동 OR 위례 지웰 OR 위례신도시) when:14d",
        "위례·지역이슈",
        3
      );
      wiryeLocal = [...wiryeLocal, ...wirye14d];
    }

    const seen = new Set<string>();
    const dedupe = (list: LocalNewsItem[], cap: number) => {
      const out: LocalNewsItem[] = [];
      for (const item of list) {
        if (seen.has(item.title)) continue;
        seen.add(item.title);
        out.push(item);
        if (out.length >= cap) break;
      }
      return out;
    };

    return [
      ...dedupe(wiryeLocal, 4),
      ...dedupe(conviniHq7d, 4),
      ...dedupe(society7d, 4),
    ];
  }
}

const activeNewsProvider: LocalNewsProvider = new GoogleNewsRssProvider();

export async function fetchWiryeLocalNews(): Promise<LocalNewsItem[]> {
  return activeNewsProvider.fetchLocalNews();
}
