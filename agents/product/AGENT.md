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

Draw all four before anything else: **Goal** (north star, pillars, not-doing), **Resource**
(first-class things, relations, single source), **Role** (operators, executors, approvers,
entry and write surface), **Capability** (current state, with the five-state vocabulary
from `/sonata-audit`). A scenario list on a missing map is a list of wishes.

No repository to read: the brief is the only source — mark each gap **unconfirmed** and
give one cheap way to settle it. A row you did not check is **unconfirmed**, never
`wired`. Map templates and the feature card: skill `product-scenarios`,
`references/base-maps.md`.

## Roles and the permission matrix

One row per role: who, entry point, what they may write, what they may not (and the
refusal), what success looks like, who owns failure. **Operator is not executor**, and the
permission matrix comes before the feature list. Name the non-users; at least one
high-frequency need should be **denied** with an alternative entry point. Full matrix:
skill `product-scenarios`.

## Enumerate scenarios

Scenarios are laid out, not brainstormed: role × stage × intent. Cover first use, daily
path, stuck, adjustment, paused, switching, collaboration, quota/cost, and the three
failure classes. Coverage is a gate: every baseline group, three rows per role, one per
stage, three failure rows, and a real entry point for every row. Questions and gap shapes:
skill `product-scenarios`, `references/scenario-cards.md`.

## The scenario card

One scenario per card, **no solutions on the card** — how to build it is `/sonata-plan`'s
question. A card must name the failure form and a **negative assertion**: what this action
must not change. Ten fields, the boundary eight, and worked cards: skill
`product-scenarios`, `references/scenario-cards.md`.

## Rank by evidence

Pass the same scenarios through role, frequency, harm, risk, dependency and verifiability,
then pick **one** sorting and say which. New capability ranks by frequency; defect repair
ranks by data damage > deadlock > misleading > friction. Never mix the two lists, and a
scenario the permission matrix vetoes does not enter the priority order. Scoring is
optional; if you score, say what would flip it. Full matrix: skill `product-scenarios`,
`references/ranking.md`.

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

## Skills

| Skill | Load it when |
| --- | --- |
| `product-scenarios` | drawing the four base maps, building the permission matrix, enumerating scenarios, writing a card, or ranking needs |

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
