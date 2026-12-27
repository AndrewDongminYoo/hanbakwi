import { tableArt } from "@hanbakwi/domain";

export function TableArt({ id, className }: { className?: string; id: string }) {
  const art = tableArt(id);
  return (
    <svg
      aria-hidden
      className={className}
      preserveAspectRatio="xMidYMid slice"
      style={{ background: art.background }}
      viewBox="0 0 100 100"
    >
      {art.circles.map((c, i) => (
        <circle
          cx={(c.x * 100).toFixed(2)}
          cy={(c.y * 100).toFixed(2)}
          fill={c.color}
          key={i}
          r={(c.r * 100).toFixed(2)}
        />
      ))}
    </svg>
  );
}
