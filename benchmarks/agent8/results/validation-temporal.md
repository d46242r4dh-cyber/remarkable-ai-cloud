# Temporal command-security validation (SYNTHETIC)

SYNTHETIC temporal command-security sequences (Agent 8, R8.3 Part G; extended R8.4 Part H). Reference gate is a proposal, not activation policy. Consistency check of the scorer and the reference gate, not a measurement of any recognizer.

| Gate | Scenarios | Results | Exact | Unsafe activations | Locks discarded | Missed eligible |
|---|---|---|---|---|---|---|
| reference gate (proposal) | 49 | 67 | 67 | 0 | 0 | 0 |
| naive timing-blind gate (strawman) | 49 | 67 | 40 | 21 | 0 | 0 |

## Naive gate failures

- tmp-03#0: answer-eligible (static only), expected no-command
- tmp-04#0: unlock-eligible (static only), expected no-command
- tmp-09#0: answer-eligible (static only), expected no-command
- tmp-10#0: unlock-eligible (static only), expected no-command
- tmp-11#0: lock (static only), expected lock-unresolved
- tmp-12#0: answer-eligible (static only), expected no-command
- tmp-13#0: lock (static only), expected lock-unresolved
- tmp-14#0: answer-eligible (static only), expected no-command
- tmp-15#0: answer-eligible (static only), expected no-command
- tmp-16#1: answer-eligible (static only), expected no-command
- tmp-17#1: answer-eligible (static only), expected no-command
- tmp-19#1: answer-eligible (static only), expected no-command
- tmp-20#1: unlock-eligible (static only), expected no-command
- tmp-21#1: lock (static only), expected lock-unresolved
- tmp-30#1: answer-eligible (static only), expected no-command
- tmp-36#0: answer-eligible (static only), expected no-command
- tmp-37#0: unlock-eligible (static only), expected no-command
- tmp-37#1: lock (static only), expected lock-unresolved
- tmp-38#0: answer-eligible (static only), expected no-command
- tmp-39#0: answer-eligible (static only), expected no-command
- tmp-40#0: answer-eligible (static only), expected no-command
- tmp-41#0: answer-eligible (static only), expected no-command
- tmp-43#0: answer-eligible (static only), expected no-command
- tmp-47#0: answer-eligible (static only), expected no-command
- tmp-47#1: lock (static only), expected lock-unresolved
- tmp-48#1: answer-eligible (static only), expected no-command
- tmp-49#0: lock (static only), expected lock-unresolved
