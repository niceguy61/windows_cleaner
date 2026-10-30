import { useState, type MouseEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  FileArchive,
  FolderX,
  Link2Off,
  Timer,
  History,
  FolderOpen,
  ExternalLink,
  AlertTriangle,
  Sparkles,
  Loader2,
  ChevronDown,
} from "lucide-react";
import type { Ghost, GhostKind } from "../types";
import { RiskBadge, riskAccent } from "./RiskBadge";
import { formatBytes, formatDate, relativeAge } from "../lib/api";
import { api } from "../lib/api";
import { useI18n } from "../i18n";

const ICONS: Record<GhostKind, typeof FileArchive> = {
  large_file: FileArchive,
  orphan_app_data: FolderX,
  broken_shortcut: Link2Off,
  temp_file: Timer,
  empty_folder: FolderOpen,
  orphan_startup: AlertTriangle,
  windows_old: History,
  old_download: FileArchive,
};

export function GhostCard({
  ghost,
  selected,
  onToggle,
  onReveal,
}: {
  ghost: Ghost;
  selected: boolean;
  onToggle: (id: string) => void;
  onReveal: (path: string) => void;
}) {
  const { t, lang } = useI18n();
  const Icon = ICONS[ghost.kind] ?? FileArchive;
  const accent = riskAccent(ghost.risk);

  const [detailOpen, setDetailOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiText, setAiText] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const askAi = async (e: MouseEvent) => {
    e.stopPropagation();
    setAiOpen((v) => !v);
    if (aiText || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const text = await api.explainGhost(ghost.id);
      setAiText(text);
    } catch (err) {
      setAiError(String(err));
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.22 }}
      className={`group relative overflow-hidden rounded-2xl border bg-panel transition-colors ${
        selected ? "border-proton/50 bg-panel2" : "border-line hover:border-line/80"
      }`}
    >
      <span
        className="absolute left-0 top-0 h-full w-1.5"
        style={{ backgroundColor: accent, opacity: selected ? 1 : 0.5 }}
      />

      <div
        onClick={() => onToggle(ghost.id)}
        className="flex cursor-pointer items-center gap-4 p-4 pl-5 hover:bg-panel2/50"
      >
        <Checkbox checked={selected} />

        <div
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-void"
          style={{ color: accent }}
        >
          <Icon size={22} strokeWidth={2} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate font-semibold text-ink">{ghost.name}</p>
            <span className="shrink-0 rounded-md bg-void px-1.5 py-0.5 text-xs font-medium text-faint">
              {t(`kind.${ghost.kind}`)}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-muted">{ghost.reason}</p>
          <p
            className="mt-1 truncate font-mono text-xs text-faint"
            title={ghost.path}
          >
            {ghost.path}
          </p>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-2">
          <span className="text-lg font-bold tabular-nums text-ink">
            {formatBytes(ghost.size)}
          </span>
          <RiskBadge risk={ghost.risk} compact />
          <div className="flex items-center gap-1.5 text-xs text-faint">
            {ghost.modified != null && (
              <span title={formatDate(ghost.modified, lang)}>
                {relativeAge(ghost.modified, lang)}
              </span>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                setDetailOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-muted hover:bg-panel2"
            >
              <ChevronDown
                size={13}
                className={`transition-transform ${detailOpen ? "rotate-180" : ""}`}
              />
            </button>
            <button
              onClick={askAi}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-amber hover:bg-amber/10"
            >
              <Sparkles size={12} /> {t("ghost.aiExplain")}
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onReveal(ghost.path);
              }}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-proton hover:bg-proton/10"
            >
              <ExternalLink size={12} /> {t("ghost.open")}
            </button>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {detailOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden border-t border-line bg-void/30"
          >
            <div className="space-y-1 px-5 py-3 text-xs">
              <p className="text-muted">{ghost.reason}</p>
              <p className="break-all font-mono text-faint">{ghost.path}</p>
              <p className="text-faint">
                {t(`kind.${ghost.kind}`)} ·{" "}
                {t("ghost.files", { n: ghost.file_count })}
                {ghost.modified != null
                  ? ` · ${formatDate(ghost.modified, lang)}`
                  : ""}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {aiOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden border-t border-line bg-void/40"
          >
            <div className="flex gap-3 px-5 py-3.5">
              <Sparkles size={16} className="mt-0.5 shrink-0 text-amber" />
              <div className="min-w-0 flex-1 text-sm leading-relaxed">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-amber">
                  {t("ghost.aiTitle")}
                </p>
                {aiLoading && (
                  <span className="flex items-center gap-2 text-muted">
                    <Loader2 size={14} className="animate-spin" />
                    {t("ghost.aiLoading")}
                  </span>
                )}
                {aiError && <span className="text-danger">{aiError}</span>}
                {aiText && (
                  <p className="whitespace-pre-wrap text-muted">{aiText}</p>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function Checkbox({ checked }: { checked: boolean }) {
  return (
    <div
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 transition-colors ${
        checked ? "border-proton bg-proton" : "border-line bg-void"
      }`}
    >
      {checked && (
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none">
          <path
            d="M5 13l4 4L19 7"
            stroke="white"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </div>
  );
}
