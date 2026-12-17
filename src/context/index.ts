// Public entry points of the context area (Agent 2).
export type { ContextOptions, ExtractedContext, QuestionStatus } from './extract.ts';
export { ContextIsolationError, MIN_QUESTION_CONFIDENCE, extractContext } from './extract.ts';
export type { SubjectGuess } from './subject.ts';
export { classifySubject } from './subject.ts';
export { DATA_CLOSE, DATA_OPEN, dataSection, neutralize } from './untrusted.ts';
export type { ConversationMemory, ConversationOptions, ConversationTurn } from './conversation.ts';
export { createConversationMemory } from './conversation.ts';
export type { AnalysisOptions, ClarificationReason, ContextAnalysis, Definition, Provenance, Reference, ReferenceKind } from './analysis.ts';
export { STRUCK, analysisSummary, analyzeContext, clarificationText, isStruck, withoutStruck } from './analysis.ts';
export type { Assumptions, AssumptionKind, BiologyTerms, ContextSource, FormulaEntry, InstructionLikeNote, NumberedQuestion, ValueOccurrence, VariableStatus, VariableTimeline } from './academic.ts';
export { academicNotes, biologyTerms, formulaSheet, instructionLikeContent, numberedQuestions, physicsAssumptions, simultaneousQuestions, variableTimelines } from './academic.ts';
