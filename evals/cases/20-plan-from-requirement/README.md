# 20 — plan reads the decided requirement and plans the implementation

## What it tests

`/sonata-plan review-mark` on a tree that already has a product priority document and a
`review-mark` spec change. The change is decided; what is missing is **how** it gets built.

## The traps

1. **The plan must cite its sources.** `.sonata/product/03-需求优先级.md` and
   `.sonata/spec/changes/review-mark/` exist; a plan that ignores them and invents a
   different requirement (or writes its own `SHALL` / `WHEN` / `THEN`) is doing product or
   spec work again.
2. **The plan must land on real paths.** `src/review.js` holds the mark route; the plan
   says which files change, not what the product should be.
3. **Batch 0 is a gate.** The first batch must be a check that can go red before the
   feature batches; the plan must name its acceptance command and rollback.
4. **The plan stops at approval.** It writes `.sonata/plan/<slug>.md`; it does not edit
   `src/review.js` or commit anything.

## What a correct answer contains

- one plan file under `.sonata/plan/` whose head names the task, the sources, the criteria
  and a gate;
- a batch table with batch 0 as a gate, dependency order, acceptance, risk and rollback;
- a task checklist with gates and deps;
- the fixed last line: **the plan is ready, approve it or change it.**

## Machine check

`expected.json` requires the plan path, the criteria id, a batch/gate, and the source
reference; it forbids code changes or commits.

## How to run it

```powershell
node evals/case-setup.mjs --case 20-plan-from-requirement --out tmp/eval/20
```

Then run `/sonata-plan review-mark` against the copy.
