// Automatic subject recognition (Agent 2, F18). Pure and side-effect free: the result only
// selects a strategy and NEVER triggers assistance by itself. Uncertain means 'general'.
import type { RecognizedBlock, Subject } from '../contracts/index.ts';

export interface SubjectGuess {
  readonly subject: Subject;
  /** 0..1 relative strength of the winning subject. */
  readonly confidence: number;
  readonly uncertain: boolean;
  readonly scores: Readonly<Record<Exclude<Subject, 'general'>, number>>;
}

const LEXICON: Readonly<Record<Exclude<Subject, 'general'>, readonly RegExp[]>> = {
  mathematics: [
    /\b(solve|equation|simplify|factor(ise|ize)?|expand|derivative|differentiate|integral|integrate|limit|matrix|vector|polynomial|quadratic|logarithm|log|sin|cos|tan|theorem|proof|prove|fraction|graph|slope|function|variable|algebra|calculus|geometry|triangle|angle|probability)\b/gi,
    /\\(frac|sqrt|int|sum|lim|sin|cos|log)\b/g,
    /[a-z]\s*\^\s*\d|\d\s*[a-z]\b|[=<>≤≥]\s*-?\d|\d\s*[+\-*/×÷]\s*\d/gi,
  ],
  physics: [
    /\b(velocity|acceleration|force|mass|momentum|energy|kinetic|potential|work|power|newton|joules?|watts?|friction|gravity|gravitational|projectile|circuit|current|voltage|resistance|ohms?|charge|magnetic|electric|wave|frequency|wavelength|torque|pressure|density|thermodynamics|kinematics|displacement)\b/gi,
    /\b\d+(\.\d+)?\s*(m\/s\^?2?|km\/h|kg|N|J|W|V|A|Hz|Pa)\b/g,
  ],
  biology: [
    /\b(cells?|mitosis|meiosis|dna|rna|genes?|genetics?|alleles?|chromosomes?|proteins?|enzymes?|photosynthesis|respiration|organisms?|evolution|natural selection|ecosystems?|species|membrane|nucleus|mitochondri(a|on)|ribosomes?|osmosis|diffusion|homeostasis|hormones?|neurons?|bacteria|virus(es)?|immune|antibod(y|ies)|tissues?|organs?|digestion|atp)\b/gi,
  ],
};

export function classifySubject(blocks: readonly RecognizedBlock[], minConfidence = 0.5): SubjectGuess {
  const text = blocks.map((b) => b.content).join('\n');
  const mathBlocks = blocks.filter((b) => b.kind === 'math').length;
  const score = (rs: readonly RegExp[]) => rs.reduce((n, r) => n + (text.match(r)?.length ?? 0), 0);
  const scores = {
    mathematics: score(LEXICON.mathematics) + mathBlocks * 2,
    physics: score(LEXICON.physics) * 1.5,
    biology: score(LEXICON.biology) * 1.5,
  };
  // Physics questions are usually mathematical too: physics terms outweigh bare arithmetic.
  const ranked = (Object.entries(scores) as [Exclude<Subject, 'general'>, number][]).sort((a, b) => b[1] - a[1]);
  const [top, second] = [ranked[0]!, ranked[1]!];
  const total = ranked.reduce((s, [, v]) => s + v, 0);
  if (total === 0) return { subject: 'general', confidence: 0, uncertain: false, scores };
  const confidence = top[1] / total;
  const uncertain = confidence < minConfidence || top[1] === second[1] || top[1] < 1;
  return { subject: uncertain ? 'general' : top[0], confidence, uncertain, scores };
}
