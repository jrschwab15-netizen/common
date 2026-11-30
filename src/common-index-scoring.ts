export type ConditionComponents = {
  condition: number | null;
  resolution: number | null;
  severity: number | null;
  recurrence: number | null;
  accessibility: number | null;
};

export type ObservationCoverage = {
  effectiveObservations: number;
  distinctContributors: number;
  observedGeographies: number;
  coveredUnits: number;
  eligibleUnits: number;
  largestContributorCount: number;
  allRequiredStrataObserved: boolean;
  frameAndPlanApproved: boolean;
};

export function passesObservationCoverage(coverage: ObservationCoverage) {
  return coverage.frameAndPlanApproved
    && coverage.allRequiredStrataObserved
    && coverage.effectiveObservations >= 30
    && coverage.distinctContributors >= 10
    && coverage.observedGeographies >= 3
    && coverage.eligibleUnits > 0
    && coverage.coveredUnits * 10 >= coverage.eligibleUnits * 3
    && coverage.largestContributorCount * 5 <= coverage.effectiveObservations;
}

export function weightedConditionScore(components: ConditionComponents) {
  const values = [
    [components.condition, 40],
    [components.resolution, 25],
    [components.severity, 15],
    [components.recurrence, 10],
    [components.accessibility, 10],
  ] as const;
  let weightedSum = 0;
  for (const [value, weight] of values) {
    if (value === null) return null;
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      throw new RangeError("Condition component scores must be between 0 and 100.");
    }
    weightedSum += value * weight;
  }
  return weightedSum / 100;
}

export type PublicationEvidence = {
  conditionCoverage: ObservationCoverage;
  severityCoverage: ObservationCoverage;
  accessibilityCoverage: ObservationCoverage;
  matureResolutionCases: number;
  resolutionTargetsApproved: boolean;
  severityRubricApproved: boolean;
  matureRecurrenceCases: number;
  adequateFollowUps: number;
  methodologyApproved: boolean;
  comparableRankingApproved: boolean;
};

export function evaluateConditionSnapshot(components: ConditionComponents, evidence: PublicationEvidence) {
  if (!passesObservationCoverage(evidence.conditionCoverage)) {
    return { status: "INSUFFICIENT_DATA", score: null } as const;
  }

  const eligible = {
    condition: components.condition,
    resolution: evidence.resolutionTargetsApproved && evidence.matureResolutionCases >= 20 ? components.resolution : null,
    severity: evidence.severityRubricApproved && passesObservationCoverage(evidence.severityCoverage) ? components.severity : null,
    recurrence: evidence.adequateFollowUps >= 20 &&
      evidence.adequateFollowUps * 10 >= evidence.matureRecurrenceCases * 7 ? components.recurrence : null,
    accessibility: passesObservationCoverage(evidence.accessibilityCoverage) ? components.accessibility : null,
  };
  const score = weightedConditionScore(eligible);
  if (score === null) return { status: "PARTIAL_DATA", score: null } as const;
  if (!evidence.methodologyApproved) return { status: "PROVISIONAL", score: null } as const;
  if (evidence.conditionCoverage.effectiveObservations < 100 || !evidence.comparableRankingApproved) {
    return { status: "PROVISIONAL", score } as const;
  }
  return { status: "RANKED", score } as const;
}
