import type { LocalNewsItem } from "../types";

export interface LocalNewsProvider {
  name: string;
  fetchLocalNews(): Promise<LocalNewsItem[]>;
}

const MAX_NEWS_AGE_DAYS = 14;
const MAX_NEWS_ITEMS = 5;

function classifyNewsImpact(title: string): {
  impactTagKo: LocalNewsItem["impactTagKo"];
  impactTagEn: LocalNewsItem["impactTagEn"];
} {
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

export function parseGoogleNewsRss(xml: string): LocalNewsItem[] {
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
    const cleanTitle = fullTitle.replace(/\s+-\s+[^-]+$/, "").trim();
    if (!cleanTitle || seenTitles.has(cleanTitle)) continue;

    const parsedDate = rawPubDate ? new Date(rawPubDate) : null;
    if (!parsedDate || Number.isNaN(parsedDate.getTime())) continue;

    seenTitles.add(cleanTitle);
    const tags = classifyNewsImpact(cleanTitle);
    items.push({
      title: cleanTitle,
      link: decodeXmlEntities(rawLink),
      publishedAt: parsedDate.toISOString(),
      sourceName: decodeXmlEntities(rawSource) || "지역 소식",
      ...tags,
    });
  }

  return items;
}

/**
 * Keep only fresh local news within maxAgeDays, sorted newest first.
 */
export function filterFreshNews(
  items: LocalNewsItem[],
  now = new Date(),
  maxAgeDays = MAX_NEWS_AGE_DAYS
): LocalNewsItem[] {
  const cutoffMs = now.getTime() - maxAgeDays * 86400 * 1000;
  return items
    .filter((item) => {
      const ms = Date.parse(item.publishedAt);
      return !Number.isNaN(ms) && ms >= cutoffMs;
    })
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, MAX_NEWS_ITEMS);
}

async function fetchRssQuery(queryText: string): Promise<LocalNewsItem[]> {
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
    return filterFreshNews(parseGoogleNewsRss(xml));
  } catch {
    clearTimeout(timeout);
    return [];
  }
}

export class GoogleNewsRssProvider implements LocalNewsProvider {
  name = "google-news-rss";

  async fetchLocalNews(): Promise<LocalNewsItem[]> {
    // Prefer very recent news from the past 7 days around Hanam Wirye / Hakam-dong / Wirye Gwell
    const fresh7d = await fetchRssQuery(
      "(하남 위례 OR 위례 학암동 OR 위례도서관 OR 스타필드시티 위례 OR 위례신도시) when:7d"
    );
    if (fresh7d.length >= 2) {
      return fresh7d;
    }

    // Expand to 14 days if 7-day window was sparse; never return stale or fake placeholder headlines
    const fresh14d = await fetchRssQuery(
      "(하남시 위례동 OR 학암동 OR 위례 지웰 OR 위례신도시) when:14d"
    );
    return fresh14d.length > 0 ? fresh14d : fresh7d;
  }
}

const activeNewsProvider: LocalNewsProvider = new GoogleNewsRssProvider();

export async function fetchWiryeLocalNews(): Promise<LocalNewsItem[]> {
  return activeNewsProvider.fetchLocalNews();
}
