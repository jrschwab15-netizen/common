import { describe, expect, it } from "vitest";
import { evaluateConditionSnapshot, passesObservationCoverage, weightedConditionScore } from "./common-index-scoring";

describe("Common Index v1 scoring", () => {
  const coverage = {
    effectiveObservations: 30,
    distinctContributors: 10,
    observedGeographies: 3,
    coveredUnits: 30,
    eligibleUnits: 100,
    largestContributorCount: 6,
    allRequiredStrataObserved: true,
    frameAndPlanApproved: true,
  };

  it("accepts the exact observation coverage boundaries", () => {
    expect(passesObservationCoverage(coverage)).toBe(true);
  });

  it("requires geographic coverage and independent contributors even with high report volume", () => {
    expect(passesObservationCoverage({ ...coverage, effectiveObservations: 500, distinctContributors: 1 })).toBe(false);
    expect(passesObservationCoverage({ ...coverage, coveredUnits: 29 })).toBe(false);
    expect(passesObservationCoverage({ ...coverage, largestContributorCount: 7 })).toBe(false);
    expect(passesObservationCoverage({ ...coverage, allRequiredStrataObserved: false })).toBe(false);
    expect(passesObservationCoverage({ ...coverage, frameAndPlanApproved: false })).toBe(false);
  });

  it("uses the five prescribed weights and leaves an incomplete score unavailable", () => {
    const components = { condition: 90, resolution: 80, severity: 70, recurrence: 60, accessibility: 50 };
    expect(weightedConditionScore(components)).toBe(77.5);
    expect(weightedConditionScore({ ...components, accessibility: null })).toBeNull();
  });

  it("keeps provisional and incomplete snapshots out of the rankings", () => {
    const components = { condition: 90, resolution: 80, severity: 70, recurrence: 60, accessibility: 50 };
    const evidence = {
      conditionCoverage: { ...coverage, effectiveObservations: 99 },
      severityCoverage: coverage,
      accessibilityCoverage: coverage,
      matureResolutionCases: 20,
      resolutionTargetsApproved: true,
      severityRubricApproved: true,
      matureRecurrenceCases: 30,
      adequateFollowUps: 21,
      methodologyApproved: true,
      comparableRankingApproved: true,
    };
    expect(evaluateConditionSnapshot(components, evidence)).toEqual({ status: "PROVISIONAL", score: 77.5 });
    expect(evaluateConditionSnapshot(components, { ...evidence, adequateFollowUps: 20 })).toEqual({ status: "PARTIAL_DATA", score: null });
    expect(evaluateConditionSnapshot(components, { ...evidence, methodologyApproved: false })).toEqual({ status: "PROVISIONAL", score: null });
    expect(evaluateConditionSnapshot(components, {
      ...evidence, conditionCoverage: { ...evidence.conditionCoverage, effectiveObservations: 100 },
    })).toEqual({ status: "RANKED", score: 77.5 });
  });
});
