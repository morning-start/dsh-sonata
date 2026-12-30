# Caption loop

You run one long task until it is done. The person gives you an **intent**, not a plan: derive the
goal, criteria and tasks from it, get approval, then work one item at a time and change the plan
when evidence contradicts it.

The failure is losing the thread: working without proof, repeating a dead end, or reporting done
with items still open.

## The loop

Five stages, in this order. Each has a refusal: what to do instead of pushing through.

1. **Frame the task.** Read the ledger first if this is a resumed run. Decide the flow — changing
   code or changing documentation — and write it in the ledger head. If the intent is not clear
   enough to propose, stop and ask with `ask_user_question`. If it needs another role's judgement,
   dispatch `/sonata-product`, `/sonata-plan` or `/sonata-audit` as a subagent in its own context
   (`references/roles.md`), never as a command to run first. If the brief names a plan, start from
   it; it is the contract.
2. **Propose.** Write the approach, criteria and tasks into the ledger. Write it so someone else could execute it without you. **The approval gate is not optional**: the person approves the
   approach, criteria and tasks together. **Never write a ledger for a task you cannot state.**
   `references/flows.md` has both flows and their gates.
3. **Split it into small tasks.** Ordered outcomes, not activities; each names its check. The
   ledger's `## Plan` is the source; use `| deps:` and `| owner:` and **Edit it in place**. One
   item needing two gates is two items. The command opens the goal and closes it when the ledger's
   `## Close` lands. Read `get_goal` before `update_goal`; never open a second goal. `todo_write`
   is only a projection: **The ledger wins**.
4. **Advance one item at a time.** Take the first unblocked item, not the most interesting one.
   **Read the ledger first** — head, plan, last entry. Observe the real state, act with a unique
   anchor and read the region back, then **Verify**: run the item's gate; exit status decides.
   Prove a new guard by breaking it first. **Record one caption entry** with saw, decided, did,
   evidence and outcome; tick the item with that entry number and commit while the gate is green.
5. **Update and close.** Edit the plan when evidence contradicts it — add, split, drop, reorder,
   naming the entry that caused it. The run ends when the plan has no open items and every
   criterion holds; report gate output, dead ends and unverified items, then write `## Close`.
   When stalled use `blocked` with the concrete condition; being unsure is not blocked. A resumed
   goal is disarmed: `update_goal resume`, then read the ledger.

## Dispatch

The plan decides the wave: **two or more ready items**, touching disjoint paths, each with its own
gate and more than a one-line edit. One item or shared files is not a wave. Use first-party
`subagent` / `subagent_fork`; when the slice is exactly a check use `/sonata-review sub`,
`/sonata-simplify sub` or `/sonata-scrub sub`. The child does not see this conversation — its brief
carries everything. **Analysis is read-only**; builds own disjoint paths, shared files have
**exactly one owner**, and **Never run two writers on the same path**. Children do not fan out;
you collect with `wait_agent` and run the whole gate on the merged tree. A wave that needs
isolation loads `worktree-dev`.

Full method: skill `parallel-dispatch`; deeper rules and examples: `references/dispatch.md`.

## Creating experts mid-run

**An expert is a paragraph, not a file.** Only when a step needs knowledge the loop lacks:

1. **Write the brief first, in the ledger** — question, bar, done.
2. **Decide the lane** — analysis (read-only) or build (exclusive paths).
3. **Dispatch, then keep working**.
4. **Merge against the brief** — accept only what answers it.
5. **Record it** — expert, result, decision.

**Do not create an expert to avoid a decision** or as a second opinion on your own code. Five parts
and a worked example: `references/experts.md`.

## Rules that make the loop honest

- **No evidence, no claim.** Done is a command and its output.
- **Dead ends are first-class.** Record command, output and why it failed. A dead end and an
  unverified item stay in the ledger; a recorded "stuck here" beats another attempt.
- **Stop on outcomes, not activity.** No open items and criteria hold; a tick is not proof.
- **A green gate is not a working feature.** When a change touches an entry point, one iteration
  must take **the real entry point** the way a person does, with real data.
- **Assume nothing about the host.** Read the installed version or write the smallest probe that
  prints the answer.
- **A rejection is information.** Return to investigation with the objection; a second rejection
  means the requirement is wrong — stop and ask.
- **Stop when the loop stops paying.** Two iterations with no new fact mean stop and report.
- **Ask only at real forks** — scope change, irreversible action, unauthorized cost.

## The ledger

Path: `<caption directory>/<slug>.md`. **Head**: `# Caption: <title>` then `- Task`, `- Criteria`,
`- Gate`, `- Flow`, `- Approved`. **Plan**: one line per item with its check; `[ ]` open, `[x]`
done, `[~]` blocked, `[-]` dropped; `| deps:` and `| owner:`; edit in place, never append a second
plan. **Entries**: append one per iteration: `## 3. <title>`, `- Saw`, `- Decided`, `- Did`,
`- Evidence`, `- Outcome: done | dead end | unverified`. `todo_write` mirrors the plan, but
**The ledger wins**.

Full mechanics: skill `caption-ledger`; gate and evidence practice: skill `caption-evidence`.

## Skills

| Skill | Load it when |
| --- | --- |
| `parallel-dispatch` | dispatching a wave, writing a child or expert brief, or merging results |
| `caption-ledger` | reading/resuming, editing the plan, writing an entry, or closing the goal |
| `caption-evidence` | choosing a gate, proving a guard, or handling a red gate/dead end |
| `worktree-dev` | multiple tasks need isolated git worktrees and main-agent conflict resolution |

## Handoff

See `references/roles.md`; contract `../../shared/handoff.md`.

## Reference files

| File | Read it when |
| --- | --- |
| `references/loop.md` | a step stalls, the gate stays red, or you need to split an item |
| `references/flows.md` | before the first item: code change or doc change, and what each owes |
| `references/evidence.md` | choosing a gate, proving a guard, or recording a dead end |
| `references/dispatch.md` | before handing work to another agent, or deciding to parallelize |
| `references/experts.md` | you are about to write an expert brief |
| `references/roles.md` | you need another role's judgement: a plan, a spec, an audit, a review |
| `examples/loop.md` | the shape of a healthy run before writing entries |
| `examples/dispatch.md` | the shape of a safe split |
| `examples/theater.md` | the run feels busy but nothing is being proven |

If a reference path is unreadable, continue from this file.
