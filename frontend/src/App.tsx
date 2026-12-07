import { useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Home, Palette, Settings, Trophy } from "lucide-react";
import { api, loadSavedSession, saveSession, type ServerUserData } from "./lib/api";
import {
  calculateAntiAnxietyStats,
  calculatePrediction,
  formatLocalDate,
} from "./lib/algorithm";
import { sanitizeUserPayload } from "./lib/backup";
import {
  createEncryptedEnvelope,
  decryptEnvelope,
  encryptWithExistingDek,
} from "./lib/crypto";
import { applyStudioTheme, getSavedTheme } from "./lib/themes";
import {
  createEmptyPayload,
  type AuthSession,
  type CryptoMeta,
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
import { UnlockModal } from "./components/UnlockModal";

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

export function App() {
  const [theme, setTheme] = useState<string>(() => getSavedTheme());
  const [showThemeModal, setShowThemeModal] = useState(false);

  const [session, setSession] = useState<AuthSession | null>(() => loadSavedSession());
  const [guestMode, setGuestMode] = useState<boolean>(() => !loadSavedSession() && Boolean(localStorage.getItem(LOCAL_GUEST_KEY)));
  const [inviteRequired, setInviteRequired] = useState(false);

  const [payload, setPayload] = useState<UserPayload>(() =>
    loadSavedSession() ? createEmptyPayload() : loadLocalGuestPayload()
  );
  const [isEncrypted, setIsEncrypted] = useState(false);
  const [lockedServerData, setLockedServerData] = useState<ServerUserData | null>(null);
  const dekRef = useRef<Uint8Array | null>(null);
  const cryptoMetaRef = useRef<CryptoMeta | null>(null);

  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [leaving, setLeaving] = useState(false);
  const [navHidden, setNavHidden] = useState(false);

  // Sync theme on mount
  useEffect(() => {
    applyStudioTheme(theme);
  }, [theme]);

  // Check server health & invite code policy
  useEffect(() => {
    api
      .health()
      .then((h) => setInviteRequired(h.invite_required))
      .catch(() => {});
  }, []);

  // Attempt seamless reverse-proxy SSO login if unauthenticated
  useEffect(() => {
    if (session || guestMode) return;
    let cancelled = false;
    api
      .ssoLogin()
      .then((s) => {
        if (cancelled) return;
        saveSession(s);
        setSession(s);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [session, guestMode]);

  // Load user data when authenticated
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    api
      .getData(session.accessToken)
      .then((res) => {
        if (cancelled) return;
        if (res.is_encrypted && res.crypto_meta) {
          setIsEncrypted(true);
          setLockedServerData(res);
          cryptoMetaRef.current = res.crypto_meta;
        } else {
          setIsEncrypted(false);
          setLockedServerData(null);
          dekRef.current = null;
          cryptoMetaRef.current = null;
          try {
            const parsed = res.payload && res.payload !== "{}" ? JSON.parse(res.payload) : createEmptyPayload();
            setPayload(sanitizeUserPayload(parsed));
          } catch {
            setPayload(createEmptyPayload());
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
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

    const jsonStr = JSON.stringify(next);
    if (isEncrypted && dekRef.current && cryptoMetaRef.current) {
      const enc = await encryptWithExistingDek(jsonStr, dekRef.current, cryptoMetaRef.current);
      cryptoMetaRef.current = enc.cryptoMeta;
      await api.putData(session.accessToken, {
        is_encrypted: true,
        payload: enc.payload,
        crypto_meta: enc.cryptoMeta,
      });
    } else {
      await api.putData(session.accessToken, {
        is_encrypted: false,
        payload: jsonStr,
        crypto_meta: null,
      });
    }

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

  async function handleUnlock(secret: string, mode: "passphrase" | "recovery_key") {
    if (!lockedServerData || !lockedServerData.crypto_meta) return;
    const { plaintextJson, rawDek } = await decryptEnvelope(
      lockedServerData.payload,
      lockedServerData.crypto_meta,
      secret,
      mode
    );
    dekRef.current = rawDek;
    cryptoMetaRef.current = lockedServerData.crypto_meta;
    setPayload(sanitizeUserPayload(JSON.parse(plaintextJson)));
    setLockedServerData(null);
  }

  async function handleEnablePrivacyMode(passphrase: string, recoveryKey: string) {
    if (!session) return;
    const env = await createEncryptedEnvelope(JSON.stringify(payload), passphrase, recoveryKey);
    await api.putData(session.accessToken, {
      is_encrypted: true,
      payload: env.payload,
      crypto_meta: env.cryptoMeta,
    });
    dekRef.current = env.rawDek;
    cryptoMetaRef.current = env.cryptoMeta;
    setIsEncrypted(true);
  }

  async function handleDisablePrivacyMode() {
    if (!session) return;
    await api.putData(session.accessToken, {
      is_encrypted: false,
      payload: JSON.stringify(payload),
      crypto_meta: null,
    });
    dekRef.current = null;
    cryptoMetaRef.current = null;
    setIsEncrypted(false);
  }

  function handleLogout() {
    saveSession(null);
    setSession(null);
    setGuestMode(false);
    setLockedServerData(null);
    setIsEncrypted(false);
    dekRef.current = null;
    cryptoMetaRef.current = null;
    setPayload(createEmptyPayload());
  }

  const showApp = Boolean(session || guestMode);

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="header-inner">
          <div className={`top-bar ${navHidden ? "nav-hidden" : ""}`}>
            <button
              type="button"
              className="brand-wordmark"
              onClick={() => switchTab("overview")}
            >
              <span className="brand-dot" aria-hidden="true" />
              <span>今晚有人找我的概率是？</span>
            </button>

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
          <AuthView
            inviteRequired={inviteRequired}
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
        ) : (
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
                payload={payload}
                isEncrypted={isEncrypted}
                onUpdateConfig={handleUpdateConfig}
                onImportPayload={(imported) => void persistPayload(imported)}
                onEnablePrivacyMode={handleEnablePrivacyMode}
                onDisablePrivacyMode={handleDisablePrivacyMode}
                onLogout={handleLogout}
                onRequestLogin={() => setGuestMode(false)}
              />
            )}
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

      {lockedServerData && (
        <UnlockModal onUnlock={handleUnlock} onLogout={handleLogout} />
      )}
    </div>
  );
}
