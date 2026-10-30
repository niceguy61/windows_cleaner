import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  CveReport,
  DeleteReport,
  DepTrace,
  DevEnvScan,
  DockerImage,
  DockerStatus,
  DriveInfo,
  DfEntry,
  FixReport,
  Ghost,
  HistoryEvent,
  QuarantineEntry,
  ScanProgress,
  ScoutResult,
  Settings,
  SystemStats,
  ThreatResult,
  ToolInfo,
  WslDistro,
} from "../types";

export const api = {
  getProfile: () => invoke<string>("get_profile"),

  scan: (
    profile?: string,
    thresholdMb?: number,
    roots?: string[],
    lang?: string,
  ) =>
    invoke<Ghost[]>("scan", {
      profile: profile ?? null,
      thresholdMb: thresholdMb ?? null,
      roots: roots && roots.length > 0 ? roots : null,
      lang: lang ?? null,
    }),

  cancelScan: () => invoke<void>("cancel_scan"),

  deleteGhosts: (ids: string[], permanent: boolean) =>
    invoke<DeleteReport>("delete_ghosts", { ids, permanent }),

  listQuarantine: () => invoke<QuarantineEntry[]>("list_quarantine"),

  restoreQuarantine: (scanId: string) =>
    invoke<number>("restore_quarantine", { scanId }),

  purgeQuarantine: (scanId: string) =>
    invoke<void>("purge_quarantine", { scanId }),

  reveal: (path: string) => invoke<void>("reveal", { path }),

  seedDemo: () => invoke<string[]>("seed_demo"),

  explainGhost: (id: string) => invoke<string>("explain_ghost", { id }),

  listDrives: () => invoke<DriveInfo[]>("list_drives"),

  getSettings: () => invoke<Settings>("get_settings"),

  addExclusion: (path: string) => invoke<Settings>("add_exclusion", { path }),

  removeExclusion: (path: string) =>
    invoke<Settings>("remove_exclusion", { path }),

  setThreshold: (thresholdMb: number) =>
    invoke<Settings>("set_threshold", { thresholdMb }),

  setScanRoots: (roots: string[]) =>
    invoke<Settings>("set_scan_roots", { roots }),

  setLanguage: (language: string) =>
    invoke<Settings>("set_language", { language }),

  setLlm: (
    baseUrl: string,
    apiKey: string,
    model: string,
    temperature?: number,
    maxTokens?: number,
  ) =>
    invoke<Settings>("set_llm", {
      baseUrl,
      apiKey,
      model,
      temperature: temperature ?? null,
      maxTokens: maxTokens ?? null,
    }),

  defenderAvailable: () => invoke<boolean>("defender_available"),

  virusScan: (ids: string[], useDefender: boolean) =>
    invoke<ThreatResult[]>("virus_scan", { ids, useDefender }),

  cveScan: (roots?: string[], maxDepth?: number) =>
    invoke<CveReport>("cve_scan", {
      roots: roots && roots.length > 0 ? roots : null,
      maxDepth: maxDepth ?? null,
    }),

  traceDep: (
    pkg: string,
    version: string,
    ecosystem: string,
    manifest: string,
    fixed: string | null,
    lang: string,
  ) =>
    invoke<DepTrace>("trace_dep", {
      package: pkg,
      version,
      ecosystem,
      manifest,
      fixed,
      lang,
    }),

  autofix: (
    manifest: string,
    ecosystem: string,
    pkg: string,
    fixed: string | null,
    parent: string | null,
    apply: boolean,
    lang: string,
  ) =>
    invoke<FixReport>("autofix", {
      manifest,
      ecosystem,
      package: pkg,
      fixed,
      parent,
      apply,
      lang,
    }),

  devenvScan: () => invoke<DevEnvScan>("devenv_scan"),
  devenvClean: (id: string) => invoke<string>("devenv_clean", { id }),
  toolchains: () => invoke<ToolInfo[]>("toolchains"),

  dockerStatus: () => invoke<DockerStatus>("docker_status"),
  dockerDf: () => invoke<DfEntry[]>("docker_df"),
  dockerStart: () => invoke<DockerStatus>("docker_start"),
  dockerPrune: (scope: string) => invoke<string>("docker_prune", { scope }),
  dockerImages: () => invoke<DockerImage[]>("docker_images"),
  dockerScout: (image: string) => invoke<ScoutResult>("docker_scout", { image }),
  wslStatus: () => invoke<WslDistro[]>("wsl_status"),

  systemStats: () => invoke<SystemStats>("system_stats"),
  historyList: (limit?: number) =>
    invoke<HistoryEvent[]>("history_list", { limit: limit ?? null }),
};

export async function pickFolder(): Promise<string | null> {
  const result = await open({ directory: true, multiple: false });
  if (typeof result === "string") return result;
  return null;
}

export function onScanProgress(cb: (p: ScanProgress) => void) {
  return listen<ScanProgress>("scan-progress", (e) => cb(e.payload));
}

export function formatBytes(bytes: number, digits = 1): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024)),
  );
  const value = bytes / Math.pow(1024, i);
  return `${value.toFixed(i === 0 ? 0 : digits)} ${units[i]}`;
}

export function formatDate(unix: number | null, lang = "ko"): string {
  if (!unix) return lang === "en" ? "unknown" : "알 수 없음";
  const d = new Date(unix * 1000);
  return d.toLocaleDateString(lang === "en" ? "en-US" : "ko-KR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

export function relativeAge(unix: number | null, lang = "ko"): string {
  if (!unix) return "";
  const days = Math.floor((Date.now() / 1000 - unix) / 86400);
  const en = lang === "en";
  if (days <= 0) return en ? "today" : "오늘";
  if (days === 1) return en ? "yesterday" : "어제";
  if (days < 30) return en ? `${days}d ago` : `${days}일 전`;
  if (days < 365) return en ? `${Math.floor(days / 30)}mo ago` : `${Math.floor(days / 30)}개월 전`;
  return en ? `${Math.floor(days / 365)}y ago` : `${Math.floor(days / 365)}년 전`;
}
