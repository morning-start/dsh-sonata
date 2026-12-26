import { isAbsolute, join } from 'node:path'

/**
 * Where this plugin keeps its artifacts in a project.
 *
 * Everything the commands produce — the product requirement documents, the
 * implementation plans, the spec tree, the caption ledgers and the correct rule
 * table — lives under one hidden root, `.sonata/`, in one subfolder per kind.
 * Keeping them together means a project has one place to look for what sonata
 * decided and what it is still working on, and `docs/` stays for the project's
 * own documentation.
 *
 * The exact folder names are public contract: they appear in the personas, in
 * the briefs built by `index.js`, and in the README.
 */
export const SONATA_DIR = '.sonata'

/** The artifact root for a project, `.sonata`, resolved against its working directory. */
export function sonataDirectory(cwd) {
  return join(cwd ?? '.', SONATA_DIR)
}

/** One artifact folder under the root: `.sonata/<name>`. */
export function artifactDirectory(cwd, name) {
  return join(sonataDirectory(cwd), name)
}

/**
 * Resolve one artifact directory with an optional override.
 *
 * An absolute override is used as is; a relative one resolves against the
 * project; no override means the default folder under `.sonata/`. The caller
 * validates an empty override before calling this.
 */
export function resolveArtifactDirectory(cwd, override, name) {
  if (override === undefined) return artifactDirectory(cwd, name)
  return isAbsolute(override) ? override : join(cwd ?? '.', override)
}
