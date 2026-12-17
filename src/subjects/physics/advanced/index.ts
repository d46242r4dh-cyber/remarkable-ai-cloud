// Agent 3: dispatch to the dedicated physics modules before the general formula engine.
// Each module returns null when the question is not of its kind.
import type { Budget } from '../../math/shared/limits.ts';
import type { ScientificResult } from '../../math/shared/result.ts';
import { analyzeProjectile } from './projectile.ts';
import { analyzeIncline } from './incline.ts';
import { analyzeCircuit } from './circuits.ts';
import { analyzeVectors } from './vectors.ts';
import { analyzeChange } from './change.ts';
import { analyzeInverseProjectile } from './inverse.ts';
import { analyzeInternal } from './internal.ts';
import { analyzeConnected } from './connected.ts';
import { analyzeCollision } from './collisions.ts';
import { analyzeAngledForce } from './angled.ts';
import { analyzeOscillation } from './oscillations.ts';

const MODULES: readonly ((text: string, budget: Budget) => ScientificResult | null)[] = [analyzeCollision, analyzeChange, analyzeIncline, analyzeConnected, analyzeAngledForce, analyzeOscillation, analyzeInverseProjectile, analyzeProjectile, analyzeInternal, analyzeCircuit, analyzeVectors];

export function analyzeAdvancedPhysics(lines: readonly string[], budget: Budget): ScientificResult | null {
  const text = lines.join('\n');
  for (const m of MODULES) {
    const r = m(text, budget);
    if (r !== null) return r;
  }
  return null;
}
