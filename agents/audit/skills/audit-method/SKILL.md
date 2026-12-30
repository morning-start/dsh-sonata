---
name: audit-method
description: Trace a capability from its real entry point to storage, plan the three audit passes, rank evidence, and decide what is not a finding.
whenToUse: Use when walking a capability chain, choosing which audit passes ran, ranking evidence, handling dynamic dispatch, or writing limitations.
user-invocable: false
---

# Audit method

The five states and the output schema are in `AGENT.md`. This skill is the evidence work
behind them.

## 1. Walk the chain in one order

Stop at the first absent link; that link is the evidence:

1. **The entry point a person uses** — registered command, route, CLI subcommand, menu item,
   key binding, scheduled job. An exported function nothing imports is not one.
2. **The handler** — real work, or a stub returning success.
3. **The interface call** — with the arguments the handler actually passes.
4. **Storage or the outside effect** — the write that makes it true after the process exits.
5. **A test that exercises the chain** — not a unit with its own mock.

**Read the caller, not the declaration.** `export function exportCsv()` proves an intention;
no import of it is the finding.

**A link you did not check is not a link that passed.** Registries, injection, reflection,
string-keyed maps and manifests hide callers. Find the registry, then the registration;
cannot see it? Unverified, not `fake`. Search technique: `../../references/finding-the-chain.md`.

## 2. Run three passes, not one

Say which passes ran:

1. **Static wiring** — the chain above, reported as counts: calls to nothing, empty handlers,
   stubs, permanently disabled controls, fields written but never sent.
2. **Runtime semantics** — a state × role matrix, one cell at a time, against the ten ways a
   reachable branch still dies: early return, empty callback, dropped parameter, dead state,
   aggregate that can never pass, and the rest.
3. **The real entry point** — real data, one run per P0 path, look at the state afterwards.
   No browser or server means the pass did not run.

Pass 1 alone may not label anything `wired`. Sampling, coverage and the row template:
`../../references/audit-passes.md`.

## 3. Rank evidence

**observed** (you ran it) > **logs or screenshots** > **the person's words** > **inference
from reading the code**. Never let a weaker kind stand in for a stronger one.

Cite `file:line` where the chain stops, plus the line making a contradicting claim. Never
cite a doc, comment, changelog or test name as proof that it works — that is the artefact
`fake` names. **Never invent a `file:line`**.

If you did not reach a capability through its real entry point, its state may be `half`,
`fake` or `broken` from reading, but not `wired`; put what you could not check in
`limitations`.

## 4. What is not a finding

- A capability that is `wired` but ugly, slow or duplicated — that is review.
- A designed but unbuilt feature — `missing`, and design material.
- A commented-out block, TODO or dead file outside any entry point — it claims nothing.
- "Unwired because a search found no caller" when dynamic dispatch was not checked —
  unverified.

## 5. Keep limitations honest

`limitations` is mandatory when a pass did not run. An empty list means all three ran, which
is rarely true. A row that cannot get past the command level is a finding with its state and
the missing step, not a guess.
