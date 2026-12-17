#!/usr/bin/env bash
# Agent 9: run the Agent 9 reliability suite against another commit WITHOUT merging anything.
#
#   tools/agent9/overlay.sh <git-ref> [more refs...]
#
# One ref  : a disposable detached worktree at that ref.
# Many refs: a disposable COMBINED review tree: the first ref (normally main) plus, from each
#            further ref, only the paths that ref changed relative to the first one (git diff
#            --name-only). Refs that touch the same path are refused (no silent overwrite).
# Then tests/reliability/agent9, tests/fixtures/agent9 and tools/agent9 from THIS checkout are
# copied in and only the Agent 9 suite is run. The worktree is removed afterwards (set
# R9_KEEP=1 to keep it). Nothing is committed, pushed or merged. NODE selects the runtime.
#
# Environment: NODE (default: node), R9_WORK (parent dir for the disposable tree; default mktemp),
#              R9_GLOB (default "tests/reliability/agent9/**/*.test.ts"), R9_REPORTER (default spec).
set -euo pipefail
[ $# -ge 1 ] || { echo "usage: $0 <ref> [refs...]" >&2; exit 2; }
SRC="$(git rev-parse --show-toplevel)"
NODE="${NODE:-node}"
PARENT="${R9_WORK:-$(mktemp -d)}"
TREE="$PARENT/r9-review-$$"
git -C "$SRC" worktree add -q --detach "$TREE" "$1"
cleanup() { if [ "${R9_KEEP:-0}" != "1" ]; then git -C "$SRC" worktree remove --force "$TREE"; else echo "kept: $TREE"; fi; }
trap cleanup EXIT
BASE="$1"; shift
declare -A OWNER=()
for ref in "$@"; do
  while IFS= read -r p; do
    [ -n "$p" ] || continue
    if [ -n "${OWNER[$p]:-}" ]; then echo "conflict: $p changed by ${OWNER[$p]} and $ref" >&2; exit 3; fi
    OWNER[$p]="$ref"
    if git -C "$SRC" cat-file -e "$ref:$p" 2>/dev/null; then
      mkdir -p "$TREE/$(dirname "$p")"; git -C "$SRC" show "$ref:$p" > "$TREE/$p"
    else rm -f "$TREE/$p"; fi
  done < <(git -C "$SRC" diff --name-only "$BASE" "$ref")
done
for d in tests/reliability/agent9 tests/fixtures/agent9 tools/agent9; do
  if [ -d "$SRC/$d" ]; then mkdir -p "$TREE/$d"; cp -R "$SRC/$d/." "$TREE/$d/"; fi
done
echo "review tree: base $(git -C "$SRC" rev-parse --short "$BASE")$(for r in "$@"; do printf ' + %s' "$(git -C "$SRC" rev-parse --short "$r")"; done)"
cd "$TREE"
"$NODE" --test --test-concurrency=1 --test-timeout=60000 --test-reporter="${R9_REPORTER:-spec}" "${R9_GLOB:-tests/reliability/agent9/**/*.test.ts}"
