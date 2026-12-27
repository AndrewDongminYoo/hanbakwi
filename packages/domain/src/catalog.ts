import type { ProgramId } from "./types.ts";

export type Area = "metro" | "other";

export interface Region {
  id: string;
  area: Area;
  group: string;
  name: string;
}

export const REGIONS: readonly Region[] = [
  { area: "metro", group: "서울", id: "gwanghwamun", name: "광화문" },
  { area: "metro", group: "서울", id: "samseong", name: "삼성" },
  { area: "metro", group: "서울", id: "seongsu", name: "성수" },
  { area: "metro", group: "서울", id: "yeouido", name: "여의도" },
  { area: "metro", group: "서울", id: "jamsil", name: "잠실" },
  { area: "metro", group: "서울", id: "hannam", name: "한남" },
  { area: "metro", group: "서울", id: "hongdae", name: "홍대" },
  { area: "metro", group: "경기·인천", id: "ilsan", name: "일산" },
  { area: "metro", group: "경기·인천", id: "pangyo", name: "판교" },
  { area: "metro", group: "경기·인천", id: "gwanggyo", name: "광교" },
  { area: "metro", group: "경기·인천", id: "juan", name: "주안" },
  { area: "other", group: "그 외", id: "daegu", name: "대구" },
  { area: "other", group: "그 외", id: "daejeon", name: "대전" },
  { area: "other", group: "그 외", id: "busan", name: "부산" },
  { area: "other", group: "그 외", id: "chuncheon", name: "춘천" },
];

export const AREA_NAMES: Record<Area, string> = { metro: "수도권", other: "그 외 지역" };

export const PROGRAMS: ReadonlyArray<{ id: ProgramId; name: string }> = [
  { id: "classic", name: "한바퀴 클래식" },
  { id: "theme", name: "취향 테마" },
  { id: "evening", name: "저녁 식탁" },
  { id: "restart", name: "다시, 한바퀴" },
];

export function regionById(id: string): Region | undefined {
  return REGIONS.find((r) => r.id === id);
}

export function regionLabel(id: string): string {
  const region = regionById(id);
  if (!region) return id;
  return region.group === "서울" ? `서울 ${region.name}` : region.name;
}

export function programName(id: ProgramId): string {
  return PROGRAMS.find((p) => p.id === id)?.name ?? id;
}
