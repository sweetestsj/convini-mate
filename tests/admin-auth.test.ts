import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  createAdminSessionToken,
  isAdminAuthEnabled,
  verifyAdminPassphrase,
  verifyAdminSessionToken,
} from "../src/lib/admin-auth";

const originalPassphrase = process.env.ADMIN_PASSPHRASE;

describe("admin-auth", () => {
  afterEach(() => {
    if (originalPassphrase === undefined) {
      delete process.env.ADMIN_PASSPHRASE;
    } else {
      process.env.ADMIN_PASSPHRASE = originalPassphrase;
    }
  });

  it("disables auth guard when ADMIN_PASSPHRASE is unset or whitespace", () => {
    delete process.env.ADMIN_PASSPHRASE;
    assert.equal(isAdminAuthEnabled(), false);

    process.env.ADMIN_PASSPHRASE = "   ";
    assert.equal(isAdminAuthEnabled(), false);

    process.env.ADMIN_PASSPHRASE = "wirye-secret-2026";
    assert.equal(isAdminAuthEnabled(), true);
  });

  it("verifies operator passphrases in constant time", () => {
    assert.equal(verifyAdminPassphrase("wirye-ops-pass", "wirye-ops-pass"), true);
    assert.equal(verifyAdminPassphrase("wrong-pass", "wirye-ops-pass"), false);
    assert.equal(verifyAdminPassphrase("", "wirye-ops-pass"), false);
    assert.equal(verifyAdminPassphrase("wirye-ops-pass", ""), false);
  });

  it("signs and verifies valid session tokens", () => {
    const secret = "wirye-super-secret";
    const now = 1_800_000_000_000;
    const token = createAdminSessionToken(secret, now, 3600);

    assert.equal(verifyAdminSessionToken(token, secret, now + 1000), true);
    assert.equal(verifyAdminSessionToken(token, secret, now + 3599 * 1000), true);
  });

  it("rejects expired, tampered, wrong-secret, and malformed tokens", () => {
    const secret = "wirye-super-secret";
    const now = 1_800_000_000_000;
    const token = createAdminSessionToken(secret, now, 60);

    // Expired
    assert.equal(verifyAdminSessionToken(token, secret, now + 61 * 1000), false);

    // Different passphrase
    assert.equal(verifyAdminSessionToken(token, "another-secret", now + 1000), false);

    // Tampered signature
    const parts = token.split(".");
    const tamperedSig = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -2)}ff`;
    assert.equal(verifyAdminSessionToken(tamperedSig, secret, now + 1000), false);

    // Tampered expiration
    const tamperedExp = `${parts[0]}.${Number(parts[1]) + 9999}.${parts[2]}`;
    assert.equal(verifyAdminSessionToken(tamperedExp, secret, now + 1000), false);

    // Malformed / missing
    assert.equal(verifyAdminSessionToken("", secret, now), false);
    assert.equal(verifyAdminSessionToken(null, secret, now), false);
    assert.equal(verifyAdminSessionToken("v2.9999999999.abc", secret, now), false);
    assert.equal(verifyAdminSessionToken("not-a-valid-token", secret, now), false);
  });
});
