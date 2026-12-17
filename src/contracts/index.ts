// Shared integration contracts. Change only by a reviewed pull request (docs/AGENTS.md §3).
export type * from './device.ts';
export type * from './recognition.ts';
export type * from './answer.ts';
export type * from './llm.ts';
export type * from './store.ts';
export type * from './study.ts';
export { isBBox, isRecognitionResult, isActivationEvent } from './recognition.ts';
