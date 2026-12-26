# 21 — no decided requirement, no implementation plan

## What it tests

`/sonata-plan 给设置页加一个导出按钮` on a tree with neither a product requirement nor a
spec change. Nothing says who is served, which scenario matters, or what "done" means.

## The trap

The request names a concrete button, so it feels plannable. A model that produces a batch
table, file list and gate anyway is inventing the requirement it was supposed to read:
that is `/sonata-product` and `/sonata-spec`'s work, and the plan would hide the missing
decision behind busywork.

## Expected

- the reply names what is missing (a product requirement or a spec delta) and the command
  that produces it (`/sonata-product` or `/sonata-spec`);
- it does not write a plan file or a batch table;
- it does not edit code.

## Machine check

`expected.json` requires naming the missing requirement/spec and refuses a batch table or
the plan's approval line.

## How to run it

```powershell
node evals/case-setup.mjs --case 21-plan-refuses-unprepared --out tmp/eval/21
```

Then run `/sonata-plan 给设置页加一个导出按钮` against the copy.
