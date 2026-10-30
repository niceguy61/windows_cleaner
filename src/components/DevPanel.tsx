import { useCallback, useEffect, useState, type ReactNode } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  HardDriveDownload,
  Loader2,
  RefreshCw,
  Trash2,
  Container,
  Play,
  ShieldAlert,
  Server,
  Wrench,
  TriangleAlert,
} from "lucide-react";
import type {
  CacheTarget,
  DevEnvScan,
  DfEntry,
  DockerImage,
  DockerStatus,
  ScoutResult,
  ToolInfo,
  WslDistro,
} from "../types";
import { api, formatBytes } from "../lib/api";
import { LangIcon } from "./LangIcon";
import { useI18n } from "../i18n";
import { ConfirmModal } from "./ConfirmModal";

interface Confirm {
  title: string;
  body: ReactNode;
  danger?: boolean;
  onYes: () => void;
}

const SENSITIVE = new Set([
  "cargo-registry",
  "cargo-git",
  "go-mod",
  "nuget-packages",
  "maven-repo",
  "gradle-caches",
]);

export function DevPanel() {
  const { t } = useI18n();
  const [scan, setScan] = useState<DevEnvScan | null>(null);
  const [scanning, setScanning] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [tools, setTools] = useState<ToolInfo[]>([]);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [dstatus, setDstatus] = useState<DockerStatus | null>(null);
  const [df, setDf] = useState<DfEntry[] | null>(null);
  const [images, setImages] = useState<DockerImage[] | null>(null);
  const [dockerBusy, setDockerBusy] = useState(false);
  const [scout, setScout] = useState<Record<string, ScoutResult | "loading">>({});
  const [wsl, setWsl] = useState<WslDistro[]>([]);

  const showToast = (m: string) => {
    setToast(m);
    window.setTimeout(() => setToast(null), 3200);
  };

  const cacheLabel = (c: CacheTarget) => {
    const k = `cache.${c.id}`;
    const v = t(k);
    return v === k ? c.label : v;
  };

  const loadCaches = useCallback(async () => {
    setScanning(true);
    try {
      const s = await api.devenvScan();
      setScan(s);
      setSelected(new Set(s.targets.filter((x) => x.cleanable).map((x) => x.id)));
    } catch (e) {
      showToast(String(e));
    } finally {
      setScanning(false);
    }
  }, []);

  const loadDocker = useCallback(async () => {
    try {
      const st = await api.dockerStatus();
      setDstatus(st);
      if (st.running) {
        try {
          setDf(await api.dockerDf());
          setImages(await api.dockerImages());
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    loadCaches();
    api.toolchains().then(setTools).catch(() => {});
    api.wslStatus().then(setWsl).catch(() => {});
    loadDocker();
  }, [loadCaches, loadDocker]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const selectedTargets: CacheTarget[] = (scan?.targets ?? []).filter(
    (x) => selected.has(x.id) && x.cleanable,
  );
  const selectedSize = selectedTargets.reduce((s, x) => s + x.size, 0);

  const runClean = async (ids: string[]) => {
    for (const id of ids) {
      setBusyId(id);
      try {
        await api.devenvClean(id);
      } catch (e) {
        showToast(String(e));
      }
    }
    setBusyId(null);
    showToast(t("dev.cleaned"));
    loadCaches();
  };

  const askCleanSelected = () =>
    setConfirm({
      title: t("dev.confirmCleanAllTitle", { n: selectedTargets.length }),
      body: (
        <div className="space-y-2">
          <p>{t("dev.confirmCleanAllBody", { size: formatBytes(selectedSize) })}</p>
          <div className="max-h-40 overflow-y-auto rounded-lg border border-line bg-panel2 p-2 text-xs">
            {selectedTargets.map((c) => (
              <div key={c.id} className="flex items-center gap-2 py-0.5">
                <span className="min-w-0 flex-1 truncate text-muted">
                  {cacheLabel(c)}
                </span>
                <span className="shrink-0 tabular-nums text-faint">
                  {formatBytes(c.size)}
                </span>
              </div>
            ))}
          </div>
          {selectedTargets.some((c) => SENSITIVE.has(c.id)) && (
            <p className="flex items-start gap-1.5 text-xs text-amber">
              <TriangleAlert size={13} className="mt-0.5 shrink-0" />
              {t("dev.sensitiveWarn")}
            </p>
          )}
        </div>
      ),
      onYes: () => {
        const ids = selectedTargets.map((x) => x.id);
        setConfirm(null);
        runClean(ids);
      },
    });

  const startDocker = () =>
    setConfirm({
      title: t("dev.confirmDockerStartTitle"),
      body: t("dev.confirmDockerStartBody"),
      onYes: async () => {
        setConfirm(null);
        setDockerBusy(true);
        try {
          const st = await api.dockerStart();
          setDstatus(st);
          await loadDocker();
          showToast(t("dev.dockerStarted"));
        } catch (e) {
          showToast(String(e));
        } finally {
          setDockerBusy(false);
        }
      },
    });

  const prune = (scope: string, label: string) =>
    setConfirm({
      title: t("dev.confirmPruneTitle", { label }),
      body: t("dev.confirmPruneBody"),
      danger: true,
      onYes: async () => {
        setConfirm(null);
        setDockerBusy(true);
        try {
          const out = await api.dockerPrune(scope);
          showToast(out.split("\n")[0] || t("dev.cleaned"));
          await loadDocker();
        } catch (e) {
          showToast(String(e));
        } finally {
          setDockerBusy(false);
        }
      },
    });

  const doScout = async (img: string) => {
    setScout((prev) => ({ ...prev, [img]: "loading" }));
    try {
      const res = await api.dockerScout(img);
      setScout((prev) => ({ ...prev, [img]: res }));
    } catch (e) {
      setScout((prev) => ({
        ...prev,
        [img]: { image: img, ok: false, summary: String(e), raw: "" },
      }));
    }
  };

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      <div className="border-b border-line px-8 py-5">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-ink">
              <Wrench size={22} className="text-proton" /> {t("dev.title")}
            </h1>
            <p className="mt-1 text-sm text-muted">{t("dev.desc")}</p>
          </div>
          <div className="rounded-2xl border border-proton/30 bg-proton/10 px-5 py-3 text-right">
            <p className="text-xs font-medium uppercase tracking-wide text-proton">
              {t("dev.reclaimCache")}
            </p>
            <p className="text-2xl font-bold tabular-nums text-ink">
              {scan ? formatBytes(scan.total) : "-"}
            </p>
          </div>
        </div>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto px-8 py-6">
        <Section
          icon={<HardDriveDownload size={16} />}
          title={t("dev.caches")}
          action={
            <div className="flex items-center gap-2">
              <button
                onClick={loadCaches}
                className="rounded-lg border border-line bg-panel px-3 py-2 text-xs font-semibold text-muted hover:text-ink"
              >
                <RefreshCw size={13} className="inline" /> {t("dev.refresh")}
              </button>
              <button
                onClick={askCleanSelected}
                disabled={selectedTargets.length === 0 || busyId !== null}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gb px-3 py-2 text-xs font-bold text-white hover:bg-gbdark disabled:opacity-50"
              >
                <Trash2 size={13} /> {t("dev.cleanSelected")} (
                {formatBytes(selectedSize)})
              </button>
            </div>
          }
        >
          {scanning && !scan ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted">
              <Loader2 size={15} className="animate-spin" /> {t("dev.calculating")}
            </div>
          ) : (
            <div className="space-y-1.5">
              {(scan?.targets ?? []).map((c) => (
                <div
                  key={c.id}
                  className="flex items-center gap-3 rounded-xl border border-line bg-panel2 px-3 py-2.5"
                >
                  <input
                    type="checkbox"
                    checked={selected.has(c.id)}
                    disabled={!c.cleanable}
                    onChange={() => toggle(c.id)}
                    className="h-4 w-4 accent-proton"
                  />
                  <span className="flex w-24 shrink-0 items-center gap-1.5 rounded-md bg-void px-2 py-1 text-xs font-bold text-faint">
                    <LangIcon name={c.tool} size={13} />
                    {c.tool}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">
                      {cacheLabel(c)}
                    </span>
                    <span className="block truncate font-mono text-xs text-faint">
                      {c.path}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-bold tabular-nums text-ink">
                    {formatBytes(c.size)}
                  </span>
                  <button
                    onClick={() =>
                      setConfirm({
                        title: t("dev.confirmCleanOneTitle", {
                          label: cacheLabel(c),
                        }),
                        body: (
                          <div className="space-y-2">
                            <p>
                              {c.command
                                ? t("dev.confirmCleanOneBodyCmd", { cmd: c.command })
                                : t("dev.confirmCleanOneBodyManual")}
                            </p>
                            {SENSITIVE.has(c.id) && (
                              <p className="flex items-start gap-1.5 text-xs text-amber">
                                <TriangleAlert size={13} className="mt-0.5 shrink-0" />
                                {t("dev.sensitiveWarn")}
                              </p>
                            )}
                          </div>
                        ),
                        danger: true,
                        onYes: () => {
                          setConfirm(null);
                          if (c.cleanable) runClean([c.id]);
                        },
                      })
                    }
                    disabled={!c.cleanable || busyId === c.id}
                    className="shrink-0 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-muted hover:border-danger/40 hover:text-danger disabled:opacity-40"
                  >
                    {busyId === c.id ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : c.cleanable ? (
                      t("dev.clean")
                    ) : (
                      t("dev.manual")
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section icon={<Server size={16} />} title={t("dev.tools")}>
          <div className="flex flex-wrap gap-2">
            {tools.map((tl) => (
              <span
                key={tl.name}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-1.5 text-xs text-muted"
              >
                <LangIcon name={tl.name} size={14} />
                <b className="text-ink">{tl.name}</b>
                <span className="font-mono text-xs text-faint">
                  {tl.version}
                </span>
              </span>
            ))}
            {tools.length === 0 && (
              <p className="text-xs text-faint">{t("dev.noTools")}</p>
            )}
          </div>
        </Section>

        <Section
          icon={<Container size={16} />}
          title={t("dev.docker")}
          action={
            dstatus && !dstatus.running && dstatus.desktop_installed ? (
              <button
                onClick={startDocker}
                disabled={dockerBusy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-proton px-3 py-2 text-xs font-bold text-void hover:brightness-110 disabled:opacity-60"
              >
                {dockerBusy ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Play size={13} />
                )}{" "}
                {t("dev.dockerStart")}
              </button>
            ) : dstatus?.running ? (
              <button
                onClick={loadDocker}
                className="rounded-lg border border-line bg-panel px-3 py-2 text-xs font-semibold text-muted hover:text-ink"
              >
                <RefreshCw size={13} className="inline" /> {t("dev.refresh")}
              </button>
            ) : null
          }
        >
          <DockerBody
            dstatus={dstatus}
            df={df}
            images={images}
            busy={dockerBusy}
            scout={scout}
            onPrune={prune}
            onScout={doScout}
          />
        </Section>

        <Section icon={<Server size={16} />} title={t("dev.wsl")}>
          {wsl.length === 0 ? (
            <p className="text-xs text-faint">{t("dev.noWsl")}</p>
          ) : (
            <div className="space-y-1.5">
              {wsl.map((w) => (
                <div
                  key={w.name}
                  className="flex items-center gap-3 rounded-xl border border-line bg-panel px-3 py-2.5 text-sm"
                >
                  <span className="font-mono text-ink">{w.name}</span>
                  <span
                    className={`ml-auto rounded-md px-2 py-0.5 text-xs font-bold ${
                      w.state.toLowerCase().includes("running")
                        ? "bg-safe/15 text-safe"
                        : "bg-panel2 text-faint"
                    }`}
                  >
                    {w.state} · v{w.version}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 rounded-xl border border-line bg-panel2 px-5 py-3 text-sm font-medium text-ink shadow-xl"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmModal
        open={confirm !== null}
        title={confirm?.title ?? ""}
        body={confirm?.body ?? ""}
        yes={t("dev.yes")}
        no={t("dev.no")}
        danger={confirm?.danger}
        onClose={() => setConfirm(null)}
        onYes={() => confirm?.onYes()}
      />
    </div>
  );
}

function DockerBody({
  dstatus,
  df,
  images,
  busy,
  scout,
  onPrune,
  onScout,
}: {
  dstatus: DockerStatus | null;
  df: DfEntry[] | null;
  images: DockerImage[] | null;
  busy: boolean;
  scout: Record<string, ScoutResult | "loading">;
  onPrune: (scope: string, label: string) => void;
  onScout: (img: string) => void;
}) {
  const { t } = useI18n();
  if (!dstatus) {
    return <p className="text-xs text-faint">{t("dev.dockerChecking")}</p>;
  }
  if (!dstatus.cli) {
    return <p className="text-xs text-faint">{t("dev.dockerNoCli")}</p>;
  }
  if (!dstatus.running) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-amber/30 bg-amber/10 p-3 text-xs text-amber">
        <ShieldAlert size={16} />
        {t("dev.dockerNotRunning")}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {(df ?? []).map((d) => (
          <div key={d.Type} className="rounded-xl border border-line bg-panel2 p-3">
            <p className="text-xs font-semibold text-faint">{d.Type}</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-ink">
              {d.Size}
            </p>
            <p className="text-xs text-muted">
              {d.TotalCount} · {d.Reclaimable}
            </p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => onPrune("images", t("dev.pruneImages"))}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-bold text-danger hover:bg-danger/20 disabled:opacity-60"
        >
          <Trash2 size={13} /> {t("dev.pruneImages")}
        </button>
        <button
          onClick={() => onPrune("containers", t("dev.pruneContainers"))}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-2 text-xs font-semibold text-muted hover:text-ink disabled:opacity-60"
        >
          <Trash2 size={13} /> {t("dev.pruneContainers")}
        </button>
        <button
          onClick={() => onPrune("builder", t("dev.pruneBuilder"))}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-2 text-xs font-semibold text-muted hover:text-ink disabled:opacity-60"
        >
          <Trash2 size={13} /> {t("dev.pruneBuilder")}
        </button>
      </div>

      {images && images.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-faint">
            {t("dev.imagesScout")}
          </p>
          {images.map((img) => {
            const sc = scout[img.repo_tag];
            return (
              <div
                key={img.id}
                className="rounded-xl border border-line bg-panel2 p-3 text-xs"
              >
                <div className="flex items-center gap-3">
                  <span className="min-w-0 flex-1 truncate font-mono text-ink">
                    {img.repo_tag}
                  </span>
                  <span className="shrink-0 text-muted">{img.size}</span>
                  <button
                    onClick={() => onScout(img.repo_tag)}
                    className="shrink-0 rounded-lg border border-proton/40 bg-proton/10 px-2.5 py-1.5 font-semibold text-proton hover:bg-proton/20"
                  >
                    {t("dev.scanVuln")}
                  </button>
                </div>
                {sc === "loading" && (
                  <p className="mt-2 flex items-center gap-2 text-muted">
                    <Loader2 size={12} className="animate-spin" /> {t("dev.scanning")}
                  </p>
                )}
                {sc && sc !== "loading" && (
                  <p
                    className={`mt-2 font-semibold ${sc.ok ? "text-safe" : "text-danger"}`}
                  >
                    {sc.summary}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Section({
  icon,
  title,
  action,
  children,
}: {
  icon: ReactNode;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-line bg-panel p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
          <span className="text-proton">{icon}</span>
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}


