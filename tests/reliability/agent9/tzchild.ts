// Agent 9 R9.2 L: child process for the time-zone reproducibility check (endurance2.test.ts).
// Run with a TZ environment variable. It prints two SHA-256 values: the rendered PDF of a fixed
// synthetic answer (A2 flow with its injected clock), and a practice paper from A4 with a fixed
// clock ('-' if A4 is absent). The host clock is never changed. Synthetic data only.
import { createHash } from 'node:crypto';
import { load, needs } from './support.ts';
import { Q, a2, harness } from './harness.ts';

const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');
const h = await harness();
h.setPage(h.nbA, 0, Q('Synthetic time zone question?'));
const [response] = (await h.handle(h.nbA)).responses;
const pdf = sha(a2.COMPOSE.renderResponsePdf(response));
let paper = '-';
if (needs('src/study/index.ts').skip === undefined) {
  const St = await load<any>('src/study/index.ts');
  const { createMemoryStore } = await load<any>('tests/mocks/memoryStore.ts');
  const svc = St.createStudyService({ store: createMemoryStore(), clock: St.fixedClock('2026-12-14T23:30:00Z') });
  // R9.6c: was ['Fractions', 'Osmosis'], which have no practice questions: at A4 19f7942 that hashed an EMPTY
  // paper (a weak oracle), and A4 5bbe1e6 rightly refuses it (NEEDS_CLARIFICATION). These topics give a real
  // paper (6 questions at both heads); an empty one fails the check.
  const exam = await svc.practiceExam(['Linear equations', 'Fractions'], new AbortController().signal);
  if (!(exam.questions.length > 0)) throw new Error('tzchild: Agent 4 produced no questions');
  paper = sha(JSON.stringify(exam));
}
console.log(`${pdf} ${paper}`);
