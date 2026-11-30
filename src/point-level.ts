const levels = [
  [0, "Neighbor"], [100, "Community Scout"], [300, "Neighborhood Steward"],
  [1000, "Community Champion"], [2500, "Civic Ambassador"],
  [5000, "Common Guardian"], [10000, "Local Legend"],
] as const;

export function pointLevel(points: number) {
  if (!Number.isFinite(points) || points < 0) return null;
  const index = levels.findIndex(([threshold]) => points < threshold);
  const current = levels[index === -1 ? levels.length - 1 : index - 1];
  const next = index === -1 ? undefined : levels[index];
  if (!current) return null;
  return {
    name: current[1],
    threshold: current[0],
    next: next ? {
      name: next[1],
      remaining: next[0] - points,
      progress: points - current[0],
      span: next[0] - current[0],
    } : null,
  };
}
