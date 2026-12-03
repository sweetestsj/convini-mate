import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import {
  deleteContextMemory,
  listContextMemories,
  updateContextMemory,
  upsertContextMemory,
} from "@/lib/db";
import type { MemoryCategory } from "@/lib/types";

export async function GET(request: NextRequest) {
  const unauthorized = requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const memories = listContextMemories(false);
    return NextResponse.json({ memories });
  } catch (err) {
    console.error("GET /api/admin/memories error:", err);
    return NextResponse.json({ error: "Failed to list context memories" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const unauthorized = requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const body = (await request.json()) as {
      category?: MemoryCategory;
      product_category?: string | null;
      rule_ko?: string;
      rule_en?: string;
      adjustment_hint?: string | null;
      confidence?: number;
    };

    if (!body.rule_ko?.trim() || !body.rule_en?.trim()) {
      return NextResponse.json(
        { error: "Both Korean and English rule descriptions are required" },
        { status: 400 }
      );
    }

    const memory = upsertContextMemory({
      category: body.category ?? "store_fact",
      product_category: body.product_category || null,
      rule_ko: body.rule_ko.trim(),
      rule_en: body.rule_en.trim(),
      adjustment_hint: body.adjustment_hint || null,
      source_type: "admin",
      confidence: body.confidence ?? 0.85,
    });

    return NextResponse.json({ memory }, { status: 201 });
  } catch (err) {
    console.error("POST /api/admin/memories error:", err);
    return NextResponse.json({ error: "Failed to create memory" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const unauthorized = requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const body = (await request.json()) as {
      id?: number;
      active?: number;
      rule_ko?: string;
      rule_en?: string;
      confidence?: number;
      adjustment_hint?: string | null;
      product_category?: string | null;
    };

    if (typeof body.id !== "number") {
      return NextResponse.json({ error: "Memory id is required" }, { status: 400 });
    }

    const memory = updateContextMemory(body.id, {
      active: body.active,
      rule_ko: body.rule_ko,
      rule_en: body.rule_en,
      confidence: body.confidence,
      adjustment_hint: body.adjustment_hint,
      product_category: body.product_category,
    });

    if (!memory) {
      return NextResponse.json({ error: "Memory not found" }, { status: 404 });
    }

    return NextResponse.json({ memory });
  } catch (err) {
    console.error("PATCH /api/admin/memories error:", err);
    return NextResponse.json({ error: "Failed to update memory" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const unauthorized = requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const idParam = request.nextUrl.searchParams.get("id");
    const id = idParam ? parseInt(idParam, 10) : NaN;
    if (Number.isNaN(id)) {
      return NextResponse.json({ error: "Valid id query param is required" }, { status: 400 });
    }

    const ok = deleteContextMemory(id);
    if (!ok) {
      return NextResponse.json({ error: "Memory not found" }, { status: 404 });
    }

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    console.error("DELETE /api/admin/memories error:", err);
    return NextResponse.json({ error: "Failed to delete memory" }, { status: 500 });
  }
}
