#!/usr/bin/env node
/**
 * Standalone sonata-kit example.
 *
 * Run with plain Node — no DSH, no Cordis, no host process:
 *
 *   node examples/standalone-kit/run.mjs
 *
 * It declares a third-party task command with the public contract, drives the
 * same command flow the built-in commands use through injected ports, and prints
 * the structured result as JSON. If this runs, the independent half of the SDK
 * has no host dependency.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  createCommandFlow,
  createTranslator,
  defineCommand,
  defineCommandPack,
  loadPersona,
  scopeLabel,
} from '@morning-start/dsh-sonata/kit'
import { checkCommandPack, createFakeAgent, createMemoryJournal } from '@morning-start/dsh-sonata/testing'

const workspace = mkdtempSync(join(tmpdir(), 'sonata-kit-example-'))
const personaDirectory = join(workspace, 'persona')
const cwd = join(workspace, 'project')
mkdirSync(personaDirectory, { recursive: true })
mkdirSync(cwd, { recursive: true })
writeFileSync(join(personaDirectory, 'AGENT.md'), '# Example persona\n\nReport what you found and stop.\n')

try {
  const messages = {
    en: {
      'cmd.example': 'Example review command',
      'cmd.queued': 'Queued: {scope}',
      'cmd.queuedSub': 'Queued isolated: {scope}',
      'cmd.queuedPlan': 'Plan queued: {scope}',
      'cmd.queuedPlanSub': 'Plan queued isolated: {scope}',
      'error.noCwd': 'No working directory',
      'error.noScope': 'No scope',
      'error.emptyScope': 'Nothing to look at',
      'error.noProvider': 'No isolated runner configured',
    },
  }
  const translate = createTranslator({ messages, fallback: 'en' })
  const t = (key) => translate('en', key)

  const spec = defineCommand({
    name: 'example-review',
    command: 'example',
    kind: 'task',
    descriptionKey: 'cmd.example',
    persona: loadPersona(personaDirectory),
    structured: true,
    dryRunText: 'Report only. Change no files.',
  })
  const pack = defineCommandPack({ id: 'example-pack', sourceKind: 'example-plugin', commands: [spec] })
  const conformance = checkCommandPack(pack)

  const journal = createMemoryJournal()
  const states = []
  const trackedJournal = {
    ...journal,
    async write(sessionId, record) {
      states.push(record.state)
      return journal.write(sessionId, record)
    },
  }

  const ports = {
    journal: trackedJournal,
    translate: (locale, key) => translate(locale, key),
    cwdOf: () => cwd,
    now: () => Date.parse('2026-01-01T00:00:00Z'),
    planMaxAgeMs: 60 * 60_000,
    roleSkills: () => ({ skills: [], missing: [] }),
    // A host runner would spawn a child; here an in-process fake returns a report.
    runIsolatedAgent: async () => JSON.stringify({
      overall_correctness: 'patch is correct',
      overall_explanation: 'A report from an in-process fake runner.',
      findings: [
        { title: 'Example finding', body: 'The kit flow parsed and rendered this.', priority: 'P2', file: 'src/a.js', line: 7 },
      ],
      limitations: ['This is an example, not a review of real code.'],
    }),
  }

  const flow = createCommandFlow({ spec, ports })
  const agent = createFakeAgent({ cwd, sessionId: 'kit-example' })
  const signal = new AbortController().signal

  const resolved = await flow.resolveTask(agent, '', signal, 'en', t, 'kit-example', true, false)
  const prompt = await flow.prepare(agent, '', signal, 'en', t, 'kit-example', true)
  const text = await flow.execute(agent, { scope: resolved.scope, mode: resolved.mode, prompt }, signal, 'en', t, 'kit-example')

  console.log(JSON.stringify({
    example: 'sonata-kit',
    dshLoaded: false,
    contractVersion: conformance.contractVersion,
    conformance: conformance.ok,
    scope: scopeLabel(resolved.scope),
    mode: resolved.mode,
    journalStates: states,
    promptCarriesPersona: prompt.includes(personaDirectory),
    reportRendered: text.includes('Example finding') && text.includes('src/a.js:7'),
  }, null, 2))
} finally {
  rmSync(workspace, { recursive: true, force: true })
}
