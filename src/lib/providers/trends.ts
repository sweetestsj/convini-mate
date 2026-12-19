import { nowIso } from "../date";
import type { TrendingItem } from "../types";
import { containsEnglishLetters, DEFAULT_GEMINI_MODEL, sanitizeKoreanCopy } from "./llm";
import { filterFreshNews, parseGoogleNewsRss } from "./news";

export interface TrendProvider {
  name: string;
  fetchTrends(): Promise<TrendingItem[]>;
}

const MAX_TREND_ITEMS = 6;

export function classifyTrendTag(text: string): TrendingItem["tagKo"] {
  if (
    /캐릭터|굿즈|띠부씰|키링|피규어|포켓몬|산리오|티니핑|루피|치이카와|짱구|헬로키티|쿠로미|마이멜로디|먼작귀|카카오프렌즈|최고심|망그러진|미피|스누피/.test(
      text
    )
  ) {
    return "캐릭터·굿즈";
  }
  if (/연예인|셰프|유튜버|방송|예능|넷플릭스|콜라보|협업|아이돌|드라마/.test(text)) {
    return "연예인·방송";
  }
  if (/품절|대란|오픈런|숏폼|릴스|틱톡|바이럴|핫템|온라인|화제/.test(text)) {
    return "온라인화제";
  }
  if (/음료|커피|하이볼|맥주|소주|라떼|주스|탄산|제로|우유|차/.test(text)) {
    return "인기음료";
  }
  if (/신상|출시|한정|신제품|단독/.test(text)) {
    return "신상";
  }
  return "유행간식";
}

async function fetchTrendRss(queryText: string): Promise<TrendingItem[]> {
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
    const fresh = filterFreshNews(parseGoogleNewsRss(xml), new Date(), 14);
    return fresh.map((item) => {
      const cleanedTitle = sanitizeKoreanCopy(item.title);
      return {
        titleKo: cleanedTitle,
        summaryKo: `${item.sourceName} 최근 화제 소식`,
        tagKo: classifyTrendTag(cleanedTitle),
        sourceName: item.sourceName,
        link: item.link,
        publishedAt: item.publishedAt,
        origin: "rss" as const,
      };
    });
  } catch {
    clearTimeout(timeout);
    return [];
  }
}

/**
 * Use Gemini with live Google Search Grounding to discover trending Korean
 * convenience store snacks, drinks, hot characters/goods, viral online/SNS items,
 * GS25 new launches, and celebrity/TV collaborations this week.
 */
async function fetchGeminiGroundedTrends(): Promise<TrendingItem[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return [];

  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const prompt = [
    "오늘 기준으로 최근 1~2주 사이 한국 편의점(특히 GS25 포함)에서 실제로 유행하거나 품절 대란이 난 상품 5~6가지를 Google 검색으로 찾아 정리해 주세요.",
    "다음 4가지 분야를 골고루 포함해 주세요:",
    "1) 요즘 뜨고 있는 인기 캐릭터·굿즈·띠부씰 협업 상품 (예: 포켓몬·산리오·티니핑·치이카와·잔망루피 등)",
    "2) 틱톡·릴스·유튜브 쇼츠 등 온라인에서 지금 핫 이슈가 된 먹방·꿀조합·편의점 챌린지·품절 대란 간식/디저트",
    "3) 편의점 최근 단독 출시 신상품·인기 음료",
    "4) 연예인·셰프·예능 협업 화제 상품",
    "중요: 모든 제목(titleKo)과 요약(summaryKo)은 영어 알파벳(A-Z, a-z) 없이 순수 한국어로만 작성하세요. (예: SNS -> 온라인, GS25 -> 편의점)",
    "각 항목은 편의점 발주에 바로 참고할 수 있게 구체적인 상품명과 인기 이유를 1문장으로 적어 주세요.",
    '반드시 다음 JSON 배열 형식으로만 응답하세요: [{"titleKo":"...","summaryKo":"...","tagKo":"신상|캐릭터·굿즈|온라인화제|유행간식|연예인·방송|인기음료"}]',
  ].join("\n");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
        generationConfig: {
          temperature: 0.3,
        },
      }),
    });
    clearTimeout(timeout);
    if (!res.ok) return [];

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const jsonMatch = rawText.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return [];

    const parsed = JSON.parse(jsonMatch[0]) as Array<{
      titleKo?: string;
      summaryKo?: string;
      tagKo?: string;
    }>;

    const validTags = new Set<TrendingItem["tagKo"]>([
      "신상",
      "캐릭터·굿즈",
      "온라인화제",
      "유행간식",
      "연예인·방송",
      "인기음료",
    ]);

    const ts = nowIso();
    const out: TrendingItem[] = [];
    for (const item of parsed) {
      const titleKo = item.titleKo ? sanitizeKoreanCopy(item.titleKo) : "";
      const summaryKo = item.summaryKo ? sanitizeKoreanCopy(item.summaryKo) : "";
      if (!titleKo || !summaryKo) continue;
      if (containsEnglishLetters(titleKo) || containsEnglishLetters(summaryKo)) continue;
      const tagKo = validTags.has(item.tagKo as TrendingItem["tagKo"])
        ? (item.tagKo as TrendingItem["tagKo"])
        : classifyTrendTag(`${titleKo} ${summaryKo}`);
      out.push({
        titleKo,
        summaryKo,
        tagKo,
        sourceName: "실시간 유행 검색",
        publishedAt: ts,
        origin: "gemini_search",
      });
    }
    return out.slice(0, 5);
  } catch {
    clearTimeout(timeout);
    return [];
  }
}

export function mergeAndDedupeTrends(
  grounded: TrendingItem[],
  rss: TrendingItem[]
): TrendingItem[] {
  const seen = new Set<string>();
  const merged: TrendingItem[] = [];

  for (const item of [...grounded, ...rss]) {
    const key = item.titleKo.replace(/\s+/g, "").slice(0, 20);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
    if (merged.length >= MAX_TREND_ITEMS) break;
  }

  return merged;
}

export async function fetchTrendingConviniItems(): Promise<TrendingItem[]> {
  const [grounded, rssGeneral, rssCharacters] = await Promise.all([
    fetchGeminiGroundedTrends(),
    fetchTrendRss("(편의점 신상 OR GS25 신상 OR 편의점 품절 OR 편의점 유행 OR 편의점 핫템) when:7d"),
    fetchTrendRss("(편의점 캐릭터 OR 편의점 굿즈 OR 띠부씰 OR 편의점 콜라보 OR SNS 인기 간식) when:14d"),
  ]);

  let rssItems = [...rssCharacters, ...rssGeneral];
  if (grounded.length + rssItems.length < 3) {
    const rssFallback = await fetchTrendRss(
      "(편의점 신상 OR 편의점 디저트 OR 편의점 음료 OR 유행 간식 OR 캐릭터 굿즈) when:14d"
    );
    rssItems = [...rssItems, ...rssFallback];
  }

  return mergeAndDedupeTrends(grounded, rssItems);
}
