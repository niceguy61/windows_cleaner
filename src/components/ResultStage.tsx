import { motion } from "framer-motion";
import { CheckCircle2, RotateCcw, ScanLine, Archive, XCircle } from "lucide-react";
import type { DeleteReport } from "../types";
import { formatBytes } from "../lib/api";
import { useI18n } from "../i18n";

export function ResultStage({
  report,
  onRescan,
  onOpenQuarantine,
  onUndo,
}: {
  report: DeleteReport;
  onRescan: () => void;
  onOpenQuarantine: () => void;
  onUndo: (scanId: string) => void;
}) {
  const { t } = useI18n();
  const okCount = report.items.filter((i) => i.ok).length;

  return (
    <div className="flex h-full flex-col items-center justify-center px-8 text-center">
      <motion.div
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 18 }}
        className="relative flex h-32 w-32 items-center justify-center rounded-full border-2 border-safe/40 bg-safe/10"
      >
        <CheckCircle2 size={64} className="text-safe" strokeWidth={1.5} />
      </motion.div>

      <h1 className="mt-8 text-4xl font-extrabold tracking-tight text-ink">
        {report.quarantined ? t("result.done") : t("result.donePermanent")}
      </h1>

      <div className="mt-8 flex items-stretch gap-4">
        <Stat label={t("result.reclaimed")} value={formatBytes(report.reclaimed)} accent="#34d399" />
        <Stat label={t("result.exorcised")} value={`${okCount}`} accent="#38bdf8" />
        {report.failed > 0 && (
          <Stat label={t("result.failed")} value={`${report.failed}`} accent="#f87171" />
        )}
      </div>

      {report.quarantined && (
        <p className="mt-6 flex items-center gap-2 text-sm text-muted">
          <Archive size={15} className="text-proton" />
          {t("result.quarantineNote")}
        </p>
      )}

      {report.items.some((i) => !i.ok) && (
        <div className="mt-6 max-h-32 w-full max-w-xl overflow-y-auto rounded-2xl border border-line bg-panel p-3 text-left">
          {report.items
            .filter((i) => !i.ok)
            .map((i, idx) => (
              <div
                key={idx}
                className="flex items-start gap-2 border-b border-line/60 py-1.5 text-xs last:border-0"
              >
                <XCircle size={13} className="mt-0.5 shrink-0 text-danger" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-faint">{i.path}</span>
                  <span className="text-danger">{i.message}</span>
                </span>
              </div>
            ))}
        </div>
      )}

      <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
        <button
          onClick={onRescan}
          className="inline-flex items-center gap-2 rounded-2xl bg-gb px-6 py-3.5 text-base font-bold text-white shadow-[0_0_30px_-10px_rgba(255,45,85,0.8)] transition-all hover:bg-gbdark active:scale-[0.98]"
        >
          <ScanLine size={19} /> {t("result.rescan")}
        </button>
        {report.quarantined && (
          <>
            <button
              onClick={() => onUndo(report.scan_id)}
              className="inline-flex items-center gap-2 rounded-2xl border border-line bg-panel px-6 py-3.5 text-base font-semibold text-ink transition-colors hover:bg-panel2"
            >
              <RotateCcw size={18} /> {t("result.undo")}
            </button>
            <button
              onClick={onOpenQuarantine}
              className="inline-flex items-center gap-2 rounded-2xl border border-line bg-panel px-6 py-3.5 text-base font-semibold text-muted transition-colors hover:text-ink"
            >
              <Archive size={18} /> {t("result.quarantine")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent: string;
}) {
  return (
    <div className="min-w-[128px] rounded-2xl border border-line bg-panel px-5 py-4">
      <p className="text-[11px] font-medium uppercase tracking-wide text-faint">
        {label}
      </p>
      <p
        className="mt-1 text-2xl font-extrabold tabular-nums"
        style={{ color: accent }}
      >
        {value}
      </p>
    </div>
  );
}
