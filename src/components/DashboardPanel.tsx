import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  HardDrive,
  History,
  RefreshCw,
  Ghost,
  Trash2,
  ShieldAlert,
  Container,
  Activity,
  Archive,
} from "lucide-react";
import type { HistoryEvent, SystemStats } from "../types";
import { api, formatBytes, relativeAge } from "../lib/api";
import { useI18n } from "../i18n";

function ringColor(pct: number): string {
  if (pct >= 85) return "#f87171";
  if (pct >= 60) return "#fbbf24";
  return "#34d399";
}

function Ring({
  value,
  label,
  sub,
  color,
}: {
  value: number;
  label: string;
  sub?: string;
  color: string;
}) {
  const R = 44;
  const C = 2 * Math.PI * R;
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="flex flex-col items-center">
      <div className="relative h-[110px] w-[110px]">
        <svg width="110" height="110" className="-rotate-90">
          <circle cx="55" cy="55" r={R} fill="none" stroke="#262d42" strokeWidth="9" />
          <circle
            cx="55"
            cy="55"
            r={R}
            fill="none"
            stroke={color}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C - (C * pct) / 100}
            style={{ transition: "stroke-dashoffset 0.5s ease" }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-2xl font-bold tabular-nums text-ink">
            {Math.round(pct)}
            <span className="text-sm text-muted">%</span>
          </span>
        </div>
      </div>
      <p className="mt-2 text-sm font-bold text-ink">{label}</p>
      {sub && <p className="text-xs text-faint">{sub}</p>}
    </div>
  );
}

const KIND_META: Record<
  string,
  { label: string; icon: typeof Ghost; color: string }
> = {
  ghost_cleanup: { label: "고스트 정리", icon: Ghost, color: "#ff2d55" },
  cache_cleanup: { label: "캐시 정리", icon: Trash2, color: "#38bdf8" },
  cve_fix: { label: "취약점 패치", icon: ShieldAlert, color: "#fbbf24" },
  docker_prune: { label: "Docker 정리", icon: Container, color: "#34d399" },
};

function parseSize(s: string): number {
  const m = s.match(/([\d.]+)\s*(B|kB|KB|MB|GB|TB)/i);
  if (!m) return 0;
  const val = parseFloat(m[1]);
  const mult: Record<string, number> = {
    B: 1,
    KB: 1024,
    MB: 1024 ** 2,
    GB: 1024 ** 3,
    TB: 1024 ** 4,
  };
  return val * (mult[m[2].toUpperCase()] ?? 0);
}

export function DashboardPanel({
  onNavigate,
  quarantineCount = 0,
}: {
  onNavigate?: (view: string) => void;
  quarantineCount?: number;
}) {
  const { t, lang } = useI18n();
  const locale = lang === "ko" ? "ko-KR" : "en-US";
  const [showLive, setShowLive] = useState(false);
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [history, setHistory] = useState<HistoryEvent[]>([]);
  const [reclaim, setReclaim] = useState({ cache: 0, docker: 0 });
  const timer = useRef<number | null>(null);

  const loadHistory = useCallback(() => {
    api.historyList(60).then(setHistory).catch(() => {});
  }, []);

  useEffect(() => {
    const tick = () => {
      api.systemStats().then(setStats).catch(() => {});
    };
    tick();
    timer.current = window.setInterval(tick, showLive ? 1500 : 15000);
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
  }, [showLive]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    api
      .devenvScan()
      .then((s) => setReclaim((r) => ({ ...r, cache: s.total })))
      .catch(() => {});
    api
      .dockerStatus()
      .then((st) => {
        if (st.running) {
          api
            .dockerDf()
            .then((entries) => {
              const d = entries.reduce(
                (sum, e) => sum + parseSize(e.Reclaimable),
                0,
              );
              setReclaim((r) => ({ ...r, docker: d }));
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, []);

  const cpu = stats?.cpu_percent ?? 0;
  const memPct = stats && stats.mem_total ? (stats.mem_used / stats.mem_total) * 100 : 0;
  const gpu = stats?.gpus?.[0];
  const vramPct =
    gpu && gpu.mem_total ? (gpu.mem_used / gpu.mem_total) * 100 : 0;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="border-b border-line px-8 py-5">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-2xl font-bold text-ink">{t("dash.title")}</h1>
            <p className="mt-1 text-sm text-muted">{t("dash.desc")}</p>
          </div>
          <p className="text-xs text-faint">
            {stats ? t("dash.updating") : t("dash.measuring")}
          </p>
        </div>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto px-8 py-6">
        {/* 정리 가능 용량 (3분해) */}
        <div className="rounded-2xl border border-line bg-panel p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-proton">
              {t("dash.reclaimTotal")}
            </p>
            <p className="text-2xl font-bold tabular-nums text-ink">
              {formatBytes(reclaim.cache + reclaim.docker)}
            </p>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <ReclaimTile
              label={t("dash.ghost")}
              value={t("dash.unknown")}
              muted
              onClick={() => onNavigate?.("scan")}
            />
            <ReclaimTile
              label={t("dash.devCache")}
              value={formatBytes(reclaim.cache)}
              onClick={() => onNavigate?.("dev")}
            />
            <ReclaimTile
              label="Docker"
              value={formatBytes(reclaim.docker)}
              onClick={() => onNavigate?.("dev")}
            />
          </div>
        </div>

        {/* 지금 할 일 */}
        <div className="rounded-2xl border border-line bg-panel p-5">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-faint">
            {t("dash.nba")}
          </p>
          <div className="space-y-2">
            <NbaRow
              icon={<Ghost size={16} />}
              color="#ff2d55"
              label={t("dash.nbaScan")}
              onClick={() => onNavigate?.("scan")}
            />
            {(reclaim.cache > 0 || reclaim.docker > 0) && (
              <NbaRow
                icon={<Trash2 size={16} />}
                color="#38bdf8"
                label={`${t("dash.nbaDev")} · ${formatBytes(reclaim.cache + reclaim.docker)}`}
                onClick={() => onNavigate?.("dev")}
              />
            )}
            {quarantineCount > 0 && (
              <NbaRow
                icon={<Archive size={16} />}
                color="#fbbf24"
                label={`${t("dash.nbaQuar")} · ${quarantineCount}`}
                onClick={() => onNavigate?.("quarantine")}
              />
            )}
          </div>
        </div>

        {/* 실시간 상태 (접힘) */}
        <div className="overflow-hidden rounded-2xl border border-line bg-panel">
          <button
            onClick={() => setShowLive((v) => !v)}
            className="flex w-full items-center justify-between px-5 py-4"
          >
            <span className="flex items-center gap-2 text-sm font-bold text-ink">
              <Activity size={16} className="text-proton" /> {t("dash.live")}
            </span>
            <span className="text-xs text-muted">
              {showLive ? t("dash.hide") : t("dash.show")}
            </span>
          </button>
          {showLive && (
            <div className="grid grid-cols-2 gap-4 border-t border-line p-6 md:grid-cols-4">
              <Ring
                value={cpu}
                label="CPU"
                sub={stats ? t("dash.cores", { n: stats.cpu_count }) : ""}
                color={ringColor(cpu)}
              />
              <Ring
                value={memPct}
                label="RAM"
                sub={stats ? `${formatBytes(stats.mem_used)} / ${formatBytes(stats.mem_total)}` : ""}
                color={ringColor(memPct)}
              />
              <Ring
                value={gpu ? gpu.util : 0}
                label="GPU"
                sub={gpu ? gpu.name : t("dash.noGpu")}
                color={ringColor(gpu ? gpu.util : 0)}
              />
              <Ring
                value={vramPct}
                label="VRAM"
                sub={gpu ? `${formatBytes(gpu.mem_used)} / ${formatBytes(gpu.mem_total)}` : "N/A"}
                color={ringColor(vramPct)}
              />
            </div>
          )}
        </div>

        {/* 디스크 */}
        <section className="rounded-2xl border border-line bg-panel p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
            <HardDrive size={16} className="text-proton" /> {t("dash.disks")}
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {(stats?.disks ?? []).map((d) => (
              <div
                key={d.mount}
                className="rounded-xl border border-line bg-panel2 p-3"
              >
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-ink">
                    {d.mount} {d.label && <span className="text-faint">· {d.label}</span>}
                  </span>
                  <span className="tabular-nums text-muted">
                    {formatBytes(d.free)} {lang === "en" ? "free" : "남음"} /{" "}
                    {formatBytes(d.total)}
                  </span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-void">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, d.used_percent)}%`,
                      background: ringColor(d.used_percent),
                    }}
                  />
                </div>
                <p className="mt-1 text-right text-xs text-faint">
                  {t("dash.used", { v: d.used_percent.toFixed(1) })}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 이력 */}
        <section className="rounded-2xl border border-line bg-panel p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
              <History size={16} className="text-proton" /> {t("dash.history")}
            </h2>
            <button
              onClick={loadHistory}
              className="rounded-lg border border-line bg-panel px-3 py-2 text-xs font-semibold text-muted hover:text-ink"
            >
              <RefreshCw size={13} className="inline" /> {t("dash.refresh")}
            </button>
          </div>

          {history.length === 0 ? (
            <p className="py-6 text-center text-xs text-faint">
              {t("dash.noHistory")}
            </p>
          ) : (
            <div className="space-y-1.5">
              {history.map((h) => {
                const meta = KIND_META[h.kind] ?? {
                  label: h.kind,
                  icon: History,
                  color: "#9aa4c0",
                };
                const Icon = meta.icon;
                return (
                  <div
                    key={h.id}
                    className="flex items-center gap-3 rounded-xl border border-line bg-panel2 px-3 py-2.5"
                  >
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                      style={{ background: `${meta.color}22`, color: meta.color }}
                    >
                      <Icon size={15} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">
                        {h.summary}
                      </p>
                      <p className="text-xs text-faint">
                        {t(`history.${h.kind}`)} ·{" "}
                        {relativeAge(h.created_at, lang)} ·{" "}
                        {new Date(h.created_at * 1000).toLocaleString(locale)}
                      </p>
                    </div>
                    {h.reclaimed > 0 && (
                      <span className="shrink-0 text-sm font-bold tabular-nums text-safe">
                        +{formatBytes(h.reclaimed)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function ReclaimTile({
  label,
  value,
  muted,
  onClick,
}: {
  label: string;
  value: string;
  muted?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="rounded-xl border border-line bg-panel2 p-3 text-left transition-colors hover:border-proton/40"
    >
      <p className="text-xs text-faint">{label}</p>
      <p
        className={`mt-0.5 text-base font-bold tabular-nums ${muted ? "text-faint" : "text-ink"}`}
      >
        {value}
      </p>
    </button>
  );
}

function NbaRow({
  icon,
  color,
  label,
  onClick,
}: {
  icon: ReactNode;
  color: string;
  label: string;
  onClick?: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-xl border border-line bg-panel2 px-3 py-2.5 text-left transition-colors hover:border-proton/40 hover:bg-panel3"
    >
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
        style={{ background: `${color}22`, color }}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
        {label}
      </span>
      <span className="shrink-0 text-proton">→</span>
    </button>
  );
}
