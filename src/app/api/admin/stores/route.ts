import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { deleteStoreProfile, listStores, upsertStoreProfile } from "@/lib/db";
import { DEFAULT_STORE_ID, type StorePlanTier } from "@/lib/types";

const VALID_TIERS = new Set<StorePlanTier>(["free_forever", "trial", "pro"]);

export async function GET(request: NextRequest) {
  const unauthorized = requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  const stores = listStores(false);
  return NextResponse.json({ stores });
}

export async function POST(request: NextRequest) {
  const unauthorized = requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  const body = (await request.json().catch(() => null)) as {
    id?: string;
    store_name_ko?: string;
    store_name_en?: string;
    chain_ko?: string;
    address_ko?: string;
    location_ko?: string;
    lat?: number;
    lon?: number;
    cutoff_time_ko?: string;
    passcode?: string;
    plan_tier?: string;
    news_query_ko?: string | null;
    active?: number;
  } | null;

  if (!body) {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const id = (body.id ?? "").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{1,47}$/.test(id)) {
    return NextResponse.json(
      { error: "Store ID must be 2-48 lowercase letters, digits, hyphens, or underscores." },
      { status: 400 }
    );
  }

  const storeNameKo = (body.store_name_ko ?? "").trim();
  if (!storeNameKo) {
    return NextResponse.json({ error: "store_name_ko is required." }, { status: 400 });
  }

  const passcode = (body.passcode ?? "").trim();
  if (passcode.length < 4 || passcode.length > 32) {
    return NextResponse.json(
      { error: "Passcode must be 4-32 characters." },
      { status: 400 }
    );
  }

  const planTier: StorePlanTier = VALID_TIERS.has(body.plan_tier as StorePlanTier)
    ? (body.plan_tier as StorePlanTier)
    : "trial";

  const store = upsertStoreProfile({
    id,
    store_name_ko: storeNameKo,
    store_name_en: (body.store_name_en ?? "").trim() || storeNameKo,
    chain_ko: (body.chain_ko ?? "GS25").trim() || "GS25",
    address_ko: (body.address_ko ?? body.location_ko ?? "").trim() || storeNameKo,
    lat: typeof body.lat === "number" && Number.isFinite(body.lat) ? body.lat : 37.5665,
    lon: typeof body.lon === "number" && Number.isFinite(body.lon) ? body.lon : 126.978,
    cutoff_time_ko: (body.cutoff_time_ko ?? "오전 10시").trim() || "오전 10시",
    passcode,
    plan_tier: planTier,
    news_query_ko: body.news_query_ko?.trim() || null,
    active: body.active === 0 ? 0 : 1,
  });

  return NextResponse.json({ store, stores: listStores(false) }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const unauthorized = requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  const id = request.nextUrl.searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ error: "Store id is required." }, { status: 400 });
  }
  if (id === DEFAULT_STORE_ID) {
    return NextResponse.json(
      { error: "Cannot delete the default family store." },
      { status: 400 }
    );
  }

  const deleted = deleteStoreProfile(id);
  if (!deleted) {
    return NextResponse.json({ error: "Store not found." }, { status: 404 });
  }

  return NextResponse.json({ deleted: true, stores: listStores(false) });
}
