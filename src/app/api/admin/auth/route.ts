import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  createAdminSessionToken,
  isAdminAuthEnabled,
  isAdminRequestAuthorized,
  verifyAdminPassphrase,
} from "@/lib/admin-auth";

export async function GET(request: NextRequest) {
  return NextResponse.json({
    authEnabled: isAdminAuthEnabled(),
    authenticated: isAdminRequestAuthorized(request),
  });
}

export async function POST(request: NextRequest) {
  if (!isAdminAuthEnabled()) {
    return NextResponse.json({ authEnabled: false, authenticated: true });
  }

  let passphrase = "";
  try {
    const body = (await request.json()) as { passphrase?: string };
    passphrase = typeof body.passphrase === "string" ? body.passphrase : "";
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (!verifyAdminPassphrase(passphrase)) {
    return NextResponse.json(
      { error: "Invalid operator passphrase", authEnabled: true, authenticated: false },
      { status: 401 }
    );
  }

  const token = createAdminSessionToken();
  const res = NextResponse.json({ authEnabled: true, authenticated: true });
  res.cookies.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({
    authEnabled: isAdminAuthEnabled(),
    authenticated: !isAdminAuthEnabled(),
  });
  res.cookies.set(ADMIN_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
