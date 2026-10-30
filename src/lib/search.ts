import type { Ghost } from "../types";

function globToRegExp(glob: string): RegExp {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  const pattern = escaped.replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${pattern}$`, "i");
}

function extOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/**
 * 쿼리 형식:
 *  - `gguf`, `.gguf`        → 확장자 매칭
 *  - `ext:gguf,onnx`        → 여러 확장자
 *  - `*.gguf`, `model_*`    → 와일드카드(*, ?)
 *  - 그 외                  → 파일명/경로 부분 일치
 */
export function matchGhost(ghost: Ghost, rawQuery: string): boolean {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;

  const name = ghost.name.toLowerCase();
  const path = ghost.path.toLowerCase();
  const ext = extOf(name);

  if (query.startsWith("ext:")) {
    const wants = query
      .slice(4)
      .split(",")
      .map((s) => s.trim().replace(/^\./, ""))
      .filter(Boolean);
    return wants.some((w) => ext === w || name.endsWith(`.${w}`));
  }

  if (query.includes("*") || query.includes("?")) {
    const re = globToRegExp(query);
    return re.test(name) || re.test(path);
  }

  const bareExt = query.replace(/^\./, "");
  return name.includes(query) || path.includes(query) || ext === bareExt;
}
