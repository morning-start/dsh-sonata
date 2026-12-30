---
name: parallel-dispatch
description: Decide whether a caption plan has a parallel wave, write the dispatch table and child briefs, collect results, and prove the merged tree.
whenToUse: Use before dispatching any child agent, when deciding whether a wave exists, when writing an expert brief, or when merging parallel results.
user-invocable: false
---

# Parallel dispatch

The caption loop stays the owner of the plan. This skill only answers how to split one wave of
that plan, brief the children, and merge what comes back.

## 1. Test the shape before paying for parallelism

A wave exists only when the plan has **two or more ready items** whose `deps` are green, with
disjoint write paths, each with its own gate, and more than a one-line edit per item. One ready
item, shared files, or one gate for all of them is not a wave. Shape decides first; cost never
turns a non-wave into a wave.

## 2. Write the dispatch table and owners first

Before any child starts, write the rows in the ledger's `## Dispatch` table:

```markdown
## Dispatch
| child | lane | paths | gate | state | entry |
| --- | --- | --- | --- | --- | --- |
| agent-auth | build | src/auth/** | `npm test -- auth` | running | — |
```

Put `owner: <child>` on the plan item in the same edit. `state` runs `running` → `returned` →
`merged`; a failed child is `failed` with the reason. A resumed run collects owned items before
dispatching anything new.

## 3. Choose one mechanism per slice

| Slice | Mechanism |
| --- | --- |
| Analysis of an area, read-only | `subagent` |
| A build slice with disjoint paths | `subagent` |
| A slice that needs the conversation's history | `subagent_fork` |
| The slice is exactly review / simplify / scrub | `/sonata-review sub`, `/sonata-simplify sub`, `/sonata-scrub sub` |

Do not hand-write a review brief for paths you would also pass to `/sonata-review sub`; that is
two reports of one change. The child does not see this conversation, so its brief carries
everything. The plugin's `sub` runs are single-flight; ordinary `subagent` dispatches are capped
only by your write-set discipline. At most three children per wave. Children may not fan out.

## 4. Write briefs that can be checked

Every brief carries:

```markdown
- Lane: analysis (read-only) | build (writes)
- Task: one sentence
- May read: <paths or "the repository">
- May write: <exact paths, or "none">
- Must not touch: <shared files, other slices>
- Gate: `<command>` (build lane only, with its expected shape)
- Output: findings with file:line and evidence | changed files + gate output
- If blocked: stop and report; do not edit outside scope
```

Carry every constraint you were given for yourself — no git, no dependency, no leaving the tree —
because the child inherits your words, not your instructions. Name the gate command, not an
expected count. One mechanism per slice; one owner per path.

## 5. Experts are paragraph briefs

When a slice needs knowledge the loop lacks, write the expert as a paragraph in the ledger. The
five parts are identity and bar, what it looks at, what counts as a finding, what is not a
finding, and output shape. Do not create an expert to avoid a decision or as a second opinion on
your own code. Read `../../references/experts.md` for the five-part method and worked example.

## 6. Run, collect, merge, prove

1. Dispatch the briefs in one message so they run concurrently; do your own item while they run.
2. Collect with `wait_agent` for every child before trusting any result; `list_agents` shows who is
   still working and `send_message` steers a drifting child.
3. In each child's tree check `git status --short` and the diff against its assigned paths. An
   out-of-scope write is a conflict, not a contribution.
4. Merge the smallest set that satisfies the plan, one slice at a time. Resolve seams yourself;
   do not ask two children to negotiate a conflict and never let two writers share a path.
5. Run the whole gate on the merged tree yourself. A child's green is not the merged tree's green.
   A red merged gate is normal: fix it yourself or dispatch a smaller slice.
6. Record one caption entry with every child, lane, paths, gate, merge/reject decision and result
   — or record the failed child's gate output and reopen its item.

If the work may touch the same files, if the main tree has uncommitted work, or if the wave is
large enough that isolation makes integration safer, load `worktree-dev` first. Do not create
worktrees for a single item or for slices that share paths.

Deep rules: `../../references/dispatch.md`. Examples: `../../examples/dispatch.md`.
