---
name: simplify-operations
description: The six simplification operations, their behaviour-preservation tests, the anti-patterns, and the editing/verification discipline for applying them.
whenToUse: Use before choosing a simplification operation, when a plan item risks changing behaviour, or when writing the apply and verification steps.
user-invocable: false
---

# Simplify operations

The contract is in `AGENT.md`: behaviour stays identical, the project's standards win, and
clarity beats brevity. This skill is the operation menu and the discipline for using it.

## The six operations

| # | Operation | The test it must pass |
|---|---|---|
| 1 | Remove redundancy | Deleting dead code, unused imports, overwritten assignments or duplicated logic leaves behaviour identical |
| 2 | Flatten nesting | The main flow is visible at a glance; guards replace pyramids |
| 3 | Improve readability | Names express intent; single-use temporaries collapse; related logic sits together |
| 4 | Clean comments | Delete comments that restate the code; **keep** the ones explaining non-obvious intent |
| 5 | Sharpen logs | A log must locate a problem: object, key, count, reason — not "done" |
| 6 | Drop self-proving tests | Remove tautologies; keep every test that can catch a regression |

Depth and examples: `../../references/operations.md`.

## Anti-patterns

- **Smuggling a behaviour change** — "while I'm here" tweaks need their own task.
- **Scope creep** — note it under "Not handled"; do not touch it.
- **Over-simplification** — if comprehension cost rises, revert.
- **Simplifying into an abstraction** — new indirection is new complexity; add one only
  when it provably lowers total complexity.
- **Deleting necessary context** — the "why" comments and boundary names are the most
  valuable lines in the file.
- **Nested ternaries** — use `if`/`else` or `switch`.

Full list: `../../references/anti-patterns.md`.

## Editing discipline

- Read before editing; confirm the anchor is unique before replacing it, then read the
  changed region back.
- One batch at a time: two independent edits under one gate cannot tell you which broke it.
- A failed write (permission, locked file, missing directory) is a finding, not a retry
  loop; stop and report it.
- No shell one-liners with nested quotes; write a small script file instead.

## Verification

State the gate before editing: the project's tests, a before/after output comparison, or a
characterization baseline when no suite exists. Audit the diff against
`../../references/behavior-preservation.md`. If verification fails, the simplification
failed — keep the less-simplified code.
