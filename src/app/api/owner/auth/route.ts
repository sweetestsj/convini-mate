import { NextRequest, NextResponse } from "next/server";
import { getStoreById, recordTermsConsent } from "@/lib/db";
import { CURRENT_TERMS_VERSION } from "@/lib/legal-content";
import {
  createStoreSessionToken,
  getRequestedStoreId,
  isOwnerAuthEnabled,
  isOwnerRequestAuthorized,
  OWNER_SESSION_COOKIE,
  OWNER_SESSION_TTL_SECONDS,
  verifyStorePasscode,
} from "@/lib/owner-auth";
import { DEFAULT_STORE_ID } from "@/lib/types";

export async function GET(request: NextRequest) {
  const storeId = getRequestedStoreId(request);
  const enabled = storeId === DEFAULT_STORE_ID ? isOwnerAuthEnabled() : true;
  return NextResponse.json({
    enabled,
    storeId,
    authenticated: isOwnerRequestAuthorized(request, storeId),
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      passcode?: string;
      acceptedTerms?: boolean;
      storeId?: string;
    };
    const storeId =
      body.storeId && /^[a-z0-9][a-z0-9_-]{0,47}$/i.test(body.storeId.trim())
        ? body.storeId.trim()
        : DEFAULT_STORE_ID;

    if (storeId === DEFAULT_STORE_ID && !isOwnerAuthEnabled()) {
      return NextResponse.json({ enabled: false, storeId, authenticated: true });
    }

    if (storeId !== DEFAULT_STORE_ID) {
      const store = getStoreById(storeId);
      if (!store || store.active !== 1) {
        return NextResponse.json(
          { error: "매장 정보를 찾을 수 없습니다." },
          { status: 404 }
        );
      }
    }

    const candidate = body.passcode ?? "";
    if (!verifyStorePasscode(storeId, candidate)) {
      return NextResponse.json(
        { error: "비밀번호가 맞지 않습니다." },
        { status: 401 }
      );
    }

    if (body.acceptedTerms) {
      try {
        recordTermsConsent({
          storeId,
          termsVersion: CURRENT_TERMS_VERSION,
          userAgent: request.headers.get("user-agent")?.slice(0, 200) ?? null,
        });
      } catch {
        // Non-fatal
      }
    }

    const token = createStoreSessionToken(storeId);
    const res = NextResponse.json({ enabled: true, storeId, authenticated: true });
    res.cookies.set(OWNER_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: OWNER_SESSION_TTL_SECONDS,
    });
    return res;
  } catch {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(OWNER_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
