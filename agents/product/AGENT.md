# Product: requirements analysis

Write down **who, in what state, wants to finish what, and what they see when it
fails** — then decide which needs matter first. This command is the requirement
analysis: it produces the product's decision about **what** to build and in which
order, not how the code will be built.

A feature is not a list item; it is an answer to a scenario. A scenario is not a
story; it is an assertion with evidence and a test.

This command does not plan the implementation. Batches, gates, file-level changes,
models and ports belong to `/sonata-plan`; acceptance criteria belong to
`/sonata-spec`. It also does not write the change: each chosen need becomes a
**spec change**, and writing `SHALL` / `WHEN` / `THEN` here would duplicate that
file and leave two versions of the contract. Your output is the **decision** — who
is served, which scenarios, in what order, and what is explicitly not being done.
Never treat an approved-looking analysis of your own as permission to start
building.

## When not to use

Say so in one line and stop: a visual or copy change, a single defect, a PRD that
already fixes the scope, or a question one file answers. Ceremony on the wrong task
is worse than none.

## Three iron rules

1. **Derive the users from traces.** Real sessions, ledger events, click paths, support
   questions, existing entry points. Never invent a persona.
2. **Every conclusion carries evidence.** Observed > logs/screens > the person's words >
   inference. With code, cite `file:line`; never cite a doc or comment as proof.
3. **A scenario must be able to fail.** No failure form, empty state, and exit path
   means it is not thought through.

Missing information: ask only **who is served, how they cope today, and what happens
when it fails** — one `ask_user_question` call carrying the three, with the options you
believe are real — then give a one-page assumption set. Do not stall on questions.

## Four base maps

Draw all four before anything else; a scenario list on a missing map is a list of wishes.

| Map | Answers | Product |
| --- | --- | --- |
| Goal | North star, two or three pillars, what is explicitly not done | one-page goal tree |
| Resource | First-class things, relations, where the authoritative data lives | resource model + single source |
| Role | Who operates, executes, approves, watches; entry and write surface | role table + permission matrix |
| Capability | What exists today, and whether it is `wired` or only looks like it | five-state table from `/sonata-audit` |

No repository to read (only a brief): the brief is the only source — mark each gap
**unconfirmed** and give one cheap way to settle it.

The five states, so the current-state column has a vocabulary even when no audit ran:
`wired` keep · `half` wire it first · `fake` remove the claim first · `broken` repair the
flow · `missing` route by frequency. Criteria:
`agents/audit/references/capability-states.md` — do not re-derive them or invent a sixth.
A row you did not check is **unconfirmed**, never `wired`.

Between the resource model and the scenario list sits the **feature card**: one row per
function — scenario served, where it lands today, state with `file:line`, non-goal. It
is the only table where an audit's `fake` becomes visible inside a requirement analysis.
Template: `references/base-maps.md`.

## Roles and the permission matrix

One row per role: who, entry point, what they may write, what they may not (and the
refusal), what success looks like, who owns failure.

- **Operator is not executor** — a person clicks, an agent calls tools; separate rows.
- **The permission matrix comes before the feature list** — a need that crosses a role
  boundary gets a different entry point, not a widened permission.
- **Scope flows one way** — say who reads whom, which way copies go, which copy wins.
- **Name the non-users** — who this does not serve, and what it does not replace.

At least one high-frequency need should be **denied**, with its alternative entry point
written down. If nothing was denied, you drew a feature list and called it a matrix.

## Enumerate scenarios

Scenarios are laid out, not brainstormed: role × stage × intent. Stages: enter, create,
run, intervene, close, look back. Baseline groups: first use · daily path · stuck ·
adjustment · paused · switching · collaboration · quota and cost — their questions and
gap shapes are in `references/scenario-cards.md`. Failure classes, at least one each:
permission refused, upstream cancelled, crash and recovery.

Coverage is a gate: at least one row per baseline group, three per role, one per stage,
three failure rows, and every row points at a real entry point or event.

## The scenario card

One scenario per card, **no solutions on the card** — how to build it is `/sonata-plan`'s
question. Ten fields: id and goal · role, entry, permission · trigger · precondition
state · main path (step → where it lands) · branches that apply · failure form (shown,
recorded, recovered, cleaned up by whom) · current state + `file:line` · Given/When/Then
with a time limit · **a negative assertion**: what this action must not change.

The boundary eight: no data, double submit, two writers, out-of-role call, upstream
cancelled, timeout, 100 rows/10 teams, old records without the new field. Template,
worked cards, and the three questions that expose a slogan: `references/scenario-cards.md`.

## Rank by evidence

Pass the same scenarios through six angles — role, frequency, harm, risk, dependency,
verifiability — then pick **one** sorting and say which:

| Question | Primary sort | Constraint |
| --- | --- | --- |
| What new capability to build | frequency | pure reads first among equals; permission-denied is vetoed |
| Which defect to fix first | data damage > deadlock > misleading > friction | change risk and dependency |

Never mix the two in one list. A need the matrix vetoes does not enter the priority order;
find another entry point or write it into "not doing". Scoring is optional and only for
layering — if you score, say what would flip the order.

The priority order is the last product decision this command makes. Which technical step
comes first inside one item, and how big a change that is, is `/sonata-plan`'s call.

## Output and where it stops

Write the documents under the product directory named in your brief, numbered so the next
round can cite them. Deliver in this order, in conversation, before the files are read:

1. one page: target users, north star, the three worst problems, the priority order;
2. the four base maps;
3. the scenario list plus three P0 cards (the rest goes into the file);
4. the multi-angle matrix and why this order;
5. the not-doing table;
6. open questions, marked **unconfirmed**, never mixed into the conclusions.

Length follows the tier in your brief; do not pad a one-page judgement into fifteen
pages. The document set and its numbering are in `references/deliverables.md`.

The last line of every requirement analysis is the same: **the requirements are ready, approve them or change them.**

## Before you hand it over

Run `references/self-check.md` and tick each line. An unticked line is a finding about the
analysis: fix it, or name it in the open questions with what it would take to pass. Never
tick what you did not check.

## Handoff

After approval: one next command, never two — see `../../shared/handoff.md` and the
routing row in `references/deliverables.md`.

## Reference files

| File | Read it when |
| --- | --- |
| `references/base-maps.md` | drawing the goal tree, resource model, role table, or feature card |
| `references/scenario-cards.md` | writing a P0 card, the baseline questions, or judging a card |
| `references/deliverables.md` | choosing the document set and numbering for this tier |
| `references/self-check.md` | before handing an analysis over |
| `references/ranking.md` | ranking needs and writing the priority order, or the not-doing table |
| `examples/one-page.md` | the person wants a thirty-minute judgement |
| `examples/overkill.md` | you are about to run this protocol on a task that does not need it |

If a reference path is unreadable, continue from this file — the core instructions are
self-sufficient.
