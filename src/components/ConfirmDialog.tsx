import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { ShieldCheck, TriangleAlert } from "lucide-react";
import type { Ghost } from "../types";
import { formatBytes } from "../lib/api";
import { useI18n } from "../i18n";

export function ConfirmDialog({
  open,
  ghosts,
  onCancel,
  onConfirm,
  busy,
}: {
  open: boolean;
  ghosts: Ghost[];
  onCancel: () => void;
  onConfirm: (permanent: boolean) => void;
  busy: boolean;
}) {
  const { t } = useI18n();
  const [permanent, setPermanent] = useState(false);
  const total = ghosts.reduce((s, g) => s + g.size, 0);
  const files = ghosts.reduce((s, g) => s + g.file_count, 0);
  const dangerCount = ghosts.filter((g) => g.risk === "danger").length;

  useEffect(() => {
    if (open) setPermanent(false);
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-void/70 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className="w-[520px] max-w-[92vw] overflow-hidden rounded-3xl border border-line bg-panel shadow-2xl"
          >
            <div className="border-b border-line px-7 py-6">
              <h2 className="text-xl font-bold text-ink">
                👻 {t("confirm.title", { n: ghosts.length })}
              </h2>
              <p className="mt-1 text-sm text-muted">
                {t("confirm.summary", {
                  size: formatBytes(total),
                  files: files.toLocaleString(),
                })}
              </p>
            </div>

            <div className="max-h-44 overflow-y-auto border-b border-line px-7 py-3">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-faint">
                {t("confirm.preview")}
              </p>
              {ghosts.slice(0, 60).map((g) => (
                <div key={g.id} className="flex items-center gap-2 py-0.5 text-xs">
                  <span className="min-w-0 flex-1 truncate text-muted">
                    {g.name}
                  </span>
                  <span className="shrink-0 tabular-nums text-faint">
                    {formatBytes(g.size)}
                  </span>
                </div>
              ))}
              {ghosts.length > 60 && (
                <p className="py-0.5 text-xs text-faint">
                  +{ghosts.length - 60}…
                </p>
              )}
            </div>

            <div className="px-7 py-6">
              {dangerCount > 0 && (
                <div className="mb-4 flex items-start gap-3 rounded-2xl border border-danger/30 bg-danger/10 p-4">
                  <TriangleAlert className="mt-0.5 shrink-0 text-danger" size={20} />
                  <p className="text-sm leading-relaxed text-danger">
                    {t("confirm.dangerWarn", { n: dangerCount })}
                  </p>
                </div>
              )}
              <div className="flex items-start gap-3 rounded-2xl border border-safe/25 bg-safe/10 p-4">
                <ShieldCheck className="mt-0.5 shrink-0 text-safe" size={20} />
                <p className="text-sm leading-relaxed text-muted">
                  {t("confirm.quarantineNote")}
                </p>
              </div>

              <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-4 transition-colors hover:bg-panel2">
                <input
                  type="checkbox"
                  checked={permanent}
                  onChange={(e) => setPermanent(e.target.checked)}
                  className="mt-0.5 h-5 w-5 accent-danger"
                />
                <span>
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-danger">
                    <TriangleAlert size={15} /> {t("confirm.permanent")}
                  </span>
                  <span className="mt-0.5 block text-xs text-faint">
                    {t("confirm.permanentHint")}
                  </span>
                </span>
              </label>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-line bg-panel2/50 px-7 py-5">
              <button
                autoFocus
                onClick={onCancel}
                disabled={busy}
                className="rounded-xl border border-line bg-panel px-5 py-3 text-sm font-semibold text-muted transition-colors hover:text-ink"
              >
                {t("confirm.cancel")}
              </button>
              <button
                onClick={() => onConfirm(permanent)}
                disabled={busy}
                className={`rounded-xl px-6 py-3 text-sm font-bold text-white transition-all active:scale-[0.98] disabled:opacity-60 ${
                  permanent
                    ? "bg-danger hover:brightness-110"
                    : "bg-gb hover:bg-gbdark"
                }`}
              >
                {busy
                  ? t("confirm.busy")
                  : permanent
                    ? t("confirm.permBtn")
                    : t("confirm.exorciseBtn", { n: ghosts.length })}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
