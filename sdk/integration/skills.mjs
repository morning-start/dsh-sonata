/**
 * One registration payload.
 *
 * `source` is required by the host's type but only labels *where the file came from*: `custom` is
 * the `customSkillDirs` root, and a runtime registration is `runtime`. Using `custom` here would
 * file a plugin-provided skill under the wrong precedence tier when the host merges layers.
 */
function registration(skill) {
  return {
    name: skill.name,
    description: skill.description,
    ...(skill.whenToUse ? { whenToUse: skill.whenToUse } : {}),
    content: skill.content,
    source: 'runtime',
    path: skill.path,
    resourceBase: { kind: 'directory', path: skill.directory },
    invocation: {
      modelInvocable: skill.modelInvocable !== false,
      userInvocable: skill.userInvocable === true,
    },
  }
}

/**
 * Mount one run's skills into that run's own scope, and nowhere else.
 *
 * The registry files a registration into the layer of the calling context's scope, so
 * `agent.ctx.get('skills').register` belongs to this agent alone: another session never sees it,
 * and the registration dies with the agent's scope. Read the optional service through `get`:
 * a direct `agent.ctx.skills` read is rejected by the host's inject guard. One mount per agent is the rule — running a second
 * command replaces the first role's skills instead of stacking them, which is the difference
 * between "this capability exists while I use it" and "everything I ever ran is still here".
 *
 * Returns what happened rather than throwing: a host without `skills` is a host where the persona
 * is the only carrier, and the caller has to say so in the message instead of pretending.
 */
export function mountRoleSkills(agent, skills, previous) {
  previous?.dispose?.()
  if (!skills.length) return { mounted: [], missing: [], dispose() {}, fallback: false }
  let registry
  try {
    const scope = agent?.ctx
    // Optional host service: `ctx.get` bypasses the inject requirement and keeps the
    // caller's scope binding. The direct fallback is for plain test/legacy contexts
    // that expose a registry object but no Cordis `get`.
    registry = typeof scope?.get === 'function' ? scope.get('skills') : scope?.skills
  } catch {
    registry = undefined
  }
  if (typeof registry?.register !== 'function') {
    return { mounted: [], missing: [], dispose() {}, fallback: true }
  }
  const disposers = []
  const mounted = []
  for (const skill of skills) {
    try {
      const dispose = registry.register(registration(skill))
      if (typeof dispose === 'function') disposers.push(dispose)
      mounted.push(skill.name)
    } catch {
      /* a duplicate or a reserved name: the run continues with the skills that did mount */
    }
  }
  return {
    mounted,
    missing: [],
    fallback: mounted.length === 0,
    dispose() {
      for (const dispose of disposers.splice(0)) {
        try {
          dispose()
        } catch {
          /* the scope may already be gone */
        }
      }
    },
  }
}
