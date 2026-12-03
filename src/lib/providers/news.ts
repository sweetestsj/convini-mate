import { nowIso } from "../date";
import type { LocalNewsItem } from "../types";

export interface LocalNewsProvider {
  name: string;
  fetchLocalNews(): Promise<LocalNewsItem[]>;
}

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

function parseGoogleNewsRss(xml: string): LocalNewsItem[] {
  const items: LocalNewsItem[] = [];
  const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];

  for (const block of itemMatches.slice(0, 6)) {
    const rawTitle = block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "";
    const rawLink = block.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? "";
    const rawPubDate = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? "";
    const rawSource = block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] ?? "지역 소식";

    const fullTitle = decodeXmlEntities(rawTitle);
    // Google News appends " - Publisher" to title; strip trailing publisher for clean Korean display
    const cleanTitle = fullTitle.replace(/\s+-\s+[^-]+$/, "").trim();
    if (!cleanTitle) continue;

    const tags = classifyNewsImpact(cleanTitle);
    items.push({
      title: cleanTitle,
      link: decodeXmlEntities(rawLink),
      publishedAt: rawPubDate ? new Date(rawPubDate).toISOString() : nowIso(),
      sourceName: decodeXmlEntities(rawSource) || "지역 소식",
      ...tags,
    });
  }

  return items;
}

function buildFallbackLocalNews(): LocalNewsItem[] {
  const ts = nowIso();
  return [
    {
      title: "위례중앙광장 주말 주민 장터 및 야외 문화행사 안내",
      link: "https://news.google.com/search?q=%EC%9C%84%EB%A1%80%EC%A4%91%EC%95%99%EA%B4%91%EC%9E%A5&hl=ko&gl=KR",
      publishedAt: ts,
      sourceName: "성남 지역소식",
      impactTagKo: "행사",
      impactTagEn: "event",
    },
    {
      title: "성남 수정구 위례동 인근 학원가 하교 시간대 보행 안전 점검",
      link: "https://news.google.com/search?q=%EC%9C%84%EB%A1%80%EB%8F%99&hl=ko&gl=KR",
      publishedAt: ts,
      sourceName: "경기 지역뉴스",
      impactTagKo: "학교",
      impactTagEn: "school",
    },
    {
      title: "위례신도시 트램 및 광장 주변 상권 활성화 소식",
      link: "https://news.google.com/search?q=%EC%9C%84%EB%A1%80%EC%8B%A0%EB%8F%84%EC%8B%9C&hl=ko&gl=KR",
      publishedAt: ts,
      sourceName: "위례 생활정보",
      impactTagKo: "동네소식",
      impactTagEn: "local",
    },
  ];
}

export class GoogleNewsRssProvider implements LocalNewsProvider {
  name = "google-news-rss";

  async fetchLocalNews(): Promise<LocalNewsItem[]> {
    const query = encodeURIComponent("위례광장 OR 위례중앙광장 OR 위례신도시 행사 OR 성남 수정구 위례");
    const url = `https://news.google.com/rss/search?q=${query}&hl=ko&gl=KR&ceid=KR:ko`;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(url, {
        signal: controller.signal,
        cache: "no-store",
        headers: { "User-Agent": "convini-mate/1.0" },
      });
      clearTimeout(timeout);

      if (!res.ok) return buildFallbackLocalNews();
      const xml = await res.text();
      const parsed = parseGoogleNewsRss(xml);
      return parsed.length > 0 ? parsed : buildFallbackLocalNews();
    } catch {
      return buildFallbackLocalNews();
    }
  }
}

const activeNewsProvider: LocalNewsProvider = new GoogleNewsRssProvider();

export async function fetchWiryeLocalNews(): Promise<LocalNewsItem[]> {
  return activeNewsProvider.fetchLocalNews();
}
