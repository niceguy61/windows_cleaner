import { useEffect, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import {
  FolderPlus,
  X,
  HardDrive,
  ShieldAlert,
  Gauge,
  Languages,
  Sparkles,
  Eye,
  EyeOff,
  ExternalLink,
} from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { DriveInfo, Settings } from "../types";
import { formatBytes, pickFolder } from "../lib/api";
import { useI18n } from "../i18n";

export function SettingsPanel({
  settings,
  drives,
  onAddExclusion,
  onRemoveExclusion,
  onSetThreshold,
  onSetRoots,
  onSetLanguage,
  onSetLlm,
}: {
  settings: Settings | null;
  drives: DriveInfo[];
  onAddExclusion: (path: string) => void;
  onRemoveExclusion: (path: string) => void;
  onSetThreshold: (mb: number) => void;
  onSetRoots: (roots: string[]) => void;
  onSetLanguage: (lang: string) => void;
  onSetLlm: (baseUrl: string, apiKey: string, model: string) => void;
}) {
  const { t } = useI18n();
  const [threshold, setThreshold] = useState(
    settings?.large_file_threshold_mb ?? 100,
  );
  const [llmBase, setLlmBase] = useState("");
  const [llmKey, setLlmKey] = useState("");
  const [llmModel, setLlmModel] = useState("");
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    if (settings) {
      setLlmBase(settings.llm_base_url);
      setLlmKey(settings.llm_api_key);
      setLlmModel(settings.llm_model);
    }
  }, [settings]);

  const add = async () => {
    const folder = await pickFolder();
    if (folder) onAddExclusion(folder);
  };

  const toggleRoot = (mount: string) => {
    if (!settings) return;
    const cur = settings.scan_roots;
    const next = cur.includes(mount)
      ? cur.filter((r) => r !== mount)
      : [...cur, mount];
    onSetRoots(next);
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto px-8 py-6">
      <h1 className="text-2xl font-bold text-ink">{t("settings.title")}</h1>
      <p className="mt-1 text-sm text-muted">{t("settings.desc")}</p>

      <Section
        icon={<HardDrive size={16} />}
        title={t("settings.scope.title")}
      >
        <p className="mb-3 text-xs text-muted">{t("settings.scope.desc")}</p>
        <div className="grid grid-cols-2 gap-2">
          {drives.map((d) => {
            const active = settings?.scan_roots.includes(d.mount) ?? false;
            return (
              <button
                key={d.mount}
                onClick={() => toggleRoot(d.mount)}
                className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? "border-proton/50 bg-proton/10"
                    : "border-line bg-panel hover:bg-panel2"
                }`}
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-void text-proton">
                  <HardDrive size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">
                    {d.mount}{" "}
                    {d.label && (
                      <span className="text-faint">· {d.label}</span>
                    )}
                  </span>
                  <span className="block text-xs text-faint">
                    {formatBytes(d.free)} 여유 / {formatBytes(d.total)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section icon={<Gauge size={16} />} title={t("settings.threshold.title")}>
        <div className="flex items-center gap-4">
          <input
            type="range"
            min={10}
            max={2000}
            step={10}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="flex-1 accent-gb"
          />
          <span className="w-24 text-right text-sm font-bold tabular-nums text-ink">
            {threshold} MB
          </span>
          <button
            onClick={() => onSetThreshold(threshold)}
            className="rounded-lg border border-line bg-panel px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-panel2"
          >
            {t("settings.threshold.save")}
          </button>
        </div>
      </Section>

      <Section
        icon={<ShieldAlert size={16} />}
        title={t("settings.exclusions.title")}
      >
        <button
          onClick={add}
          className="mb-3 inline-flex items-center gap-2 rounded-xl border border-dashed border-line px-4 py-2.5 text-sm font-semibold text-muted transition-colors hover:border-proton/40 hover:text-proton"
        >
          <FolderPlus size={16} /> {t("settings.exclusions.add")}
        </button>
        <div className="space-y-1.5">
          {(settings?.exclusions ?? []).map((ex) => (
            <motion.div
              key={ex}
              layout
              className="flex items-center gap-3 rounded-xl border border-line bg-panel2 px-3 py-2.5"
            >
              <span className="truncate font-mono text-xs text-muted">{ex}</span>
              <button
                onClick={() => onRemoveExclusion(ex)}
                className="ml-auto flex h-7 w-7 items-center justify-center rounded-lg text-faint transition-colors hover:bg-danger/10 hover:text-danger"
                title="제외 목록에서 제거"
              >
                <X size={15} />
              </button>
            </motion.div>
          ))}
          {(settings?.exclusions.length ?? 0) === 0 && (
            <p className="text-xs text-faint">{t("settings.exclusions.empty")}</p>
          )}
        </div>
      </Section>

      <Section icon={<Languages size={16} />} title={t("settings.language.title")}>
        <p className="mb-3 text-xs text-muted">{t("settings.language.desc")}</p>
        <div className="flex gap-2">
          {(["ko", "en"] as const).map((l) => {
            const active = (settings?.language ?? "ko") === l;
            return (
              <button
                key={l}
                onClick={() => onSetLanguage(l)}
                className={`flex-1 rounded-xl border px-4 py-3 text-sm font-semibold transition-colors ${
                  active
                    ? "border-proton/50 bg-proton/10 text-proton"
                    : "border-line bg-panel text-muted hover:text-ink"
                }`}
              >
                {l === "ko"
                  ? t("settings.language.ko")
                  : t("settings.language.en")}
                {active ? "  ✓" : ""}
              </button>
            );
          })}
        </div>
      </Section>

      <Section icon={<Sparkles size={16} />} title={t("set.ai.title")}>
        <p className="mb-3 text-xs text-muted">{t("set.ai.desc")}</p>
        <div className="space-y-2.5">
          <div>
            <label className="mb-1 block text-xs text-faint">
              {t("set.ai.base")}
            </label>
            <input
              value={llmBase}
              onChange={(e) => setLlmBase(e.target.value)}
              placeholder="https://integrate.api.nvidia.com/v1"
              className="w-full rounded-lg border border-line bg-panel2 px-3 py-2 font-mono text-xs text-ink placeholder:text-faint focus:border-proton/50 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-faint">
              {t("set.ai.key")}
            </label>
            <div className="relative">
              <input
                type={showKey ? "text" : "password"}
                value={llmKey}
                onChange={(e) => setLlmKey(e.target.value)}
                placeholder="nvapi-..."
                className="w-full rounded-lg border border-line bg-panel2 px-3 py-2 pr-20 font-mono text-xs text-ink placeholder:text-faint focus:border-proton/50 focus:outline-none"
              />
              <button
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded-md px-2 py-1 text-xs text-faint hover:text-ink"
              >
                {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
                {showKey ? t("set.ai.hide") : t("set.ai.show")}
              </button>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-faint">
              {t("set.ai.model")}
            </label>
            <input
              value={llmModel}
              onChange={(e) => setLlmModel(e.target.value)}
              placeholder="z-ai/glm-5.3-flash"
              className="w-full rounded-lg border border-line bg-panel2 px-3 py-2 font-mono text-xs text-ink placeholder:text-faint focus:border-proton/50 focus:outline-none"
            />
          </div>
          <button
            onClick={() => onSetLlm(llmBase, llmKey, llmModel)}
            className="rounded-lg bg-proton px-4 py-2 text-xs font-bold text-void hover:brightness-110"
          >
            {t("set.ai.save")}
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-line bg-panel2 p-3">
          <p className="text-xs font-semibold text-ink">{t("set.ai.guide")}</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {t("set.ai.guideBody")}
          </p>
          <button
            onClick={() => openUrl("https://build.nvidia.com").catch(() => {})}
            className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-proton/40 bg-proton/10 px-3 py-1.5 text-xs font-semibold text-proton hover:bg-proton/20"
          >
            <ExternalLink size={13} /> {t("set.ai.openGuide")}
          </button>
        </div>
        <p className="mt-2 text-xs text-faint">{t("set.ai.note")}</p>
      </Section>
    </div>
  );
}

function Section({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-6 rounded-2xl border border-line bg-panel p-5">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
        <span className="text-proton">{icon}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}
