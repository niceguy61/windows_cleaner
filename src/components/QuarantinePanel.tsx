import { useState } from "react";
import { motion } from "framer-motion";
import { ArchiveRestore, Trash2, Archive, RefreshCw } from "lucide-react";
import type { QuarantineEntry } from "../types";
import { formatBytes } from "../lib/api";
import { useI18n } from "../i18n";
import { ConfirmModal } from "./ConfirmModal";

export function QuarantinePanel({
  entries,
  onRestore,
  onPurge,
  onRefresh,
}: {
  entries: QuarantineEntry[];
  onRestore: (scanId: string) => void;
  onPurge: (scanId: string) => void;
  onRefresh: () => void;
}) {
  const { t, lang } = useI18n();
  const locale = lang === "ko" ? "ko-KR" : "en-US";
  const [purgeTarget, setPurgeTarget] = useState<QuarantineEntry | null>(null);

  return (
    <div className="flex h-full flex-col px-8 py-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink">{t("quar.title")}</h1>
          <p className="mt-1 text-sm text-muted">{t("quar.desc")}</p>
        </div>
        <button
          onClick={onRefresh}
          className="inline-flex items-center gap-2 rounded-xl border border-line bg-panel px-4 py-2.5 text-sm font-semibold text-muted transition-colors hover:text-ink"
        >
          <RefreshCw size={15} /> {t("quar.refresh")}
        </button>
      </div>

      <div className="mt-6 flex-1 space-y-3 overflow-y-auto pr-1">
        {entries.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <Archive size={48} className="text-line" strokeWidth={1.2} />
            <p className="mt-4 text-sm text-faint">{t("quar.empty")}</p>
          </div>
        )}

        {entries.map((e) => (
          <motion.div
            key={e.scan_id}
            layout
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center gap-4 rounded-2xl border border-line bg-panel p-4"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-void text-proton">
              <Archive size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-mono text-sm text-ink">
                {e.scan_id.slice(0, 8)}
              </p>
              <p className="mt-0.5 text-xs text-muted">
                {new Date(e.created * 1000).toLocaleString(locale)} ·{" "}
                {t("quar.itemCount", { n: e.item_count })}
              </p>
            </div>
            <span className="text-base font-bold tabular-nums text-ink">
              {formatBytes(e.total_size)}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => onRestore(e.scan_id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-safe/30 bg-safe/10 px-3 py-2 text-xs font-semibold text-safe transition-colors hover:bg-safe/20"
              >
                <ArchiveRestore size={14} /> {t("quar.restore")}
              </button>
              <button
                onClick={() => setPurgeTarget(e)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-muted transition-colors hover:border-danger/40 hover:text-danger"
              >
                <Trash2 size={14} /> {t("quar.purge")}
              </button>
            </div>
          </motion.div>
        ))}
      </div>

      <ConfirmModal
        open={purgeTarget !== null}
        title={t("quar.purgeTitle")}
        body={
          purgeTarget
            ? t("quar.purgeBody", {
                n: purgeTarget.item_count,
                size: formatBytes(purgeTarget.total_size),
              })
            : ""
        }
        yes={t("quar.purgeYes")}
        no={t("confirm.cancel")}
        danger
        onClose={() => setPurgeTarget(null)}
        onYes={() => {
          if (purgeTarget) onPurge(purgeTarget.scan_id);
          setPurgeTarget(null);
        }}
      />
    </div>
  );
}
