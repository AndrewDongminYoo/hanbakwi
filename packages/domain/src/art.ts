export interface ArtCircle {
  x: number;
  y: number;
  r: number;
  color: string;
}

export interface TableArt {
  background: string;
  circles: ArtCircle[];
}

const PALETTES = [
  { background: "#DCEBDD", men: "#1F6B4F", table: "#FFFFFF", women: "#F2A7B5" },
  { background: "#F7D9DE", men: "#7A2E46", table: "#FFF8F0", women: "#1F6B4F" },
  { background: "#23463A", men: "#A9D8B8", table: "#F4EFE4", women: "#F2A7B5" },
  { background: "#F3E7C9", men: "#2E5D8A", table: "#FFFFFF", women: "#C4506B" },
  { background: "#CFE0EE", men: "#23405C", table: "#FFFDF7", women: "#E8829A" },
  { background: "#4A2233", men: "#F3E7C9", table: "#C4506B", women: "#A9D8B8" },
] as const;

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Artwork for a meetup: a round table seen from above with alternating seats.
 * Coordinates are fractions of a square, so SVG and React Native draw the same picture.
 */
export function tableArt(id: string): TableArt {
  const h = hash(id);
  const palette = PALETTES[h % PALETTES.length] ?? PALETTES[0];
  const seats = 8 + ((h >>> 4) % 3) * 2;
  const turn = ((h >>> 8) % 360) * (Math.PI / 180);
  const circles: ArtCircle[] = [{ color: palette.table, r: 0.235, x: 0.5, y: 0.5 }];
  for (let i = 0; i < seats; i += 1) {
    const angle = turn + (i / seats) * Math.PI * 2;
    const color = i % 2 ? palette.women : palette.men;
    circles.push({
      color,
      r: 0.062,
      x: 0.5 + Math.cos(angle) * 0.35,
      y: 0.5 + Math.sin(angle) * 0.35,
    });
    circles.push({
      color,
      r: 0.02,
      x: 0.5 + Math.cos(angle) * 0.17,
      y: 0.5 + Math.sin(angle) * 0.17,
    });
  }
  return { background: palette.background, circles };
}
