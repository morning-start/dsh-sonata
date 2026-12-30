---
name: caption-evidence
description: Turn a caption claim into a gate command and quotable evidence, prove new guards, record dead ends, and keep unverified items honest.
whenToUse: Use when choosing a gate, verifying an item, proving a new guard, handling a red gate, or writing the unverified list.
user-invocable: false
---

# Caption evidence

No evidence, no claim. A caption iteration ends in a command and its output, not a story about
what should have happened.

## 1. Choose the gate before acting

The item names the command that proves it. Run the smallest command that would fail if the claim
were false; keep its exit code and one line of output. A green gate that only checks the old
behavior does not prove the change.

When the change touches an entry point, take **the real entry point** the way a person does, with
real data, and record the input and the state afterwards. A green gate is not a working feature.

## 2. Prove a new guard

Break what the guard protects once and keep the red output and exit code; restore it and run the
same command green. Red first, then green — a test written after the fix and never seen red
proves only that it runs.

## 3. Assume nothing about the host

Read the installed version or write the smallest probe that prints the answer. Do not rely on
memory for a service, event or message shape. Record the installed fact and its source in the
entry.

## 4. Handle a red gate and dead ends

Three iterations on one red gate is a signal, not a grind:

1. Re-read the actual failure output, not your summary of it.
2. Check the gate itself: a stale expectation or a test locking the old behavior. If behavior
   changed on purpose, update the assertion and say so.
3. Shrink the step until the red reproduces in isolation.
4. Still red: record the exact command, output and why you stopped; take another route. A
   recorded dead end is progress.

Two consecutive iterations with no new fact means stop and report the decision the person must
make. Re-running the same command for the same result is not a new fact.

## 5. Keep the unverified list

A criterion that cannot be checked here stays `unverified` and is reported, never rounded to
done. Record what was not verified, why, and what would verify it.

Practice and examples: `../../references/evidence.md`; shared verification rules:
`../../../../shared/verification.md`.
