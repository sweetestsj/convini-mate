import assert from "node:assert/strict";
import { describe, it } from "node:test";

process.env.CONVINI_DB_PATH = ":memory:";

const {
  ensureDailyBriefing,
  evaluateBriefing,
  markBriefingOpened,
  resetDailyBriefing,
  updateBriefingPlanItem,
} = await import("../src/lib/briefing-engine");
const { insertCopilotMessage, listCopilotMessages, listStateEvents } = await import("../src/lib/db");

describe("briefing-engine", () => {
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

  it("resets today's briefing cleanly, clearing edits, chat, read count, and evaluation", async () => {
    const testDate = "2099-01-16";
    const initial = await ensureDailyBriefing(testDate, false);
    const firstItem = initial.current_plan[0];
    assert.ok(firstItem);

    // Mutate briefing across its full lifecycle
    markBriefingOpened(testDate);
    updateBriefingPlanItem({
      briefingDate: testDate,
      itemId: firstItem.id,
      newQty: firstItem.suggestedQty + 7,
    });
    insertCopilotMessage({
      briefingDate: testDate,
      role: "owner",
      content: "김밥 7개 더 늘려줘",
      inputMode: "text",
    });
    evaluateBriefing({
      briefingDate: testDate,
      rating: 4,
      memo: "오늘 잘 팔렸어",
    });

    // Reset and verify clean slate
    const reset = await resetDailyBriefing(testDate);
    assert.equal(reset.briefing_date, testDate);
    assert.equal(reset.status, "delivered");
    assert.equal(reset.open_count, 0);
    assert.equal(reset.first_opened_at, null);
    assert.equal(reset.rating, null);
    assert.equal(reset.evaluation_memo, null);
    assert.equal(reset.final_plan, null);
    assert.equal(reset.plan_diff.changedCount, 0);
    assert.equal(listCopilotMessages(testDate).length, 0);

    const events = listStateEvents(testDate);
    assert.equal(events.filter((e) => e.event_type === "generated").length, 1);
    assert.equal(events.filter((e) => e.event_type === "evaluated").length, 0);
  });
});
