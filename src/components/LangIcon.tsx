import { useState } from "react";

const DOMAINS: Record<string, { domain: string; color: string; label: string }> = {
  "node.js": { domain: "nodejs.org", color: "#5FA04E", label: "Node.js" },
  node: { domain: "nodejs.org", color: "#5FA04E", label: "Node.js" },
  npm: { domain: "npmjs.com", color: "#CB3837", label: "npm" },
  yarn: { domain: "yarnpkg.com", color: "#2C8EBB", label: "Yarn" },
  pnpm: { domain: "pnpm.io", color: "#F69220", label: "pnpm" },
  python: { domain: "python.org", color: "#3776AB", label: "Python" },
  pypi: { domain: "python.org", color: "#3776AB", label: "Python" },
  pip: { domain: "python.org", color: "#3776AB", label: "pip" },
  go: { domain: "go.dev", color: "#00ADD8", label: "Go" },
  rust: { domain: "rust-lang.org", color: "#DEA584", label: "Rust" },
  "crates.io": { domain: "rust-lang.org", color: "#DEA584", label: "Rust" },
  cargo: { domain: "rust-lang.org", color: "#DEA584", label: "Cargo" },
  java: { domain: "java.com", color: "#5382A1", label: "Java" },
  maven: { domain: "maven.apache.org", color: "#C71A36", label: "Maven" },
  ".net": { domain: "dotnet.microsoft.com", color: "#512BD4", label: ".NET" },
  dotnet: { domain: "dotnet.microsoft.com", color: "#512BD4", label: ".NET" },
  nuget: { domain: "nuget.org", color: "#512BD4", label: "NuGet" },
  git: { domain: "git-scm.com", color: "#F05032", label: "Git" },
};

export function metaFor(name: string) {
  const key = name.trim().toLowerCase();
  return (
    DOMAINS[key] ?? {
      domain: "",
      color: "#9aa4c0",
      label: name,
    }
  );
}

export function LangIcon({ name, size = 16 }: { name: string; size?: number }) {
  const meta = metaFor(name);
  const [err, setErr] = useState(!meta.domain);
  if (err) {
    return (
      <span
        className="flex items-center justify-center rounded font-bold"
        style={{
          width: size,
          height: size,
          fontSize: size * 0.55,
          color: meta.color,
          background: `${meta.color}22`,
        }}
      >
        {meta.label.slice(0, 1)}
      </span>
    );
  }
  return (
    <img
      src={`https://www.google.com/s2/favicons?domain=${meta.domain}&sz=64`}
      width={size}
      height={size}
      alt={meta.label}
      onError={() => setErr(true)}
      className="shrink-0 rounded"
      draggable={false}
    />
  );
}
