import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Radar,
  Archive,
  Ghost,
  SlidersHorizontal,
  ListFilter,
  CheckCheck,
  Eraser,
  Settings as SettingsIcon,
  ShieldCheck,
  ShieldAlert,
  Search,
  X,
  Wrench,
  LayoutDashboard,
  LayoutGrid,
  List,
} from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import type {
  DeleteReport,
  DriveInfo,
  Ghost as GhostType,
  QuarantineEntry,
  RiskLevel,
  ScanProgress,
  Settings,
  ThreatResult,
} from "./types";
import { api, formatBytes, onScanProgress } from "./lib/api";
import { matchGhost } from "./lib/search";
import { GhostMark } from "./components/GhostMark";
import { GhostCard } from "./components/GhostCard";
import { Treemap } from "./components/Treemap";
import { IdleHero, ScanningView } from "./components/ScanStage";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { ResultStage } from "./components/ResultStage";
import { QuarantinePanel } from "./components/QuarantinePanel";
import { SettingsPanel } from "./components/SettingsPanel";
import { ThreatsDialog } from "./components/ThreatsDialog";
import { CvePanel } from "./components/CvePanel";
import { DevPanel } from "./components/DevPanel";
import { DashboardPanel } from "./components/DashboardPanel";
import { CommandPalette, type Command } from "./components/CommandPalette";
import { I18nContext, translate, useI18n, type Lang } from "./i18n";

type View = "dashboard" | "scan" | "quarantine" | "cve" | "dev" | "settings";
type Stage = "idle" | "scanning" | "review" | "result";
type Filter = "all" | RiskLevel;
type SortKey = "risk" | "size" | "name";

const RISK_ORDER: RiskLevel[] = ["safe", "caution", "danger"];

export default function App() {
  const [view, setView] = useState<View>("dashboard");
  const [stage, setStage] = useState<Stage>("idle");
  const [profile, setProfile] = useState("");
  const [ghosts, setGhosts] = useState<GhostType[]>([]);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [report, setReport] = useState<DeleteReport | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<SortKey>("risk");
  const [query, setQuery] = useState("");
  const [layoutMode, setLayoutMode] = useState<"list" | "map">("list");
  const [quarantine, setQuarantine] = useState<QuarantineEntry[]>([]);
  const [lastSummary, setLastSummary] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [drives, setDrives] = useState<DriveInfo[]>([]);
  const [appSettings, setAppSettings] = useState<Settings | null>(null);
  const [selectedRoots, setSelectedRoots] = useState<string[]>([]);
  const [threatOpen, setThreatOpen] = useState(false);
  const [threatScanning, setThreatScanning] = useState(false);
  const [threatResults, setThreatResults] = useState<ThreatResult[] | null>(null);
  const [threatError, setThreatError] = useState<string | null>(null);
  const [defenderOk, setDefenderOk] = useState(false);

  const scanRef = useRef(false);

  const loadSettings = useCallback(() => {
    api
      .getSettings()
      .then((s) => {
        setAppSettings(s);
        setSelectedRoots(s.scan_roots);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    api.getProfile().then(setProfile).catch(() => {});
    api.listDrives().then(setDrives).catch(() => {});
    api.defenderAvailable().then(setDefenderOk).catch(() => {});
    loadSettings();
    const unlisten = onScanProgress((p) => setProgress(p));
    return () => {
      unlisten.then((f) => f());
    };
  }, [loadSettings]);

  const loadQuarantine = useCallback(() => {
    api.listQuarantine().then(setQuarantine).catch(() => {});
  }, []);

  useEffect(() => {
    loadQuarantine();
  }, [loadQuarantine]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3000);
  };

  const startScan = useCallback(async () => {
    if (scanRef.current) return;
    scanRef.current = true;
    setView("scan");
    setStage("scanning");
    setProgress({ phase: "준비 중...", current_path: "", scanned_files: 0, found: 0, percent: 0 });
    setGhosts([]);
    setSelected(new Set());
    setReport(null);
    try {
      const result = await api.scan(
        profile || undefined,
        appSettings?.large_file_threshold_mb,
        selectedRoots,
        appSettings?.language === "en" ? "en" : "ko",
      );
      setGhosts(result);
      setSelected(new Set(result.filter((g) => g.risk === "safe").map((g) => g.id)));
      const total = result.reduce((s, g) => s + g.size, 0);
      setLastSummary(
        result.length > 0
          ? `최근 스캔: 고스트 ${result.length}마리 · ${formatBytes(total)}`
          : "최근 스캔: 깨끗합니다 ✨",
      );
      setStage("review");
    } catch (e) {
      showToast(`스캔 실패: ${String(e)}`);
      setStage("idle");
    } finally {
      scanRef.current = false;
    }
  }, [profile, appSettings, selectedRoots]);

  const toggleRoot = (mount: string) => {
    setSelectedRoots((prev) =>
      prev.includes(mount) ? prev.filter((r) => r !== mount) : [...prev, mount],
    );
  };

  const runVirusScan = async (useDefender: boolean) => {
    setThreatScanning(true);
    setThreatError(null);
    setThreatResults(null);
    try {
      const ids =
        selected.size > 0 ? [...selected] : ghosts.map((g) => g.id);
      const results = await api.virusScan(ids, useDefender);
      setThreatResults(results);
    } catch (e) {
      setThreatError(String(e));
    } finally {
      setThreatScanning(false);
    }
  };

  const onAddExclusion = async (path: string) => {
    try {
      const s = await api.addExclusion(path);
      setAppSettings(s);
      showToast("예외 폴더를 추가했습니다.");
    } catch (e) {
      showToast(String(e));
    }
  };

  const onRemoveExclusion = async (path: string) => {
    try {
      setAppSettings(await api.removeExclusion(path));
    } catch (e) {
      showToast(String(e));
    }
  };

  const onSetThreshold = async (mb: number) => {
    try {
      setAppSettings(await api.setThreshold(mb));
      showToast("대용량 기준을 저장했습니다.");
    } catch (e) {
      showToast(String(e));
    }
  };

  const onSetRoots = async (roots: string[]) => {
    setSelectedRoots(roots);
    try {
      setAppSettings(await api.setScanRoots(roots));
    } catch (e) {
      showToast(String(e));
    }
  };

  const onSetLanguage = async (language: string) => {
    try {
      setAppSettings(await api.setLanguage(language));
    } catch (e) {
      showToast(String(e));
    }
  };

  const cancelScan = () => {
    api.cancelScan().catch(() => {});
  };

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedGhosts = useMemo(
    () => ghosts.filter((g) => selected.has(g.id)),
    [ghosts, selected],
  );

  const selectAllSafe = () =>
    setSelected(new Set(ghosts.filter((g) => g.risk === "safe").map((g) => g.id)));
  const selectAll = () => setSelected(new Set(ghosts.map((g) => g.id)));
  const clearAll = () => setSelected(new Set());

  const confirmDelete = async (permanent: boolean) => {
    setBusy(true);
    try {
      const rep = await api.deleteGhosts([...selected], permanent);
      setReport(rep);
      setConfirmOpen(false);
      setStage("result");
      loadQuarantine();
    } catch (e) {
      showToast(`퇴치 실패: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const undo = async (scanId: string) => {
    try {
      const n = await api.restoreQuarantine(scanId);
      showToast(`${n}개 항목을 복구했습니다.`);
      loadQuarantine();
      setStage("idle");
    } catch (e) {
      showToast(`복구 실패: ${String(e)}`);
    }
  };

  const visibleGhosts = useMemo(() => {
    let list = ghosts.filter(
      (g) => (filter === "all" || g.risk === filter) && matchGhost(g, query),
    );
    list = [...list].sort((a, b) => {
      if (sort === "size") return b.size - a.size;
      if (sort === "name") return a.name.localeCompare(b.name);
      return RISK_ORDER.indexOf(a.risk) - RISK_ORDER.indexOf(b.risk) || b.size - a.size;
    });
    return list;
  }, [ghosts, filter, sort, query]);

  const lang: Lang = appSettings?.language === "en" ? "en" : "ko";
  const t = (key: string, vars?: Record<string, string | number>) =>
    translate(lang, key, vars);

  const commands: Command[] = [
    { id: "dash", label: t("nav.dashboard"), icon: <LayoutDashboard size={16} />, run: () => setView("dashboard") },
    { id: "scan", label: t("nav.scan"), icon: <Radar size={16} />, run: () => setView("scan") },
    { id: "quar", label: t("nav.quarantine"), icon: <Archive size={16} />, run: () => { setView("quarantine"); loadQuarantine(); } },
    { id: "cve", label: t("nav.cve"), icon: <ShieldAlert size={16} />, run: () => setView("cve") },
    { id: "dev", label: t("nav.dev"), icon: <Wrench size={16} />, run: () => setView("dev") },
    { id: "settings", label: t("nav.settings"), icon: <SettingsIcon size={16} />, run: () => setView("settings") },
    { id: "scan-start", label: t("nav.exorcise"), icon: <Ghost size={16} />, run: () => startScan() },
  ];

  const onSetLlm = async (baseUrl: string, apiKey: string, model: string) => {
    try {
      setAppSettings(await api.setLlm(baseUrl, apiKey, model));
      showToast(t("set.ai.saved"));
    } catch (e) {
      showToast(String(e));
    }
  };

  const totalSize = ghosts.reduce((s, g) => s + g.size, 0);
  const selectedSize = selectedGhosts.reduce((s, g) => s + g.size, 0);

  const grouped = useMemo(() => {
    if (sort !== "risk") return null;
    return RISK_ORDER.map((r) => ({
      risk: r,
      items: visibleGhosts.filter((g) => g.risk === r),
    })).filter((s) => s.items.length > 0);
  }, [visibleGhosts, sort]);

  return (
    <I18nContext.Provider value={{ lang, t }}>
    <div className="flex h-full bg-bg">
      <Sidebar
        view={view}
        onChange={(v) => {
          setView(v);
          if (v === "quarantine") loadQuarantine();
        }}
        profile={profile}
        quarantineCount={quarantine.reduce((s, e) => s + e.item_count, 0)}
        onScan={() => setView("scan")}
        onPalette={() => setPaletteOpen(true)}
      />

      <main className="relative flex min-w-0 flex-1 flex-col">
        {view === "dashboard" ? (
          <DashboardPanel
            onNavigate={(v) => setView(v as View)}
            quarantineCount={quarantine.reduce((s, e) => s + e.item_count, 0)}
          />
        ) : view === "quarantine" ? (
          <QuarantinePanel
            entries={quarantine}
            onRestore={undo}
            onPurge={async (id) => {
              await api.purgeQuarantine(id);
              loadQuarantine();
              showToast("영구 삭제했습니다.");
            }}
            onRefresh={loadQuarantine}
          />
        ) : view === "cve" ? (
          <CvePanel
            roots={selectedRoots}
            scopeLabel={
              selectedRoots.length > 0
                ? selectedRoots.join("  ")
                : `프로필 (${profile || "..."})`
            }
          />
        ) : view === "dev" ? (
          <DevPanel />
        ) : view === "settings" ? (
          <SettingsPanel
            settings={appSettings}
            drives={drives}
            onAddExclusion={onAddExclusion}
            onRemoveExclusion={onRemoveExclusion}
            onSetThreshold={onSetThreshold}
            onSetRoots={onSetRoots}
            onSetLanguage={onSetLanguage}
            onSetLlm={onSetLlm}
          />
        ) : (
          <AnimatePresence mode="wait">
            {stage === "idle" && (
              <motion.div
                key="idle"
                className="h-full"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <IdleHero
                  profile={profile || "프로필 확인 중..."}
                  drives={drives}
                  selectedRoots={selectedRoots}
                  onToggleRoot={toggleRoot}
                  onScan={startScan}
                  lastSummary={lastSummary}
                />
              </motion.div>
            )}

            {stage === "scanning" && (
              <motion.div
                key="scanning"
                className="h-full"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <ScanningView progress={progress} onCancel={cancelScan} />
              </motion.div>
            )}

            {stage === "review" && (
              <motion.div
                key="review"
                className="flex h-full flex-col"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <ReviewHeader
                  count={ghosts.length}
                  totalSize={totalSize}
                  filter={filter}
                  setFilter={setFilter}
                  sort={sort}
                  setSort={setSort}
                  query={query}
                  setQuery={setQuery}
                  layoutMode={layoutMode}
                  setLayoutMode={setLayoutMode}
                  onSelectSafe={selectAllSafe}
                  onSelectAll={selectAll}
                  onClear={clearAll}
                  onVirusScan={() => {
                    setThreatResults(null);
                    setThreatError(null);
                    setThreatOpen(true);
                  }}
                />
                <div className="flex-1 overflow-y-auto px-8 py-6">
                  {ghosts.length === 0 ? (
                    <EmptyResult />
                  ) : visibleGhosts.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center py-24 text-center">
                      <Search size={40} className="text-line" strokeWidth={1.2} />
                      <h2 className="mt-4 text-lg font-bold text-ink">
                        {t("review.noResults")}
                      </h2>
                      <p className="mt-1 text-sm text-muted">
                        {t("review.noResultsHint")}
                      </p>
                    </div>
                  ) : layoutMode === "map" ? (
                    <div className="h-full min-h-[420px]">
                      <Treemap
                        ghosts={visibleGhosts}
                        selected={selected}
                        onToggle={toggle}
                        onOpen={(p) => api.reveal(p).catch(() => {})}
                      />
                    </div>
                  ) : grouped ? (
                    <div className="space-y-6">
                      {grouped.map((section) => (
                        <section key={section.risk}>
                          <div className="mb-3 flex items-center gap-2">
                            <RiskDot risk={section.risk} />
                            <h3 className="text-sm font-bold text-ink">
                              {t(`risk.${section.risk}`)}
                            </h3>
                            <span className="text-xs text-faint">
                              {section.items.length}개 ·{" "}
                              {formatBytes(
                                section.items.reduce((s, g) => s + g.size, 0),
                              )}
                            </span>
                          </div>
                          <div className="space-y-2.5">
                            {section.items.map((g) => (
                              <GhostCard
                                key={g.id}
                                ghost={g}
                                selected={selected.has(g.id)}
                                onToggle={toggle}
                                onReveal={(p) => api.reveal(p).catch(() => {})}
                              />
                            ))}
                          </div>
                        </section>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {visibleGhosts.map((g) => (
                        <GhostCard
                          key={g.id}
                          ghost={g}
                          selected={selected.has(g.id)}
                          onToggle={toggle}
                          onReveal={(p) => api.reveal(p).catch(() => {})}
                        />
                      ))}
                    </div>
                  )}
                </div>

                <ActionBar
                  selectedCount={selectedGhosts.length}
                  selectedSize={selectedSize}
                  onExorcise={() => setConfirmOpen(true)}
                />
              </motion.div>
            )}

            {stage === "result" && report && (
              <motion.div
                key="result"
                className="h-full"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <ResultStage
                  report={report}
                  onRescan={startScan}
                  onOpenQuarantine={() => {
                    setView("quarantine");
                    loadQuarantine();
                  }}
                  onUndo={undo}
                />
              </motion.div>
            )}
          </AnimatePresence>
        )}

        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="pointer-events-none absolute bottom-24 left-1/2 -translate-x-1/2 rounded-xl border border-line bg-panel2 px-5 py-3 text-sm font-medium text-ink shadow-xl"
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <ConfirmDialog
        open={confirmOpen}
        ghosts={selectedGhosts}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={confirmDelete}
        busy={busy}
      />

      <ThreatsDialog
        open={threatOpen}
        defenderOk={defenderOk}
        scanning={threatScanning}
        results={threatResults}
        error={threatError}
        onClose={() => setThreatOpen(false)}
        onRun={runVirusScan}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        commands={commands}
        placeholder={t("cmd.placeholder")}
      />
    </div>
    </I18nContext.Provider>
  );
}

function Sidebar({
  view,
  onChange,
  profile,
  quarantineCount,
  onScan,
  onPalette,
}: {
  view: View;
  onChange: (v: View) => void;
  profile: string;
  quarantineCount: number;
  onScan: () => void;
  onPalette: () => void;
}) {
  const { t } = useI18n();
  const items: { key: View; label: string; icon: typeof Radar }[] = [
    { key: "dashboard", label: t("nav.dashboard"), icon: LayoutDashboard },
    { key: "scan", label: t("nav.scan"), icon: Radar },
    { key: "quarantine", label: t("nav.quarantine"), icon: Archive },
    { key: "cve", label: t("nav.cve"), icon: ShieldAlert },
    { key: "dev", label: t("nav.dev"), icon: Wrench },
    { key: "settings", label: t("nav.settings"), icon: SettingsIcon },
  ];

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-line bg-void/60 px-4 py-6">
      <div className="flex items-center gap-3 px-2">
        <GhostMark size={38} float />
        <div className="leading-tight">
          <p className="text-[15px] font-bold tracking-tight text-ink">
            Ghost<span className="text-gb">Buster</span>
          </p>
          <p className="text-xs uppercase tracking-[0.08em] text-faint">
            Windows Cleaner
          </p>
        </div>
      </div>

      <button
        onClick={onScan}
        className="mt-7 flex items-center justify-center gap-2 rounded-2xl bg-gb px-4 py-3.5 text-sm font-bold text-white shadow-[0_8px_24px_-12px_rgba(255,45,85,0.55)] transition-all hover:bg-gbdark active:scale-[0.98]"
      >
        <Ghost size={18} /> {t("nav.exorcise")}
      </button>

      <nav className="mt-6 space-y-1">
        {items.map((it) => {
          const active = view === it.key;
          const Icon = it.icon;
          return (
            <button
              key={it.key}
              onClick={() => onChange(it.key)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold transition-colors ${
                active
                  ? "bg-panel2 text-ink"
                  : "text-muted hover:bg-panel/60 hover:text-ink"
              }`}
            >
              <Icon size={18} className={active ? "text-proton" : ""} />
              {it.label}
              {it.key === "quarantine" && quarantineCount > 0 && (
                <span className="ml-auto rounded-full bg-proton/15 px-2 py-0.5 text-xs font-bold text-proton">
                  {quarantineCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="mt-auto rounded-2xl border border-line bg-panel/60 p-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-faint">
          {t("nav.profile")}
        </p>
        <p className="mt-1 truncate font-mono text-xs text-muted" title={profile}>
          {profile || "확인 중..."}
        </p>
      </div>
      <button
        onClick={onPalette}
        className="mt-3 flex items-center justify-between rounded-xl border border-line bg-panel/60 px-3 py-2 text-xs text-faint transition-colors hover:text-ink"
      >
        <span>{t("nav.commands")}</span>
        <kbd className="rounded border border-line px-1.5 py-0.5 text-xs">Ctrl K</kbd>
      </button>
      <div className="mt-3 flex items-center justify-center gap-2">
        <BadgeLink href="https://build.nvidia.com" title="NVIDIA NIM">
          <img
            src="https://www.google.com/s2/favicons?domain=nvidia.com&sz=64"
            width={16}
            height={16}
            className="rounded"
            alt="NVIDIA"
          />
        </BadgeLink>
        <BadgeLink
          href="https://build.nvidia.com/deepseek-ai/deepseek-v4_1-flash"
          title="DeepSeek V4.1 Flash"
        >
          <img
            src="https://www.google.com/s2/favicons?domain=deepseek.com&sz=64"
            width={16}
            height={16}
            className="rounded"
            alt="DeepSeek"
          />
        </BadgeLink>
        <BadgeLink
          href="https://github.com/niceguy61/windows_cleaner"
          title="GitHub"
        >
          <img
            src="https://www.google.com/s2/favicons?domain=github.com&sz=64"
            width={16}
            height={16}
            className="rounded"
            alt="GitHub"
          />
        </BadgeLink>
      </div>
    </aside>
  );
}

function ReviewHeader({
  count,
  totalSize,
  filter,
  setFilter,
  sort,
  setSort,
  query,
  setQuery,
  layoutMode,
  setLayoutMode,
  onSelectSafe,
  onSelectAll,
  onClear,
  onVirusScan,
}: {
  count: number;
  totalSize: number;
  filter: Filter;
  setFilter: (f: Filter) => void;
  sort: SortKey;
  setSort: (s: SortKey) => void;
  query: string;
  setQuery: (q: string) => void;
  layoutMode: "list" | "map";
  setLayoutMode: (m: "list" | "map") => void;
  onSelectSafe: () => void;
  onSelectAll: () => void;
  onClear: () => void;
  onVirusScan: () => void;
}) {
  const { t } = useI18n();
  const filters: { key: Filter; label: string }[] = [
    { key: "all", label: t("filter.all") },
    { key: "safe", label: t("filter.safe") },
    { key: "caution", label: t("filter.caution") },
    { key: "danger", label: t("filter.danger") },
  ];

  return (
    <div className="border-b border-line bg-bg/80 px-8 py-5 backdrop-blur">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="flex items-baseline gap-2 text-2xl font-bold text-ink">
            <span className="text-2xl">👻</span> {t("review.found", { n: count })}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {t("review.reclaim")}{" "}
            <b className="text-gb">{formatBytes(totalSize)}</b>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onVirusScan}
            className="inline-flex items-center gap-1.5 rounded-lg border border-proton/40 bg-proton/10 px-3 py-2 text-xs font-semibold text-proton transition-colors hover:bg-proton/20"
          >
            <ShieldCheck size={14} /> {t("review.virus")}
          </button>
          <button
            onClick={onSelectSafe}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-2 text-xs font-semibold text-safe transition-colors hover:bg-safe/10"
          >
            <CheckCheck size={14} /> {t("review.selectSafe")}
          </button>
          <button
            onClick={onSelectAll}
            className="rounded-lg border border-line bg-panel px-3 py-2 text-xs font-semibold text-muted transition-colors hover:text-ink"
          >
            {t("review.selectAll")}
          </button>
          <button
            onClick={onClear}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-2 text-xs font-semibold text-muted transition-colors hover:text-ink"
          >
            <Eraser size={14} /> {t("review.clear")}
          </button>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <ListFilter size={15} className="text-faint" />
          {filters.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                filter === f.key
                  ? "border-proton/30 bg-proton/15 text-proton"
                  : "border-line bg-panel text-muted hover:text-ink"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <SlidersHorizontal size={15} className="text-faint" />
          {(
            [
              { key: "risk", label: t("sort.risk") },
              { key: "size", label: t("sort.size") },
              { key: "name", label: t("sort.name") },
            ] as { key: SortKey; label: string }[]
          ).map((s) => (
            <button
              key={s.key}
              onClick={() => setSort(s.key)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                sort === s.key
                  ? "bg-panel2 text-ink"
                  : "text-faint hover:text-muted"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-line bg-panel p-0.5">
          <button
            onClick={() => setLayoutMode("list")}
            title="List"
            className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${layoutMode === "list" ? "bg-proton/15 text-proton" : "text-faint hover:text-ink"}`}
          >
            <List size={15} />
          </button>
          <button
            onClick={() => setLayoutMode("map")}
            title="Treemap"
            className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${layoutMode === "map" ? "bg-proton/15 text-proton" : "text-faint hover:text-ink"}`}
          >
            <LayoutGrid size={15} />
          </button>
        </div>
      </div>

      <div className="relative mt-4">
        <Search
          size={16}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint"
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search.placeholder")}
          className="w-full rounded-xl border border-line bg-panel py-3 pl-10 pr-10 text-sm text-ink placeholder:text-faint focus:border-proton/50 focus:outline-none"
        />
        {query && (
          <button
            onClick={() => setQuery("")}
            className="absolute right-3 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-faint hover:bg-panel2 hover:text-ink"
          >
            <X size={14} />
          </button>
        )}
      </div>
    </div>
  );
}

function ActionBar({
  selectedCount,
  selectedSize,
  onExorcise,
}: {
  selectedCount: number;
  selectedSize: number;
  onExorcise: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-between border-t border-line bg-bg/80 px-8 py-4 backdrop-blur">
      <p className="text-sm text-muted">
        {t("action.selected")}{" "}
        <b className="text-ink">{selectedCount}</b> ·{" "}
        <b className="text-ink">{formatBytes(selectedSize)}</b>
      </p>
      <button
        onClick={onExorcise}
        disabled={selectedCount === 0}
        className="inline-flex items-center gap-2 rounded-2xl bg-gb px-7 py-3.5 text-base font-bold text-white transition-all hover:bg-gbdark active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-panel2 disabled:text-faint"
      >
        <Ghost size={20} /> {t("action.exorcise")}
      </button>
    </div>
  );
}

function RiskDot({ risk }: { risk: RiskLevel }) {
  const color = risk === "safe" ? "bg-safe" : risk === "caution" ? "bg-amber" : "bg-danger";
  return <span className={`h-2.5 w-2.5 rounded-full ${color}`} />;
}

function EmptyResult() {
  const { t } = useI18n();
  return (
    <div className="flex h-full flex-col items-center justify-center py-24 text-center">
      <GhostMark size={96} />
      <h2 className="mt-6 text-xl font-bold text-ink">
        {t("review.empty.title")}
      </h2>
      <p className="mt-2 text-sm text-muted">{t("review.empty.desc")}</p>
    </div>
  );
}

function BadgeLink({
  href,
  title,
  children,
}: {
  href: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <button
      onClick={() => openUrl(href).catch(() => {})}
      title={title}
      aria-label={title}
      className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-panel/60 text-faint transition-colors hover:border-proton/40 hover:text-ink"
    >
      {children}
    </button>
  );
}
