// Single request mutex (SPECIFICATION §4.3): at most one answer is generated at a time.
// In-process only. The durable, crash-safe request journal is Agent 1's (ARCHITECTURE §5).
export interface RequestMutex {
  /** Returns a release function, or null if a request is already running. */
  tryAcquire(): (() => void) | null;
  readonly busy: boolean;
}

export function createRequestMutex(): RequestMutex {
  let held = false;
  return {
    tryAcquire() {
      if (held) return null;
      held = true;
      let released = false;
      return () => { if (!released) { released = true; held = false; } };
    },
    get busy() { return held; },
  };
}
