import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { getKstDateString } from "@/lib/date";
import { deleteLocalEvent, listAllLocalEvents, upsertLocalEvent } from "@/lib/db";
import { sanitizeKoreanCopy } from "@/lib/providers/llm";
import { fetchAndMergeUpcomingLocalEvents } from "@/lib/providers/local-events";
import type { LocalEventCategoryKo } from "@/lib/types";

const VALID_CATEGORIES = new Set<LocalEventCategoryKo>([
  "학교",
  "도서관",
  "스타필드",
  "공원·하남시",
  "기념일",
  "경기",
  "동네행사",
]);

export async function GET(request: NextRequest) {
  const unauthorized = requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  const events = listAllLocalEvents(80);
  return NextResponse.json({ events });
}

export async function POST(request: NextRequest) {
  const unauthorized = requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  const body = (await request.json().catch(() => null)) as {
    action?: "refresh" | "create";
    event_date?: string;
    end_date?: string | null;
    category_ko?: string;
    place_ko?: string;
    title_ko?: string;
    summary_ko?: string;
    priority?: number;
    link?: string | null;
  } | null;

  if (!body) {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (body.action === "refresh") {
    const upcoming = await fetchAndMergeUpcomingLocalEvents(getKstDateString(0), true);
    const events = listAllLocalEvents(80);
    return NextResponse.json({ refreshedCount: upcoming.length, events });
  }

  const eventDate = body.event_date?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
    return NextResponse.json({ error: "event_date must be YYYY-MM-DD" }, { status: 400 });
  }

  const placeKo = body.place_ko ? sanitizeKoreanCopy(body.place_ko) : "";
  const titleKo = body.title_ko ? sanitizeKoreanCopy(body.title_ko) : "";
  const summaryKo = body.summary_ko ? sanitizeKoreanCopy(body.summary_ko) : "";
  if (!placeKo || !titleKo || !summaryKo) {
    return NextResponse.json(
      { error: "place_ko, title_ko, and summary_ko are required" },
      { status: 400 }
    );
  }

  const categoryKo: LocalEventCategoryKo = VALID_CATEGORIES.has(
    body.category_ko as LocalEventCategoryKo
  )
    ? (body.category_ko as LocalEventCategoryKo)
    : "동네행사";
  const priority: 1 | 2 | 3 = body.priority === 1 ? 1 : body.priority === 3 ? 3 : 2;

  const created = upsertLocalEvent({
    event_date: eventDate,
    end_date:
      body.end_date && /^\d{4}-\d{2}-\d{2}$/.test(body.end_date.trim())
        ? body.end_date.trim()
        : null,
    category_ko: categoryKo,
    place_ko: placeKo,
    title_ko: titleKo,
    summary_ko: summaryKo,
    priority,
    source_type: "admin",
    link: body.link?.trim() || null,
  });

  return NextResponse.json({ event: created, events: listAllLocalEvents(80) });
}

export async function DELETE(request: NextRequest) {
  const unauthorized = requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  const idParam = request.nextUrl.searchParams.get("id");
  const id = idParam ? Number(idParam) : NaN;
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Valid numeric id is required" }, { status: 400 });
  }

  const deleted = deleteLocalEvent(id);
  if (!deleted) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  return NextResponse.json({ deleted: true, events: listAllLocalEvents(80) });
}
