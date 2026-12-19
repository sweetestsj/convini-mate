import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decidePregenAction, getKstHour } from "../src/lib/pregen-scheduler";

describe("pregen-scheduler", () => {
  it("computes KST hour accurately from UTC timestamps", () => {
    // 2026-12-18T21:00:00Z -> 2026-12-19 06:00 KST
    assert.equal(getKstHour(new Date("2026-12-18T21:00:00Z")), 6);
    // 2026-12-18T14:30:00Z -> 2026-12-18 23:30 KST
    assert.equal(getKstHour(new Date("2026-12-18T14:30:00Z")), 23);
  });

  it("always generates immediately whenever today's briefing is missing (including 00:00-05:59 KST)", () => {
    assert.equal(
      decidePregenAction({ briefingExists: false, kstHour: 0, targetKstHour: 6 }),
      "generate"
    );
    assert.equal(
      decidePregenAction({ briefingExists: false, kstHour: 1, targetKstHour: 6 }),
      "generate"
    );
    assert.equal(
      decidePregenAction({ briefingExists: false, kstHour: 7, targetKstHour: 6 }),
      "generate"
    );
  });

  it("triggers quiet morning_refresh at 06:00 KST if created before 06:00 KST and unopened", () => {
    // Created at 00:05 KST (= previous day 15:05 UTC)
    assert.equal(
      decidePregenAction({
        briefingExists: true,
        briefingCreatedAtIso: "2026-12-19T15:05:00Z",
        briefingOpenCount: 0,
        briefingStatus: "delivered",
        kstHour: 6,
        targetKstHour: 6,
      }),
      "morning_refresh"
    );

    // Already opened by owner -> never overwrite
    assert.equal(
      decidePregenAction({
        briefingExists: true,
        briefingCreatedAtIso: "2026-12-19T15:05:00Z",
        briefingOpenCount: 1,
        briefingStatus: "opened",
        kstHour: 6,
        targetKstHour: 6,
      }),
      "none"
    );

    // Already created at 06:02 KST (= previous day 21:02 UTC) -> no duplicate refresh
    assert.equal(
      decidePregenAction({
        briefingExists: true,
        briefingCreatedAtIso: "2026-12-19T21:02:00Z",
        briefingOpenCount: 0,
        briefingStatus: "delivered",
        kstHour: 7,
        targetKstHour: 6,
      }),
      "none"
    );
  });
});
