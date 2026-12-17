# Validator negative fixtures (Agent 10, UX10.3 section T)

Deliberately invalid static files. `node prototypes/agent10/validate.mjs --self-test` checks that each `m<rule>-*` file raises
that rule and that each `ok-*` file raises nothing. They are never part of the gallery and never shipped. Synthetic only.
Document-level rules (M-7 protected values against renderer fixtures, M-11 references in docs) are not covered here; they run
on the real prototype set.

Functional-component rule M-17 (production-interface sprint): `m17-*.html|mjs` and `ok-app-*.html|mjs` are checked with the
rules for `prototypes/agent10/app/` (functional disclaimer, module scripts only, Content-Security-Policy, typed and named buttons,
no network, eval, HTML injection or model timers) instead of the static M-1/M-2 rules.
