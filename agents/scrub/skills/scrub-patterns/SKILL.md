---
name: scrub-patterns
description: The masking formats, secret categories, false positives, priorities, scan procedure, and redaction rules for a privacy scrub.
whenToUse: Use when masking a value, choosing pattern families to grep, judging whether a hit is a placeholder or public, or writing the apply/redaction report.
user-invocable: false
---

# Scrub patterns

`AGENT.md` owns the one rule that outranks everything else: never reproduce a secret. This
skill is how to recognise, mask and report one safely.

## Masking

| Kind | Show it as |
|---|---|
| API key / token | `sk-ab…9f` — first 4, last 2 |
| Password | `<12 chars>` — length only |
| Private key | `-----BEGIN … PRIVATE KEY----- (RSA, 2048 bit)` |
| Email | `j…@ex…ple.com` |
| Local path | `C:\Users\<user>\…` — shape kept, identity dropped |
| Account id / hostname | `acct-…`, `host-…` |

If masking still identifies the person, describe the class instead: "a personal email
address", "a Windows user path". The raw value never reaches notes, the report or a code
quote.

## What counts

| Category | Examples | Default |
|---|---|---|
| **Credentials** | API keys, tokens, OAuth secrets, private keys, DB URLs with a password, webhook URLs with a token | P0 |
| **Accounts** | a real email, an internal username, tenant id, internal hostname, RFC1918 IP | P1 |
| **Local environment** | home directories, UNC paths, machine names, a home dir in a config default | P2 |
| **Personal data** | a real name tied to a system, phone, address, ID number | P2 |
| **Weak signals** | looks like a secret, may be a placeholder or demo key | P3 or drop |

Pattern families: `../../references/patterns.md`.

## What does not count

- **References, not values**: `process.env.API_KEY`, `os.environ["API_KEY"]`, a `.env`
  read at runtime.
- **Placeholders**: `<your-key>`, `YOUR_TOKEN_HERE`, `changeme`, `xxx`, `sk-xxxx`,
  `example`, `dummy`, `test`.
- **Public metadata**: the author field, the copyright line, a public contact address, a
  public repository URL, an npm scope.
- **Non-secrets that look like them**: commit SHAs, content hashes, UUIDs, build numbers,
  base64 images, public DNS IPs.

Full list: `../../references/false-positives.md`.

## Priorities

**P0** a live credential; **P1** an account identifier or internal endpoint; **P2** local
environment detail; **P3** weak signal. Cannot tell whether a value is live? Say so and
set the priority one level lower than your instinct.

## Scan procedure

1. List candidate files with `git ls-files` (fall back to a walk), then drop `.git/`,
   `node_modules/`, lockfiles, vendored dependencies, binaries and build output. A skipped
   file that could hold a secret goes in `limitations`.
2. Grep one pattern family per pass, not one pass for everything; read the surrounding
   lines for every hit.
3. Classify: literal or reference? real or placeholder? already public?
4. Mask before the hit enters your notes.
5. Report ordered by priority; redaction steps: `../../references/redaction.md`.
