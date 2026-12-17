#!/usr/bin/env python3
# Agent 10 PROPOSED patches for Agent 2's files (docs/agent10/DEFECT-PATCHES.md). Applies them ONLY to a scratch tree given
# as argv[1] (never this repository), for testing. Optional further arguments select patch ids (F-R7 INT-17 ...).
import sys, pathlib
if len(sys.argv) < 2:
    sys.exit('usage: apply-defect-patches.py <scratch-tree> [patch ids]')
T = pathlib.Path(sys.argv[1]).resolve()
if T == pathlib.Path(__file__).resolve().parents[3]:
    sys.exit('refused: this is the repository itself; give a scratch tree')
only = set(sys.argv[2:])  # optional: apply only these patch ids

def edit(rel, old, new, pid):
    if only and pid not in only:
        return
    p = T / rel
    s = p.read_text()
    assert s.count(old) == 1, f'{pid}: anchor not found once in {rel}'
    p.write_text(s.replace(old, new))
    print(f'applied {pid} to {rel}')

R = 'src/output/compose/pdf/render.ts'
# F-R7 (INT-10, INT-19): furniture and small notes at 8 pt, ink 0.35 (design-system minimum).
edit(R, "ops.push(`BT 0.4 g ${num(MARGIN_X)} 24 Td /F1 7 Tf ${pdfString(footer)} Tj ET`);",
        "ops.push(`BT 0.35 g ${num(MARGIN_X)} 24 Td /F1 8 Tf ${pdfString(footer)} Tj ET`);", 'F-R7')
edit(R, "if (i > 0) ops.push(`BT 0.4 g ${num(MARGIN_X)} ${num(PAGE_HEIGHT - 26)} Td /F1 7.5 Tf",
        "if (i > 0) ops.push(`BT 0.35 g ${num(MARGIN_X)} ${num(PAGE_HEIGHT - 27)} Td /F1 8 Tf", 'F-R7')  # 1 pt lower: an 8 pt ascent stays 20 pt inside
edit(R, "L.lines(wrapText(n, 'italic', 7.5, CONTENT_WIDTH), MARGIN_X, 10, 0.35);",
        "L.lines(wrapText(n, 'italic', 8, CONTENT_WIDTH), MARGIN_X, 10.5, 0.35);", 'F-R7')
edit(R, "names}`, 'italic', 7.5, CONTENT_WIDTH - MATH_INDENT), MARGIN_X + MATH_INDENT, 10, 0.35);",
        "names}`, 'italic', 8, CONTENT_WIDTH - MATH_INDENT), MARGIN_X + MATH_INDENT, 10.5, 0.35);", 'F-R7')

# INT-17: working lines written with a leading indent keep one step indent (14 pt) instead of being trimmed.
edit(R, "    case 'paragraph': L.lines(wrapText(b.text, 'regular', 10.5, CONTENT_WIDTH), MARGIN_X, 14.5); L.y -= 4; return;",
        "    case 'paragraph': paragraphLines(L, b.text); L.y -= 4; return;", 'INT-17')
edit(R, "const MATH_INDENT = 20;", """const MATH_INDENT = 20;
/** Working lines written with a leading indent (two or more spaces) keep one step indent instead of being trimmed. */
const STEP_INDENT = 14;
function paragraphLines(L: Layout, text: string): void {
  for (const para of text.split('\\n')) {
    const indent = /^ {2,}\\S/.test(para) ? STEP_INDENT : 0;
    L.lines(wrapText(para, 'regular', 10.5, CONTENT_WIDTH - indent), MARGIN_X + indent, 14.5);
  }
}""", 'INT-17')

# INT-05: genetic-cross vocabulary and genotype crosses ("Aa x Aa", "AaBb × aabb") count as biology.
edit('src/context/subject.ts',
     "|tissues?|organs?|digestion|atp)\\b/gi,\n  ],",
     "|tissues?|organs?|digestion|atp)\\b/gi,\n"
     "    /\\b(phenotypes?|phenotypic|genotypes?|genotypic|punnett|heterozygous|homozygous|dominant|recessive|offspring|monohybrid|dihybrid|test ?cross)\\b/gi,\n"
     "    /\\b(?:([a-z])\\1){1,2}\\s*[x×]\\s*(?:([a-z])\\2){1,2}\\b/gi,\n  ],", 'INT-05')

# R-C1 (R9-E01, INT-06): a practice paper with no questions is never delivered, and Agent 4's refusal (StudyError
# NEEDS_CLARIFICATION, field 'topics', A4 5bbe1e6) is not turned into failed/internal: both give the existing topics
# clarification. Any other rejection still fails closed.
A = 'src/ai/answerFlow.ts'
edit(A, """        let exam;
        try {
          exam = await deps.study.practiceExam(topics, signal);
        } catch {
          if (signal.aborted) return { outcome: await abandon(key, 'cancelled') };
          await ledger.advance(key, 'failed');
          return { outcome: { ledgerKey: key, status: 'failed', code: 'internal' } };
        }
        response = composePracticePaper(exam.title, paperQuestions(exam), { ...composeOpts, pageIndex: request.pageIndex });
        // Fail closed if any answer would appear in the paper.
        if (paperLeaks(exam, renderPlainText(response)) > 0) {
          await ledger.advance(key, 'failed');
          return { outcome: { ledgerKey: key, status: 'failed', code: 'internal' } };
        }""", """        let exam;
        try {
          exam = await deps.study.practiceExam(topics, signal);
        } catch (e) {
          if (signal.aborted) return { outcome: await abandon(key, 'cancelled') };
          // R-C1 / R9-E01: Agent 4 refuses a paper none of whose topics has questions; ask for topics instead.
          if ((e as { code?: unknown } | null)?.code !== 'NEEDS_CLARIFICATION') {
            await ledger.advance(key, 'failed');
            return { outcome: { ledgerKey: key, status: 'failed', code: 'internal' } };
          }
          exam = null;
        }
        const questions = exam === null ? [] : paperQuestions(exam);
        if (exam === null || questions.length === 0) {
          // An empty paper is never delivered (also with a question bank that returns one instead of refusing).
          response = composeClarification({ request }, composeOpts, 'Please name the topics', 'No questions were found for the topics written. Write the topics for the practice paper above the ANSWER command, separated by commas.', ['clarify-topics']);
          outcomeStatus = 'clarification';
        } else {
          response = composePracticePaper(exam.title, questions, { ...composeOpts, pageIndex: request.pageIndex });
          // Fail closed if any answer would appear in the paper.
          if (paperLeaks(exam, renderPlainText(response)) > 0) {
            await ledger.advance(key, 'failed');
            return { outcome: { ledgerKey: key, status: 'failed', code: 'internal' } };
          }
        }""", 'R-C1')

# INT-18: when the solver's curated reference already has an Answer, the model's own 'answer' section is not added
# (the same rule Agent 2 applies to engine results); the model still explains.
C = 'src/ai/chatbot.ts'
edit(C, """      const modelSections = defuseCommandLines(applyOutputPolicy(parsed.sections, parsed.roles, engineSections, profile.maxSections ?? 12, warnings, engineVerified), warnings);""",
        """      // INT-18: a curated reference that answers is the answer; a second, model-worded answer is not added.
      const curatedAnswers = curatedSections.some((s) => s.heading === `${CURATED_HEADING} — Answer`);
      const keep = parsed.sections.map((_, i) => i).filter((i) => !(curatedAnswers && parsed.roles[i] === 'answer'));
      if (keep.length < parsed.sections.length) warnings.push('The curated reference is shown as the answer; the AI provides the explanation only.');
      const modelSections = defuseCommandLines(applyOutputPolicy(keep.map((i) => parsed.sections[i]!), keep.map((i) => parsed.roles[i]!), engineSections, profile.maxSections ?? 12, warnings, engineVerified), warnings);""", 'INT-18')

# INT-03: engine sections that are not calculated results (Agent 3's published headings) get a background label,
# never "Verified by the calculation engine" or "includes rounded or approximate values".
E = 'src/output/compose/evidence.ts'
edit(E, "  | 'curated' | 'course-material' | 'general-knowledge' | 'standard-hint';",
        "  | 'curated' | 'course-material' | 'general-knowledge' | 'standard-hint' | 'engine-background';", 'INT-03')
edit(E, "  'standard-hint': 'Standard study hint (the same for every question of this kind)',\n};",
        "  'standard-hint': 'Standard study hint (the same for every question of this kind)',\n"
        "  'engine-background': 'Background from the calculation engine (not a calculated result)',\n};", 'INT-03')
edit(E, "const VERIFICATION = /^Verification\\b/;",
        "const VERIFICATION = /^Verification\\b/;\nconst BACKGROUND = /^(Key concepts|Notes|Exam tips|About this answer)$/;", 'INT-03')
edit(E, "  if (UNDEFINED.test(s.heading)) return 'undefined-result';\n  if (ctx.failedCheck)",
        "  if (UNDEFINED.test(s.heading)) return 'undefined-result';\n  if (BACKGROUND.test(s.heading)) return 'engine-background';\n  if (ctx.failedCheck)", 'INT-03')
