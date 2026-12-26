/**
 * The plan command's prompt.
 *
 * `/sonata-plan` answers **how** an approved requirement gets implemented: which
 * modules and files change, which models and ports are needed, in what batches,
 * with which gates and dependencies, and how each batch is rolled back. It reads
 * what the requirement analysis and the spec left behind under the artifact
 * root and writes one plan document in the plan directory. It does not analyse who should
 * be served (that is `/sonata-product`), does not write acceptance criteria
 * (that is `/sonata-spec`) and does not execute anything (that is
 * `/sonata-caption`).
 *
 * When DSH's own plan mode is composed, this command also selects it: the host
 * then contributes its `plan:policy` section and `exit_plan_mode` review tool,
 * so the person approves the plan through DSH's standard review instead of a
 * free-text line. That approval only ends the planning command — the host's
 * default "carry out" sentence does not turn this command into an executor.
 */

import { join } from 'node:path'

const DEFAULT_TASK = 'plan the implementation of the approved requirement: read the product documents and the spec changes first; if nothing is decided yet, say what is missing and stop.'

const NATIVE_PLAN_MODE = [
  '## Native plan mode',
  '',
  'DSH plan mode is selected for this planning turn. Its policy forbids editing or writing files',
  'while plan mode is active, so do NOT write the plan file yet. Compose the complete plan as',
  'Markdown starting with a `#` heading, then present it through the `exit_plan_mode` tool as the',
  'final tool call of that response. The user reviews it with DSH\'s Approve / Keep planning choices.',
  '**This command is plan-only.** After `exit_plan_mode` returns approved, plan mode has ended: do',
  'NOT carry out the plan, edit code, run gates or start implementing — the tool result\'s carry-out',
  'wording belongs to the host\'s default mode, not to `/sonata-plan`. Only then write the approved',
  'plan to `{plan}` (with `- Approved: yes`), reply with the plan path and the single',
  'handoff to `/sonata-caption`, then stop. Every execution happens in `/sonata-caption`.',
].join(' ')

const FALLBACK_PLAN_MODE = [
  '## Approval fallback',
  '',
  'DSH plan mode is not available in this host. Finish the plan file, state that the plan is ready',
  'and wait for the person\'s approval. Do not execute: every execution happens in',
  '`/sonata-caption`.',
].join(' ')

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
  planMode,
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
  const approval = planMode?.available
    ? NATIVE_PLAN_MODE.replace('{plan}', join(directory, '<slug>.md'))
    : FALLBACK_PLAN_MODE
  return [...head, '', approval, '', body, '', language].join('\n')
}
