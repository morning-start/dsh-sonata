# Handing a run to the next role

A handoff is one line that names the command whose question this run just uncovered, the reason it
is a different question, and the evidence the next role would otherwise have to rediscover. It is
the only mechanism in this plugin by which one role's answer becomes another role's input, because
the roles cannot call each other: commands are human-triggered on purpose, so the person, not the
model, decides when the next command runs.

Source: derived in this repository. The boundaries are the ones `AGENTS.md` states in §每条命令的特性;
the evidence line is the one `shared/verification.md` already requires before an item can be called
done. Nothing external is borrowed, so there is nothing else to credit.

## What a handoff is not

- **Not a suggestion to keep working.** The run still ends where its contract says it ends. An audit
  that hands off to `/sonata-product` does not start analysing requirements.
- **Not an excuse for a thinner answer.** You do the whole job first; the handoff is the last line,
  after the deliverable, not a substitute for it.
- **Not a chain.** One line, one next command. "Then they can decide whether to run review" is
  already the next person's reasoning, and stating it for them removes the check that would have
  caught a wrong premise.
- **Not for work you could do.** If the next decision is inside your own question, it is your
  decision. A handoff moves *height*, not effort: you hand off when the next question is a
  different kind (what exists → what to build), not when you are tired.

## The format

One line, at the very end of the reply, after the deliverable and after anything the contract says
trails it:

```text
→ /sonata-<command> <scope or id if the next run needs one> · why: <the question this run answered, in the terms of the next one> · evidence: <path:line, or the ledger slug, or the command and its exit code>
```

Rules that make the line usable:

1. **The scope is concrete.** `--files src/a.js,src/b.js`, a change id, a ledger slug, a ref. The
   next run must not have to guess what this run was looking at.
2. **`why` names the next question, not your conclusion.** "the capability is `half`, not `fake`"
   is a conclusion; "which of these three gaps to build first" is the next question.
3. **`evidence` is copy-pasteable.** A `path:line`, a ledger entry title, a gate command with its
   exit code. A pointer to your own prose is not evidence — the next agent cannot read this
   conversation, and an in-session role gets only what survives a compaction.
4. **One line.** If two next questions are real, pick the one that blocks the other and say why in
   `why`. Two lines is the model asking the person to prioritize, which is a question it can ask
   directly instead.

## When there is nothing to hand off

Say nothing. Most runs end inside their own question — a clean review, a merge with no shared file,
a question that was just a question. An empty handoff is the normal case, and inventing one to look
thorough is worse than silence: the person learns to ignore the line.

The exception is a run that stopped short: state what stopped it and what the next command would
need, **without** naming a command you are not sure about. "The gate command does not exist in this
tree, so no criterion could be proven" is a complete answer; adding `/sonata-caption` to it would be
a guess dressed as a plan.

## The table

Which signal points at which command. This is the whole routing rule; a role's own section names
the two or three rows that apply to it.

| Signal from this run | Next question | Command |
| --- | --- | --- |
| A capability is `fake`, `half` or `broken` | what to build first, and in what order | `/sonata-product` |
| A chosen need has no written acceptance criteria | what exactly must change, and how it is proven | `/sonata-spec` |
| A spec change exists and the work is not planned | how it is built: files, batches, gates | `/sonata-plan` |
| A plan exists, or the work is multi-turn with gates | who executes it, in what order | `/sonata-caption` |
| The same wrong thing has happened twice | how to make the class impossible | `/sonata-correct` |
| A defect exists and the fix is in the diff in front of you | is this patch correct | `/sonata-review` |
| A defect exists but the code is fine and unreadable | how to simplify it without changing behaviour | `/sonata-simplify` |
| A secret or personal datum may be in the tree | what to remove, and what is left in history | `/sonata-scrub` |
| Two people changed the same file and neither version is right | which of the two intents to keep | `/sonata-merge` |
| Answering needs a decision, not a fact | stop asking, start deciding | the main session |

The last row is the one people skip: a read-only side answer that uncovers a decision is finished
work, not a lead. Say the decision is a person's, and stop.
