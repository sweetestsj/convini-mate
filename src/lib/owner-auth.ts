import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { ADMIN_SESSION_COOKIE, isAdminAuthEnabled, verifyAdminSessionToken } from "./admin-auth";

export const DEFAULT_OWNER_PASSCODE = "1247";
export const OWNER_SESSION_COOKIE = "convini_owner_session";
export const OWNER_SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

const SESSION_VERSION = "v1";
const SIGNING_DOMAIN = "convini-mate-owner-session-v1";

export function getConfiguredOwnerPasscode(): string {
  const raw = process.env.OWNER_PASSCODE;
  if (raw === undefined) return DEFAULT_OWNER_PASSCODE;
  const trimmed = raw.trim();
  if (/^(off|none|disabled|false)$/i.test(trimmed)) return "";
  return trimmed || DEFAULT_OWNER_PASSCODE;
}

export function isOwnerAuthEnabled(): boolean {
  return getConfiguredOwnerPasscode().length > 0;
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export function verifyOwnerPasscode(
  candidate: string,
  expected = getConfiguredOwnerPasscode()
): boolean {
  const cleanCandidate = candidate.trim();
  if (!expected || !cleanCandidate) return false;
  return timingSafeEqual(sha256(cleanCandidate), sha256(expected));
}

function deriveSigningKey(passcode: string): Buffer {
  return createHmac("sha256", passcode).update(SIGNING_DOMAIN, "utf8").digest();
}

function signPayload(payload: string, passcode: string): string {
  return createHmac("sha256", deriveSigningKey(passcode))
    .update(payload, "utf8")
    .digest("hex");
}

export function createOwnerSessionToken(
  passcode = getConfiguredOwnerPasscode(),
  nowMs = Date.now(),
  ttlSeconds = OWNER_SESSION_TTL_SECONDS
): string {
  if (!passcode) {
    throw new Error("Cannot create owner session token when OWNER_PASSCODE is disabled");
  }
  const expiresAtSec = Math.floor(nowMs / 1000) + ttlSeconds;
  const payload = `${SESSION_VERSION}.${expiresAtSec}`;
  const sig = signPayload(payload, passcode);
  return `${payload}.${sig}`;
}

export function verifyOwnerSessionToken(
  token: string | undefined | null,
  passcode = getConfiguredOwnerPasscode(),
  nowMs = Date.now()
): boolean {
  if (!token || !passcode) return false;

  const parts = token.split(".");
  if (parts.length !== 3) return false;

  const [version, expStr, providedSig] = parts;
  if (version !== SESSION_VERSION) return false;
  if (!/^\d+$/.test(expStr)) return false;

  const expiresAtSec = Number(expStr);
  if (!Number.isSafeInteger(expiresAtSec) || expiresAtSec <= Math.floor(nowMs / 1000)) {
    return false;
  }

  const payload = `${version}.${expStr}`;
  const expectedSig = signPayload(payload, passcode);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");

  if (providedBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(providedBuf, expectedBuf);
}

export function isOwnerCookiesAuthorized(
  ownerToken: string | undefined | null,
  adminToken?: string | undefined | null
): boolean {
  if (!isOwnerAuthEnabled()) return true;
  if (verifyOwnerSessionToken(ownerToken)) return true;

  // Also allow authenticated /admin operators to inspect briefings seamlessly
  if (isAdminAuthEnabled() && verifyAdminSessionToken(adminToken)) {
    return true;
  }

  return false;
}

export function isOwnerCookieStoreAuthorized(cookieStore: {
  get(name: string): { value: string } | undefined;
}): boolean {
  return isOwnerCookiesAuthorized(
    cookieStore.get(OWNER_SESSION_COOKIE)?.value,
    cookieStore.get(ADMIN_SESSION_COOKIE)?.value
  );
}

export function isOwnerRequestAuthorized(request: NextRequest): boolean {
  return isOwnerCookieStoreAuthorized(request.cookies);
}

export function requireOwnerOrAdminAuth(request: NextRequest): Response | null {
  if (isOwnerRequestAuthorized(request)) return null;
  return Response.json(
    { error: "Owner passcode required" },
    { status: 401 }
  );
}
