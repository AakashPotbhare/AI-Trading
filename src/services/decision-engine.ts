/**
 * Decision Engine — combines Pattern + News + Macro into a 0-100 score
 *
 * Weights (from BRD Phase 2):
 *   Pattern  40%
 *   News     30%
 *   Macro    30%
 */

export type NewsSentiment = 'positive' | 'negative' | 'neutral';
export type MacroEnvironment = 'bull' | 'bear' | 'sideways';
export type PatternSignal   = 'bullish' | 'bearish' | 'neutral';
export type PatternConfidence = 'High' | 'Medium' | 'Low';

export interface DecisionResult {
  score:  number;           // 0–100
  action: string;           // "Strong Watch" | "Watch" | "Hold" | "Reduce"
  emoji:  string;
  color:  string;
  label:  string;           // short badge label
}

export function calculateDecisionScore(
  patternSignal:      PatternSignal,
  patternConfidence:  PatternConfidence,
  newsSentiment:      NewsSentiment,
  macroEnvironment:   MacroEnvironment,
): number {
  // Pattern (max 40)
  const patternBase = patternSignal === 'bullish' ? 40
    : patternSignal === 'neutral'  ? 20
    : 0;
  const confMul = patternConfidence === 'High'   ? 1.0
    : patternConfidence === 'Medium' ? 0.7
    : 0.4;

  // News (max 30)
  const newsScore = newsSentiment === 'positive' ? 30
    : newsSentiment === 'neutral'  ? 15
    : 0;

  // Macro (max 30)
  const macroScore = macroEnvironment === 'bull'      ? 30
    : macroEnvironment === 'sideways' ? 15
    : 0;

  return Math.round(patternBase * confMul + newsScore + macroScore);
}

export function getDecisionResult(score: number): DecisionResult {
  if (score >= 70) return { score, action: 'Strong Watch', emoji: '🎯', color: '#00c48c', label: 'STRONG' };
  if (score >= 50) return { score, action: 'Watch',        emoji: '👀', color: '#ffa502', label: 'WATCH'  };
  if (score >= 30) return { score, action: 'Hold',         emoji: '⏸',  color: '#888',    label: 'HOLD'   };
  return               { score, action: 'Reduce Risk',  emoji: '⚠️', color: '#ff4757', label: 'RISK'   };
}
