import assert from "node:assert/strict";
import { describe, it } from "node:test";

process.env.CONVINI_DB_PATH = ":memory:";

const {
  buildCanonicalEpisodes,
  exportEpisodesJsonl,
  runOfflineAgentSwarm,
} = await import("../src/lib/swarm-pipeline");

describe("swarm-pipeline", () => {
  it("builds schema v1.0.0 canonical episodes and valid JSONL export", () => {
    const episodes = buildCanonicalEpisodes(20);
    assert.ok(episodes.length > 0, "Expected seeded demo episodes in SQLite");

    for (const ep of episodes) {
      assert.equal(ep.schema_version, "1.0.0");
      assert.equal(ep.store_id, "wirye-central-plaza");
      assert.equal(ep.episode_id, `wirye-central-plaza:${ep.briefing_date}`);
      assert.ok(Array.isArray(ep.draft_plan));
      assert.ok(Array.isArray(ep.conversation_trace));
      assert.ok(Array.isArray(ep.state_events));
      assert.ok(typeof ep.plan_diff.overrideRate === "number");
      assert.ok(typeof ep.lifecycle.open_count === "number");
    }

    const jsonl = exportEpisodesJsonl(5);
    const lines = jsonl.split("\n").filter(Boolean);
    assert.ok(lines.length > 0);
    for (const line of lines) {
      const parsed = JSON.parse(line) as { schema_version: string; store_id: string };
      assert.equal(parsed.schema_version, "1.0.0");
      assert.equal(parsed.store_id, "wirye-central-plaza");
    }
  });

  it("runs the 4-agent offline swarm evaluator and produces a complete report", () => {
    const report = runOfflineAgentSwarm(false);

    assert.ok(typeof report.id === "number" && report.id > 0);
    assert.ok(report.episode_count > 0);
    assert.ok(report.read_rate >= 0 && report.read_rate <= 1);
    assert.ok(report.override_rate >= 0 && report.override_rate <= 1);
    assert.ok(report.prompt_patch_suggestions.length > 0);

    const agentNames = new Set(report.findings.map((f) => f.agentName));
    assert.ok(agentNames.has("WeatherSensitivityCritic"));
    assert.ok(agentNames.has("WasteStockoutAuditor"));
    assert.ok(agentNames.has("OwnerAlignmentAnalyst"));
    assert.ok(agentNames.has("MemoryPolicySynthesizer"));
    assert.equal(agentNames.size, 4);
  });
});
