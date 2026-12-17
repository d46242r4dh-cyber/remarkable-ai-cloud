# I6: notebook identity contract proposal (Part C)

Status: **PROPOSED** (OD-3). Agent 1 owns device identifiers and the export. Agent 2 owns
activation.

Executable form: `tests/agent5/models/identity.ts` with 13 tests in `tests/agent5/identity.test.ts`.

**Unverified physical fact.** The physical export is not assumed to carry page ids. Agent 1 has not
verified that it does. The contract therefore takes device page ids as optional input and fails
closed without them.

## 1. Rules

| Rule | Text | Test |
|---|---|---|
| I-1 | Keys are per installation: `HMAC(installationSecret, kind \| deviceId)`. The same device id gives different keys on different installations, and a key reveals no device id | per-installation keys |
| I-2 | A move or rename keeps identity. Folder and name are never part of identity | moved notebook |
| I-3 | A copy (new device notebook id) is a **new** notebook. A baseline is required and nothing is answered on first sight, whatever the content | copied notebook |
| I-4 | Page identity is the device page id. Reordering changes no key; the snapshot still records order | reorder |
| I-5 | A missing page id → `unidentified`. Duplicate page ids in one snapshot → `identity-conflict` for the **whole** notebook. A missing notebook id → every page `unidentified`, and no baseline. A LOCK still applies in all three cases | missing ids; duplicate ids |
| I-6 | Eligibility requires complete recognition coverage of the page. A baseline with incomplete coverage is **not committed** | coverage |
| I-7 | Content fingerprints are keyed per installation. They may only **suppress** an already-claimed command (copied page, copied notebook after baseline, re-read). They never make a page eligible or establish identity | copied page; fingerprints only suppress |
| I-8 | The snapshot id binds notebook key, ordered page keys, per-page content digest and exporter version | snapshot id |
| I-9 | A restart with the same secret keeps every key. A lost secret is a new installation: every notebook needs a new baseline | restart |

Page status values: `eligible`, `no-command`, `baseline-required`, `suppressed-claimed`,
`unidentified`, `identity-conflict`, `incomplete-coverage`. Only `eligible` permits an answer.

## 2. Interface sketch

```ts
interface NotebookIdentity { notebookKey: string | null; snapshotId: string | null }
interface PageIdentity { pageKey: string | null; index: number; coverage: number /* 0..1 */ }
type PageStatus = 'eligible' | 'no-command' | 'baseline-required' | 'suppressed-claimed'
  | 'unidentified' | 'identity-conflict' | 'incomplete-coverage';
```

These extend P3 additively. `pageKey` is the key Agent 11's search index uses (OD-12).

## 3. Open evidence (Agent 1, B1/B2; advisory, see the handoff §7)

1. Does the export carry a notebook id that is stable across rename, move and restart?
2. Does it carry page ids? Are they stable across reorder, and new on a page copy?
3. What changes on a notebook copy: a new notebook id, new page ids, or both?
4. Does the device ever reuse an id after deletion?

Until these are answered from physical evidence, I-5 applies.

If there are no page ids, the contract cannot answer. A **fallback is not proposed here**: anything
based on page index or fingerprints would violate I-4 and I-7. Any fallback needs an owner decision.

## 4. Relation to existing Agent 2 behaviour

The Agent 2 rig (`tests/agent5/compat/a2rig.ts`) uses synthetic page ids and stroke fingerprints. The
I5 copy suppression (identical strokes on the same line are a copy) is consistent with I-7.

The I5 residual a2 #4 (an export that omits page 0 still answers) is a coverage gap under I-6. The
notebook coverage there is incomplete.
