export type GhostKind =
  | "large_file"
  | "orphan_app_data"
  | "broken_shortcut"
  | "temp_file"
  | "empty_folder"
  | "orphan_startup"
  | "windows_old"
  | "old_download";

export type RiskLevel = "safe" | "caution" | "danger";

export interface Ghost {
  id: string;
  kind: GhostKind;
  name: string;
  path: string;
  size: number;
  file_count: number;
  is_dir: boolean;
  risk: RiskLevel;
  confidence: number;
  reason: string;
  modified: number | null;
}

export interface ScanProgress {
  phase: string;
  current_path: string;
  scanned_files: number;
  found: number;
  percent: number;
}

export interface DeleteOutcome {
  id: string;
  path: string;
  size: number;
  ok: boolean;
  message: string;
}

export interface DeleteReport {
  scan_id: string;
  quarantined: boolean;
  items: DeleteOutcome[];
  reclaimed: number;
  failed: number;
}

export interface QuarantineEntry {
  scan_id: string;
  created: number;
  item_count: number;
  total_size: number;
  dir: string;
}

export interface DriveInfo {
  mount: string;
  label: string;
  total: number;
  free: number;
  removable: boolean;
  fs: string;
  used_percent: number;
}

export interface Settings {
  exclusions: string[];
  large_file_threshold_mb: number;
  scan_roots: string[];
  language: string;
  llm_base_url: string;
  llm_api_key: string;
  llm_model: string;
  llm_temperature: number;
  llm_max_tokens: number;
}

export interface ThreatResult {
  path: string;
  engine: string;
  status: string;
  detail: string;
}

export interface CveFinding {
  package: string;
  version: string;
  ecosystem: string;
  manifest: string;
  vuln_id: string;
  cve: string | null;
  aliases: string[];
  summary: string;
  severity: string | null;
  fixed: string | null;
  url: string;
}

export interface CveReport {
  manifests: string[];
  dependency_count: number;
  unique_vulns: number;
  findings: CveFinding[];
  errors: string[];
  duration_ms: number;
}

export interface FixChange {
  name: string;
  from: string;
  to: string;
}

export interface FixReport {
  applied: boolean;
  ok: boolean;
  ecosystem: string;
  commands: string[];
  summary: string;
  changes: FixChange[];
  added: string[];
  removed: string[];
  message: string;
  raw: string;
}

export interface GpuStat {
  name: string;
  util: number;
  mem_used: number;
  mem_total: number;
}

export interface SystemStats {
  cpu_percent: number;
  cpu_count: number;
  mem_used: number;
  mem_total: number;
  swap_used: number;
  swap_total: number;
  gpus: GpuStat[];
  disks: DriveInfo[];
}

export interface HistoryEvent {
  id: number;
  kind: string;
  summary: string;
  reclaimed: number;
  created_at: number;
}

export interface CacheTarget {
  id: string;
  label: string;
  tool: string;
  path: string;
  size: number;
  exists: boolean;
  cleanable: boolean;
  command: string | null;
}

export interface DevEnvScan {
  targets: CacheTarget[];
  total: number;
}

export interface ToolInfo {
  name: string;
  version: string;
}

export interface DockerStatus {
  cli: boolean;
  desktop_installed: boolean;
  running: boolean;
  version: string | null;
}

export interface DfEntry {
  Type: string;
  TotalCount: string;
  Active: string;
  Size: string;
  Reclaimable: string;
}

export interface DockerImage {
  repo_tag: string;
  size: string;
  id: string;
}

export interface ScoutResult {
  image: string;
  ok: boolean;
  summary: string;
  raw: string;
}

export interface WslDistro {
  name: string;
  state: string;
  version: string;
}

export interface DepTrace {
  package: string;
  ecosystem: string;
  chain: string[];
  direct_parent: string | null;
  parent_latest: string | null;
  parent_recommended: string | null;
  resolves: boolean;
  note: string | null;
}

export const KIND_LABEL: Record<GhostKind, string> = {
  large_file: "대용량 파일",
  orphan_app_data: "고아 앱 데이터",
  broken_shortcut: "깨진 바로가기",
  temp_file: "임시 파일",
  empty_folder: "빈 폴더",
  orphan_startup: "시작프로그램 고아",
  windows_old: "Windows.old",
  old_download: "오래된 다운로드",
};

export const RISK_LABEL: Record<RiskLevel, string> = {
  safe: "안전하게 퇴치 가능",
  caution: "확인 필요",
  danger: "권장하지 않음",
};
