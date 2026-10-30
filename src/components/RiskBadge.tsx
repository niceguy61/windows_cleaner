import type { RiskLevel } from "../types";
import { useI18n } from "../i18n";

const STYLES: Record<
  RiskLevel,
  { dot: string; text: string; bg: string; border: string }
> = {
  safe: {
    dot: "bg-safe",
    text: "text-safe",
    bg: "bg-safe/10",
    border: "border-safe/30",
  },
  caution: {
    dot: "bg-amber",
    text: "text-amber",
    bg: "bg-amber/10",
    border: "border-amber/30",
  },
  danger: {
    dot: "bg-danger",
    text: "text-danger",
    bg: "bg-danger/10",
    border: "border-danger/30",
  },
};

export function RiskBadge({
  risk,
  compact = false,
}: {
  risk: RiskLevel;
  compact?: boolean;
}) {
  const s = STYLES[risk];
  const { t } = useI18n();
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border ${s.border} ${s.bg} ${s.text} px-2.5 py-1 text-xs font-semibold`}
    >
      <span className={`h-2 w-2 rounded-full ${s.dot}`} />
      {!compact && t(`risk.${risk}`)}
    </span>
  );
}

export function riskAccent(risk: RiskLevel): string {
  return risk === "safe" ? "#34d399" : risk === "caution" ? "#fbbf24" : "#f87171";
}
