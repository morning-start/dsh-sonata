---
name: worktree-dev
description: Develop multiple independent tasks in parallel git worktrees with subagents, then merge them in one integration tree while the main agent resolves conflicts and proves the combined result.
whenToUse: Use when a caption wave has two or more ready build tasks that can be developed in parallel with disjoint write paths and their own gates, especially when the main tree has uncommitted work or concurrent edits would collide.
user-invocable: false
---

# Parallel development in git worktrees

This is an execution mode for a multi-task caption wave. The main agent owns the plan, the
baseline, dispatch, integration, conflict resolution and the final proof; each child agent owns
one task in its own worktree. It is not a second loop: the caption ledger, approval, gate and close
rules still apply. If the wave has one task, or the tasks share a file or schema, stay in the main
working tree.

## 1. Shape the wave

1. Collect the ready tasks whose `deps` are green, whose write paths are disjoint, and whose
   gates can be run independently.
2. Write each task's worktree, branch, baseline, paths, gate and owner into the ledger's
   `## Dispatch` table before any child starts.
3. Keep at most three children in the wave. The main agent can take one task itself while the
   children run; the main agent still owns the integration tree and the final result.

## 2. Freeze one baseline

Record `git status --short` before touching git, including every pre-existing dirty or untracked
path. Those paths belong to the person, not to this wave.

Create one temporary snapshot commit from the current working tree (including its uncommitted
changes) without moving the user's `HEAD`, changing their index, or cleaning their tree. A safe
recipe is a throwaway index: point `GIT_INDEX_FILE` at a temporary file, load `HEAD`, `git add -A`,
`git write-tree`, and `git commit-tree` with `HEAD` as parent. Record the resulting commit hash as
`<snapshot>`. If the tree is clean, `<snapshot>` can simply be `HEAD`.

Never run `git stash`, `git reset`, `git checkout`, or `git commit` against the user's branch as
part of creating this baseline.

## 3. Create the worktrees

Create one worktree per task and one separate integration worktree, all from `<snapshot>`, under
the ignored `.agents/worktrees/<batch>/` directory:

```text
git worktree add -b task/<name> .agents/worktrees/<batch>/<name> <snapshot>
git worktree add -b integration/<batch> .agents/worktrees/<batch>/integration <snapshot>
```

Write nothing in the main working tree while the wave is running. Record each path, branch and
base in the Dispatch row or the entry that dispatches it.

## 4. Dispatch the tasks

Use `subagent` when a task needs only its brief; use `subagent_fork` when it needs the
conversation's history. Every brief carries:

- the worktree path, branch, snapshot and exact allowed write paths;
- the task's gate command and expected gate output;
- the shared files and other tasks it must not touch;
- an instruction to commit the task on its own branch and report the commit hash;
- an instruction not to merge, rebase, push, clean up, resolve conflicts, or fan out further.

A child changes only its own worktree and commits there. A child that needs a shared file reports
the need instead of editing it. A failed child's gate output goes into the Dispatch row; a partial
result is `[~]`, never `[x]`.

## 5. Collect and integrate as the main agent

The main agent is the single integrator. Children finish their own branches; they do not merge
each other and do not decide the combined result.

1. Call `wait_agent` for every child in the wave before reading any result.
2. In each task tree run `git status --short` and diff it against `<snapshot>`; reject a child
   that changed paths outside its brief.
3. Merge the task branches into the integration branch one at a time. **Resolve every conflict
   yourself in the integration tree**: read both sides, preserve the intent of each task, and
   record the conflict and the chosen resolution in the ledger. Never ask two children to
   negotiate a conflict and never let two writers edit one path.
4. Run the **full gate** on the integration tree, not just each task's gate. Include project and
   plugin checks when the wave changed manifests or wiring, and a real entry-point or host probe
   when it changed an entry point.
5. A red integration gate stops the wave. Fix it in the integration tree or dispatch a smaller
   task; never synchronize a red integration tree to the main worktree.

## 6. Sync only the verified result

After the integration gate is green:

1. Take the integration result as a diff from `<snapshot>` (or a merge/cherry-pick of the
   integration branch) and apply it to the main working tree without overwriting the pre-existing
   dirty paths recorded in step 2.
2. If a pre-existing main-tree path changed since the snapshot, stop and report the overlap; do
   not force the patch over the person's work.
3. Do not commit on the user's branch unless they asked for a commit. Do not push, publish, change
   a profile, or migrate data as part of this skill.
4. Re-run the gate in the main worktree after the sync. The main-tree gate, not a child's gate or
   the integration tree's gate alone, is the final evidence.

## 7. Clean up

Only after the main-tree gate is green and the sync is confirmed:

1. Remove only the worktrees and temporary branches created for this batch, then run
   `git worktree prune`:

   ```text
   git worktree remove --force .agents/worktrees/<batch>/<name>
   git branch -D task/<name> integration/<batch>
   git worktree prune
   ```

   Never pass a path outside `.agents/worktrees/<batch>/` to that remove command.
2. Remove the temporary snapshot ref/index if it was created only for this wave. Never remove the
   person's own worktrees or branches.
3. If the wave was stopped, leave the trees in place and record their paths in the ledger so the
   next run can resume or clean up deliberately.

## 8. Record it

Append one caption entry with: baseline ref, each child and its task branch/commit, integration
branch, every conflict and its resolution, the exact full-gate commands and exit codes, sync
result and cleanup result. Tick a task only after it is merged into the integration tree and the
full gate passes; the ledger remains the source of truth for resume and review.
