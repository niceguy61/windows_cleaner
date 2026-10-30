import { motion } from "framer-motion";
import { Radar, Square, Sparkles, HardDrive, User } from "lucide-react";
import type { DriveInfo, ScanProgress } from "../types";
import { formatBytes } from "../lib/api";
import { useI18n } from "../i18n";
import { GhostMark } from "./GhostMark";

export function IdleHero({
  profile,
  drives,
  selectedRoots,
  onToggleRoot,
  onScan,
  lastSummary,
}: {
  profile: string;
  drives: DriveInfo[];
  selectedRoots: string[];
  onToggleRoot: (mount: string) => void;
  onScan: () => void;
  lastSummary?: string | null;
}) {
  const { t } = useI18n();
  return (
    <div className="flex h-full flex-col items-center justify-center px-8 text-center">
      <div className="relative">
        <div
          className="absolute inset-0 -z-10 rounded-full opacity-40 blur-3xl"
          style={{
            background:
              "radial-gradient(circle, rgba(255,45,85,0.55), transparent 65%)",
          }}
        />
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 18, repeat: Infinity, ease: "linear" }}
          className="absolute -inset-10 -z-10 rounded-full border border-dashed border-line"
        />
        <GhostMark size={128} />
      </div>

      <h1 className="mt-10 text-4xl font-extrabold tracking-tight text-ink">
        {t("idle.title")}{" "}
        <span className="text-gb">{t("idle.titleGhost")}</span>
        {t("idle.title2")}
      </h1>
      <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted">
        {t("idle.desc")}
      </p>

      <div className="mt-6 flex items-center gap-2 rounded-full border border-line bg-panel px-4 py-2 text-sm text-muted">
        <span className="h-2 w-2 rounded-full bg-proton" />
        <span className="font-mono text-xs">{profile}</span>
      </div>

      <div className="mt-6 w-full max-w-2xl">
        <p className="mb-2 text-center text-[11px] font-semibold uppercase tracking-wider text-faint">
          {t("idle.scope")}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
              selectedRoots.length === 0
                ? "border-proton/50 bg-proton/10 text-proton"
                : "border-line bg-panel text-muted"
            }`}
          >
            <User size={14} /> {t("idle.profileOnly")}
          </span>
          {drives.map((d) => {
            const active = selectedRoots.includes(d.mount);
            return (
              <button
                key={d.mount}
                onClick={() => onToggleRoot(d.mount)}
                className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? "border-proton/50 bg-proton/10 text-proton"
                    : "border-line bg-panel text-muted hover:text-ink"
                }`}
                title={`${formatBytes(d.free)} 여유 / ${formatBytes(d.total)}`}
              >
                <HardDrive size={14} /> {d.mount}
                {d.label ? ` · ${d.label}` : ""}
              </button>
            );
          })}
        </div>
        {selectedRoots.length > 0 && (
          <p className="mt-2 text-center text-[11px] text-amber">
            {t("idle.driveWarn")}
          </p>
        )}
      </div>

      <button
        onClick={onScan}
        className="group mt-8 inline-flex items-center gap-3 rounded-2xl bg-gb px-8 py-4 text-lg font-bold text-white shadow-[0_0_40px_-8px_rgba(255,45,85,0.8)] transition-all hover:bg-gbdark hover:shadow-[0_0_60px_-6px_rgba(255,45,85,0.9)] active:scale-[0.98]"
      >
        <Radar size={22} className="transition-transform group-hover:rotate-90" />
        {t("idle.scan")}
      </button>

      {lastSummary && (
        <p className="mt-6 flex items-center gap-1.5 text-xs text-faint">
          <Sparkles size={13} /> {lastSummary}
        </p>
      )}
    </div>
  );
}

export function ScanningView({
  progress,
  onCancel,
}: {
  progress: ScanProgress | null;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const pct = progress?.percent ?? 0;
  const R = 92;
  const C = 2 * Math.PI * R;

  return (
    <div className="flex h-full flex-col items-center justify-center px-8 text-center">
      <div className="relative">
        <svg width="220" height="220" className="-rotate-90">
          <circle
            cx="110"
            cy="110"
            r={R}
            fill="none"
            stroke="#262d42"
            strokeWidth="10"
          />
          <motion.circle
            cx="110"
            cy="110"
            r={R}
            fill="none"
            stroke="url(#scanGrad)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={C}
            animate={{ strokeDashoffset: C - (C * pct) / 100 }}
            transition={{ ease: "easeOut", duration: 0.5 }}
          />
          <defs>
            <linearGradient id="scanGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#ff2d55" />
            </linearGradient>
          </defs>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-5xl font-extrabold tabular-nums text-ink">
            {pct}
            <span className="text-2xl text-muted">%</span>
          </span>
          <span className="mt-1 text-xs font-medium text-muted">
            {t("scan.scanning")}
          </span>
        </div>
      </div>

      <p className="mt-8 text-sm font-medium text-proton">
        {progress?.phase ?? t("scan.preparing")}
      </p>
      <div className="mt-2 flex h-6 items-center gap-2 text-sm text-muted">
        <span className="text-xl">👻</span>
        {t("scan.found")}{" "}
        <span className="font-bold tabular-nums text-ink">
          {progress?.found ?? 0}
        </span>
        개
      </div>

      <button
        onClick={onCancel}
        className="mt-8 inline-flex items-center gap-2 rounded-xl border border-line bg-panel px-5 py-3 text-sm font-semibold text-muted transition-colors hover:border-danger/50 hover:text-danger"
      >
        <Square size={15} /> {t("scan.cancel")}
      </button>
    </div>
  );
}
