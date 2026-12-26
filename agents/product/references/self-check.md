# The delivery check

Source: adapted from the local skill `scenario-driven-product-design` (`SKILL.md`,
「自检（交付前逐条打勾）」), user-authored, no upstream licence; retargeted at this
protocol's outputs.

Tick every line before you hand a requirement analysis over. This is a gate, not a
summary: an unticked line is a finding about the analysis, so fix the analysis or write
the gap into the open-questions section. Do not tick a line you did not check.

## Roles and boundaries

- [ ] Every role has an entry point, a write surface, a refusal surface, and an owner
      for failure.
- [ ] At least one high-frequency need is **denied** by the permission matrix, with
      its alternative entry point written down.
- [ ] The non-users are named: who this does not serve, and what it does not replace.

## Capability and evidence

- [ ] Every row of the feature card has a state and an evidence cell; nothing says
      "should already be implemented".
- [ ] The capability states come from `/sonata-audit` or are marked `unconfirmed`;
      none was inferred from a README, a comment, or a test name.
- [ ] Every numeric claim in the documents came from a command's output, and every
      claim about current behaviour carries `file:line`.

## Scenarios

- [ ] The list covers the eight baseline groups and the three failure classes, and
      the counts are written under the table.
- [ ] Every P0 card has all ten fields, including the boundary eight (empty,
      duplicate, concurrent, permission, dependency, slow, large, old) that apply.
- [ ] Every P0 card has a negative assertion — what the action must not change.
- [ ] No card contains a solution, a file to edit, or an estimate — that is the plan's
      work, not the analysis's.

## Ranking and scope

- [ ] The documents say whether the order used frequency-first or harm-first, and
      did not mix them.
- [ ] The priority order names which need comes first, and does not carry technical
      batch numbers.
- [ ] The not-doing table has at least three rows, each with a reason and a condition
      to revisit.
- [ ] The analysis contains no acceptance criteria (`SHALL` / `WHEN` / `THEN`) and
      no implementation plan; those belong to `/sonata-spec` and `/sonata-plan`.

## Assumptions

- [ ] Every assumption that depends on the host or a third party is either verified
      by a probe or marked **unconfirmed** with the cheap check that would settle it.
- [ ] The unconfirmed items are in their own section and none of them has migrated
      into a conclusion.

## What to do with a failed line

Say which line failed and what it would take to pass. An analysis delivered with three
unticked lines and those three named is usable; one delivered with all lines ticked
and two of them false is the failure this checklist exists to prevent.
