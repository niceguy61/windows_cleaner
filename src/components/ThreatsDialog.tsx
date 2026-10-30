import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ShieldCheck,
  ShieldAlert,
  Loader2,
  ScanSearch,
  Bug,
} from "lucide-react";
import type { ThreatResult } from "../types";
import { useI18n } from "../i18n";

export function ThreatsDialog({
  open,
  defenderOk,
  scanning,
  results,
  error,
  onClose,
  onRun,
}: {
  open: boolean;
  defenderOk: boolean;
  scanning: boolean;
  results: ThreatResult[] | null;
  error: string | null;
  onClose: () => void;
  onRun: (useDefender: boolean) => void;
}) {
  const { t } = useI18n();
  const [useDefender, setUseDefender] = useState(true);
  const threats = results?.filter((r) => r.status !== "clean") ?? [];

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
            className="flex max-h-[80vh] w-[600px] max-w-[92vw] flex-col overflow-hidden rounded-3xl border border-line bg-panel shadow-2xl"
          >
            <div className="flex items-center gap-3 border-b border-line px-7 py-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-void text-proton">
                <ShieldCheck size={20} />
              </span>
              <div>
                <h2 className="text-lg font-extrabold text-ink">{t("threat.title")}</h2>
                <p className="text-xs text-muted">{t("threat.desc")}</p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-7 py-5">
              <label
                className={`flex items-center gap-3 rounded-2xl border p-4 ${
                  defenderOk
                    ? "border-line"
                    : "border-line opacity-60"
                }`}
              >
                <input
                  type="checkbox"
                  checked={useDefender && defenderOk}
                  disabled={!defenderOk}
                  onChange={(e) => setUseDefender(e.target.checked)}
                  className="h-5 w-5 accent-proton"
                />
                <span className="flex-1">
                  <span className="block text-sm font-semibold text-ink">
                    {t("threat.defender")}
                  </span>
                  <span className="block text-xs text-faint">
                    {defenderOk
                      ? t("threat.defenderOn")
                      : t("threat.defenderOff")}
                  </span>
                </span>
              </label>
              <p className="mt-2 text-[11px] text-faint">
                {t("threat.heuristicNote")}
              </p>

              {scanning && (
                <div className="mt-6 flex items-center justify-center gap-2 py-8 text-muted">
                  <Loader2 size={18} className="animate-spin" />
                  {t("threat.scanning")}
                </div>
              )}

              {error && (
                <p className="mt-6 text-sm text-danger">{error}</p>
              )}

              {results && !scanning && (
                <div className="mt-6">
                  {threats.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 py-8 text-center">
                      <ShieldCheck size={40} className="text-safe" />
                      <p className="text-sm font-semibold text-ink">
                        {t("threat.none")}
                      </p>
                      <p className="text-xs text-faint">
                        {t("threat.done", { n: results.length })}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <p className="flex items-center gap-2 text-sm font-bold text-danger">
                        <ShieldAlert size={16} />{" "}
                        {t("threat.found", { n: threats.length })}
                      </p>
                      {threats.map((th, i) => (
                        <div
                          key={i}
                          className="rounded-xl border border-danger/25 bg-danger/5 p-3"
                        >
                          <div className="flex items-center gap-2">
                            <Bug size={14} className="text-danger" />
                            <span className="rounded-md bg-void px-1.5 py-0.5 text-[10px] font-bold text-danger">
                              {th.engine}
                            </span>
                            <span className="text-xs font-semibold text-ink">
                              {th.status === "threat"
                                ? t("threat.threat")
                                : t("threat.suspicious")}
                            </span>
                          </div>
                          <p className="mt-1.5 truncate font-mono text-[11px] text-faint">
                            {th.path}
                          </p>
                          <p className="mt-1 text-xs text-danger">{th.detail}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-line bg-panel2/50 px-7 py-5">
              <button
                onClick={onClose}
                className="rounded-xl border border-line bg-panel px-5 py-3 text-sm font-semibold text-muted transition-colors hover:text-ink"
              >
                {t("threat.close")}
              </button>
              <button
                onClick={() => onRun(useDefender && defenderOk)}
                disabled={scanning}
                className="inline-flex items-center gap-2 rounded-xl bg-proton px-6 py-3 text-sm font-bold text-void transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
              >
                <ScanSearch size={17} />{" "}
                {results ? t("threat.rescan") : t("threat.start")}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
