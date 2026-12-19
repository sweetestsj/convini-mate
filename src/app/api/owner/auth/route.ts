import { NextRequest, NextResponse } from "next/server";
import { recordTermsConsent } from "@/lib/db";
import { CURRENT_TERMS_VERSION } from "@/lib/legal-content";
import {
  createOwnerSessionToken,
  isOwnerAuthEnabled,
  isOwnerRequestAuthorized,
  OWNER_SESSION_COOKIE,
  OWNER_SESSION_TTL_SECONDS,
  verifyOwnerPasscode,
} from "@/lib/owner-auth";

export async function GET(request: NextRequest) {
  return NextResponse.json({
    enabled: isOwnerAuthEnabled(),
    authenticated: isOwnerRequestAuthorized(request),
  });
}

export async function POST(request: NextRequest) {
  if (!isOwnerAuthEnabled()) {
    return NextResponse.json({ enabled: false, authenticated: true });
  }

  try {
    const body = (await request.json()) as {
      passcode?: string;
      acceptedTerms?: boolean;
      storeId?: string;
    };
    const candidate = body.passcode ?? "";
    if (!verifyOwnerPasscode(candidate)) {
      return NextResponse.json(
        { error: "비밀번호가 맞지 않습니다." },
        { status: 401 }
      );
    }

    if (body.acceptedTerms) {
      try {
        recordTermsConsent({
          storeId: body.storeId || "wirye-gwell",
          termsVersion: CURRENT_TERMS_VERSION,
          userAgent: request.headers.get("user-agent")?.slice(0, 200) ?? null,
        });
      } catch {
        // Non-fatal
      }
    }

    const token = createOwnerSessionToken();
    const res = NextResponse.json({ enabled: true, authenticated: true });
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
