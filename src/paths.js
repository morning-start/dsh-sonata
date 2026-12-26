import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

/**
 * The one place that knows where command artifacts live.
 *
 * Every command writes under one hidden root, `.sonata/`, in one folder per
 * kind. Briefs name the actual resolved path; callers that need a default or
 * a generated prompt use these helpers instead of spelling `.sonata/...`
 * themselves, so changing a folder name or a fixed filename cannot leave one
 * command looking somewhere else.
 *
 * The folder names ARE public contract: they appear in README and in the
 * briefs the model receives.
 */
export const SONATA_DIR = '.sonata'

/** Stable names of the artifact folders under `.sonata/`. */
export const ARTIFACT = Object.freeze({
  product: 'product',
  plan: 'plan',
  spec: 'spec',
  caption: 'caption',
  correct: 'correct',
})

/** Fixed filenames inside an artifact folder. */
export const ARTIFACT_FILE = Object.freeze({
  gitignore: '.gitignore',
  correctRules: 'rules.md',
})

/** Fixed subfolders of the spec tree. */
export const SPEC_PATH = Object.freeze({
  specs: 'specs',
  changes: 'changes',
  archive: 'archive',
})

/**
 * Content of the per-folder ignore file. `*` ignores every artifact in
 * `.sonata/` (including this file), so a project never accidentally commits
 * local ledgers. The plugin creates it before any command writes an artifact.
 */
export const SONATA_GITIGNORE = '*\n'

/** The artifact root for a project, `.sonata`, resolved against its working directory. */
export function sonataDirectory(cwd) {
  return join(cwd ?? '.', SONATA_DIR)
}

/** One artifact folder under the root: `.sonata/<kind>`. */
export function artifactDirectory(cwd, kind) {
  return join(sonataDirectory(cwd), ARTIFACT[kind] ?? kind)
}

/** The project-relative spelling of one artifact folder, e.g. `.sonata/plan`. */
export function artifactRelative(kind) {
  return `${SONATA_DIR}/${ARTIFACT[kind] ?? kind}`
}

/** A write scope for `SURFACE.writes`, e.g. `.sonata/plan/**`. */
export function artifactWriteScope(kind) {
  return `${artifactRelative(kind)}/**`
}

/** The default spec tree, `.sonata/spec`. */
export function specDirectory(cwd) {
  return artifactDirectory(cwd, ARTIFACT.spec)
}

/** The current requirements tree under the spec root. */
export function specSpecsDirectory(cwd) {
  return join(specDirectory(cwd), SPEC_PATH.specs)
}

/** The pending/archived deltas under the spec root. */
export function specChangesDirectory(cwd) {
  return join(specDirectory(cwd), SPEC_PATH.changes)
}

/** The rule table `/sonata-correct` appends to. */
export function correctRulesPath(cwd) {
  return join(artifactDirectory(cwd, ARTIFACT.correct), ARTIFACT_FILE.correctRules)
}

/** The per-folder ignore file. */
export function sonataIgnorePath(cwd) {
  return join(sonataDirectory(cwd), ARTIFACT_FILE.gitignore)
}

/**
 * Resolve one artifact directory with an optional override.
 *
 * An absolute override is used as is; a relative one resolves against the
 * project; no override means the default folder under `.sonata/`. The caller
 * validates an empty override before calling this.
 */
export function resolveArtifactDirectory(cwd, override, kind) {
  if (override === undefined) return artifactDirectory(cwd, kind)
  return isAbsolute(override) ? override : join(cwd ?? '.', override)
}

/**
 * Create `<project>/.sonata/.gitignore` before the first artifact is written.
 *
 * The project directory must already exist: callers pass the session's
 * working directory, and a host test with a synthetic path must not be
 * allowed to create a directory tree there. An existing ignore file is left
 * untouched so a project can keep its own rules.
 */
export function ensureSonataIgnore(cwd) {
  if (!cwd || !existsSync(cwd)) return false
  try {
    if (!statSync(cwd).isDirectory()) return false
    const file = sonataIgnorePath(cwd)
    if (existsSync(file)) return false
    mkdirSync(sonataDirectory(cwd), { recursive: true })
    writeFileSync(file, SONATA_GITIGNORE)
    return true
  } catch {
    return false
  }
}
