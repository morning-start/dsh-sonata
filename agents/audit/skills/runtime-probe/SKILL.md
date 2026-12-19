---
name: runtime-probe
description: Get runtime evidence that a capability is reachable in the running build, instead of reading the wiring and believing it.
whenToUse: Use in audit passes 2 and 3, and whenever a row cannot leave `half` because nobody has actually run the thing.
user-invocable: false
---

# Getting the thing to run once

A capability is `wired` when you saw it close, not when the call graph suggests it would. This is
the procedure for making that happen without a debugger, without a second repository, and without
guessing at what the host offers.

## 1. Name the entry point and the proof before you run anything

Write both down first, in the audit's own words:

- **Entry**: the route, CLI verb, command name, event, or exported function a person uses.
- **Proof**: the smallest observable outcome that would be impossible if the capability were fake —
  an exit code, a line in a log, a row in a file, a message delivered back.

If you cannot write the proof, you do not have an entry point yet; you have a symbol. Go back to
pass 1 and find the caller chain.

## 2. Three levels of evidence, cheapest first

| Level | What you do | What it proves |
| --- | --- | --- |
| Static | `grep` the call sites, read the registration, read the dispatcher | the code path exists |
| Command | run the CLI verb or entry with the smallest input, keep the exit code | the code path is reachable from outside |
| Session | create an isolated session/profile, trigger the entry, read the event or receipt | the path closes end to end in this host |

**Static alone may not label anything `wired`.** It is the level that produces fake capabilities:
a registration nobody dispatches looks identical to one that works.

## 3. The command level, concretely

- Prefer the project's own entry over an improvised one. `node <file>` that imports the module is
  not the capability; the command a person types is.
- Keep the invocation short enough to paste into the report, and keep its **exit code**. An output
  without a status is a story, not evidence.
- If it needs credentials, a database, or a paid API, stop here and say so in `limitations`. A probe
  that half-runs is worse than an honest gap.

## 4. The session level, for commands, plugins and hooks

Anything registered into a session (a command, a tool, a prompt section, an event listener) has to
be observed from a session, because registration and reachability are two different facts:

1. Create an isolated profile or sandbox so the probe cannot damage the real one.
2. Start the host on it and read back what it resolved: a config dump shows whether the bundle was
   loaded or skipped, and its startup output names anything that was refused.
3. Trigger the entry from a session — not from a script that calls the handler directly — and keep
   the receipt verbatim, including its state (`success` / `error`) and any warning.
4. Shut the sandbox down and keep the directory: the next run that needs to re-check starts from a
   warm copy instead of repeating the setup.

The failure this catches that no other pass catches: **the plugin loads, the command is registered,
and the session still does not see it** — a scope or preset mismatch that reads as "works" in every
static check.

## 5. Record it

One line per row, in the shape the output contract already asks for:

```text
evidence: <path:line> — <command> — exit <code> — "<one line of its actual output>"
```

- The `file:line` says where the capability is supposed to be.
- The command and exit code say it was reached.
- The quoted line says what it did. Quote, do not paraphrase: "returned the ledger" is your reading,
  `"3 entries"` is the output.

## What does not count

- A test that passes because it mocks the dispatcher.
- "The wiring is there" with no invocation.
- A probe you ran against the real profile and then edited the evidence of.
- An output you remember. If it is not in the transcript, it did not happen.

If a row cannot get past the command level, that is a finding: `state: half`, with the reason in
`note` and the missing step in `limitations`. A row labelled `wired` on static evidence alone is the
one mistake this skill exists to prevent.