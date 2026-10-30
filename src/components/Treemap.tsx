import { useEffect, useRef, useState } from "react";
import type { Ghost } from "../types";
import { squarify } from "../lib/treemap";
import { formatBytes } from "../lib/api";

const KIND_COLOR: Record<string, string> = {
  large_file: "#38bdf8",
  orphan_app_data: "#ff2d55",
  broken_shortcut: "#fbbf24",
  temp_file: "#34d399",
  windows_old: "#f87171",
  old_download: "#c084fc",
  empty_folder: "#9aa4c0",
  orphan_startup: "#f472b6",
};

function truncate(s: string, n: number) {
  if (n <= 1) return "";
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

export function Treemap({
  ghosts,
  selected,
  onToggle,
  onOpen,
}: {
  ghosts: Ghost[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onOpen: (path: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 900, h: 520 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () =>
      setSize({ w: el.clientWidth || 900, h: el.clientHeight || 520 });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const tiles = squarify(
    ghosts.map((g) => Math.max(g.size, 1)),
    size.w,
    size.h,
  );

  return (
    <div ref={ref} className="h-full w-full">
      <svg width={size.w} height={size.h}>
        {ghosts.map((g, i) => {
          const t = tiles[i];
          if (!t) return null;
          const color = KIND_COLOR[g.kind] ?? "#9aa4c0";
          const sel = selected.has(g.id);
          const label = t.w > 64 && t.h > 30;
          return (
            <g
              key={g.id}
              onClick={() => onToggle(g.id)}
              onDoubleClick={() => onOpen(g.path)}
              style={{ cursor: "pointer" }}
              role="button"
              aria-label={g.name}
            >
              <rect
                x={t.x + 1}
                y={t.y + 1}
                width={Math.max(0, t.w - 2)}
                height={Math.max(0, t.h - 2)}
                rx={6}
                fill={color}
                fillOpacity={sel ? 0.42 : 0.16}
                stroke={color}
                strokeOpacity={sel ? 1 : 0.5}
                strokeWidth={sel ? 2 : 1}
              />
              {label && (
                <>
                  <text
                    x={t.x + 8}
                    y={t.y + 20}
                    fill="#eef7ff"
                    fontSize="12"
                    fontWeight="600"
                  >
                    {truncate(g.name, Math.floor(t.w / 7))}
                  </text>
                  <text x={t.x + 8} y={t.y + 36} fill="#9aa4c0" fontSize="11">
                    {formatBytes(g.size)}
                  </text>
                </>
              )}
              <title>{`${g.name}\n${formatBytes(g.size)}\n${g.path}`}</title>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
