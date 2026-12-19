import assert from "node:assert/strict";
import { describe, it } from "node:test";

// Set in-memory SQLite and disable external LLM calls BEFORE dynamic imports
process.env.CONVINI_DB_PATH = ":memory:";
delete process.env.GEMINI_API_KEY;
delete process.env.OPENAI_API_KEY;
delete process.env.OWNER_PASSCODE;

const { ensureDailyBriefing, markBriefingOpened, resetDailyBriefing } = await import(
  "../src/lib/briefing-engine"
);
const { processCopilotMessage } = await import("../src/lib/copilot-engine");
const {
  deleteStoreProfile,
  getBriefingByDate,
  getStoreById,
  listBriefings,
  listCopilotMessages,
  listStores,
  upsertStoreProfile,
} = await import("../src/lib/db");
const {
  createOwnerSessionToken,
  createStoreSessionToken,
  verifyStorePasscode,
  verifyStoreSessionToken,
} = await import("../src/lib/owner-auth");
const { DEFAULT_STORE_ID } = await import("../src/lib/types");

describe("Option B Multi-Tenancy", () => {
  it("seeds wirye-gwell as default free_forever store and prevents deleting it", () => {
    const defaultStore = getStoreById(DEFAULT_STORE_ID);
    assert.ok(defaultStore);
    assert.equal(defaultStore.id, "wirye-gwell");
    assert.equal(defaultStore.plan_tier, "free_forever");
    assert.equal(defaultStore.passcode, "1247");
    assert.equal(defaultStore.active, 1);

    assert.equal(deleteStoreProfile(DEFAULT_STORE_ID), false);
    assert.ok(getStoreById(DEFAULT_STORE_ID));
  });

  it("creates, updates, lists, and deletes secondary stores", () => {
    const created = upsertStoreProfile({
      id: "gangnam-cu-1",
      store_name_ko: "CU 강남역점",
      store_name_en: "CU Gangnam Station",
      chain_ko: "CU",
      address_ko: "서울시 강남구 역삼동",
      lat: 37.4979,
      lon: 127.0276,
      cutoff_time_ko: "오전 9시 30분",
      passcode: "5588",
      plan_tier: "trial",
    });

    assert.equal(created.id, "gangnam-cu-1");
    assert.equal(created.store_name_ko, "CU 강남역점");
    assert.equal(created.passcode, "5588");
    assert.equal(created.plan_tier, "trial");

    const stores = listStores();
    assert.ok(stores.some((s) => s.id === "gangnam-cu-1"));

    assert.equal(deleteStoreProfile("gangnam-cu-1"), true);
    assert.equal(getStoreById("gangnam-cu-1"), null);
  });

  it("verifies per-store passcodes and isolates v2 session tokens while keeping v1 backwards-compatible", () => {
    upsertStoreProfile({
      id: "busan-gs-1",
      store_name_ko: "GS25 해운대점",
      passcode: "7799",
      plan_tier: "pro",
    });

    assert.equal(verifyStorePasscode(DEFAULT_STORE_ID, "1247"), true);
    assert.equal(verifyStorePasscode(DEFAULT_STORE_ID, "7799"), false);
    assert.equal(verifyStorePasscode("busan-gs-1", "7799"), true);
    assert.equal(verifyStorePasscode("busan-gs-1", "1247"), false);
    assert.equal(verifyStorePasscode("nonexistent-store", "1247"), false);

    // Legacy v1 token still unlocks wirye-gwell, but NOT other stores
    const v1Token = createOwnerSessionToken("1247");
    assert.equal(verifyStoreSessionToken(v1Token, DEFAULT_STORE_ID).valid, true);
    assert.equal(verifyStoreSessionToken(v1Token, "busan-gs-1").valid, false);

    // v2 store-scoped token unlocks only its own store
    const busanToken = createStoreSessionToken("busan-gs-1");
    assert.equal(verifyStoreSessionToken(busanToken, "busan-gs-1").valid, true);
    assert.equal(verifyStoreSessionToken(busanToken, DEFAULT_STORE_ID).valid, false);
  });

  it("isolates daily briefings and copilot chats between stores on the same date", async () => {
    upsertStoreProfile({
      id: "seoul-711",
      store_name_ko: "세븐일레븐 여의도점",
      chain_ko: "세븐일레븐",
      address_ko: "서울시 영등포구 여의도동",
      passcode: "4455",
      plan_tier: "trial",
    });

    const dateStr = "2027-01-15";
    const wiryeBriefing = await ensureDailyBriefing(dateStr, false, DEFAULT_STORE_ID);
    const seoulBriefing = await ensureDailyBriefing(dateStr, false, "seoul-711");

    assert.equal(wiryeBriefing.store_id, DEFAULT_STORE_ID);
    assert.equal(seoulBriefing.store_id, "seoul-711");
    assert.notEqual(wiryeBriefing.id, seoulBriefing.id);

    const wiryeOpenBefore = getBriefingByDate(dateStr, DEFAULT_STORE_ID)?.open_count ?? 0;
    markBriefingOpened(dateStr, "seoul-711");
    assert.equal(getBriefingByDate(dateStr, DEFAULT_STORE_ID)?.open_count, wiryeOpenBefore);
    assert.equal(getBriefingByDate(dateStr, "seoul-711")?.open_count, 1);

    await processCopilotMessage({
      briefingDate: dateStr,
      storeId: "seoul-711",
      message: "오늘 김밥 3개 줄여줘",
    });

    assert.equal(listCopilotMessages(dateStr, DEFAULT_STORE_ID).length, 0);
    assert.equal(listCopilotMessages(dateStr, "seoul-711").length, 2);

    assert.ok(listBriefings(10, "seoul-711").every((b) => b.store_id === "seoul-711"));
    assert.ok(listBriefings(10, DEFAULT_STORE_ID).every((b) => b.store_id === DEFAULT_STORE_ID));

    // Resetting seoul-711 does not affect wirye-gwell
    await resetDailyBriefing(dateStr, "seoul-711");
    assert.equal(listCopilotMessages(dateStr, "seoul-711").length, 0);
    assert.ok(getBriefingByDate(dateStr, DEFAULT_STORE_ID));
  });
});
