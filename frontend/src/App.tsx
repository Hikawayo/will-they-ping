import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, BarChart3, Home, Palette, Settings, Trophy } from "lucide-react";
import { api, ApiError, loadSavedSession, saveSession } from "./lib/api";
import {
  calculateAntiAnxietyStats,
  calculatePrediction,
  formatLocalDate,
} from "./lib/algorithm";
import { sanitizeUserPayload } from "./lib/backup";
import { applyStudioTheme, getSavedTheme } from "./lib/themes";
import {
  createEmptyPayload,
  type AuthSession,
  type DailyRecord,
  type UrgencyTag,
  type UserConfig,
  type UserPayload,
} from "./lib/types";
import { AuthView } from "./components/AuthView";
import { DashboardTab } from "./components/DashboardTab";
import { LeaderboardTab } from "./components/LeaderboardTab";
import { OverviewTab } from "./components/OverviewTab";
import { SettingsTab } from "./components/SettingsTab";
import { ThemeModal } from "./components/ThemeModal";

type TabId = "overview" | "dashboard" | "leaderboard" | "settings";

const LOCAL_GUEST_KEY = "wtp_local_payload_v1";

function loadLocalGuestPayload(): UserPayload {
  try {
    const raw = localStorage.getItem(LOCAL_GUEST_KEY);
    if (!raw) return createEmptyPayload();
    return sanitizeUserPayload(JSON.parse(raw));
  } catch {
    return createEmptyPayload();
  }
}

function saveLocalGuestPayload(payload: UserPayload): void {
  try {
    localStorage.setItem(LOCAL_GUEST_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

function clearLocalGuestPayload(): void {
  try {
    localStorage.removeItem(LOCAL_GUEST_KEY);
  } catch {
    // ignore storage errors
  }
}

function buildSsoLoginUrl(configuredUrl: string, appName: string): string {
  try {
    if (typeof window === "undefined") return "";
    const params = new URLSearchParams({ next: window.location.href });
    if (appName) params.set("app", appName);
    if (configuredUrl) {
      const sep = configuredUrl.includes("?") ? "&" : "?";
      return `${configuredUrl}${sep}${params.toString()}`;
    }
    const host = window.location.hostname;
    if (host === "127.0.0.1" || host === "localhost") return "";
    const isHttps = window.location.protocol === "https:";
    const centre = isHttps ? `https://${host}:8445` : `http://${host}`;
    return `${centre}/auth/login?${params.toString()}`;
  } catch {
    return "";
  }
}

export function App() {
  const [theme, setTheme] = useState<string>(() => getSavedTheme());
  const [showThemeModal, setShowThemeModal] = useState(false);

  const [session, setSession] = useState<AuthSession | null>(() => loadSavedSession());
  const [guestMode, setGuestMode] = useState<boolean>(
    () => !loadSavedSession() && Boolean(localStorage.getItem(LOCAL_GUEST_KEY))
  );
  const [inviteRequired, setInviteRequired] = useState(false);
  const [healthLoaded, setHealthLoaded] = useState(false);
  const [ssoEnabled, setSsoEnabled] = useState(false);
  const [ssoLoginBaseUrl, setSsoLoginBaseUrl] = useState("");
  const [ssoApp, setSsoApp] = useState("");
  const ssoTriedRef = useRef(false);
  const [ssoChecking, setSsoChecking] = useState<boolean>(
    () => !loadSavedSession() && !localStorage.getItem(LOCAL_GUEST_KEY)
  );

  const [payload, setPayload] = useState<UserPayload>(() =>
    loadSavedSession() ? createEmptyPayload() : loadLocalGuestPayload()
  );
  const [pendingLocalMerge, setPendingLocalMerge] = useState<DailyRecord[] | null>(null);

  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [leaving, setLeaving] = useState(false);
  const [navHidden, setNavHidden] = useState(false);

  // Sync theme on mount
  useEffect(() => {
    applyStudioTheme(theme);
  }, [theme]);

  // Check server health, invite policy & unified SSO mode
  useEffect(() => {
    api
      .health()
      .then((h) => {
        setInviteRequired(h.invite_required);
        setSsoEnabled(Boolean(h.sso_enabled));
        setSsoLoginBaseUrl(h.sso_login_url || "");
        setSsoApp(h.sso_app || "");
      })
      .catch(() => {})
      .finally(() => {
        setHealthLoaded(true);
      });
  }, []);

  // Attempt seamless unified SSO login (shared sso cookie or Remote-User),
  // and redirect to the unified login page if unauthenticated in SSO mode
  useEffect(() => {
    if (!healthLoaded) return;
    if (session || guestMode || !ssoEnabled || ssoTriedRef.current) {
      setSsoChecking(false);
      return;
    }
    let cancelled = false;
    setSsoChecking(true);
    api
      .ssoLogin()
      .then((s) => {
        if (cancelled) return;
        saveSession(s);
        setSession(s);
        ssoTriedRef.current = true;
        setSsoChecking(false);
      })
      .catch(() => {
        if (cancelled) return;
        ssoTriedRef.current = true;
        const loginUrl = buildSsoLoginUrl(ssoLoginBaseUrl, ssoApp);
        if (loginUrl) {
          window.location.assign(loginUrl);
          return;
        }
        setSsoChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [healthLoaded, session, guestMode, ssoEnabled, ssoLoginBaseUrl, ssoApp]);

  // Load user data when authenticated and detect unmerged local guest records
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    api
      .getData(session.accessToken)
      .then((res) => {
        if (cancelled) return;
        let serverPayload = createEmptyPayload();
        if (!res.is_encrypted && res.payload && res.payload !== "{}") {
          try {
            serverPayload = sanitizeUserPayload(JSON.parse(res.payload));
          } catch {
            serverPayload = createEmptyPayload();
          }
        }
        setPayload(serverPayload);

        // Offer one-click merge if local guest records exist that are not yet on server
        const localGuest = loadLocalGuestPayload();
        if (localGuest.records.length > 0) {
          const serverDates = new Set(serverPayload.records.map((r) => r.date));
          const unmerged = localGuest.records.filter((r) => !serverDates.has(r.date));
          setPendingLocalMerge(unmerged.length > 0 ? unmerged : null);
        } else {
          setPendingLocalMerge(null);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          saveSession(null);
          setSession(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [session?.accessToken]);

  // Mobile synchronized scroll hide/show (strictly inactive on desktop)
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 760px)");
    let lastY = window.scrollY;

    function onScroll() {
      if (!mq.matches) {
        setNavHidden(false);
        return;
      }
      const y = window.scrollY;
      if (y <= 8) {
        setNavHidden(false);
        lastY = y;
        return;
      }
      const delta = y - lastY;
      if (delta >= 10) {
        setNavHidden(true);
        lastY = y;
      } else if (delta <= -10) {
        setNavHidden(false);
        lastY = y;
      }
    }

    function onMediaChange() {
      if (!mq.matches) setNavHidden(false);
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    mq.addEventListener("change", onMediaChange);
    return () => {
      window.removeEventListener("scroll", onScroll);
      mq.removeEventListener("change", onMediaChange);
    };
  }, []);

  const todayStr = formatLocalDate(new Date());
  const prediction = useMemo(
    () => calculatePrediction(payload.records, payload.config, todayStr),
    [payload.records, payload.config, todayStr]
  );
  const stats = useMemo(() => calculateAntiAnxietyStats(payload.records), [payload.records]);

  function switchTab(next: TabId) {
    if (next === activeTab) return;
    setNavHidden(false);
    setLeaving(true);
    window.setTimeout(() => {
      setActiveTab(next);
      setLeaving(false);
      window.scrollTo({ top: 0 });
    }, 105);
  }

  async function persistPayload(next: UserPayload) {
    setPayload(next);
    if (!session) {
      saveLocalGuestPayload(next);
      return;
    }

    await api.putData(session.accessToken, {
      is_encrypted: false,
      payload: JSON.stringify(next),
      crypto_meta: null,
    });

    // Keep opted-in leaderboard score fresh automatically
    if (next.config.leaderboardEnabled && next.config.leaderboardNickname.trim()) {
      const updatedPred = calculatePrediction(next.records, next.config, formatLocalDate(new Date()));
      api
        .putLeaderboard(
          session.accessToken,
          next.config.leaderboardNickname.trim(),
          updatedPred.tonightPercent
        )
        .catch(() => {});
    }
  }

  function handleMergeLocalRecords() {
    if (!pendingLocalMerge) return;
    const byDate = new Map<string, DailyRecord>();
    for (const rec of pendingLocalMerge) {
      byDate.set(rec.date, rec);
    }
    for (const rec of payload.records) {
      byDate.set(rec.date, rec);
    }
    const merged = Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));
    clearLocalGuestPayload();
    setPendingLocalMerge(null);
    void persistPayload({ ...payload, records: merged });
  }

  function handleDismissLocalMerge() {
    clearLocalGuestPayload();
    setPendingLocalMerge(null);
  }

  function handleSaveRecord(record: DailyRecord) {
    const filtered = payload.records.filter((r) => r.date !== record.date);
    const nextRecords = [record, ...filtered].sort((a, b) => b.date.localeCompare(a.date));
    void persistPayload({ ...payload, records: nextRecords });
  }

  function handleTagUrgency(date: string, urgency: UrgencyTag) {
    const nextRecords = payload.records.map((r) => (r.date === date ? { ...r, urgency } : r));
    void persistPayload({ ...payload, records: nextRecords });
  }

  function handleDeleteRecord(date: string) {
    const nextRecords = payload.records.filter((r) => r.date !== date);
    void persistPayload({ ...payload, records: nextRecords });
  }

  function handleUpdateConfig(patch: Partial<UserConfig>) {
    void persistPayload({
      ...payload,
      config: { ...payload.config, ...patch },
    });
  }

  function handleLogout() {
    ssoTriedRef.current = true;
    saveSession(null);
    setSession(null);
    setGuestMode(false);
    setPendingLocalMerge(null);
    setPayload(createEmptyPayload());
  }

  const showApp = Boolean(session || guestMode);

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="header-inner">
          <div className={`top-bar ${navHidden ? "nav-hidden" : ""}`}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
              <a
                className="icon-btn"
                href="https://hikawayo.site/"
                aria-label="返回导航页"
                style={{ textDecoration: "none", flexShrink: 0 }}
              >
                <ArrowLeft size={15} />
                <span>导航</span>
              </a>
              <button
                type="button"
                className="brand-wordmark"
                onClick={() => switchTab("overview")}
              >
                <span className="brand-dot" aria-hidden="true" />
                <span>今晚有人找我的概率是？</span>
              </button>
            </div>

            <div className="top-actions">
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowThemeModal(true)}
                aria-label="切换主题"
              >
                <Palette size={15} />
                <span>主题</span>
              </button>
            </div>
          </div>

          {showApp && (
            <nav className={`primary-nav ${navHidden ? "nav-hidden" : ""}`} aria-label="主导航">
              <button
                type="button"
                className={`nav-item ${activeTab === "overview" ? "active" : ""}`}
                onClick={() => switchTab("overview")}
              >
                <Home size={16} />
                <span>今晚</span>
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === "dashboard" ? "active" : ""}`}
                onClick={() => switchTab("dashboard")}
              >
                <BarChart3 size={16} />
                <span>看板</span>
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === "leaderboard" ? "active" : ""}`}
                onClick={() => switchTab("leaderboard")}
              >
                <Trophy size={16} />
                <span>榜单</span>
              </button>
              <button
                type="button"
                className={`nav-item ${activeTab === "settings" ? "active" : ""}`}
                onClick={() => switchTab("settings")}
              >
                <Settings size={16} />
                <span>设置</span>
              </button>
            </nav>
          )}
        </div>
      </header>

      <main className="main-content">
        {!showApp ? (
          ssoChecking ? null : (
            <AuthView
              inviteRequired={inviteRequired}
              ssoEnabled={ssoEnabled}
              ssoLoginUrl={buildSsoLoginUrl(ssoLoginBaseUrl, ssoApp)}
              onAuthenticated={(s) => {
                saveSession(s);
                setSession(s);
                setGuestMode(false);
              }}
              onContinueLocal={() => {
                setGuestMode(true);
                setPayload(loadLocalGuestPayload());
              }}
            />
          )
        ) : (
          <div className="stack-md">
            {session && pendingLocalMerge && (
              <div className="quick-card">
                <span className="quick-card-text">
                  检测到本机有 {pendingLocalMerge.length} 条试用记录，是否合并到当前账号？
                </span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="btn-secondary" onClick={handleMergeLocalRecords}>
                    一键合并
                  </button>
                  <button type="button" className="btn-ghost" onClick={handleDismissLocalMerge}>
                    忽略
                  </button>
                </div>
              </div>
            )}

            <div key={activeTab} className={`view-stage ${leaving ? "leaving" : ""}`}>
              {activeTab === "overview" && (
                <OverviewTab
                  records={payload.records}
                  config={payload.config}
                  prediction={prediction}
                  onSaveRecord={handleSaveRecord}
                  onTagUrgency={handleTagUrgency}
                  onDismissFixedDayBanner={() =>
                    handleUpdateConfig({ dismissedFixedDayBanner: true })
                  }
                  onOpenSettings={() => switchTab("settings")}
                />
              )}
              {activeTab === "dashboard" && (
                <DashboardTab
                  stats={stats}
                  records={payload.records}
                  onSaveRecord={handleSaveRecord}
                  onTagUrgency={handleTagUrgency}
                  onDeleteRecord={handleDeleteRecord}
                />
              )}
              {activeTab === "leaderboard" && (
                <LeaderboardTab
                  session={session}
                  config={payload.config}
                  tonightPercent={prediction.tonightPercent}
                  onUpdateConfig={handleUpdateConfig}
                  onRequestLogin={() => setGuestMode(false)}
                />
              )}
              {activeTab === "settings" && (
                <SettingsTab
                  session={session}
                  ssoEnabled={ssoEnabled}
                  payload={payload}
                  onUpdateConfig={handleUpdateConfig}
                  onImportPayload={(imported) => void persistPayload(imported)}
                  onLogout={handleLogout}
                  onRequestLogin={() => setGuestMode(false)}
                />
              )}
            </div>
          </div>
        )}
      </main>

      {showThemeModal && (
        <ThemeModal
          currentTheme={theme}
          onSelect={(id) => {
            setTheme(id);
            applyStudioTheme(id);
          }}
          onClose={() => setShowThemeModal(false)}
        />
      )}
    </div>
  );
}
