import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  ShieldAlert,
  Loader2,
  Bug,
  ExternalLink,
  PackageSearch,
  FileCode2,
  GitBranch,
  Wand2,
  AlertTriangle,
  Check,
} from "lucide-react";
import type { CveFinding, CveReport, DepTrace, FixReport } from "../types";
import { api } from "../lib/api";
import { useI18n } from "../i18n";

const SEV: Record<string, string> = {
  CRITICAL: "border-transparent bg-danger text-void",
  HIGH: "border-danger/50 bg-danger/5 text-danger",
  MODERATE: "border-amber/50 bg-amber/5 text-amber",
  MEDIUM: "border-amber/50 bg-amber/5 text-amber",
  LOW: "border-line2 bg-panel2 text-muted",
};

function sevClass(s: string | null): string {
  return (s && SEV[s]) || "border-line bg-panel text-faint";
}

interface Group {
  key: string;
  pkg: string;
  version: string;
  ecosystem: string;
  manifest: string;
  items: CveFinding[];
  topSev: string | null;
  recommended: string | null;
}

function verCmp(a: string, b: string): number {
  const ta = a.split(/[^0-9a-zA-Z]+/).filter(Boolean);
  const tb = b.split(/[^0-9a-zA-Z]+/).filter(Boolean);
  const n = Math.max(ta.length, tb.length);
  for (let i = 0; i < n; i++) {
    const x = ta[i];
    const y = tb[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const nx = Number(x);
    const ny = Number(y);
    const xn = !Number.isNaN(nx);
    const yn = !Number.isNaN(ny);
    if (xn && yn) {
      if (nx !== ny) return nx - ny;
    } else {
      const c = x.localeCompare(y);
      if (c !== 0) return c;
    }
  }
  return 0;
}

function sevRank(s: string | null): number {
  switch (s) {
    case "CRITICAL":
      return 4;
    case "HIGH":
      return 3;
    case "MODERATE":
    case "MEDIUM":
      return 2;
    case "LOW":
      return 1;
    default:
      return 0;
  }
}

function groupFindings(findings: CveFinding[]): Group[] {
  const map = new Map<string, Group>();
  for (const f of findings) {
    const key = `${f.ecosystem}:${f.package}@${f.version}|${f.manifest}`;
    let g = map.get(key);
    if (!g) {
      g = {
        key,
        pkg: f.package,
        version: f.version,
        ecosystem: f.ecosystem,
        manifest: f.manifest,
        items: [],
        topSev: f.severity,
        recommended: null,
      };
      map.set(key, g);
    }
    g.items.push(f);
  }
  const groups = [...map.values()];
  for (const g of groups) {
    g.topSev = g.items.reduce<string | null>(
      (acc, i) => (sevRank(i.severity) > sevRank(acc) ? i.severity : acc),
      null,
    );
    const fixeds = g.items.map((i) => i.fixed).filter((x): x is string => !!x);
    g.recommended = fixeds.reduce<string | null>(
      (acc, v) => (acc === null || verCmp(v, acc) > 0 ? v : acc),
      null,
    );
  }
  groups.sort(
    (a, b) =>
      sevRank(b.topSev) - sevRank(a.topSev) ||
      (b.recommended ? 1 : 0) - (a.recommended ? 1 : 0) ||
      b.items.length - a.items.length,
  );
  return groups;
}

const ECO: Record<string, { label: string; domain: string; color: string }> = {
  npm: { label: "Node.js", domain: "nodejs.org", color: "#5FA04E" },
  Go: { label: "Go", domain: "go.dev", color: "#00ADD8" },
  PyPI: { label: "Python", domain: "python.org", color: "#3776AB" },
  "crates.io": { label: "Rust", domain: "rust-lang.org", color: "#DEA584" },
  Maven: { label: "Java", domain: "maven.apache.org", color: "#C71A36" },
  NuGet: { label: ".NET", domain: "nuget.org", color: "#512BD4" },
};

function ecoMeta(e: string) {
  return ECO[e] ?? { label: e, domain: "", color: "#9aa4c0" };
}

function EcosystemIcon({ eco, size = 16 }: { eco: string; size?: number }) {
  const m = ecoMeta(eco);
  const [err, setErr] = useState(!m.domain);
  if (err) {
    return (
      <span
        className="flex h-4 w-4 items-center justify-center rounded text-[9px] font-bold"
        style={{ color: m.color, background: `${m.color}22` }}
      >
        {m.label.slice(0, 1)}
      </span>
    );
  }
  return (
    <img
      src={`https://www.google.com/s2/favicons?domain=${m.domain}&sz=64`}
      width={size}
      height={size}
      alt={m.label}
      onError={() => setErr(true)}
      className="rounded"
    />
  );
}

function TraceView({ tr }: { tr: DepTrace | "loading" | { error: string } }) {
  const { t } = useI18n();
  if (tr === "loading") {
    return (
      <span className="flex items-center gap-2 text-muted">
        <Loader2 size={13} className="animate-spin" /> {t("cve.tracingShort")}
      </span>
    );
  }
  if ("error" in tr) {
    return <span className="text-danger">{tr.error}</span>;
  }
  return (
    <div className="space-y-1">
      {tr.chain.length > 0 && (
        <p className="font-mono">
          {tr.chain.map((c, i) => (
            <span key={i}>
              {i > 0 && <span className="text-faint"> → </span>}
              <span
                className={i === tr.chain.length - 1 ? "text-danger" : "text-ink"}
              >
                {c}
              </span>
            </span>
          ))}
        </p>
      )}
      {tr.parent_recommended && (
        <p className="flex items-center gap-1.5 font-semibold text-safe">
          <Check size={13} />{" "}
          {t("cve.traceResolves", {
            p: tr.direct_parent ?? "",
            v: tr.parent_recommended,
          })}
        </p>
      )}
      {tr.parent_latest && !tr.parent_recommended && (
        <p className="text-muted">
          {t("cve.parentLatest", {
            p: tr.direct_parent ?? "",
            v: tr.parent_latest,
          })}
        </p>
      )}
      {tr.note && <p className="text-amber">{tr.note}</p>}
    </div>
  );
}

function FixReportView({ rep }: { rep: FixReport }) {
  const { t } = useI18n();
  return (
    <div className="space-y-1">
      <p className={`font-semibold ${rep.ok ? "text-safe" : "text-danger"}`}>
        {rep.message}
      </p>
      {rep.summary && <p className="text-muted">{rep.summary}</p>}
      {rep.changes.length > 0 && (
        <div className="max-h-40 overflow-y-auto rounded-lg border border-line bg-void/40 p-2">
          {rep.changes.map((c, i) => (
            <p key={i} className="font-mono text-xs text-muted">
              {c.name}: <span className="text-faint">{c.from}</span> →{" "}
              <span className="text-safe">{c.to}</span>
            </p>
          ))}
        </div>
      )}
      {rep.added.length > 0 && (
        <p className="text-xs text-safe">
          {t("cve.added")}: {rep.added.join(", ")}
        </p>
      )}
      {rep.removed.length > 0 && (
        <p className="text-xs text-danger">
          {t("cve.removed")}: {rep.removed.join(", ")}
        </p>
      )}
    </div>
  );
}

export function CvePanel({
  roots,
  scopeLabel,
}: {
  roots: string[];
  scopeLabel: string;
}) {
  const { t, lang } = useI18n();
  const [report, setReport] = useState<CveReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    setReport(null);
    try {
      const r = await api.cveScan(roots);
      setReport(r);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  const groups = report ? groupFindings(report.findings) : [];
  const [ecoFilter, setEcoFilter] = useState<string | null>(null);
  const [sevFilter, setSevFilter] = useState<string | null>(null);
  const [triage, setTriage] = useState<"all" | "urgent" | "fixable" | "nofix">(
    "all",
  );

  const ecosystems = useMemo(() => {
    const m = new Map<string, number>();
    for (const g of groups) m.set(g.ecosystem, (m.get(g.ecosystem) ?? 0) + g.items.length);
    return [...m.entries()].map(([eco, count]) => ({ eco, count }));
  }, [groups]);

  const shownGroups = useMemo(() => {
    let sg = groups;
    if (ecoFilter) sg = sg.filter((g) => g.ecosystem === ecoFilter);
    if (sevFilter) sg = sg.filter((g) => g.topSev === sevFilter);
    if (triage === "urgent")
      sg = sg.filter(
        (g) => (g.topSev === "CRITICAL" || g.topSev === "HIGH") && g.recommended,
      );
    else if (triage === "fixable") sg = sg.filter((g) => g.recommended);
    else if (triage === "nofix") sg = sg.filter((g) => !g.recommended);
    return sg;
  }, [groups, ecoFilter, sevFilter, triage]);

  const [traces, setTraces] = useState<
    Record<string, DepTrace | "loading" | { error: string }>
  >({});
  const [fixTarget, setFixTarget] = useState<{
    key: string;
    manifest: string;
    ecosystem: string;
    pkg: string;
    fixed: string | null;
    parent: string | null;
  } | null>(null);
  const [fixOpen, setFixOpen] = useState(false);
  const [fixBusy, setFixBusy] = useState(false);

  useEffect(() => {
    if (!fixOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !fixBusy) setFixOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fixOpen, fixBusy]);
  const [fixReports, setFixReports] = useState<Record<string, FixReport>>({});

  const doTrace = async (g: Group) => {
    setTraces((prev) => ({ ...prev, [g.key]: "loading" }));
    try {
      const res = await api.traceDep(
        g.pkg,
        g.version,
        g.ecosystem,
        g.manifest,
        g.recommended,
        lang,
      );
      setTraces((prev) => ({ ...prev, [g.key]: res }));
    } catch (e) {
      setTraces((prev) => ({ ...prev, [g.key]: { error: String(e) } }));
    }
  };

  const openFix = (g: Group) => {
    const trace = traces[g.key];
    const parent =
      trace && typeof trace === "object" && "chain" in trace && trace.chain.length > 0
        ? trace.chain[0].replace(/@[^@]*$/, "")
        : null;
    setFixTarget({
      key: g.key,
      manifest: g.manifest,
      ecosystem: g.ecosystem,
      pkg: g.pkg,
      fixed: g.recommended,
      parent,
    });
    setFixOpen(true);
  };

  const runFix = async () => {
    if (!fixTarget) return;
    setFixBusy(true);
    try {
      const res = await api.autofix(
        fixTarget.manifest,
        fixTarget.ecosystem,
        fixTarget.pkg,
        fixTarget.fixed,
        fixTarget.parent,
        true,
        lang,
      );
      setFixReports((prev) => ({ ...prev, [fixTarget.key]: res }));
    } catch (e) {
      setFixReports((prev) => ({
        ...prev,
        [fixTarget.key]: {
          applied: true,
          ok: false,
          ecosystem: fixTarget.ecosystem,
          commands: [],
          summary: "",
          changes: [],
          added: [],
          removed: [],
          message: String(e),
          raw: "",
        },
      }));
    } finally {
      setFixBusy(false);
      setFixOpen(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="border-b border-line px-8 py-5">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-ink">
              <ShieldAlert size={22} className="text-danger" /> {t("cve.title")}
            </h1>
            <p className="mt-1 text-sm text-muted">{t("cve.desc")}</p>
          </div>
          <button
            onClick={run}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl bg-danger px-6 py-3 text-sm font-bold text-white transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
          >
            {loading ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <PackageSearch size={17} />
            )}
            {report ? t("cve.rescan") : t("cve.scan")}
          </button>
        </div>
        <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-line bg-panel px-3 py-1.5 text-xs text-muted">
          <span className="h-2 w-2 rounded-full bg-proton" /> {t("cve.scope")}:{" "}
          {scopeLabel}
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-8 py-6">
        {loading && (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-muted">
            <Loader2 size={28} className="animate-spin text-proton" />
            <p className="text-sm">{t("cve.tracing")}</p>
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
            {error}
          </div>
        )}

        {report && !loading && (
          <>
            <div className="grid grid-cols-4 gap-3">
              <Stat label={t("cve.manifests")} value={report.manifests.length} />
              <Stat label={t("cve.dependencies")} value={report.dependency_count} />
              <Stat label={t("cve.vulns")} value={report.unique_vulns} accent="#f87171" />
              <Stat
                label={t("cve.time")}
                value={`${(report.duration_ms / 1000).toFixed(1)}s`}
              />
            </div>

            {report.dependency_count === 0 && (
              <div className="mt-10 flex flex-col items-center text-center">
                <FileCode2 size={44} className="text-line" strokeWidth={1.2} />
                <p className="mt-4 text-sm font-semibold text-ink">
                  {t("cve.noManifest")}
                </p>
                <p className="mt-1 text-xs text-muted">{t("cve.noManifestHint")}</p>
              </div>
            )}

            {report.dependency_count > 0 && groups.length === 0 && (
              <div className="mt-10 flex flex-col items-center text-center">
                <ShieldAlert size={44} className="text-safe" strokeWidth={1.4} />
                <p className="mt-4 text-sm font-semibold text-ink">{t("cve.none")}</p>
                <p className="mt-1 text-xs text-muted">
                  {t("cve.checked", { n: report.dependency_count })}
                </p>
              </div>
            )}

            {report.findings.length > 0 && (
              <div className="mt-5 flex flex-wrap items-center gap-2">
                {(
                  [
                    ["all", t("cve.triage.all")],
                    ["urgent", t("cve.triage.urgent")],
                    ["fixable", t("cve.triage.fixable")],
                    ["nofix", t("cve.triage.nofix")],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    onClick={() => setTriage(k)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                      triage === k
                        ? "border-proton/40 bg-proton/15 text-proton"
                        : "border-line bg-panel text-muted hover:text-ink"
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <span className="mx-1 h-4 w-px bg-line" />
                {["CRITICAL", "HIGH", "MODERATE", "LOW"].map((s) => (
                  <button
                    key={s}
                    onClick={() => setSevFilter(sevFilter === s ? null : s)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-bold transition-colors ${
                      sevFilter === s
                        ? sevClass(s)
                        : "border-line bg-panel text-muted hover:text-ink"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            {ecosystems.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setEcoFilter(null)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    ecoFilter === null
                      ? "border-gb/60 bg-gb/15 text-ink"
                      : "border-line bg-panel text-muted hover:text-ink"
                  }`}
                >
                  {t("cve.all")}
                </button>
                {ecosystems.map(({ eco, count }) => {
                  const active = ecoFilter === eco;
                  const m = ecoMeta(eco);
                  return (
                    <button
                      key={eco}
                      onClick={() => setEcoFilter(active ? null : eco)}
                      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? "border-gb/60 bg-gb/15 text-ink"
                          : "border-line bg-panel text-muted hover:text-ink"
                      }`}
                    >
                      <EcosystemIcon eco={eco} />
                      {m.label}
                      <span
                        className="rounded-full px-1.5 text-xs font-bold"
                        style={{ background: `${m.color}22`, color: m.color }}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="mt-5 space-y-3">
              <AnimatePresence>
                {shownGroups.map((g) => (
                  <motion.div
                    key={g.key}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="overflow-hidden rounded-2xl border border-line bg-panel"
                  >
                    <div className="flex items-center gap-3 border-b border-line px-4 py-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-void text-danger">
                        <Bug size={17} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-ink">
                          {g.pkg}{" "}
                          <span className="font-mono text-xs text-muted">
                            {g.version}
                          </span>
                        </p>
                        <p className="truncate text-xs text-faint">
                          {g.ecosystem} · {g.manifest}
                        </p>
                        {g.recommended && (
                          <p className="mt-0.5 text-xs font-semibold text-safe">
                            {t("cve.updateTo", { v: g.recommended })}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-2">
                        <span
                          className={`rounded-full border px-2.5 py-1 text-xs font-bold ${sevClass(g.topSev)}`}
                        >
                          {g.topSev ?? "UNKNOWN"} · {g.items.length}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => doTrace(g)}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-proton hover:bg-proton/10"
                          >
                            <GitBranch size={12} /> {t("cve.trace")}
                          </button>
                          <button
                            onClick={() => openFix(g)}
                            className="inline-flex items-center gap-1 rounded-md border border-proton/40 bg-proton/15 px-2 py-0.5 text-xs font-bold text-proton hover:bg-proton/25"
                          >
                            <Wand2 size={12} /> {t("cve.patch")}
                          </button>
                        </div>
                      </div>
                    </div>
                    {traces[g.key] && (
                      <div className="border-b border-line bg-void/40 px-4 py-3 text-xs">
                        <TraceView tr={traces[g.key]} />
                      </div>
                    )}
                    {fixReports[g.key] && (
                      <div className="border-b border-line bg-void/40 px-4 py-3 text-xs">
                        <FixReportView rep={fixReports[g.key]} />
                      </div>
                    )}
                    <div className="divide-y divide-line/60">
                      {g.items.map((f) => (
                        <button
                          key={f.vuln_id}
                          onClick={() => openUrl(f.url).catch(() => {})}
                          className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-panel2/50"
                        >
                          <span
                            className={`mt-0.5 shrink-0 rounded-md border px-1.5 py-0.5 text-xs font-bold ${sevClass(f.severity)}`}
                          >
                            {f.severity ?? "?"}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5 text-sm font-medium text-ink">
                              {f.cve ?? f.vuln_id}
                              <ExternalLink size={12} className="text-faint" />
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-muted">
                              {f.summary || f.vuln_id}
                            </span>
                            {f.fixed && (
                              <span className="mt-0.5 block text-xs font-medium text-safe">
                                {t("cve.fixedIn", { v: f.fixed })}
                              </span>
                            )}
                          </span>
                        </button>
                      ))}
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>

            {report.errors.length > 0 && (
              <div className="mt-5 rounded-xl border border-amber/30 bg-amber/5 p-3 text-xs text-amber">
                {report.errors.map((e, i) => (
                  <p key={i}>{e}</p>
                ))}
              </div>
            )}
          </>
        )}

        {!report && !loading && !error && (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <ShieldAlert size={48} className="text-line" strokeWidth={1.2} />
            <p className="mt-4 text-sm text-faint">{t("cve.startHint")}</p>
          </div>
        )}
      </div>

      <AnimatePresence>
        {fixOpen && fixTarget && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-void/70 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={t("cve.confirmTitle")}
              initial={{ opacity: 0, scale: 0.94, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 320, damping: 28 }}
              className="w-[480px] max-w-[92vw] rounded-3xl border border-line bg-panel3 p-6 shadow-2xl"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber/40 bg-amber/10 text-amber">
                  <AlertTriangle size={20} />
                </span>
                <h2 className="text-lg font-bold text-ink">
                  {t("cve.confirmTitle")}
                </h2>
              </div>
              <p className="mt-4 text-sm text-muted">
                {t("cve.confirmBody", {
                  manifest: fixTarget.manifest,
                  eco: fixTarget.ecosystem,
                })}
              </p>
              <p className="mt-3 rounded-xl border border-amber/30 bg-amber/10 p-3 text-xs text-amber">
                {t("cve.confirmWarn")}
              </p>
              <div className="mt-5 flex justify-end gap-3">
                <button
                  autoFocus
                  onClick={() => setFixOpen(false)}
                  disabled={fixBusy}
                  className="rounded-xl border border-line bg-panel px-5 py-3 text-sm font-semibold text-muted hover:text-ink"
                >
                  {t("cve.no")}
                </button>
                <button
                  onClick={runFix}
                  disabled={fixBusy}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber px-6 py-3 text-sm font-bold text-void hover:brightness-110 disabled:opacity-60"
                >
                  {fixBusy ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Wand2 size={15} />
                  )}{" "}
                  {t("cve.yesPatch")}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Stat({
  label,
  value,
  accent,
}: {
  label: string;
  value: number | string;
  accent?: string;
}) {
  return (
    <div className="rounded-2xl border border-line bg-panel2/40 px-4 py-3">
      <p className="text-xs font-medium uppercase tracking-wide text-faint">
        {label}
      </p>
      <p
        className="mt-0.5 text-xl font-bold tabular-nums text-ink"
        style={accent ? { color: accent } : undefined}
      >
        {value}
      </p>
    </div>
  );
}
