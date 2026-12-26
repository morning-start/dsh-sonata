# Ranking, the not-doing table, and the next command

Source: adapted from the local skill `scenario-driven-product-design`
(`references/plan-and-batches.md`), user-authored, no upstream licence; retargeted
at the requirement analysis. The implementation batches moved to
`agents/plan/references/batches.md`.

## Rank by evidence

Pass the same scenarios through six angles — role, frequency, harm, risk, dependency,
verifiability — then pick **one** sorting and say which:

| Question | Primary sort | Constraint |
| --- | --- | --- |
| What new capability to build | frequency | pure reads first among equals; permission-denied is vetoed |
| Which defect to fix first | data damage > deadlock > misleading > friction | change risk and dependency |

Never mix the two in one list. A list that mixes "users hit this daily" with "this
corrupts data" cannot be defended when the person asks why one comes before the other.
A need the permission matrix vetoes does not enter the priority order; find another
entry point or write it into "not doing".

Scoring is optional and only for layering. If you score, say what would flip the order.

Two different questions, one document:

- **Which need first** is a product decision, and it is yours.
- **In what technical order the chosen need gets built** is `/sonata-plan`'s decision.
  Do not write batch numbers here; write priority numbers.

## The not-doing table

```markdown
| Not doing | Why | When to revisit |
|---|---|---|
| mobile client | no trace of mobile use in the sessions | after the desktop path is `wired` |
| bulk import | permission matrix denies it to every current role | when an admin role exists |
```

This table's job is to stop the same decision being reopened every round. Three
rows minimum; a product analysis with none has not said no to anything and will
absorb every "while we are here". Every row carries the condition that would bring it
back; "not now" without one is a deferral, not a decision.

## The decision table

```markdown
| D  | Decision | Impact | Supersedes |
|---|---|---|---|
| D7 | review approval belongs to the operator role | approval route, permission matrix | — |
| D9 | approval may be delegated to a reviewer | D7's owner check | D7 |
```

Changing your mind opens a new row that names what it replaces. Editing the old row in
place destroys the only record of why the current product looks like this.

## What the approved analysis becomes

The last line of this role's reply is fixed ("the requirements are ready, approve them
or change them"), so the routing decision is the sentence **after** approval. Exactly
one next command, never two:

- a chosen need needs written acceptance criteria before anyone plans the build →
  `/sonata-spec <need>`
- a spec change folder already exists for the chosen need →
  `/sonata-plan <change-id>`
- a chosen need cannot be described because nobody knows what exists today →
  `/sonata-audit` first; the five-state table is an input this run is supposed to
  cite, not invent

A need that goes to spec and a need that goes to plan in the same reply is the model
asking the person to choose, which is a question it can ask directly. An approved
analysis with no evidence behind its first row is not ready for either: go back to the
base maps.
