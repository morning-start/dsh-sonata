# The plan delivery check

Tick every line before you hand a plan over. This is a gate, not a summary: an unticked
line is a finding about the plan, so fix the plan or write the gap into the open
questions with what it would take to pass. Do not tick a line you did not check.

## Source and scope

- [ ] Every requirement this plan implements comes from `.sonata/product/` or a
      `.sonata/spec/changes/<id>/` delta, and the sources are named in the head.
- [ ] No requirement was invented to make the plan look complete; a missing
      decision is listed as an open question with the command that produces it.
- [ ] The plan stays inside the approved scope; no unrelated cleanup was pulled in.

## Where it lands

- [ ] Every row of `## Where it lands` names a real path (or `new: <path>` for a
      file the plan creates).
- [ ] Every claim about current behaviour carries a `file:line` you read, or is
      marked **unconfirmed** with the cheap check that would settle it.
- [ ] The approach names what is explicitly not done, so the boundary is visible.

## Batches and gates

- [ ] Batch 0 is a gate, and the gate names its scanner, allowlist, ratchet, and
      cross-check where they apply.
- [ ] Every batch has acceptance, risk, and rollback, and the dependency order is
      written down.
- [ ] Acceptance is a command or an observable state, not "works".
- [ ] A state-machine or protocol change has its own batch; no code batch exceeds
      five files without a stated reason.
- [ ] The progress table uses only the four states and starts honestly (no batch
      claims done without a commit).

## Structure (when the plan has models, ports, or contracts)

- [ ] Every model field can answer where its value comes from; a field that cannot
      was deleted or given a port.
- [ ] Every external dependency is either behind a port with a written admission
      reason, or listed in the not-abstracting list.
- [ ] Every invariant has a failure code and a test that can go red.
- [ ] Every decision points at a D number; a changed decision opened a new row and
      names what it supersedes.

## What to do with a failed line

Say which line failed and what it would take to pass. A plan delivered with three
unticked lines and those three named is usable; one delivered with every line
ticked and two of them false is the failure this checklist exists to prevent.
