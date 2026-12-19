import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { ADMIN_SESSION_COOKIE, isAdminAuthEnabled, verifyAdminSessionToken } from "./admin-auth";
import { getStoreById } from "./db";
import { DEFAULT_STORE_ID } from "./types";

export const DEFAULT_OWNER_PASSCODE = "1247";
export const OWNER_SESSION_COOKIE = "convini_owner_session";
export const OWNER_SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

const SESSION_VERSION = "v1";
const STORE_SESSION_VERSION = "v2";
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

export function getPasscodeForStore(storeId = DEFAULT_STORE_ID): string {
  if (storeId === DEFAULT_STORE_ID) {
    if (process.env.OWNER_PASSCODE !== undefined) {
      return getConfiguredOwnerPasscode();
    }
    try {
      const store = getStoreById(DEFAULT_STORE_ID);
      if (store?.passcode?.trim()) {
        return store.passcode.trim();
      }
    } catch {
      // Fallback if DB is not initialized yet
    }
    return DEFAULT_OWNER_PASSCODE;
  }

  try {
    const store = getStoreById(storeId);
    if (!store || store.active !== 1) return "";
    return store.passcode?.trim() || DEFAULT_OWNER_PASSCODE;
  } catch {
    return "";
  }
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

export function verifyStorePasscode(storeId: string, candidate: string): boolean {
  const expected = getPasscodeForStore(storeId);
  return verifyOwnerPasscode(candidate, expected);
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

export function createStoreSessionToken(
  storeId: string,
  passcode = getPasscodeForStore(storeId),
  nowMs = Date.now(),
  ttlSeconds = OWNER_SESSION_TTL_SECONDS
): string {
  if (!passcode) {
    throw new Error(`Cannot create owner session token for store '${storeId}' without passcode`);
  }
  const expiresAtSec = Math.floor(nowMs / 1000) + ttlSeconds;
  const payload = `${STORE_SESSION_VERSION}.${storeId}.${expiresAtSec}`;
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

export function verifyStoreSessionToken(
  token: string | undefined | null,
  expectedStoreId?: string,
  nowMs = Date.now()
): { valid: boolean; storeId: string | null } {
  if (!token) return { valid: false, storeId: null };

  const parts = token.split(".");
  // Backwards-compatible v1 token -> scoped to DEFAULT_STORE_ID
  if (parts.length === 3 && parts[0] === SESSION_VERSION) {
    if (expectedStoreId && expectedStoreId !== DEFAULT_STORE_ID) {
      return { valid: false, storeId: null };
    }
    const ok = verifyOwnerSessionToken(token, getPasscodeForStore(DEFAULT_STORE_ID), nowMs);
    return { valid: ok, storeId: ok ? DEFAULT_STORE_ID : null };
  }

  // Multi-tenant v2.<storeId>.<exp>.<sig>
  if (parts.length === 4 && parts[0] === STORE_SESSION_VERSION) {
    const [version, tokenStoreId, expStr, providedSig] = parts;
    if (!tokenStoreId || !/^[a-z0-9][a-z0-9_-]{0,47}$/i.test(tokenStoreId)) {
      return { valid: false, storeId: null };
    }
    if (expectedStoreId && tokenStoreId !== expectedStoreId) {
      return { valid: false, storeId: null };
    }
    if (!/^\d+$/.test(expStr)) return { valid: false, storeId: null };
    const expiresAtSec = Number(expStr);
    if (!Number.isSafeInteger(expiresAtSec) || expiresAtSec <= Math.floor(nowMs / 1000)) {
      return { valid: false, storeId: null };
    }

    const passcode = getPasscodeForStore(tokenStoreId);
    if (!passcode) return { valid: false, storeId: null };

    const payload = `${version}.${tokenStoreId}.${expStr}`;
    const expectedSig = signPayload(payload, passcode);
    const providedBuf = Buffer.from(providedSig, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");

    if (providedBuf.length !== expectedBuf.length) {
      return { valid: false, storeId: null };
    }
    const ok = timingSafeEqual(providedBuf, expectedBuf);
    return { valid: ok, storeId: ok ? tokenStoreId : null };
  }

  return { valid: false, storeId: null };
}

export function isOwnerCookiesAuthorized(
  ownerToken: string | undefined | null,
  adminToken?: string | undefined | null,
  storeId = DEFAULT_STORE_ID
): boolean {
  if (storeId === DEFAULT_STORE_ID && !isOwnerAuthEnabled()) return true;
  if (verifyStoreSessionToken(ownerToken, storeId).valid) return true;

  // Also allow authenticated /admin operators to inspect any store's briefings seamlessly
  if (isAdminAuthEnabled() && verifyAdminSessionToken(adminToken)) {
    return true;
  }

  return false;
}

export function isOwnerCookieStoreAuthorized(
  cookieStore: {
    get(name: string): { value: string } | undefined;
  },
  storeId = DEFAULT_STORE_ID
): boolean {
  return isOwnerCookiesAuthorized(
    cookieStore.get(OWNER_SESSION_COOKIE)?.value,
    cookieStore.get(ADMIN_SESSION_COOKIE)?.value,
    storeId
  );
}

export function getRequestedStoreId(request: NextRequest, fallback = DEFAULT_STORE_ID): string {
  const param = request.nextUrl.searchParams.get("storeId")?.trim();
  if (param && /^[a-z0-9][a-z0-9_-]{0,47}$/i.test(param)) {
    return param;
  }
  return fallback;
}

export function isOwnerRequestAuthorized(
  request: NextRequest,
  storeId?: string
): boolean {
  const targetStoreId = storeId ?? getRequestedStoreId(request);
  return isOwnerCookieStoreAuthorized(request.cookies, targetStoreId);
}

export function requireOwnerOrAdminAuth(
  request: NextRequest,
  storeId?: string
): Response | null {
  const targetStoreId = storeId ?? getRequestedStoreId(request);
  if (isOwnerRequestAuthorized(request, targetStoreId)) return null;
  return Response.json(
    { error: "Owner passcode required" },
    { status: 401 }
  );
}
