/**
 * The plan command's prompt.
 *
 * `/sonata-plan` answers **how** an approved requirement gets implemented: which
 * modules and files change, which models and ports are needed, in what batches,
 * with which gates and dependencies, and how each batch is rolled back. It reads
 * what the requirement analysis and the spec left behind under `.sonata/` and
 * writes one plan document under `.sonata/plan/`. It does not analyse who should
 * be served (that is `/sonata-product`), does not write acceptance criteria
 * (that is `/sonata-spec`) and does not execute anything (that is
 * `/sonata-caption`).
 */

const DEFAULT_TASK = 'plan the implementation of the approved requirement: read the product documents and the spec changes first; if nothing is decided yet, say what is missing and stop.'

/**
 * The text injected into the conversation: where the plan goes, which sources
 * the plan must read, and the protocol itself — unless it is already installed.
 */
export function buildPlanText({
  task,
  cwd,
  directory,
  productDirectory,
  specDirectory,
  personaDirectory,
  persona,
  installed,
  language,
}) {
  const head = ['# Plan: how to implement', '', `Task: ${task || DEFAULT_TASK}`]
  if (cwd) head.push(`Working directory: ${cwd}`)
  head.push(`Plan directory: ${directory}`)
  head.push(`Product directory: ${productDirectory}`)
  head.push(`Spec directory: ${specDirectory}`)
  head.push(`Reference directory: ${personaDirectory}`)
  const body = installed
    ? 'The plan protocol is already installed earlier in this conversation. Continue under it: re-read the plan you already wrote before changing it, and never rewrite an approved plan without saying so.'
    : persona
  return [...head, '', body, '', language].join('\n')
}
