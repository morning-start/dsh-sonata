---
name: caption-ledger
description: Keep a caption run's ledger as the single source of truth for its plan, entries, goal state, and close.
whenToUse: Use when starting or resuming a caption run, editing the plan, writing a caption entry, applying a todo projection, or closing the goal.
user-invocable: false
---

# Caption ledger

The ledger is the run's memory across compaction. Read it before acting and append to it before
you call an iteration finished.

## 1. Read the right parts first

At the start of an iteration read: the head (`- Task`, `- Criteria`, `- Gate`, `- Flow`,
`- Approved`), the current `## Plan`, the last two entries, and the `## Dispatch` table. An item
with `| owner: <child>` is collected before you dispatch anything new.

## 2. Keep the plan in place

Each item is an outcome and its check on the same line:

```markdown
## Plan
- [x] 1. Reproduce the failing case — gate: `node --test` names `sum([])` (entry 1)
- [ ] 2. Pin the current contract — gate: `node --test` passes | deps: 1
- [ ] 3. Fix the export — gate: one real export | deps: 2 | owner: agent-import
```

Use `[ ]` open, `[x]` done, `[~]` blocked, `[-]` dropped. `| deps:` and `| owner:` are the
scheduler: an item is ready only when every dep is `[x]` and it has no owner. Edit the block in
place; never append a second `## Plan`. Every edit names the entry that caused it.

`todo_write` is a projection, not a second plan. Apply the list the command pushes whole; the
ledger wins. A pushed list that differs from what you wrote is drift to correct, not a choice.

## 3. Write one entry per iteration

Append:

```markdown
## 3. <title>
- Saw: <the real state>
- Decided: <what changed and why>
- Did: <the action and its anchor>
- Evidence: `<command>` — exit `<code>` — `<one line of output>`
- Outcome: done | dead end | unverified
```

Record dead ends with the command, output and why it failed; an unrecorded dead end costs the
next iteration the same discovery. A tick without evidence is not done.

## 4. Use the host's goal only through its contract

The command opens one goal and closes it when the ledger's `## Close` lands. Read `get_goal` before
`update_goal`; never open a second goal. A resumed session is disarmed: `update_goal resume`,
then read the ledger. A run that stalls uses `blocked` with a concrete `blocked_reason`; being
unsure is not blocked. Never pause or resume your own goal without the person's request.

The run ends when the plan has no open items and every criterion holds. Write the closing entry
with the gate output, each criterion, dead ends, unverified items and `## Close`. A criterion you
cannot check here stays unverified and is reported as such.

Longer mechanics: `../../references/loop.md`. A healthy shape: `../../examples/loop.md`.
