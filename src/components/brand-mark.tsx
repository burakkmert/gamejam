// Platformun piksel logosu: köşeleri kırpılmış bir oyun kolu.

const PIXELS = [
  "..######..",
  ".########.",
  "##.####.##",
  "#...##.#.#",
  "##.####.##",
  "##########",
  "###....###",
  ".##....##.",
];

export function BrandMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 10 8" className={className} shapeRendering="crispEdges" aria-hidden>
      {PIXELS.flatMap((row, y) =>
        [...row].map((c, x) =>
          c === "#" ? (
            <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={y < 3 ? "#a99bff" : y < 6 ? "#7c6cf0" : "#5b4fc0"} />
          ) : null,
        ),
      )}
      <rect x="8" y="3" width="1" height="1" fill="#ff7fe0" />
      <rect x="6" y="3" width="1" height="1" fill="#5ee7f5" />
    </svg>
  );
}
