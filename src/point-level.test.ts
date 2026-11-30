import { describe, expect, it } from "vitest";
import { pointLevel } from "./point-level";

describe("Common Points levels", () => {
  it("measures progress between the current and next thresholds", () => {
    const level = pointLevel(685);
    expect(level?.name).toBe("Neighborhood Steward");
    expect(level?.next).toEqual({ name: "Community Champion", remaining: 315, progress: 385, span: 700 });
  });

  it("starts the next band at its threshold", () => {
    expect(pointLevel(100)?.next?.progress).toBe(0);
  });

  it("has no next level once Local Legend is reached", () => {
    expect(pointLevel(10000)).toMatchObject({ name: "Local Legend", next: null });
  });
});
