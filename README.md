# reMarkable AI Bridge

A local-first companion application for a reMarkable 2 tablet. You write naturally, activate AI help deliberately with `ANSWER`, and get one response, delivered as a new PDF on the tablet. Mathematics, physics, biology and study tools are built on top. The AI is inactive by default and can be locked (`LOCK AI`).

- **Specification:** [docs/SPECIFICATION.md](docs/SPECIFICATION.md). All 30 permanent features: [docs/FEATURES.md](docs/FEATURES.md).
- **Who owns what, contracts, branches:** [docs/AGENTS.md](docs/AGENTS.md).
- **Security and privacy rules (read before contributing):** [docs/SECURITY.md](docs/SECURITY.md).
- **Roadmap:** [docs/ROADMAP.md](docs/ROADMAP.md). Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Defaults: [docs/PREFERENCES.md](docs/PREFERENCES.md).

## Requirements

Node.js 26 or later. No npm dependencies (TypeScript runs through Node's built-in type stripping; erasable syntax only, no `enum`).

## Tests

```
npm test
```

One worker, synthetic data only. No test contacts a tablet or any network host other than loopback.

**For cloud agents:**
- Develop against `src/contracts/` and the mocks in `tests/mocks/` (mock tablet, in-memory store, LLM stub).
- Never run `node src/cli/bridge.ts list`, `export` or `experiment`: they target a physical tablet. Only `--help` and `doctor` are harmless.

## Privacy scan

```
node scripts/privacyScan.ts
```

It must report 0 findings before every commit and push (installed as Git hooks by the owner).

Code comments sometimes refer to `TESTING.md`, `DECISIONS.md`, `LIMITATIONS.md`, `FEASIBILITY.md`, `STAGE-1C-TECHNICAL-PLAN.md` or the transport review. Those are the owner's private development archive and are intentionally not part of this repository.
