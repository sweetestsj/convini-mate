import assert from "node:assert/strict";
import { describe, it } from "node:test";

process.env.CONVINI_DB_PATH = ":memory:";

const { ensureDailyBriefing } = await import("../src/lib/briefing-engine");
const { listStateEvents } = await import("../src/lib/db");

describe("briefing-engine concurrency", () => {
  it("handles concurrent ensureDailyBriefing calls without UNIQUE constraint errors", async () => {
    const testDate = "2099-01-15";

    // Simulate React Strict Mode double-mount firing simultaneous requests
    const [b1, b2, b3] = await Promise.all([
      ensureDailyBriefing(testDate, false),
      ensureDailyBriefing(testDate, false),
      ensureDailyBriefing(testDate, false),
    ]);

    assert.equal(b1.briefing_date, testDate);
    assert.equal(b2.briefing_date, testDate);
    assert.equal(b3.briefing_date, testDate);
    assert.equal(b1.id, b2.id);

    const events = listStateEvents(testDate);
    const generatedEvents = events.filter((e) => e.event_type === "generated");
    assert.equal(generatedEvents.length, 1, "Should only log a single generated event");
  });
});
