import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getKstHour, shouldRunPregenNow } from "../src/lib/pregen-scheduler";

describe("pregen-scheduler", () => {
  it("computes KST hour accurately from UTC timestamps", () => {
    // 2026-12-18T21:00:00Z -> 2026-12-19 06:00 KST
    assert.equal(getKstHour(new Date("2026-12-18T21:00:00Z")), 6);
    // 2026-12-18T14:30:00Z -> 2026-12-18 23:30 KST
    assert.equal(getKstHour(new Date("2026-12-18T14:30:00Z")), 23);
  });

  it("always pre-generates on server startup/restart if today's briefing is missing", () => {
    assert.equal(
      shouldRunPregenNow({ reason: "startup", briefingExists: false, kstHour: 2, targetKstHour: 6 }),
      true
    );
    assert.equal(
      shouldRunPregenNow({ reason: "startup", briefingExists: true, kstHour: 8, targetKstHour: 6 }),
      false
    );
  });

  it("waits until target KST hour (default 06:00 KST) on periodic interval ticks", () => {
    assert.equal(
      shouldRunPregenNow({ reason: "interval", briefingExists: false, kstHour: 5, targetKstHour: 6 }),
      false
    );
    assert.equal(
      shouldRunPregenNow({ reason: "interval", briefingExists: false, kstHour: 6, targetKstHour: 6 }),
      true
    );
    assert.equal(
      shouldRunPregenNow({ reason: "interval", briefingExists: true, kstHour: 7, targetKstHour: 6 }),
      false
    );
  });
});
