import { useEffect, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";

export function ConfirmModal({
  open,
  title,
  body,
  yes,
  no,
  danger,
  onYes,
  onClose,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  yes: string;
  no: string;
  danger?: boolean;
  onYes: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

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
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className="w-[480px] max-w-[92vw] rounded-3xl border border-line bg-panel3 p-6 shadow-2xl"
          >
            <h2 className="text-lg font-bold text-ink">{title}</h2>
            <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-muted">
              {body}
            </div>
            <div className="mt-5 flex justify-end gap-3">
              <button
                autoFocus
                onClick={onClose}
                className="rounded-xl border border-line bg-panel px-5 py-3 text-sm font-semibold text-muted transition-colors hover:text-ink"
              >
                {no}
              </button>
              <button
                onClick={onYes}
                className={`rounded-xl px-6 py-3 text-sm font-bold text-white transition-all active:scale-[0.98] ${
                  danger ? "bg-danger hover:brightness-110" : "bg-gb hover:bg-gbdark"
                }`}
              >
                {yes}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
