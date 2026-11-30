export type L2Result = 'PASS' | 'REMEDIAL';
export type RemedialStatus = 'NONE' | 'PENDING' | 'COMPLETED';
export type TeiRating = 'OPTIMAL' | 'EFFECTIVE' | 'FAIR' | 'INEFFECTIVE';

export const L2_PASSING_SCORE = 70;

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Convert 5-item Likert L1 scores (each 1..5) to 0..100 scale.
 */
export function calculateL1Score(likertScores: number[]): number {
  if (!Array.isArray(likertScores) || likertScores.length !== 5) {
    throw new Error('L1_SCORES_MUST_HAVE_5_ITEMS');
  }
  for (const s of likertScores) {
    if (typeof s !== 'number' || Number.isNaN(s) || s < 1 || s > 5) {
      throw new Error('L1_SCORE_OUT_OF_RANGE');
    }
  }
  const sum = likertScores.reduce((acc, v) => acc + v, 0);
  return round2((sum / (likertScores.length * 5)) * 100);
}

/**
 * Convert 4-item Likert L3 supervisor scores (each 1..5) to 0..100 scale.
 */
export function calculateL3Score(likertScores: number[]): number {
  if (!Array.isArray(likertScores) || likertScores.length !== 4) {
    throw new Error('L3_SCORES_MUST_HAVE_4_ITEMS');
  }
  for (const s of likertScores) {
    if (typeof s !== 'number' || Number.isNaN(s) || s < 1 || s > 5) {
      throw new Error('L3_SCORE_OUT_OF_RANGE');
    }
  }
  const sum = likertScores.reduce((acc, v) => acc + v, 0);
  return round2((sum / (likertScores.length * 5)) * 100);
}

/**
 * Evaluate L2 Post-Test result (PASS >= 70, REMEDIAL < 70).
 */
export function evaluateL2(l2PostScore: number): {
  l2_result: L2Result;
  remedial_status: RemedialStatus;
} {
  if (typeof l2PostScore !== 'number' || Number.isNaN(l2PostScore) || l2PostScore < 0 || l2PostScore > 100) {
    throw new Error('L2_SCORE_OUT_OF_RANGE');
  }
  if (l2PostScore >= L2_PASSING_SCORE) {
    return { l2_result: 'PASS', remedial_status: 'NONE' };
  }
  return { l2_result: 'REMEDIAL', remedial_status: 'PENDING' };
}

/**
 * Provisional TEI (computed at Exit QR):
 * TEI_Prov = 0.30 * L1 + 0.70 * L2
 */
export function calculateProvisionalTei(scoreL1: number, scoreL2: number): number {
  return round2(0.3 * scoreL1 + 0.7 * scoreL2);
}

/**
 * Final TEI (computed after H+60 Supervisor L3):
 * TEI_Final = 0.20 * L1 + 0.40 * L2 + 0.40 * L3
 */
export function calculateFinalTei(scoreL1: number, scoreL2: number, scoreL3: number): number {
  return round2(0.2 * scoreL1 + 0.4 * scoreL2 + 0.4 * scoreL3);
}

/**
 * Classify TEI score into rating tier:
 * OPTIMAL >= 85, EFFECTIVE 70..84.99, FAIR 60..69.99, INEFFECTIVE < 60
 */
export function classifyTeiRating(teiScore: number): TeiRating {
  if (teiScore >= 85) return 'OPTIMAL';
  if (teiScore >= 70) return 'EFFECTIVE';
  if (teiScore >= 60) return 'FAIR';
  return 'INEFFECTIVE';
}

/**
 * Full exit evaluation calculation bundle.
 */
export function computeExitEvaluation(l1Scores: number[], l2PostScore: number): {
  score_l1_reaction: number;
  l2_post_score: number;
  l2_result: L2Result;
  remedial_status: RemedialStatus;
  tei_provisional: number;
  tei_rating_provisional: TeiRating;
} {
  const score_l1_reaction = calculateL1Score(l1Scores);
  const { l2_result, remedial_status } = evaluateL2(l2PostScore);
  const tei_provisional = calculateProvisionalTei(score_l1_reaction, l2PostScore);
  return {
    score_l1_reaction,
    l2_post_score: round2(l2PostScore),
    l2_result,
    remedial_status,
    tei_provisional,
    tei_rating_provisional: classifyTeiRating(tei_provisional),
  };
}

/**
 * Full L3 supervisor evaluation calculation bundle.
 */
export function computeL3Evaluation(
  scoreL1: number,
  scoreL2: number,
  l3Scores: number[]
): {
  score_l3_behavior: number;
  tei_final: number;
  tei_rating: TeiRating;
} {
  const score_l3_behavior = calculateL3Score(l3Scores);
  const tei_final = calculateFinalTei(scoreL1, scoreL2, score_l3_behavior);
  const tei_rating = classifyTeiRating(tei_final);
  return { score_l3_behavior, tei_final, tei_rating };
}
