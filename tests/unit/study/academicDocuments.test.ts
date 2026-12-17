// Batch 5 part L: document builders and acceptance requirements (long documents, pagination and
// answer leakage). Synthetic data only; no rendering here.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  biologySkillSummary, buildExam, buildPracticeSession, createCurriculum, createQuestionBank, dateToDay, documentAcceptance, examDocuments, EXTENDED_SYNTHETIC_COURSES,
  learningProfile, learningProfileDocument, markBiologySkill, notebookReview, notebookReviewDocument, PAGINATION_REQUIREMENTS, planSchedule, practiceSessionDocument,
  subjectSkillsDocument, SYNTHETIC_COURSES, SYNTHETIC_QUESTIONS, weeklyPlanDocument, weeklySummary, extractNotes,
} from '../../../src/study/index.ts';
import type { PresentationDocument } from '../../../src/study/index.ts';
import { block, page } from '../../fixtures/study/notes.ts';

const cur = createCurriculum([...SYNTHETIC_COURSES, ...EXTENDED_SYNTHETIC_COURSES]);

describe('document builders (L)', () => {
  test('profile, weekly plan, practice session, skills and notebook review documents pass acceptance', () => {
    const ev = [0, 1, 2, 3].map((i) => ({ topicId: 'mx.functions', at: `2026-04-0${i + 1}T10:00:00Z`, outcome: 'correct' as const, hintsUsed: 0, difficulty: 2, activity: 'practice' as const }));
    const profile = learningProfile(ev, cur, { today: '2026-04-10', subjects: ['mathematics'] });
    const TODAY = dateToDay('2026-04-01', 'today');
    const docs: PresentationDocument[] = [
      learningProfileDocument(profile, 'doc-profile'),
      weeklyPlanDocument(weeklySummary(planSchedule({ today: TODAY, minutesPerDay: 45, topics: [{ topicId: 'mx.functions', subject: 'mathematics', title: 'Functions', mastery: 0.4, evidence: 'sufficient', weakness: 0.3 }] }), TODAY), 'doc-week'),
      practiceSessionDocument(buildPracticeSession(cur, [{ topicId: 'mx.functions', status: 'developing', attempts: 4, recurringMisconceptions: [], daysSinceLast: 2 }]), 'doc-session'),
      subjectSkillsDocument(biologySkillSummary([markBiologySkill({ kind: 'recall', id: 'r', accepted: ['ribosome'], marks: 1 }, 'ribosome')]), 'doc-skills'),
      notebookReviewDocument(notebookReview(extractNotes([page('snap-syn-l', 0, [block('Kinematics:'), block('v = u + a t, so v =')])], { curriculum: cur })), 'doc-notes'),
    ];
    for (const d of docs) {
      const a = documentAcceptance(d);
      assert.equal(a.ok, true, `${d.kind}: ${a.problems.join('; ')}`);
      assert.equal(d.audience, 'learner');
      assert.equal(d.interactive, false);
    }
    assert.match(docs[0]!.notices[0]!, /not the same as "needs work"/);
    assert.match(JSON.stringify(docs[0]), /Not enough evidence yet|No evidence yet/);
  });
});

describe('document acceptance (L)', () => {
  const built = buildExam(createQuestionBank(SYNTHETIC_QUESTIONS), { count: 6, seed: 'accept', subject: 'biology' });
  const { paper, key } = examDocuments(built.paper, built.key);

  test('a paper passes with its key; a leak in a heading or a key block in a learner document fails', () => {
    assert.equal(documentAcceptance(paper, { key: built.key }).ok, true);
    const answer = built.key.entries.flatMap((e) => (e.key.kind === 'text' ? e.key.accepted : [])).find((a) => a.length >= 4)!;
    const leaky: PresentationDocument = { ...paper, blocks: [{ type: 'heading', text: `Revision: ${answer}`, level: 2 }, ...paper.blocks] };
    assert.equal(documentAcceptance(leaky, { key: built.key }).ok, false);
    const withKey = { ...paper, blocks: [...paper.blocks, { type: 'key-entry', number: 1, answer: 'x', explanation: 'y', criteria: [] }] } as PresentationDocument;
    assert.equal(documentAcceptance(withKey).ok, false);
    assert.equal(key.audience, 'answer-key');
  });

  test('a very long document needs a truncation notice; long documents get a contents suggestion', () => {
    const rows = Array.from({ length: 2000 }, (_, i) => [`row ${i}`, 'synthetic']);
    const long: PresentationDocument = { id: 'doc-long', kind: 'progress-report', audience: 'learner', title: 'Long', blocks: [{ type: 'table', columns: ['A', 'B'], rows, role: 'note' }], notices: [], interactive: false };
    const a = documentAcceptance(long);
    assert.equal(a.ok, false);
    assert.ok(a.estimatedPages > 40);
    assert.ok(a.suggestions.some((s) => /contents/.test(s)));
    assert.equal(documentAcceptance({ ...long, notices: ['Shortened: rows after page 40 were left out.'] }).ok, true);
    assert.ok(PAGINATION_REQUIREMENTS.some((r) => /table row/.test(r)));
  });
});
