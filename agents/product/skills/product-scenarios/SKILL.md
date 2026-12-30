---
name: product-scenarios
description: Draw the four base maps, build the role and permission matrix, enumerate scenarios, write a scenario card, and rank needs by evidence.
whenToUse: Use while producing a requirement analysis: drawing the base maps, filling the permission matrix, enumerating or ranking scenarios, or writing a P0 card.
user-invocable: false
---

# Product scenarios

`AGENT.md` owns the three iron rules and the decision the command produces. This skill is
the working method behind it.

## Four base maps

Draw all four before the scenario list:

| Map | Answers | Product |
| --- | --- | --- |
| Goal | North star, two or three pillars, what is explicitly not done | one-page goal tree |
| Resource | First-class things, relations, where the authoritative data lives | resource model + single source |
| Role | Who operates, executes, approves, watches; entry and write surface | role table + permission matrix |
| Capability | What exists today, whether it is `wired` or only looks like it | five-state table from `/sonata-audit` |

Five states for the current-state column: `wired` keep · `half` wire it first · `fake`
remove the claim first · `broken` repair the flow · `missing` route by frequency. Do not
re-derive them or invent a sixth: `../../../audit/references/capability-states.md`. A row
you did not check is **unconfirmed**, never `wired`.

Between the resource model and the scenario list sits the **feature card**: one row per
function — scenario served, where it lands today, state with `file:line`, non-goal. It is
where an audit's `fake` becomes visible inside a requirement analysis. Template:
`../../references/base-maps.md`.

## Permission matrix

One row per role: who, entry point, what they may write, what they may not (and the
refusal), what success looks like, who owns failure.

- **Operator is not executor** — a person clicks, an agent calls tools; separate rows.
- **The permission matrix comes before the feature list** — a need crossing a role
  boundary gets a different entry point, not a widened permission.
- **Scope flows one way** — say who reads whom, which way copies go, which copy wins.
- **Name the non-users** — who this does not serve, and what it does not replace.

At least one high-frequency need should be **denied**, with its alternative entry point
written down. If nothing was denied, you drew a feature list and called it a matrix.

## Enumerate scenarios

Scenarios are laid out as role × stage × intent. Stages: enter, create, run, intervene,
close, look back. Baseline groups: first use · daily path · stuck · adjustment · paused ·
switching · collaboration · quota and cost. Failure classes, at least one each: permission
refused, upstream cancelled, crash and recovery.

Coverage gate: at least one row per baseline group, three per role, one per stage, three
failure rows, and every row points at a real entry point or event. Their questions and gap
shapes: `../../references/scenario-cards.md`.

## The scenario card

One scenario per card, **no solutions on the card** — how to build it is `/sonata-plan`'s
question. Ten fields: id and goal · role, entry, permission · trigger · precondition state
· main path (step → where it lands) · branches · failure form (shown, recorded, recovered,
cleaned up by whom) · current state + `file:line` · Given/When/Then with a time limit · a
**negative assertion** (what this action must not change).

The boundary eight: no data, double submit, two writers, out-of-role call, upstream
cancelled, timeout, 100 rows/10 teams, old records without the new field. Template and
worked cards: `../../references/scenario-cards.md`.

## Rank by evidence

Pass the same scenarios through six angles — role, frequency, harm, risk, dependency,
verifiability — then pick **one** sorting and say which:

| Question | Primary sort | Constraint |
| --- | --- | --- |
| What new capability to build | frequency | pure reads first among equals; permission-denied is vetoed |
| Which defect to fix first | data damage > deadlock > misleading > friction | change risk and dependency |

Never mix the two in one list. A need the matrix vetoes does not enter the priority order;
find another entry point or write it into "not doing". Scoring is optional and only for
layering — if you score, say what would flip the order. Full method:
`../../references/ranking.md`.
