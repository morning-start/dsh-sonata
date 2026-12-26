/**
 * The independent half of the sonata SDK.
 *
 * Everything reachable from this entry runs in plain Node: it imports only
 * `node:` built-ins and files inside `sdk/kit/` (plus the pure contract in
 * `sdk/contract/`). There is no Cordis, no DSH service, no product persona and
 * no built-in command in this graph. See `docs/SDK.md`.
 */
export * from '../contract/index.mjs'
export * from './lifecycle.mjs'
export * from './selection.mjs'
export * from './report.mjs'
export * from './gate.mjs'
export * from './journal.mjs'
export * from './delivery.mjs'
export * from './identity.mjs'
export * from './i18n.mjs'
export * from './persona.mjs'
export * from './skills.mjs'
export * from './flow.mjs'
