// Explicit resource limits for every study operation (Agent 4).
// Every public entry point validates its input against these bounds before doing any work.

export const LIMITS = {
  /** Characters of one untrusted text item (a note block, a card side, an answer). */
  textChars: 4_000,
  /** Characters of a short label (topic, subject, unit, course id). */
  labelChars: 80,
  /** Identifiers (card ids, question ids, scope ids, topic ids). */
  idChars: 64,
  /** Recognition results accepted in one study request. */
  notePages: 200,
  /** Blocks per recognition result considered by study generation. */
  blocksPerPage: 500,
  /** Total characters of notes considered in one request. */
  noteChars: 200_000,
  /** Learning events kept per scope (oldest dropped first). */
  memoryEventsPerScope: 2_000,
  /** Learning scopes (notebook / course isolation units). */
  memoryScopes: 100,
  /** Cards in one deck. */
  deckCards: 2_000,
  /** Review history entries kept per card. */
  reviewHistoryPerCard: 30,
  /** Cards scheduled or returned by one call. */
  scheduleBatch: 200,
  /** Questions in one practice exam. */
  examQuestions: 100,
  /** Learning events written together in one batch (`LearningMemory.recordAll`, at most one exam). */
  memoryBatchEvents: 100,
  /** Questions in one question bank. */
  bankQuestions: 5_000,
  /** Choices in one multiple-choice question. */
  choices: 8,
  /** Rubric criteria in one marking scheme. */
  rubricCriteria: 12,
  /** Items in one practice plan. */
  practiceItems: 50,
  /** Conversation turns kept for interactive tutoring. */
  conversationTurns: 20,
  /** Characters of all conversation context sent to a provider. */
  conversationChars: 12_000,
  /** Items per study-guide section. */
  guideItemsPerSection: 100,
  /** Characters of a rendered study guide or other generated text output. */
  outputChars: 100_000,
  /** Characters accepted from one LLM provider reply. */
  providerReplyChars: 8_000,
  /** Tokens requested from a provider. */
  providerMaxTokens: 1_024,
  /** Curriculum size. */
  courses: 50,
  unitsPerCourse: 60,
  topicsPerUnit: 60,
  objectivesPerTopic: 20,
  keywordsPerTopic: 40,
  prerequisitesPerTopic: 20,
  /** Topics accepted in one request (exam selection, goals). */
  topicsPerRequest: 50,
  /** Goals supplied by the user. */
  goals: 20,
  /** Days of history considered by analytics and dashboards. */
  historyDays: 365,
} as const;
