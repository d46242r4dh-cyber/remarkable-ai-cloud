// Shared contract (owner: Agent 4). Types only.
import type { RecognitionResult } from './recognition.ts';
import type { Subject } from './answer.ts';

export interface Flashcard { readonly front: string; readonly back: string; readonly topic: string; readonly source: 'notes' | 'course-material' | 'general-knowledge' }
export interface PracticeQuestion { readonly prompt: string; readonly answer: string; readonly explanation: string; readonly topic: string; readonly difficulty: 1 | 2 | 3 | 4 | 5 }
export interface PracticeExam { readonly title: string; readonly questions: readonly PracticeQuestion[] }
/** Learning memory (F27) is opt-in, local only, viewable and deletable. */
export interface LearningRecord { readonly topic: string; readonly subject: Subject; readonly outcome: 'understood' | 'mistake' | 'needs-practice'; readonly at: string }

export interface StudyService {
  summarize(notes: readonly RecognitionResult[], signal: AbortSignal): Promise<string>;
  studyGuide(notes: readonly RecognitionResult[], signal: AbortSignal): Promise<string>;
  flashcards(notes: readonly RecognitionResult[], signal: AbortSignal): Promise<readonly Flashcard[]>;
  practiceExam(topics: readonly string[], signal: AbortSignal): Promise<PracticeExam>;
  record(entry: LearningRecord): Promise<void>;
  weakTopics(subject: Subject): Promise<readonly string[]>;
}
