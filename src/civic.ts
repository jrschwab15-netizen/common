export const flags = ["civic_enabled","recaps_enabled","polls_enabled","plus_enabled","pro_enabled","year_enabled"] as const;
export type Setting = { automatic?:boolean; municipality_id: string | null; flag: typeof flags[number]; enabled: boolean };
export function enabled(rows: Setting[], town: string, flag: Setting["flag"]) {
  const local = rows.find(r => r.flag === flag && r.municipality_id === town);
  const global = rows.find(r => r.flag === flag && r.municipality_id === null);
  // Recaps always need explicit local approval. Global off is a kill switch.
  if (flag === "recaps_enabled") return global?.enabled !== false && local?.enabled === true;
  return local?.enabled ?? global?.enabled ?? false;
}
