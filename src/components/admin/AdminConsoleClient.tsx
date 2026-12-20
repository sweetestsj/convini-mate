"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiUrl } from "@/lib/base-path";
import {
  Activity,
  Brain,
  CalendarDays,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  Lock,
  LogOut,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Store,
  Trash2,
} from "lucide-react";
import {
  DEFAULT_STORE_ID,
  type ContextMemory,
  type CopilotMessage,
  type DailyBriefing,
  type DeliveryReceipt,
  type LocalEventCategoryKo,
  type LocalEventItem,
  type MemoryCategory,
  type OwnerFeedbackItem,
  type StateEvent,
  type StorePlanTier,
  type StoreProfile,
  type SwarmRunReport,
} from "@/lib/types";

type AdminTab = "audit" | "memories" | "events" | "stores" | "feedback" | "swarm";

interface EpisodeDetail {
  briefing: DailyBriefing;
  messages: CopilotMessage[];
  events: StateEvent[];
}

const PRODUCT_CATEGORIES = [
  "",
  "김밥·삼각김밥",
  "도시락·샌드위치",
  "따뜻한 음료·호빵",
  "시원한 음료·생수",
  "우산·우비",
  "마스크·휴지",
  "간식·과자",
];

function ratingPillStyle(rating: number | null): React.CSSProperties {
  if (!rating) return { background: "#f1f5f9", color: "#64748b" };
  const map: Record<number, { bg: string; fg: string }> = {
    5: { bg: "#16794b", fg: "#ffffff" },
    4: { bg: "#4e9f3d", fg: "#ffffff" },
    3: { bg: "#d49a1a", fg: "#ffffff" },
    2: { bg: "#d96b27", fg: "#ffffff" },
    1: { bg: "#c0392b", fg: "#ffffff" },
  };
  const c = map[rating] ?? { bg: "#64748b", fg: "#ffffff" };
  return { background: c.bg, color: c.fg };
}

function formatShortTs(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AdminConsoleClient() {
  const [activeTab, setActiveTab] = useState<AdminTab>("audit");
  const [briefings, setBriefings] = useState<DailyBriefing[]>([]);
  const [memories, setMemories] = useState<ContextMemory[]>([]);
  const [localEvents, setLocalEvents] = useState<LocalEventItem[]>([]);
  const [swarmRuns, setSwarmRuns] = useState<SwarmRunReport[]>([]);
  const [jsonlPreview, setJsonlPreview] = useState<string>("");
  const [episodeCount, setEpisodeCount] = useState<number>(0);

  const [selectedDetail, setSelectedDetail] = useState<EpisodeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [refreshingEvents, setRefreshingEvents] = useState(false);
  const [lastDeliveryReceipt, setLastDeliveryReceipt] = useState<DeliveryReceipt | null>(null);
  const [runningSwarm, setRunningSwarm] = useState(false);
  const [autoApplySwarm, setAutoApplySwarm] = useState(true);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [runtimeStatus, setRuntimeStatus] = useState<{
    llm: { configured: boolean; provider: string; model: string | null };
    delivery: { provider: string; channel: string };
    neis?: {
      configured: boolean;
      trackedSchoolsCount: number;
      tier1Schools: string[];
      tier2Schools: string[];
    };
  } | null>(null);

  const [authChecked, setAuthChecked] = useState(false);
  const [authEnabled, setAuthEnabled] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [passphraseInput, setPassphraseInput] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // Add Memory form state
  const [newCategory, setNewCategory] = useState<MemoryCategory>("store_fact");
  const [newProductCat, setNewProductCat] = useState("");
  const [newRuleKo, setNewRuleKo] = useState("");
  const [newRuleEn, setNewRuleEn] = useState("");
  const [newHint, setNewHint] = useState("+15%");
  const [savingMem, setSavingMem] = useState(false);

  // Add Local Event form state
  const [evDate, setEvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [evCategory, setEvCategory] = useState<LocalEventCategoryKo>("동네행사");
  const [evPlaceKo, setEvPlaceKo] = useState("");
  const [evTitleKo, setEvTitleKo] = useState("");
  const [evSummaryKo, setEvSummaryKo] = useState("");
  const [evPriority, setEvPriority] = useState<1 | 2 | 3>(1);
  const [savingEvent, setSavingEvent] = useState(false);

  // Multi-tenant stores state
  const [stores, setStores] = useState<StoreProfile[]>([]);
  const [newStoreId, setNewStoreId] = useState("");
  const [newStoreNameKo, setNewStoreNameKo] = useState("");
  const [newStoreChainKo, setNewStoreChainKo] = useState("GS25");
  const [newStoreLocationKo, setNewStoreLocationKo] = useState("");
  const [newStorePasscode, setNewStorePasscode] = useState("");
  const [newStoreTier, setNewStoreTier] = useState<StorePlanTier>("trial");
  const [savingStore, setSavingStore] = useState(false);

  // Owner feedback inbox state
  const [feedbackItems, setFeedbackItems] = useState<OwnerFeedbackItem[]>([]);
  const [githubBridgeConfigured, setGithubBridgeConfigured] = useState(false);
  const [promotingFeedbackId, setPromotingFeedbackId] = useState<number | null>(null);

  async function refreshAll() {
    try {
      const [bRes, mRes, eRes, sRes, jRes, stRes, storesRes, fbRes] = await Promise.all([
        fetch(apiUrl("/api/briefings"), { cache: "no-store" }),
        fetch(apiUrl("/api/admin/memories"), { cache: "no-store" }),
        fetch(apiUrl("/api/admin/events"), { cache: "no-store" }),
        fetch(apiUrl("/api/admin/swarm-run"), { cache: "no-store" }),
        fetch(apiUrl("/api/admin/export-jsonl?preview=1"), { cache: "no-store" }),
        fetch(apiUrl("/api/admin/status"), { cache: "no-store" }),
        fetch(apiUrl("/api/admin/stores"), { cache: "no-store" }),
        fetch(apiUrl("/api/admin/feedback"), { cache: "no-store" }),
      ]);

      if ([mRes, eRes, sRes, jRes, stRes, storesRes, fbRes].some((r) => r.status === 401)) {
        setAuthEnabled(true);
        setAuthenticated(false);
        return;
      }

      if (bRes.ok) {
        const bData = (await bRes.json()) as { briefings: DailyBriefing[] };
        setBriefings(bData.briefings);
      }
      if (mRes.ok) {
        const mData = (await mRes.json()) as { memories: ContextMemory[] };
        setMemories(mData.memories);
      }
      if (eRes.ok) {
        const eData = (await eRes.json()) as { events: LocalEventItem[] };
        setLocalEvents(eData.events);
      }
      if (sRes.ok) {
        const sData = (await sRes.json()) as { runs: SwarmRunReport[] };
        setSwarmRuns(sData.runs);
      }
      if (jRes.ok) {
        const jData = (await jRes.json()) as { count: number; sampleJsonl: string };
        setEpisodeCount(jData.count);
        setJsonlPreview(jData.sampleJsonl);
      }
      if (stRes.ok) {
        setRuntimeStatus(await stRes.json());
      }
      if (storesRes.ok) {
        const storesData = (await storesRes.json()) as { stores: StoreProfile[] };
        setStores(storesData.stores);
      }
      if (fbRes.ok) {
        const fbData = (await fbRes.json()) as {
          feedback: OwnerFeedbackItem[];
          githubConfigured: boolean;
        };
        setFeedbackItems(fbData.feedback);
        setGithubBridgeConfigured(fbData.githubConfigured);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const res = await fetch(apiUrl("/api/admin/auth"), { cache: "no-store" });
        if (!active) return;
        if (res.ok) {
          const data = (await res.json()) as { authEnabled: boolean; authenticated: boolean };
          setAuthEnabled(data.authEnabled);
          setAuthenticated(data.authenticated);
          setAuthChecked(true);
          if (data.authenticated) {
            await refreshAll();
          } else {
            setLoading(false);
          }
          return;
        }
      } catch {
        // Fallback to loading console if auth check fails unexpectedly
      }
      if (!active) return;
      setAuthChecked(true);
      setAuthenticated(true);
      await refreshAll();
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  async function handleOperatorSignIn(e: React.FormEvent) {
    e.preventDefault();
    if (!passphraseInput.trim()) return;
    setSigningIn(true);
    setAuthError(null);
    try {
      const res = await fetch(apiUrl("/api/admin/auth"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passphrase: passphraseInput }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setAuthError(data.error ?? "Invalid operator passphrase");
        return;
      }
      setPassphraseInput("");
      setAuthenticated(true);
      setLoading(true);
      await refreshAll();
    } finally {
      setSigningIn(false);
    }
  }

  async function handleOperatorSignOut() {
    await fetch(apiUrl("/api/admin/auth"), { method: "DELETE" });
    setAuthenticated(false);
    setSelectedDetail(null);
    setPassphraseInput("");
    setAuthError(null);
  }

  function flashNotice(msg: string) {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice((c) => (c === msg ? null : c)), 4500);
  }

  async function handleInspectDate(dateStr: string) {
    const res = await fetch(apiUrl(`/api/briefings/${dateStr}`), { cache: "no-store" });
    if (res.ok) {
      const detail = (await res.json()) as EpisodeDetail;
      setSelectedDetail(detail);
    }
  }

  async function handleRegenerateToday() {
    setRegenerating(true);
    try {
      const res = await fetch(apiUrl("/api/briefings/today"), { method: "POST" });
      if (res.ok) {
        await refreshAll();
        flashNotice("Regenerated today's briefing with live Wirye weather, local news, and active Context DB memories.");
      }
    } finally {
      setRegenerating(false);
    }
  }

  async function handleCreateMemory(e: React.FormEvent) {
    e.preventDefault();
    if (!newRuleKo.trim() || !newRuleEn.trim()) return;
    setSavingMem(true);
    try {
      const res = await fetch(apiUrl("/api/admin/memories"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: newCategory,
          product_category: newProductCat || null,
          rule_ko: newRuleKo.trim(),
          rule_en: newRuleEn.trim(),
          adjustment_hint: newHint || null,
          confidence: 0.85,
        }),
      });
      if (res.ok) {
        setNewRuleKo("");
        setNewRuleEn("");
        await refreshAll();
        flashNotice("Added new store memory to Context Database.");
      }
    } finally {
      setSavingMem(false);
    }
  }

  async function handleToggleMemory(mem: ContextMemory) {
    const res = await fetch(apiUrl("/api/admin/memories"), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: mem.id, active: mem.active === 1 ? 0 : 1 }),
    });
    if (res.ok) {
      await refreshAll();
    }
  }

  async function handleDeleteMemory(id: number) {
    const res = await fetch(apiUrl(`/api/admin/memories?id=${id}`), { method: "DELETE" });
    if (res.ok) {
      await refreshAll();
      flashNotice(`Deleted memory #${id}.`);
    }
  }

  async function handleRunSwarm() {
    setRunningSwarm(true);
    try {
      const res = await fetch(apiUrl("/api/admin/swarm-run"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ autoApplyProposals: autoApplySwarm }),
      });
      if (res.ok) {
        await refreshAll();
        flashNotice(
          autoApplySwarm
            ? "Offline Agent Swarm completed and applied synthesized memories to Context DB."
            : "Offline Agent Swarm evaluation completed."
        );
      }
    } finally {
      setRunningSwarm(false);
    }
  }

  async function handlePushMorningBriefing() {
    setPushing(true);
    try {
      const res = await fetch(apiUrl("/api/cron/morning-briefing"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceRegenerate: false, actor: "admin" }),
      });
      if (res.ok) {
        const data = (await res.json()) as { receipt: DeliveryReceipt };
        setLastDeliveryReceipt(data.receipt);
        await refreshAll();
        flashNotice(
          `Morning briefing push ${data.receipt.status} via ${data.receipt.provider} (${data.receipt.channel}).`
        );
      }
    } finally {
      setPushing(false);
    }
  }

  async function handleResetTodayBriefing() {
    const confirmed = window.confirm(
      "Reset today's briefing? This clears today's chat history, edits, read count, and evaluation, and generates a fresh briefing."
    );
    if (!confirmed) return;

    setResetting(true);
    try {
      const res = await fetch(apiUrl("/api/admin/reset-today"), { method: "POST" });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { resetDate: string };
        if (selectedDetail?.briefing.briefing_date === data.resetDate) {
          setSelectedDetail(null);
        }
        setLastDeliveryReceipt(null);
        await refreshAll();
        flashNotice(
          `Reset today's briefing (${data.resetDate}) cleanly — cleared edits, chat, read count, and rating, and generated a fresh briefing.`
        );
      }
    } finally {
      setResetting(false);
    }
  }

  async function handleRefreshLocalEvents() {
    setRefreshingEvents(true);
    try {
      const res = await fetch(apiUrl("/api/admin/events"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "refresh" }),
      });
      if (res.ok) {
        const data = (await res.json()) as { refreshedCount: number; events: LocalEventItem[] };
        setLocalEvents(data.events);
        flashNotice(
          `Refreshed hyper-local events (NEIS + library rules + Search Grounding): ${data.refreshedCount} upcoming events ready.`
        );
      }
    } finally {
      setRefreshingEvents(false);
    }
  }

  async function handleAddLocalEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!evPlaceKo.trim() || !evTitleKo.trim() || !evSummaryKo.trim() || savingEvent) return;
    setSavingEvent(true);
    try {
      const res = await fetch(apiUrl("/api/admin/events"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          event_date: evDate,
          category_ko: evCategory,
          place_ko: evPlaceKo.trim(),
          title_ko: evTitleKo.trim(),
          summary_ko: evSummaryKo.trim(),
          priority: evPriority,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { events: LocalEventItem[] };
        setLocalEvents(data.events);
        setEvPlaceKo("");
        setEvTitleKo("");
        setEvSummaryKo("");
        flashNotice("Saved local event. It will automatically feed into upcoming morning briefings.");
      }
    } finally {
      setSavingEvent(false);
    }
  }

  async function handleDeleteLocalEvent(id: number) {
    const res = await fetch(apiUrl(`/api/admin/events?id=${id}`), { method: "DELETE" });
    if (res.ok) {
      const data = (await res.json()) as { events: LocalEventItem[] };
      setLocalEvents(data.events);
      flashNotice(`Deleted local event #${id}.`);
    }
  }

  // Compute KPIs
  const totalEpisodes = briefings.length;
  const readEpisodes = briefings.filter((b) => b.open_count > 0).length;
  const readRatePct = totalEpisodes ? Math.round((readEpisodes / totalEpisodes) * 100) : 0;
  const rated = briefings.filter((b) => b.rating !== null);
  const avgRating = rated.length
    ? (rated.reduce((s, b) => s + (b.rating ?? 0), 0) / rated.length).toFixed(2)
    : "—";
  const avgOverridePct = totalEpisodes
    ? Math.round(
        (briefings.reduce((s, b) => s + b.plan_diff.overrideRate, 0) / totalEpisodes) * 100
      )
    : 0;
  const activeMemCount = memories.filter((m) => m.active === 1).length;
  const latestSwarm = swarmRuns[0] ?? null;

  if (!authChecked) {
    return (
      <div className="admin-shell" style={{ display: "grid", placeItems: "center", minHeight: "100vh" }}>
        <p style={{ color: "#64748b", fontSize: 14 }}>Checking operator session...</p>
      </div>
    );
  }

  if (authEnabled && !authenticated) {
    return (
      <div
        className="admin-shell"
        style={{
          display: "grid",
          placeItems: "center",
          minHeight: "100vh",
          padding: 24,
        }}
      >
        <div
          className="admin-card"
          style={{
            width: "100%",
            maxWidth: 420,
            padding: 28,
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: "#0f766e",
                color: "#ffffff",
                display: "grid",
                placeItems: "center",
              }}
            >
              <Lock size={18} />
            </div>
            <div>
              <h1 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>
                convini-mate · Operator Sign-In
              </h1>
              <p style={{ fontSize: 13, color: "#64748b", margin: "2px 0 0" }}>
                GS25 위례지웰점 (wirye-gwell) · Protected Admin Console
              </p>
            </div>
          </div>

          <p style={{ fontSize: 13, color: "#475569", margin: 0, lineHeight: 1.5 }}>
            Enter the operator passphrase configured in <code>ADMIN_PASSPHRASE</code> to access
            audit logs, Context Database controls, and the offline Agent Swarm console.
          </p>

          <form
            onSubmit={(e) => void handleOperatorSignIn(e)}
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
          >
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 600 }}>
              <span>Operator Passphrase</span>
              <input
                type="password"
                id="admin-passphrase-input"
                value={passphraseInput}
                onChange={(e) => setPassphraseInput(e.target.value)}
                placeholder="Enter operator passphrase"
                autoComplete="current-password"
                autoFocus
                style={{
                  padding: "10px 12px",
                  borderRadius: 8,
                  border: "1px solid #cbd5e1",
                  fontSize: 14,
                }}
              />
            </label>

            {authError && (
              <div
                role="alert"
                style={{
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  color: "#b91c1c",
                  padding: "8px 12px",
                  borderRadius: 8,
                  fontSize: 13,
                }}
              >
                {authError}
              </div>
            )}

            <button
              type="submit"
              id="admin-signin-submit"
              className="admin-btn primary"
              disabled={signingIn || !passphraseInput.trim()}
              style={{ justifyContent: "center", padding: "10px 14px" }}
            >
              <Lock size={15} />
              <span>{signingIn ? "Signing in..." : "Sign In to Operator Console"}</span>
            </button>
          </form>

          <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: 12, fontSize: 12, color: "#64748b" }}>
            The pure-Korean Owner App (<Link href="/">/</Link>) remains open and unaffected for store
            morning ordering.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-shell">
      <header className="admin-topbar">
        <div className="admin-brand">
          <h1>convini-mate · Operator Console</h1>
          <span className="admin-store-tag">GS25 위례지웰점 (wirye-gwell)</span>
          {runtimeStatus && (
            <span className="admin-store-tag">
              LLM:{" "}
              {runtimeStatus.llm.configured
                ? `${runtimeStatus.llm.provider} (${runtimeStatus.llm.model})`
                : "deterministic (zero-key)"}
            </span>
          )}
          {runtimeStatus?.neis && (
            <span className="admin-store-tag">
              NEIS:{" "}
              {runtimeStatus.neis.configured
                ? `connected (${runtimeStatus.neis.trackedSchoolsCount} schools)`
                : "not configured"}
            </span>
          )}
        </div>
        <div className="admin-actions">
          <button
            type="button"
            id="admin-push-morning"
            className="admin-btn primary"
            onClick={() => void handlePushMorningBriefing()}
            disabled={pushing}
          >
            <Send size={15} />
            <span>{pushing ? "Pushing..." : "Push Morning Briefing"}</span>
          </button>
          <button
            type="button"
            id="admin-regen-today"
            className="admin-btn"
            onClick={() => void handleRegenerateToday()}
            disabled={regenerating}
          >
            <RefreshCw size={15} />
            <span>{regenerating ? "Regenerating..." : "Regenerate Today"}</span>
          </button>
          <button
            type="button"
            id="admin-reset-today"
            className="admin-btn danger"
            onClick={() => void handleResetTodayBriefing()}
            disabled={resetting}
          >
            <RotateCcw size={15} />
            <span>{resetting ? "Resetting..." : "Reset Today's Briefing"}</span>
          </button>
          <a
            href={apiUrl("/api/admin/export-jsonl")}
            className="admin-btn"
            download="convini-mate-episodes.jsonl"
          >
            <Download size={15} />
            <span>Export JSONL</span>
          </a>
          <a href="/" target="_blank" rel="noopener noreferrer" className="admin-btn">
            <ExternalLink size={15} />
            <span>Owner App (Korean)</span>
          </a>
          {authEnabled && (
            <button
              type="button"
              id="admin-signout"
              className="admin-btn"
              onClick={() => void handleOperatorSignOut()}
            >
              <LogOut size={15} />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </header>

      <main className="admin-main">
        {statusNotice && (
          <div
            style={{
              background: "#e6f6f4",
              border: "1px solid #99d8cf",
              color: "#0f5952",
              padding: "10px 14px",
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <CheckCircle2 size={16} />
            <span>{statusNotice}</span>
          </div>
        )}

        {/* KPI Strip */}
        <section className="admin-kpi-grid" aria-label="Operational metrics">
          <div className="admin-kpi-card">
            <div className="admin-kpi-label">Total Episodes</div>
            <div className="admin-kpi-value">{totalEpisodes}</div>
            <div className="admin-kpi-sub">Daily briefings logged</div>
          </div>
          <div className="admin-kpi-card">
            <div className="admin-kpi-label">Owner Read Rate</div>
            <div className="admin-kpi-value">{readRatePct}%</div>
            <div className="admin-kpi-sub">
              {readEpisodes} of {totalEpisodes} opened
            </div>
          </div>
          <div className="admin-kpi-card">
            <div className="admin-kpi-label">Avg 5-Point Rating</div>
            <div className="admin-kpi-value">{avgRating}</div>
            <div className="admin-kpi-sub">{rated.length} evaluated day(s)</div>
          </div>
          <div className="admin-kpi-card">
            <div className="admin-kpi-label">Draft-vs-Final Override</div>
            <div className="admin-kpi-value">{avgOverridePct}%</div>
            <div className="admin-kpi-sub">Mean items adjusted per day</div>
          </div>
          <div className="admin-kpi-card">
            <div className="admin-kpi-label">Active Store Memories</div>
            <div className="admin-kpi-value">{activeMemCount}</div>
            <div className="admin-kpi-sub">{memories.length} total in Context DB</div>
          </div>
        </section>

        {/* Navigation Tabs */}
        <div className="admin-tabs" role="tablist">
          <button
            type="button"
            id="admin-tab-audit"
            role="tab"
            aria-selected={activeTab === "audit"}
            className={`admin-tab ${activeTab === "audit" ? "active" : ""}`}
            onClick={() => setActiveTab("audit")}
          >
            <Activity size={16} />
            <span>History Audit &amp; Traces</span>
          </button>
          <button
            type="button"
            id="admin-tab-memories"
            role="tab"
            aria-selected={activeTab === "memories"}
            className={`admin-tab ${activeTab === "memories" ? "active" : ""}`}
            onClick={() => setActiveTab("memories")}
          >
            <Brain size={16} />
            <span>Context Database ({activeMemCount})</span>
          </button>
          <button
            type="button"
            id="admin-tab-events"
            role="tab"
            aria-selected={activeTab === "events"}
            className={`admin-tab ${activeTab === "events" ? "active" : ""}`}
            onClick={() => setActiveTab("events")}
          >
            <CalendarDays size={16} />
            <span>Local Events ({localEvents.length})</span>
          </button>
          <button
            type="button"
            id="admin-tab-stores"
            role="tab"
            aria-selected={activeTab === "stores"}
            className={`admin-tab ${activeTab === "stores" ? "active" : ""}`}
            onClick={() => setActiveTab("stores")}
          >
            <Store size={16} />
            <span>Stores ({stores.length})</span>
          </button>
          <button
            type="button"
            id="admin-tab-feedback"
            role="tab"
            aria-selected={activeTab === "feedback"}
            className={`admin-tab ${activeTab === "feedback" ? "active" : ""}`}
            onClick={() => setActiveTab("feedback")}
          >
            <MessageSquare size={16} />
            <span>Feedback ({feedbackItems.length})</span>
          </button>
          <button
            type="button"
            id="admin-tab-swarm"
            role="tab"
            aria-selected={activeTab === "swarm"}
            className={`admin-tab ${activeTab === "swarm" ? "active" : ""}`}
            onClick={() => setActiveTab("swarm")}
          >
            <Cpu size={16} />
            <span>Agent Swarm &amp; JSONL Export</span>
          </button>
        </div>

        {/* TAB 1: HISTORY AUDIT & EPISODE INSPECTOR */}
        {activeTab === "audit" && (
          <>
            {lastDeliveryReceipt && (
              <section className="admin-panel" aria-label="Latest Morning Push Receipt">
                <div className="admin-panel-header">
                  <h2 className="admin-panel-title">
                    Latest Morning Push Receipt ({lastDeliveryReceipt.channel} ·{" "}
                    {lastDeliveryReceipt.status})
                  </h2>
                  <button
                    type="button"
                    className="admin-btn"
                    onClick={() => setLastDeliveryReceipt(null)}
                  >
                    Dismiss
                  </button>
                </div>
                <div style={{ padding: 16 }}>
                  <pre className="admin-code-box" style={{ whiteSpace: "pre-wrap" }}>
                    {lastDeliveryReceipt.messagePreviewKo}
                  </pre>
                  {lastDeliveryReceipt.error && (
                    <p style={{ color: "#b91c1c", fontSize: 12, marginTop: 8 }}>
                      Error: {lastDeliveryReceipt.error}
                    </p>
                  )}
                </div>
              </section>
            )}

            <section className="admin-panel">
              <div className="admin-panel-header">
                <h2 className="admin-panel-title">Daily Briefing Audit Log</h2>
                <span className="admin-mono" style={{ color: "var(--admin-ink-muted)" }}>
                  Click Inspect to view Draft-vs-Final diffs, Korean chat traces &amp; append-only state events
                </span>
              </div>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Lifecycle</th>
                      <th>Delivery</th>
                      <th>Read Tracking</th>
                      <th>Rating</th>
                      <th>Owner Memo (Korean)</th>
                      <th>Plan Diff</th>
                      <th>Injected Memories</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan={9}>Loading episodes...</td>
                      </tr>
                    ) : (
                      briefings.map((b) => (
                        <tr key={b.briefing_date}>
                          <td className="admin-mono" style={{ fontWeight: 600 }}>
                            {b.briefing_date}
                          </td>
                          <td>
                            <span className={`admin-badge status-${b.status}`}>{b.status}</span>
                          </td>
                          <td>
                            {b.delivery_status ? (
                              <div>
                                <span
                                  className={`admin-badge ${
                                    b.delivery_status === "sent"
                                      ? "status-finalized"
                                      : b.delivery_status === "failed"
                                      ? "sev-high"
                                      : "status-delivered"
                                  }`}
                                >
                                  {b.delivery_status} · {b.delivery_channel ?? "default"}
                                </span>
                                <div style={{ fontSize: 11, color: "var(--admin-ink-muted)", marginTop: 2 }}>
                                  {formatShortTs(b.delivered_at)}
                                </div>
                              </div>
                            ) : (
                              <span style={{ color: "var(--admin-ink-muted)", fontSize: 12 }}>
                                Not pushed
                              </span>
                            )}
                          </td>
                          <td>
                            {b.open_count > 0 ? (
                              <div>
                                <span style={{ color: "#15803d", fontWeight: 600 }}>
                                  Read ({b.open_count}x)
                                </span>
                                <div style={{ fontSize: 11, color: "var(--admin-ink-muted)" }}>
                                  First: {formatShortTs(b.first_opened_at)}
                                </div>
                              </div>
                            ) : (
                              <span style={{ color: "#b45309", fontWeight: 600 }}>Unread</span>
                            )}
                          </td>
                          <td>
                            <span className="admin-badge" style={ratingPillStyle(b.rating)}>
                              {b.rating ? `${b.rating} / 5` : "Pending"}
                            </span>
                          </td>
                          <td style={{ maxWidth: 280 }}>
                            {b.evaluation_memo ? (
                              <span>{b.evaluation_memo}</span>
                            ) : (
                              <span style={{ color: "var(--admin-ink-muted)" }}>—</span>
                            )}
                          </td>
                          <td className="admin-mono">
                            {b.plan_diff.changedCount} / {b.plan_diff.totalItems} (
                            {Math.round(b.plan_diff.overrideRate * 100)}%)
                          </td>
                          <td className="admin-mono">{b.context_snapshot.length} rules</td>
                          <td>
                            <button
                              type="button"
                              className="admin-btn"
                              onClick={() => void handleInspectDate(b.briefing_date)}
                            >
                              <Eye size={14} />
                              <span>Inspect</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {selectedDetail && (
              <section className="admin-panel" aria-label="Episode Inspector">
                <div className="admin-panel-header">
                  <h2 className="admin-panel-title">
                    Episode Inspector · {selectedDetail.briefing.briefing_date} (
                    {selectedDetail.briefing.status})
                  </h2>
                  <button
                    type="button"
                    className="admin-btn"
                    onClick={() => setSelectedDetail(null)}
                  >
                    Close Inspector
                  </button>
                </div>

                <div className="admin-inspector-grid">
                  {/* Draft vs Final Diff */}
                  <div className="admin-subcard">
                    <h3>Draft vs Current/Final Plan Diff</h3>
                    {selectedDetail.briefing.plan_diff.entries.length === 0 ? (
                      <p style={{ fontSize: 13, color: "var(--admin-ink-muted)" }}>
                        No overrides — owner accepted the draft quantities as-is.
                      </p>
                    ) : (
                      <table className="admin-table">
                        <thead>
                          <tr>
                            <th>Category</th>
                            <th>Draft</th>
                            <th>Final/Curr</th>
                            <th>Delta</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedDetail.briefing.plan_diff.entries.map((d) => (
                            <tr key={d.itemId}>
                              <td>
                                <strong>{d.categoryEn}</strong>
                                <div style={{ fontSize: 12, color: "var(--admin-ink-muted)" }}>
                                  {d.categoryKo}
                                </div>
                              </td>
                              <td className="admin-mono">{d.draftQty}</td>
                              <td className="admin-mono">{d.currentQty}</td>
                              <td
                                className="admin-mono"
                                style={{
                                  fontWeight: 700,
                                  color: d.deltaQty > 0 ? "#15803d" : "#b91c1c",
                                }}
                              >
                                {d.deltaQty > 0 ? `+${d.deltaQty}` : d.deltaQty}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>

                  {/* Injected Context Snapshot */}
                  <div className="admin-subcard">
                    <h3>Injected Context DB Snapshot ({selectedDetail.briefing.context_snapshot.length})</h3>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {selectedDetail.briefing.context_snapshot.map((m) => (
                        <div
                          key={m.id}
                          style={{
                            padding: "8px 10px",
                            background: "var(--admin-surface-subtle)",
                            borderRadius: 8,
                            fontSize: 12,
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <span className="admin-mono">
                              #{m.id} · {m.category}
                            </span>
                            <span className="admin-mono">conf {m.confidence}</span>
                          </div>
                          <div style={{ marginTop: 4, fontWeight: 600 }}>{m.rule_en}</div>
                          <div style={{ color: "var(--admin-ink-muted)" }}>{m.rule_ko}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Copilot Conversation Trace */}
                  <div className="admin-subcard">
                    <h3>Copilot Interaction Trace ({selectedDetail.messages.length} turns)</h3>
                    {selectedDetail.messages.length === 0 ? (
                      <p style={{ fontSize: 13, color: "var(--admin-ink-muted)" }}>
                        No copilot messages on this date.
                      </p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        {selectedDetail.messages.map((msg) => (
                          <div
                            key={msg.id}
                            style={{
                              padding: "8px 10px",
                              borderRadius: 8,
                              background: msg.role === "owner" ? "#e6f6f4" : "#f8fafc",
                              border: "1px solid var(--admin-border)",
                              fontSize: 13,
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                fontSize: 11,
                                color: "var(--admin-ink-muted)",
                                marginBottom: 4,
                              }}
                            >
                              <strong>
                                {msg.role.toUpperCase()} ({msg.input_mode})
                              </strong>
                              <span>{formatShortTs(msg.created_at)}</span>
                            </div>
                            <div>{msg.content}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Append-Only State Events */}
                  <div className="admin-subcard">
                    <h3>Append-Only State Events ({selectedDetail.events.length})</h3>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {selectedDetail.events.map((ev) => (
                        <div
                          key={ev.id}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            gap: 10,
                            fontSize: 12,
                            padding: "6px 8px",
                            borderBottom: "1px solid #edf1f5",
                          }}
                        >
                          <div>
                            <span className="admin-badge status-opened" style={{ marginRight: 6 }}>
                              {ev.event_type}
                            </span>
                            <span className="admin-mono" style={{ color: "var(--admin-ink-muted)" }}>
                              by {ev.actor}
                            </span>
                            <div
                              className="admin-mono"
                              style={{ fontSize: 11, color: "var(--admin-ink-muted)", marginTop: 3 }}
                            >
                              {JSON.stringify(ev.payload)}
                            </div>
                          </div>
                          <span style={{ fontSize: 11, color: "var(--admin-ink-muted)", whiteSpace: "nowrap" }}>
                            {formatShortTs(ev.created_at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            )}
          </>
        )}

        {/* TAB 2: CONTEXT DATABASE / STORE MEMORY MANAGER */}
        {activeTab === "memories" && (
          <section className="admin-panel">
            <div className="admin-panel-header">
              <h2 className="admin-panel-title">
                Persistent Context Database (Closed-Loop Store Memory)
              </h2>
              <span className="admin-mono" style={{ color: "var(--admin-ink-muted)" }}>
                Active memories are automatically injected into every daily briefing &amp; copilot turn
              </span>
            </div>

            <form className="admin-form-grid" onSubmit={(e) => void handleCreateMemory(e)}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: "block", marginBottom: 4 }}>
                  Memory Category
                </label>
                <select
                  className="admin-select"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
                >
                  <option value="store_fact">store_fact</option>
                  <option value="weather_rule">weather_rule</option>
                  <option value="waste_pattern">waste_pattern</option>
                  <option value="local_event">local_event</option>
                  <option value="category_preference">category_preference</option>
                  <option value="owner_correction">owner_correction</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: "block", marginBottom: 4 }}>
                  Product Category (Optional)
                </label>
                <select
                  className="admin-select"
                  value={newProductCat}
                  onChange={(e) => setNewProductCat(e.target.value)}
                >
                  {PRODUCT_CATEGORIES.map((c) => (
                    <option key={c || "all"} value={c}>
                      {c || "Store-wide / General"}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: "block", marginBottom: 4 }}>
                  Adjustment Hint
                </label>
                <select
                  className="admin-select"
                  value={newHint}
                  onChange={(e) => setNewHint(e.target.value)}
                >
                  <option value="+25%">+25%</option>
                  <option value="+15%">+15%</option>
                  <option value="+10%">+10%</option>
                  <option value="-10%">-10%</option>
                  <option value="-15%">-15%</option>
                  <option value="boost_rain">boost_rain</option>
                  <option value="keep_pattern">keep_pattern</option>
                </select>
              </div>
              <div style={{ gridColumn: "1 / -1", display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 10 }}>
                <input
                  type="text"
                  className="admin-input"
                  placeholder="Korean rule (shown/used in owner briefing)"
                  value={newRuleKo}
                  onChange={(e) => setNewRuleKo(e.target.value)}
                  required
                />
                <input
                  type="text"
                  className="admin-input"
                  placeholder="English rule summary (for operator & Agent Swarm)"
                  value={newRuleEn}
                  onChange={(e) => setNewRuleEn(e.target.value)}
                  required
                />
                <button type="submit" className="admin-btn primary" disabled={savingMem}>
                  <Plus size={15} />
                  <span>{savingMem ? "Saving..." : "Add Memory"}</span>
                </button>
              </div>
            </form>

            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Status</th>
                    <th>Category &amp; Product</th>
                    <th>Rule (English / Korean)</th>
                    <th>Hint</th>
                    <th>Provenance</th>
                    <th>Conf / Evid</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {memories.map((m) => (
                    <tr key={m.id} style={{ opacity: m.active ? 1 : 0.55 }}>
                      <td className="admin-mono">#{m.id}</td>
                      <td>
                        <button
                          type="button"
                          className="admin-btn"
                          onClick={() => void handleToggleMemory(m)}
                        >
                          {m.active ? "Active" : "Paused"}
                        </button>
                      </td>
                      <td>
                        <span className="admin-badge status-opened">{m.category}</span>
                        {m.product_category && (
                          <div style={{ fontSize: 12, marginTop: 4 }}>{m.product_category}</div>
                        )}
                      </td>
                      <td style={{ maxWidth: 420 }}>
                        <div style={{ fontWeight: 600 }}>{m.rule_en}</div>
                        <div style={{ fontSize: 12, color: "var(--admin-ink-muted)", marginTop: 3 }}>
                          {m.rule_ko}
                        </div>
                      </td>
                      <td className="admin-mono">{m.adjustment_hint ?? "—"}</td>
                      <td>
                        <span className="admin-badge status-delivered">{m.source_type}</span>
                        {m.source_date && (
                          <div className="admin-mono" style={{ fontSize: 11, marginTop: 3 }}>
                            {m.source_date}
                          </div>
                        )}
                      </td>
                      <td className="admin-mono">
                        {Math.round(m.confidence * 100)}% ({m.evidence_count}x)
                      </td>
                      <td>
                        <button
                          type="button"
                          className="admin-btn danger"
                          aria-label={`Delete memory ${m.id}`}
                          onClick={() => void handleDeleteMemory(m.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 3: AGENT SWARM PIPELINE & JSONL EXPORT */}
        {activeTab === "swarm" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <section className="admin-panel">
              <div className="admin-panel-header">
                <div>
                  <h2 className="admin-panel-title">Offline Agent Swarm Evaluation Pipeline</h2>
                  <p style={{ fontSize: 12, color: "var(--admin-ink-muted)", marginTop: 2 }}>
                    Runs 4 specialized critics (WeatherSensitivityCritic, WasteStockoutAuditor,
                    OwnerAlignmentAnalyst, MemoryPolicySynthesizer) over canonical JSONL episodes.
                  </p>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={autoApplySwarm}
                      onChange={(e) => setAutoApplySwarm(e.target.checked)}
                    />
                    Auto-apply synthesized memories to Context DB
                  </label>
                  <button
                    type="button"
                    id="admin-run-swarm"
                    className="admin-btn primary"
                    onClick={() => void handleRunSwarm()}
                    disabled={runningSwarm}
                  >
                    <Cpu size={15} />
                    <span>{runningSwarm ? "Running Swarm..." : "Run Offline Agent Swarm"}</span>
                  </button>
                </div>
              </div>

              {latestSwarm ? (
                <div className="admin-inspector-grid">
                  <div className="admin-subcard">
                    <h3>
                      Latest Swarm Findings (Run #{latestSwarm.id} ·{" "}
                      {formatShortTs(latestSwarm.created_at)})
                    </h3>
                    {latestSwarm.findings.map((f, idx) => (
                      <div
                        key={`${f.agentName}-${idx}`}
                        style={{
                          padding: 10,
                          border: "1px solid var(--admin-border)",
                          borderRadius: 8,
                          fontSize: 13,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                          <strong>{f.agentName}</strong>
                          <span className={`admin-badge sev-${f.severity}`}>{f.severity}</span>
                        </div>
                        <div style={{ fontSize: 11, color: "var(--admin-ink-muted)" }}>{f.role}</div>
                        <p style={{ marginTop: 6 }}>{f.summary}</p>
                        <p style={{ marginTop: 4, fontSize: 12, color: "#0f766e", fontWeight: 600 }}>
                          Recommendation: {f.recommendedAction}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="admin-subcard">
                    <h3>Synthesized Memory Proposals &amp; Prompt Patches</h3>
                    {latestSwarm.memory_proposals.length === 0 ? (
                      <p style={{ fontSize: 13, color: "var(--admin-ink-muted)" }}>
                        No new memory proposals generated in this run.
                      </p>
                    ) : (
                      latestSwarm.memory_proposals.map((p, idx) => (
                        <div
                          key={idx}
                          style={{
                            padding: 10,
                            background: "var(--admin-accent-soft)",
                            borderRadius: 8,
                            fontSize: 12,
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between" }}>
                            <strong>
                              {p.category} · {p.product_category ?? "General"} ({p.adjustment_hint})
                            </strong>
                            <span className="admin-badge status-finalized">
                              {p.applied ? "Applied to DB" : "Proposed"}
                            </span>
                          </div>
                          <div style={{ marginTop: 4, fontWeight: 600 }}>{p.rule_en}</div>
                          <div style={{ color: "var(--admin-ink-muted)", marginTop: 2 }}>
                            {p.rule_ko}
                          </div>
                        </div>
                      ))
                    )}

                    <h3 style={{ marginTop: 10 }}>Prompt / Policy Patch Suggestions</h3>
                    <ul style={{ paddingLeft: 18, fontSize: 13, display: "flex", flexDirection: "column", gap: 6 }}>
                      {latestSwarm.prompt_patch_suggestions.map((patch, idx) => (
                        <li key={idx}>{patch}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : (
                <div style={{ padding: 20, fontSize: 13, color: "var(--admin-ink-muted)" }}>
                  No Agent Swarm runs recorded yet. Click <strong>Run Offline Agent Swarm</strong> to
                  evaluate all {episodeCount} canonical episodes.
                </div>
              )}
            </section>

            <section className="admin-panel">
              <div className="admin-panel-header">
                <div>
                  <h2 className="admin-panel-title">
                    Canonical JSONL Episode Export ({episodeCount} episodes ready)
                  </h2>
                  <p style={{ fontSize: 12, color: "var(--admin-ink-muted)", marginTop: 2 }}>
                    Schema v1.0.0 — includes lifecycle, weather/news, injected Context DB snapshot,
                    draft/final plan diffs, Korean chat traces, state events, and 5-point outcome.
                  </p>
                </div>
                <a
                  href={apiUrl("/api/admin/export-jsonl")}
                  className="admin-btn primary"
                  download="convini-mate-episodes.jsonl"
                >
                  <Download size={15} />
                  <span>Download .jsonl</span>
                </a>
              </div>
              <div style={{ padding: 16 }}>
                <pre className="admin-code-box">
                  {jsonlPreview || "No episodes available yet."}
                </pre>
              </div>
            </section>
          </div>
        )}

        {/* TAB: LOCAL EVENTS (NEIS + LIBRARY + STARFIELD + PARKS + OWNER/ADMIN) */}
        {activeTab === "events" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <section className="admin-panel">
              <div className="admin-panel-header">
                <div>
                  <h2 className="admin-panel-title">
                    Hyper-Local Events &amp; School Calendars ({localEvents.length})
                  </h2>
                  <p style={{ fontSize: 12, color: "var(--admin-ink-muted)", marginTop: 2 }}>
                    Tier 1 (doorstep/core): 위례중·위례고·위례초 (NEIS), 스타필드시티 위례, 하남시 위례도서관 (매주 목요일 휴관) · Tier 2: 위례숲초·덕수고·위례솔중, 인근 공원·하남시 행사 · Tier 3: 동네행사.
                  </p>
                </div>
                <button
                  type="button"
                  id="admin-refresh-events"
                  className="admin-btn primary"
                  onClick={() => void handleRefreshLocalEvents()}
                  disabled={refreshingEvents}
                >
                  <RefreshCw size={15} />
                  <span>{refreshingEvents ? "Refreshing..." : "Refresh NEIS & Local Events"}</span>
                </button>
              </div>

              <div style={{ overflowX: "auto" }}>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Priority</th>
                      <th>Category</th>
                      <th>Place &amp; Event (Korean)</th>
                      <th>Source</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {localEvents.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: "center", color: "var(--admin-ink-muted)", padding: 20 }}>
                          No local events cached yet. Click <strong>Refresh NEIS &amp; Local Events</strong> or add one below.
                        </td>
                      </tr>
                    ) : (
                      localEvents.map((ev) => (
                        <tr key={ev.id ?? `${ev.event_date}-${ev.place_ko}-${ev.title_ko}`}>
                          <td style={{ whiteSpace: "nowrap", fontWeight: 600 }}>{ev.event_date}</td>
                          <td>
                            <span className="admin-badge">Tier {ev.priority}</span>
                          </td>
                          <td>{ev.category_ko}</td>
                          <td>
                            <div style={{ fontWeight: 600 }}>
                              {ev.place_ko} · {ev.title_ko}
                            </div>
                            <div style={{ fontSize: 12, color: "var(--admin-ink-muted)", marginTop: 2 }}>
                              {ev.summary_ko}
                            </div>
                          </td>
                          <td>
                            <span className="admin-badge">{ev.source_type}</span>
                          </td>
                          <td>
                            {ev.id !== undefined && (
                              <button
                                type="button"
                                className="admin-btn danger"
                                onClick={() => void handleDeleteLocalEvent(ev.id!)}
                                title="Delete event"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="admin-panel">
              <div className="admin-panel-header">
                <h2 className="admin-panel-title">Add Manual Local Event (Pure Korean for Owner UI)</h2>
              </div>
              <form
                onSubmit={(e) => void handleAddLocalEvent(e)}
                style={{
                  padding: 16,
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                  gap: 12,
                }}
              >
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  <span>Event Date</span>
                  <input
                    type="date"
                    value={evDate}
                    onChange={(e) => setEvDate(e.target.value)}
                    required
                    style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1" }}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  <span>Category</span>
                  <select
                    value={evCategory}
                    onChange={(e) => setEvCategory(e.target.value as LocalEventCategoryKo)}
                    style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1" }}
                  >
                    <option value="학교">학교 (School)</option>
                    <option value="도서관">도서관 (Library)</option>
                    <option value="스타필드">스타필드 (Starfield)</option>
                    <option value="공원·하남시">공원·하남시 (Park / Hanam)</option>
                    <option value="동네행사">동네행사 (Neighborhood)</option>
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  <span>Priority Tier</span>
                  <select
                    value={evPriority}
                    onChange={(e) => setEvPriority(Number(e.target.value) as 1 | 2 | 3)}
                    style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1" }}
                  >
                    <option value={1}>Tier 1 (Doorstep / Core)</option>
                    <option value={2}>Tier 2 (Spillover / Park)</option>
                    <option value={3}>Tier 3 (Community)</option>
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  <span>Place (Korean)</span>
                  <input
                    type="text"
                    value={evPlaceKo}
                    onChange={(e) => setEvPlaceKo(e.target.value)}
                    placeholder="예: 위례 지웰푸르지오"
                    required
                    style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1" }}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  <span>Event Title (Korean)</span>
                  <input
                    type="text"
                    value={evTitleKo}
                    onChange={(e) => setEvTitleKo(e.target.value)}
                    placeholder="예: 단지 플리마켓 장터"
                    required
                    style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1" }}
                  />
                </label>
                <label
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                    fontSize: 12,
                    fontWeight: 600,
                    gridColumn: "1 / -1",
                  }}
                >
                  <span>Ordering Impact Summary (Korean)</span>
                  <input
                    type="text"
                    value={evSummaryKo}
                    onChange={(e) => setEvSummaryKo(e.target.value)}
                    placeholder="예: 주말 오후 가족 방문객이 늘어 생수·음료·간식 수요가 올라갈 수 있습니다."
                    required
                    style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1" }}
                  />
                </label>
                <div style={{ gridColumn: "1 / -1" }}>
                  <button
                    type="submit"
                    className="admin-btn primary"
                    disabled={savingEvent || !evPlaceKo.trim() || !evTitleKo.trim() || !evSummaryKo.trim()}
                  >
                    <Plus size={15} />
                    <span>{savingEvent ? "Saving..." : "Add Local Event"}</span>
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}

        {activeTab === "stores" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <section className="admin-panel">
              <div className="admin-panel-header">
                <h2>Multi-Tenant Store Directory</h2>
                <span style={{ fontSize: 12, color: "#64748b" }}>
                  Each store gets a dedicated bookmark URL at <code>/s/&lt;storeId&gt;</code> and its own passcode.
                </span>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Store ID</th>
                      <th>Store Name (Korean)</th>
                      <th>Chain</th>
                      <th>Tier</th>
                      <th>Passcode</th>
                      <th>Bookmark Link</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stores.map((st) => (
                      <tr key={st.id}>
                        <td><code>{st.id}</code></td>
                        <td>
                          <strong>{st.store_name_ko}</strong>
                          <div style={{ fontSize: 12, color: "#64748b" }}>{st.address_ko}</div>
                        </td>
                        <td>{st.chain_ko}</td>
                        <td>
                          <span className="admin-store-tag">{st.plan_tier}</span>
                        </td>
                        <td><code>{st.passcode}</code></td>
                        <td>
                          <Link
                            href={st.id === DEFAULT_STORE_ID ? "/" : `/s/${st.id}`}
                            target="_blank"
                            style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "#16794b", fontWeight: 600 }}
                          >
                            <span>{st.id === DEFAULT_STORE_ID ? "/ (default)" : `/s/${st.id}`}</span>
                            <ExternalLink size={13} />
                          </Link>
                        </td>
                        <td>
                          {st.id === DEFAULT_STORE_ID ? (
                            <span style={{ fontSize: 12, color: "#64748b" }}>Protected</span>
                          ) : (
                            <button
                              type="button"
                              className="admin-btn danger"
                              onClick={async () => {
                                if (!window.confirm(`Delete store '${st.id}'?`)) return;
                                const res = await fetch(apiUrl(`/api/admin/stores?id=${encodeURIComponent(st.id)}`), {
                                  method: "DELETE",
                                });
                                if (res.ok) {
                                  await refreshAll();
                                  flashNotice(`Deleted store '${st.id}'.`);
                                }
                              }}
                            >
                              <Trash2 size={14} />
                              <span>Delete</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="admin-panel">
              <div className="admin-panel-header">
                <h2>Add / Update Store</h2>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newStoreId.trim() || !newStoreNameKo.trim() || !newStorePasscode.trim()) return;
                  setSavingStore(true);
                  try {
                    const res = await fetch(apiUrl("/api/admin/stores"), {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        id: newStoreId.trim().toLowerCase(),
                        store_name_ko: newStoreNameKo.trim(),
                        chain_ko: newStoreChainKo.trim() || "GS25",
                        location_ko: newStoreLocationKo.trim() || newStoreNameKo.trim(),
                        passcode: newStorePasscode.trim(),
                        plan_tier: newStoreTier,
                      }),
                    });
                    if (res.ok) {
                      setNewStoreId("");
                      setNewStoreNameKo("");
                      setNewStoreLocationKo("");
                      setNewStorePasscode("");
                      await refreshAll();
                      flashNotice("Saved store profile.");
                    } else {
                      const err = (await res.json().catch(() => null)) as { error?: string } | null;
                      flashNotice(err?.error ?? "Failed to save store.");
                    }
                  } finally {
                    setSavingStore(false);
                  }
                }}
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                  gap: 12,
                  padding: 16,
                }}
              >
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  <span>Store ID (URL slug)</span>
                  <input
                    type="text"
                    value={newStoreId}
                    onChange={(e) => setNewStoreId(e.target.value)}
                    placeholder="e.g. gangnam-cu-1"
                    required
                    style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1" }}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  <span>Store Name (Korean)</span>
                  <input
                    type="text"
                    value={newStoreNameKo}
                    onChange={(e) => setNewStoreNameKo(e.target.value)}
                    placeholder="예: CU 강남역점"
                    required
                    style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1" }}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  <span>Chain</span>
                  <select
                    value={newStoreChainKo}
                    onChange={(e) => setNewStoreChainKo(e.target.value)}
                    style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1" }}
                  >
                    <option value="GS25">GS25</option>
                    <option value="CU">CU</option>
                    <option value="세븐일레븐">세븐일레븐</option>
                    <option value="이마트24">이마트24</option>
                    <option value="기타">기타</option>
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  <span>Passcode (4+ chars)</span>
                  <input
                    type="text"
                    value={newStorePasscode}
                    onChange={(e) => setNewStorePasscode(e.target.value)}
                    placeholder="e.g. 4829"
                    required
                    style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1" }}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  <span>Plan Tier</span>
                  <select
                    value={newStoreTier}
                    onChange={(e) => setNewStoreTier(e.target.value as StorePlanTier)}
                    style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1" }}
                  >
                    <option value="trial">trial</option>
                    <option value="pro">pro</option>
                    <option value="free_forever">free_forever</option>
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
                  <span>Location / Neighborhood (Korean)</span>
                  <input
                    type="text"
                    value={newStoreLocationKo}
                    onChange={(e) => setNewStoreLocationKo(e.target.value)}
                    placeholder="예: 서울시 강남구 역삼동"
                    style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1" }}
                  />
                </label>
                <div style={{ gridColumn: "1 / -1" }}>
                  <button
                    type="submit"
                    className="admin-btn primary"
                    disabled={savingStore || !newStoreId.trim() || !newStoreNameKo.trim() || !newStorePasscode.trim()}
                  >
                    <Plus size={15} />
                    <span>{savingStore ? "Saving..." : "Save Store"}</span>
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}

        {activeTab === "feedback" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <section className="admin-panel">
              <div className="admin-panel-header">
                <h2>Owner Feedback Inbox (AI Triaged)</h2>
                <span className="admin-store-tag">
                  GitHub Bridge: {githubBridgeConfigured ? "Connected (auto-issue for beta stores)" : "Optional (set GITHUB_TOKEN in .env)"}
                </span>
              </div>
              {feedbackItems.length === 0 ? (
                <p style={{ padding: 16, fontSize: 14, color: "#64748b" }}>
                  No owner feedback yet. Store owners can submit feedback anytime via the in-app &quot;의견 보내기&quot; button.
                </p>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Date / Store</th>
                        <th>Triage</th>
                        <th>Owner Message &amp; AI Summary</th>
                        <th>Context</th>
                        <th>Status / GitHub</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {feedbackItems.map((fb) => (
                        <tr key={fb.id}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{formatShortTs(fb.created_at)}</div>
                            <code>{fb.store_id}</code>
                          </td>
                          <td>
                            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                              <span className="admin-store-tag">{fb.triage_type}</span>
                              <span style={{ fontSize: 11, color: fb.triage_priority === "high" ? "#b91c1c" : "#64748b", fontWeight: 700 }}>
                                priority: {fb.triage_priority}
                              </span>
                            </div>
                          </td>
                          <td>
                            <div style={{ fontSize: 12, color: "#64748b", marginBottom: 2 }}>[{fb.category_ko}]</div>
                            <div style={{ fontWeight: 600, marginBottom: 4 }}>{fb.message_ko}</div>
                            {fb.triage_summary_en && (
                              <div style={{ fontSize: 12, color: "#334155" }}>{fb.triage_summary_en}</div>
                            )}
                          </td>
                          <td style={{ fontSize: 12, color: "#475569" }}>
                            <div><code>{fb.page_path}</code></div>
                            {fb.viewport && <div>{fb.viewport}</div>}
                          </td>
                          <td>
                            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                              <span className="admin-store-tag">{fb.status}</span>
                              {fb.github_issue_url && (
                                <a
                                  href={fb.github_issue_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "#16794b", fontSize: 12, fontWeight: 600 }}
                                >
                                  <span>Issue #{fb.github_issue_number}</span>
                                  <ExternalLink size={12} />
                                </a>
                              )}
                            </div>
                          </td>
                          <td>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                              {!fb.github_issue_url && (
                                <button
                                  type="button"
                                  className="admin-btn primary"
                                  disabled={promotingFeedbackId === fb.id}
                                  onClick={async () => {
                                    setPromotingFeedbackId(fb.id);
                                    try {
                                      const res = await fetch(apiUrl("/api/admin/feedback"), {
                                        method: "PATCH",
                                        headers: { "Content-Type": "application/json" },
                                        body: JSON.stringify({ id: fb.id, action: "create_issue" }),
                                      });
                                      if (res.ok) {
                                        await refreshAll();
                                        flashNotice("Created GitHub Issue from owner feedback.");
                                      } else {
                                        const err = (await res.json().catch(() => null)) as { error?: string } | null;
                                        flashNotice(err?.error ?? "Could not create GitHub Issue.");
                                      }
                                    } finally {
                                      setPromotingFeedbackId(null);
                                    }
                                  }}
                                >
                                  <span>{promotingFeedbackId === fb.id ? "Creating..." : "Create Issue"}</span>
                                </button>
                              )}
                              {fb.status !== "resolved" && (
                                <button
                                  type="button"
                                  className="admin-btn"
                                  onClick={async () => {
                                    const res = await fetch(apiUrl("/api/admin/feedback"), {
                                      method: "PATCH",
                                      headers: { "Content-Type": "application/json" },
                                      body: JSON.stringify({ id: fb.id, status: "resolved" }),
                                    });
                                    if (res.ok) {
                                      await refreshAll();
                                      flashNotice(`Marked feedback #${fb.id} resolved.`);
                                    }
                                  }}
                                >
                                  <span>Resolve</span>
                                </button>
                              )}
                              <button
                                type="button"
                                className="admin-btn danger"
                                onClick={async () => {
                                  const res = await fetch(apiUrl(`/api/admin/feedback?id=${fb.id}`), {
                                    method: "DELETE",
                                  });
                                  if (res.ok) {
                                    await refreshAll();
                                    flashNotice(`Deleted feedback #${fb.id}.`);
                                  }
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
