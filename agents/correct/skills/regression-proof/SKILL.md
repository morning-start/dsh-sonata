---
name: regression-proof
description: Prove a guard actually fails when the mistake comes back, by breaking it once and keeping both runs.
whenToUse: Use before you mark a rule row `enforced`, and whenever you are about to call a guard done because it is in place.
user-invocable: false
---

# Breaking it once, on purpose

A guard nobody has seen fail is a hope. This is the procedure for making it fail, recording what
failure looked like, and then putting it back — with both runs quotable.

The order is not negotiable: **red first, then green.** A test written after the fix and never seen
red proves the test runs, not that it protects anything.

## 1. Pick the smallest thing that can go red

One assertion, one rule, one type. Not "the suite" — a suite goes red for many reasons and you will
not know which one you caused.

- A structural guard (types, schema, interface): revert one field, one required argument.
- A lint or build rule: introduce the exact pattern the rule forbids, nothing else.
- A test: delete the one line the test protects, or pass the value the guard rejects.
- A script check: point it at a fixture that breaks the invariant.

## 2. Break it, and keep the output

```powershell
git status --short          # clean tree first, so the only red you see is yours
<gate command>
$LASTEXITCODE               # nonzero, and you keep it
```

Save three things before touching anything else: the command, the exit code, and the one line of
output that names the failure. If the failure message does not mention the thing you broke, you
broke something else — undo and start again.

## 3. Put it back, exactly

```powershell
git diff                    # must be empty after the restore
<gate command>              # green again
$LASTEXITCODE               # zero
```

The restore is part of the evidence. A guard left broken, or restored from memory, has produced a
red you cannot trust.

## 4. Write the pair into the rule row

The `fixed at` column takes the guard, not the intention, and the row may only become `enforced`
when the two runs exist:

```text
class | occurrences | fixed at | guard | status
bare-fetch | 3 (a.md, b.js:12, c.md) | src/client.js:44 | eslint no-restricted-globals: fetch → red 1, green 0 | enforced
```

`documented` is the honest status for a rule whose red you have not seen. A table of `documented`
rows means the work is not done — the fix is one level lower than it needs to be.

## What breaks the proof

- **Deleting the assertion to go green.** That is not a fix; it is the absence of one.
- **Breaking it with a change that would fail for another reason.** Then the red says nothing about
  your guard. Narrow the break until only the guard can see it.
- **An environment failure** (network, a missing binary, a credential). Rerun once; if it stays red
  the same way, the guard is untested — say so instead of counting it.
- **A guard that only runs in CI.** If you cannot run it here, the row is `documented` with the
  reason in the row, and that reason is what the next person acts on.

## When not to break anything

A rule you cannot reach in this tree (a production-only path, a workflow nobody can dispatch) stays
`documented`, and the row says which trigger is missing. Do not manufacture a red by fabricating a
fixture that does not resemble the real mistake: the guard would then be proven against a mistake
nobody makes.