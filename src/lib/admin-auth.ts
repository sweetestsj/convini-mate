import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

export const ADMIN_SESSION_COOKIE = "convini_admin_session";
export const ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const SESSION_VERSION = "v1";
const SIGNING_DOMAIN = "convini-mate-admin-session-v1";

export function getConfiguredAdminPassphrase(): string {
  return process.env.ADMIN_PASSPHRASE?.trim() ?? "";
}

export function isAdminAuthEnabled(): boolean {
  return getConfiguredAdminPassphrase().length > 0;
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export function verifyAdminPassphrase(
  candidate: string,
  expected = getConfiguredAdminPassphrase()
): boolean {
  if (!expected || !candidate) return false;
  return timingSafeEqual(sha256(candidate), sha256(expected));
}

function deriveSigningKey(passphrase: string): Buffer {
  return createHmac("sha256", passphrase).update(SIGNING_DOMAIN, "utf8").digest();
}

function signPayload(payload: string, passphrase: string): string {
  return createHmac("sha256", deriveSigningKey(passphrase))
    .update(payload, "utf8")
    .digest("hex");
}

export function createAdminSessionToken(
  passphrase = getConfiguredAdminPassphrase(),
  nowMs = Date.now(),
  ttlSeconds = ADMIN_SESSION_TTL_SECONDS
): string {
  if (!passphrase) {
    throw new Error("Cannot create admin session token without ADMIN_PASSPHRASE");
  }
  const expiresAtSec = Math.floor(nowMs / 1000) + ttlSeconds;
  const payload = `${SESSION_VERSION}.${expiresAtSec}`;
  const sig = signPayload(payload, passphrase);
  return `${payload}.${sig}`;
}

export function verifyAdminSessionToken(
  token: string | undefined | null,
  passphrase = getConfiguredAdminPassphrase(),
  nowMs = Date.now()
): boolean {
  if (!token || !passphrase) return false;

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
  const expectedSig = signPayload(payload, passphrase);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");

  if (providedBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(providedBuf, expectedBuf);
}

export function isAdminRequestAuthorized(request: NextRequest): boolean {
  if (!isAdminAuthEnabled()) return true;
  const token = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  return verifyAdminSessionToken(token);
}

export function requireAdminAuth(request: NextRequest): Response | null {
  if (isAdminRequestAuthorized(request)) return null;
  return Response.json(
    { error: "Operator authentication required" },
    { status: 401 }
  );
}
