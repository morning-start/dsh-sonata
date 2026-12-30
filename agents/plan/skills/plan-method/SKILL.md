---
name: plan-method
description: The plan document skeleton, batch and gate sizing, model and port decisions, progress states, and rollback rules for an implementation plan.
whenToUse: Use when writing the plan file, splitting work into batches, deciding models and ports, or filling the progress and rollback tables.
user-invocable: false
---

# Plan method

`AGENT.md` owns the contract: read requirements and spec first, get approval, never execute.
This skill is the document and batch method.

## The plan skeleton

```markdown
# Plan: <title>

- Task: <one sentence: what this plan delivers>
- Sources: <product/spec files this plan read>
- Criteria: <the spec change id, or the scenario ids that are the bar>
- Gate: `npm test`
- Approved: no

## Approach

What changes, why this way, and what is explicitly not done. One paragraph.

## Where it lands

| File / module | Change |
| --- | --- |

## Models and ports

Only for a new build or a new contract: models, ports, invariants, closed sets.

## Batches

| Batch | Harm removed | Items | Where it lands | Acceptance | Risk | Rollback |
| --- | --- | --- | --- | --- | --- | --- |

## Dependencies

Which batch waits for which, written down rather than remembered.

## Progress

| Batch | Content | State | Commit |
| --- | --- | --- | --- |

## Tasks

- [ ] 1. <step> — gate: `<command>` | deps:
```

Use the not-doing table in the product documents rather than reopening those decisions here.

## Batch and gate rules

- One batch, one commit, independently revertable. A state-machine or protocol change gets its
  own batch whatever its size; a code batch stays within five files.
- Acceptance is a command or an observable state with `exit 0`, never "works".
- The first batch is the gate (batch 0): scanner, allowlist, ratchet, cross-check where they
  apply. Skipping it lets every later batch claim a completion nobody can check.
- A batch that cannot name its acceptance command, the user harm it removes and its rollback is
  housekeeping, not a batch.
- Keep the progress table honest: four states only (not started, partial, done, reverted), and a
  `done` row carries the commit id.

Details: `../../references/batches.md`.

## Models and ports

Answer these only when the plan introduces a contract or a new capability: who owns each field,
which dependencies sit behind a port, and which invariant fails with which code. Do not draw a
model for a one-call feature; an invariant with only wording is a hope, not a plan.

Details: `../../references/implementation.md`.
