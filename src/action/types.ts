export type FailOnPolicy = 'never' | 'warning' | 'error' | 'readiness-score';

export interface ActionInputs {
  readonly scanPath: string;
  readonly failOn: FailOnPolicy;
  readonly minReadinessScore: number;
  readonly writeSummary: boolean;
}

export interface FailureEvaluation {
  readonly shouldFail: boolean;
  readonly reason?: string;
}

export interface ActionOutputs {
  readonly readinessScore: number;
  readonly findingsCount: number;
  readonly reportPath: string;
}

export interface ActionRunResult {
  readonly outputs: ActionOutputs;
  readonly evaluation: FailureEvaluation;
  readonly summaryWritten: boolean;
}
