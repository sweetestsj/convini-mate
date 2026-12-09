import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  createOwnerSessionToken,
  DEFAULT_OWNER_PASSCODE,
  getConfiguredOwnerPasscode,
  isOwnerAuthEnabled,
  verifyOwnerPasscode,
  verifyOwnerSessionToken,
} from "../src/lib/owner-auth";

const originalPasscode = process.env.OWNER_PASSCODE;

afterEach(() => {
  if (originalPasscode === undefined) {
    delete process.env.OWNER_PASSCODE;
  } else {
    process.env.OWNER_PASSCODE = originalPasscode;
  }
});

describe("owner-auth", () => {
  it("defaults to 1247 when OWNER_PASSCODE is unset and supports custom env override", () => {
    delete process.env.OWNER_PASSCODE;
    assert.equal(getConfiguredOwnerPasscode(), DEFAULT_OWNER_PASSCODE);
    assert.equal(getConfiguredOwnerPasscode(), "1247");
    assert.equal(isOwnerAuthEnabled(), true);
    assert.equal(verifyOwnerPasscode("1247"), true);
    assert.equal(verifyOwnerPasscode("0000"), false);

    process.env.OWNER_PASSCODE = "9876";
    assert.equal(verifyOwnerPasscode("9876"), true);
    assert.equal(verifyOwnerPasscode("1247"), false);

    process.env.OWNER_PASSCODE = "off";
    assert.equal(isOwnerAuthEnabled(), false);
  });

  it("signs and verifies HMAC-SHA256 session tokens and rejects expired or tampered tokens", () => {
    const now = 1_800_000_000_000;
    const token = createOwnerSessionToken("1247", now, 60);
    assert.equal(verifyOwnerSessionToken(token, "1247", now + 30_000), true);
    assert.equal(verifyOwnerSessionToken(token, "1247", now + 61_000), false);
    assert.equal(verifyOwnerSessionToken(token, "9999", now + 10_000), false);
    assert.equal(verifyOwnerSessionToken(`${token}x`, "1247", now + 10_000), false);
  });
});
