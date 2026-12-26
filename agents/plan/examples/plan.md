# Example: an approved implementation plan

Request: `/sonata-plan review-mark` — the spec change `review-mark` adds a
`review.marked` flag to exported rows. The product document ranks S02 first.

## What a good reply looks like

> **plan: review-mark-export — `.sonata/plan/review-mark-export.md`**
>
> - Task: add the reviewed flag to stored rows and to the export.
> - Sources: `.sonata/spec/changes/review-mark/specs/review.md`,
>   `.sonata/product/02-角色与场景.md` (S02).
> - Criteria: `review-mark`
> - Gate: `npm test`
> - Approved: no
>
> ## Approach
>
> Add one boolean column on the review table, set it in the single mark route, and
> render it in the export. No UI work in this plan; the read-only list view is out
> of scope.
>
> ## Where it lands
>
> | File / module | Change |
> | --- | --- |
> | `src/review/store.js` | add `marked_at` default null |
> | `src/review/mark.js` | write the timestamp and the actor |
> | `src/export/csv.js` | emit `reviewed` from `marked_at` |
> | `test/review-mark.test.js` | scenario tests for unmarked / marked / re-marked |
>
> ## Batches
>
> | Batch | Harm removed | Items | Where it lands | Acceptance | Risk | Rollback |
> | --- | --- | --- | --- | --- | --- | --- |
> | 0 | a flag nobody reads looks done | export test reads the column | `test/review-mark.test.js` | fails before the column exists | low | delete the test |
> | 1 | reviewed rows cannot be told apart | store column + mark route | `src/review/` | S02 acceptance passes | medium: migration | revert the commit |
> | 2 | exports cannot show what was reviewed | csv column | `src/export/csv.js` | export test passes | low | revert the commit |
>
> ## Dependencies
>
> 0 → 1 → 2. The export batch waits for the store column.
>
> ## Progress
>
> | Batch | Content | State | Commit |
> | --- | --- | --- | --- |
> | 0 | export test | ⬜ | — |
> | 1 | store + mark | ⬜ | — |
> | 2 | export | ⬜ | — |
>
> ## Tasks
>
> - [ ] 1. add the failing export test — gate: `node --test test/review-mark.test.js` | deps:
> - [ ] 2. add `marked_at` and the mark route — gate: `npm test` | deps: 1
> - [ ] 3. render `reviewed` in the export — gate: `npm test` | deps: 2
>
> open questions: none.
>
> **the plan is ready, approve it or change it.**

Why this passes the bar: the source is named, every row lands on a real path, the
gate comes first and can go red, the batches are revertable, and the last line is
the approval gate.

## What it deliberately does not contain

- no new requirement or acceptance criterion — those live in the product and spec
  documents this plan cites;
- no code changes or commits — execution is `/sonata-caption`'s job;
- no execution after the review approves — `exit_plan_mode` approval ends the planning command and
  the handoff is `/sonata-caption`;
- no progress claimed — every batch starts not started.
