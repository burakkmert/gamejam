// Piksel sahne ağacını SVG öğelerine çevirir (sunucuda çalışır).

import type { ReactNode } from "react";
import type { PixelNode } from "./kit";

export function renderPixels(nodes: readonly PixelNode[], prefix: string, varPrefix = "px"): ReactNode[] {
  const fill = (f: string) => (f.startsWith("#") ? f : `var(--${varPrefix}-${f})`);
  return nodes.map((n, i) => {
    const key = `${prefix}${i}`;
    if (n.t === "g") {
      return (
        <g key={key} className={n.cls}>
          {renderPixels(n.children, `${key}-`, varPrefix)}
        </g>
      );
    }
    if (n.t === "p") return <polygon key={key} points={n.points} fill={fill(n.f)} fillOpacity={n.o} className={n.cls} />;
    return <rect key={key} x={n.x} y={n.y} width={n.w} height={n.h} fill={fill(n.f)} fillOpacity={n.o} className={n.cls} />;
  });
}
