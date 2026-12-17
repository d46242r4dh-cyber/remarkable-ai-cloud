// Provider-independent handwriting recognition (Agent 2, F01/F17). A provider turns one
// NotebookPage into recognized blocks. Providers are swappable: synthetic fixtures today,
// a real local engine later (needs a dependency proposal, SPECIFICATION §6).
// Every provider declares whether it is a MOCK so the output can never be mistaken
// for real image recognition.
import type { BBox, BlockKind, NotebookPage } from '../contracts/index.ts';

/** What a provider actually reads. 'fixture' means scripted synthetic text, not recognition. */
export type RecognitionInput = 'fixture' | 'image' | 'strokes';

export interface RecognitionProviderInfo {
  readonly name: string;
  /** True for synthetic or scripted providers. A mock never reads pixels or strokes. */
  readonly mock: boolean;
  readonly input: RecognitionInput;
  /** Local providers only; a cloud recognizer would need per-request approval (disabled). */
  readonly local: boolean;
  /** What the provider can read reliably. Absent means text only. Used to route regions. */
  readonly capabilities?: { readonly text: boolean; readonly math: boolean; readonly diagrams: boolean };
}

/** One raw block as returned by a provider, before validation. UNTRUSTED. */
export interface ProviderBlock {
  readonly kind: BlockKind;
  readonly content: string;
  readonly confidence: number;
  readonly bbox: BBox;
}

export interface RecognitionProvider {
  readonly info: RecognitionProviderInfo;
  /** Must honour the signal. May throw; the caller fails closed. */
  recognize(page: NotebookPage, signal: AbortSignal): Promise<readonly ProviderBlock[]>;
}
