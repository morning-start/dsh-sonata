# DSH 能力清单：本插件依赖的那一部分

**这是本仓库关于 DSH 能力的唯一事实来源。** 别处（`README.md`、`AGENTS.md`、`docs/responsibility.md`、`docs/service-standard.md`、人格、代码注释）只允许**引用**这里，不允许复述契约。复述必然会过期：宿主改一次签名或权限，转述的文字不会跟着改。

- 版本：DSH **0.3.0-rc.5**（2026-12 核对）。换版本后按文末《怎么重新核实》过一遍，改的只有这一份。
- 出处写法：`包名/src/文件:行`，包都在 `$DSH_INSTALL_DIR/node_modules/@deepseek-ai/` 里。
- 每条都写着**本插件怎么用**和**坑**。坑那一列是花钱买来的，别删。

## 一、Cordis 与作用域

| 事实 | 本插件怎么用 | 坑 |
| --- | --- | --- |
| `ctx.get(name)` 在服务未就绪时返回 `undefined`，**不抛**（`cordis/src/reflect.ts:280`） | 所有可选服务（`goals`、`skills`、`workingDirectory`、`subprocess`、`settings`）都这样读，宿主缺服务时插件仍能加载 | 写进 `inject` 就是硬依赖：宿主没有该服务时整包不加载 |
| `ctx.effect(fn)` 返回 disposer，同一 effect 内**逆序**执行并逐个 `await`；fiber 卸载同样逆序 | 清理顺序靠它保证 | fiber 已卸载时再 effect 会抛 `INACTIVE_EFFECT` |
| 作用域：`agent.ctx` 带该 agent 的 scope 标记（`dsh-agent-loop/src/agent.ts:146` 的 `createScope(loopCtx, this)`），**不传 parent** | 技能、工具掩码、prompt section 都挂在 `agent.ctx` 上 | 子 agent 的 scope 是**独立根**，不是父 scope 的子节点：父 scope 的注册不下传 |

## 二、服务

### `ctx.commands`（`dsh-commands`）

| 事实 | 出处 |
| --- | --- |
| `register(definition)`：`{name, description, input?{hint, attachments?}, recordInput?, definitionId?, handler}`；`name` 必须匹配 `^[a-z][a-z0-9_-]*$`，同 scope 重名抛错 | `src/index.ts:61-78, 179-208` |
| `handler({commandId, agent, rawInput, attachments, signal})` | `src/index.ts:41-58` |
| 返回值只有两种：`{kind:'success', text?, sourceEventSeq?}` 与 `{kind:'error', text}`（`text` 必须非空）；别的 kind 或空 text 抛 TypeError | `src/index.ts:228-256` |
| `list(agent)` 给 descriptor（无 handler）；`find(agent, name)` 给 definition；`execute(agent, line, attachments, signal)` 给 `{commandId, result}`，语法错或未知名返回 `undefined`（不抛） | `src/index.ts:315, 328, 361-371` |
| 可见性按**调用 ctx 的 scope** 落层，`list(agent)` 沿 agent 的 scope 链合并，近者覆盖 | `src/index.ts:285-291, 470-472` |
| 未声明 `input.attachments` 时，带附件提交在 handler 之前就被结算成 error | `src/index.ts:391-393` |

**本插件**：14 条命令全部经 `SessionCommand.register()` 注册（`sdk/integration/session-command.mjs`），`kind` 只用 `success`/`error`；提示只声明 `input.hint`，**不声明 `attachments`**——我们的角色用不上附件，而显式拒绝比悄悄丢掉用户拖进来的文件更诚实。

### `ctx.tools`（`dsh-tools`）

| 事实 | 出处 |
| --- | --- |
| `register(tool)` 注册在**调用 scope**；`include({get,getAll})` 每次查询重读源；`get(name, scope?)`、`getAll(scope?)`；`scope` 可以直接传 Agent | `src/index.ts:168, 224, 373, 387` |
| `restrict({allow?, deny?})`：无 scope 抛、空 filter 抛、含 `run_code` 抛；`allow` 里每个名字必须是**该 scope 继承层**提供的，否则抛并列出可用名单；`deny` 可以点名任何名字（包括还不存在的） | `src/index.ts:273-295, 333-335` |
| **`restrict` 只掩继承层**：该 scope 自己 register/include 的工具永远可见 | `src/index.ts:305-318` |
| 多条 restriction 是**交集叠加**，不是替换；只有 disposer 撤销 | `src/index.ts:262-266, 316` |
| `execute({calls, signal, agent?, toolStep?, log?{turn,step}})` 返回 `{results, additionalContexts, concluded}`；**不传 `log` 时不落 root 的 call/result 事件** | `src/registry.ts:52-83`、`src/index.ts:545-548` |

**本插件**：`SURFACE` 声明工具面（`src/surface.js` 只把它渲染成提示），**真正的边界只给隔离子 agent**：`sdk/integration/runtime.mjs` 在孩子的 `agent.ctx` 上 `restrict({allow})` 或 `restrict({deny: 委派工具})`；`allow` 名字用 `ctx.tools.get(name)` 或 `get(name, parent)` 预筛。

**坑（两条，都是承诺与实现的差距）**：

1. `allow` 不是"只剩这几个"。孩子在**自己 scope** 里注册的工具（computer-use 的 `cua`、按需加载的 MCP 工具）仍可见。`/sonata-ask` 的"只读、无 shell"因此是"宿主继承层里没有写器和 shell"，不是"孩子只有 read/grep/glob"。
2. `writes` 只进人格文案，没有任何代码执行；`spawns: false` 只影响**派出去的孩子**（靠工具名 deny），in-session 角色完全不加掩码。见 `src/surface.js` 自述。

### `ctx.subagents`（`dsh-subagent`、`dsh-subagent-spawn-in-process`）

| 事实 | 出处 |
| --- | --- |
| `getProvider('spawn')`：`inheritsParentContext=false`、`continuable=true`；fork 是 `true` 且 `agentPreset` 不可用 | `dsh-subagent/src/index.ts:626`、`dsh-subagent-spawn-in-process/src/index.ts:35-43` |
| `startActivation(spec)` 扁平字段：`provider, label, name?, childId?, signal, delivery, cwd?, agentPreset?, prompt: ContentBlock[], parent: Agent, agentOptions?, outputSchema?, maxDepth?`；0.2.2-rc.1 是嵌套 `request` | `dsh-subagent/src/types.ts:37-54, 152-199` |
| 传 `childId` 要求 provider `continuable`，否则 `UNSUPPORTED_CAPABILITY`；返回 `{childId, name, messageId?, result, dispose}` | `src/index.ts:277-285`、`types.ts:57-74` |
| `result`：`{output, structured?, diagnostic?, stopReason}`，`stopReason` ∈ `completed/aborted/error/max-tokens/refusal` | `types.ts:232-259` |
| `delivery:'caller'` 只把结果交给调用方、不发完成通知，且不能指定 `name`；`'parent'` 会发一条 user 消息 | `types.ts:52-53`、`src/manager.ts:451` |
| **activation 上没有 `agent` 字段**；要拿 live agent 得用内部 `activationAgent(a)` | `src/activation.ts:110-123` |
| 深度：服务端**不设默认**；`maxDepth` 是绝对上限（0 = 禁派）；`subagent` 工具的默认 1 来自工具配置 | `types.ts:192-198`、`dsh-tool-subagent` README:49 |
| `agent/created` 是 serial，且在 `startActivation` 内部 await 完成——子 agent 一定在 activation resolve 之前建好 | `src/manager.ts:1052`、`dsh-agent-loop` 事件定义 |

**本插件**：`sdk/integration/runtime.mjs` 只做三件宿主没有的事——给子 agent 注册 persona section、给孩子上工具掩码、把角色技能挂到孩子 scope。persona 的唯一通道是 `ctx.on('agent/created')`（先注册、后 `startActivation`），**没有第二条通道**。

### `ctx.skills`（`dsh-skill`、`dsh-skill-filesystem`、`dsh-tool-skill`）

| 事实 | 出处 |
| --- | --- |
| 分层 registry：`register(skill)` 落到**调用 ctx 的 scope 层**，无 scope 落 global；读时合并 global + 该 scope 链，**近层同名直接胜出**；同一层内重名按 `rank` → 提供方顺序 → 本地顺序定优先级（宿主行与 repository 插件落全局层） | `dsh-skill/src/index.ts:363-373, 460-481`；`docs/subsystems/skills.zh.md` 的"分层与优先级"段 |
| 必填 `name/description/content/source`，`provider` 缺省 `runtime`，`invocation` 缺省全 true；同层同名 runtime 注册 first-wins + 警告 + no-op disposer | `src/index.ts:103-108, 451-467` |
| `SkillViewOptions = {scope?, cwd?, host?, signal?}`；`scope: agent` 才合并该 agent 的链 | `src/index.ts:130-133` |
| `skill` 工具与技能目录都用 `scope: agent` 读（`lookupFor`） | `dsh-tool-skill/src/index.ts:96-103` |
| 目录不是 system prompt：是 `agent/pre-step` 追加的一条 `user/message`（`source kind: skill-catalog`），digest 变了才重发 | `src/index.ts:248-283` |
| 发现根：项目 `.dsh/skills`、`.agents/skills`；用户 `~/.dsh/skills`（跳过 `.system`）、`~/.agents/skills`；`customSkillDirs`；bundled（由 config 或 `$DSH_BUNDLED_SKILL_DIR` 决定，未设即无）。只扫一层 | `dsh-skill-filesystem/src/discover.ts:167-186`、`src/index.ts:380-385` |
| frontmatter：`name` + `description` 必填（缺则整条忽略）；可选 `whenToUse`、`disable-model-invocation`、`user-invocable`；旧驼峰键直接抛错 | `src/index.ts:996-1136` |
| `disable-model-invocation: true` → 目录与 `skill` 工具都看不到，只剩用户显式调用 | `dsh-tool-skill/src/index.ts:210-215` |
| 子 agent **不继承**父 scope 的 runtime 技能（scope 独立成根）；磁盘根相同，所以文件系统技能对子一样可见 | `dsh-agent-loop/src/agent.ts:146`、`dsh-scope/src/index.ts:96-101` |

**本插件**：角色技能放 `agents/<role>/skills/<name>/SKILL.md`（**不在任何发现根下**，所以闲置时不在目录里）；命令跑起来时用 `agent.ctx.get('skills').register({source: 'runtime', ...})` 挂到这次运行的 agent，换角色先 dispose。**不要直接读 `agent.ctx.skills`**：`skills` 是可选服务，直接属性访问会触发宿主 Proxy 的注入校验并抛出 `cannot get property "skills" without inject`；`ctx.get` 既绕过 inject 要求，又把方法调用绑定到调用者的 scope。见 `sdk/integration/skills.mjs`、`sdk/integration/session-command.mjs` 的 `MOUNTS`。

### `ctx.goals`（`dsh-goal`、`dsh-tool-goal`、`dsh-goal-round-driver`、`dsh-command-goal`）

| 事实 | 出处 |
| --- | --- |
| 服务动词：`get/disarm/create/edit/pause/resume/complete/block/clear`；服务层**没有人类守卫**，任何持有者都能调 | `dsh-goal/README.md:12, 56-68` |
| 阶段 `active/paused/blocked/complete`；`armed/disarmed` 只在进程内，任何 session-start 边都会 disarm | `README.md:56, 72, 99` |
| `create`：当前目标不是 `complete` 就 `GOAL_ALREADY_EXISTS` | `src/index.ts:306-312` |
| `edit`：只要精确 ref + 一个替换字段，**任何阶段都能改** | `src/index.ts:331-345` |
| `resume`：接受 active(disarmed)/paused/blocked；active+armed 拒；`roundsStarted >= maxGoalRounds` 拒；complete 不可 | `src/index.ts:367-385` |
| `complete` 从 active/paused/blocked；`block` 只从 active；`clear` 任意阶段写墓碑 | `src/index.ts:394-449` |
| `roundsStarted` 只在 goal-sourced `user/message` 进入历史时 +1，create 时为 0 | `README.md:100` |
| 续轮驱动：agent **idle** 且其 subagent 树结算完、goal armed、有额度时排一轮；用尽写 blocker `round-limit`；resume/fork 后不自动续 | `dsh-goal-round-driver/README.md:49, 53`、`src/index.ts:177-188` |
| 工具层：`create/edit/pause/resume` 要求 runtime-root 当前回合内 `source.kind==='user'`；`complete/blocked` 另外接受**当前 goal round**；`origin==='subagent'` 一票否决 | `dsh-tool-goal/src/authority.ts:65-99`、`src/projection.ts:52-56` |
| 工具没有 `clear`；工具的 `resume` 拒绝 paused（`GOAL_TOOL_RESUME_PAUSED`） | `dsh-tool-goal/src/index.ts:248-261, 284-290` |
| `blocked` 的 3 轮门槛（`blockedAfterConsecutiveRounds`）**只约束 goal-round 权限**下的自报 | `dsh-tool-goal/src/index.ts:34-42, 129` |

**本插件**：命令替用户开、改写、关闭目标（`sdk/integration/session-command.mjs` 的 `armGoal`、`src/caption-sync.js` 的 `closeGoalIfClosed`）——它和人类面向的 `/goal` 站在同一侧。顺序是**先 edit 再 resume**（edit 不看阶段），额度用尽则 `clear` + `create` 换一份新预算。我们的消息带自己的 `source.kind`，所以**工具层眼里不是人类回合**：这不是宿主禁止插件，是我们不让插件写的文字冒称用户的话。

### `ctx.agentTeams`（`dsh-agent-team`、`dsh-tool-agent-team`；基础 bundle 自带）

| 事实 | 出处 |
| --- | --- |
| 服务键 `agentTeams`（`TeamService extends TypertRemoteService`）；`static inject = ['agents','sessions','sessionPersistence','sessionProjections','subagents']` | `dsh-agent-team/src/index.ts:46-61` |
| `isEnabled(caller): boolean` —— 读**调用者所属 subagent 树的根会话**上的选择 | `src/index.ts:94-97` |
| `setEnabled(agent, enabled, signal?)` —— **只有根能改**：子代理调用抛 `TEAM_LEAD_REQUIRED`（`change Team mode from the root Session`）；它追加 `team/mode` 到根 session 再 `sessions.flush`；返回即生效，落盘失败会抛（已追加的选择仍有效） | `src/index.ts:111-118` |
| 配置 `maxTasks`（默认 256）、`defaultEnabled`（默认 `false`）：`defaultEnabled` 只在**首次模型步骤之前**的 `agent/created`（`source==='startup'` 且 `origin!=='subagent'`）对**没有已有选择**的根生效；恢复会话永不套用默认 | `src/index.ts:49-52, 79-86`；`README.zh.md:30` |
| Team 模式**只**给整棵树（根+后代）开四个任务板工具 `team_task_create/list/get/update` 与动态 `team:policy` 提示段；标准 `subagent` / `subagent_fork` / `send_message` / `list_agents` / `wait_agent` **不需要 Team 模式**。关闭只撤工具与提示，不杀子代理、不删任务 | `dsh-tool-agent-team/README.zh.md:12-28, 92-96` |
| 切换不等排队任务：已经进入执行的操作继续完成；还没开始的操作按开始时的模式判（仍关就拒）；重新打开可继续 | `dsh-agent-team/README.zh.md:32` |
| Team **不**建隔离子工作目录、不跨进程协调、不自动释放 owner；`writeScopes` 只是重叠提示，可被绕过 | `README.zh.md:36-38, 195-197` |
| `/team on|off` 已移除（0.2.1-rc.3）：菜单走 `remote.agentTeams.setEnabled(rootSessionId, enabled)`，插件走 `ctx.agentTeams.setEnabled(rootAgent, enabled)` | `docs/upgrade-guide/v0.2.1-rc.2/session-team-mode/guide.zh.md`、`...rc.3/team-mode-menu/guide.zh.md` |

**本插件**：`/sonata-caption` 安装时（`spec.team: true`）调 `ctx.agentTeams.setEnabled(agent, true)`（`index.js` 的 `enableTeam`；`config.captionTeam === false` 可关掉这一动作）。已经开着就不重复写 `team/mode`；宿主没有 `agentTeams` 时静默跳过；被拒（例如在子代理里调）回执写明原因、命令照常成功。

**真宿主（2026-12-24，0.3.0-rc.4）**：沙盒 `sb-upgrade03` 里 `/sonata-caption verify team switch` 的回执多了「已开启本会话的智能体团队协作（Team 任务板工具对整棵子代理树开放；同一个开关在模型菜单里也能看到）」，同一会话的 `session.v4.jsonl.zstd` 解出 `{"type":"team/mode","seq":8,"data":{"enabled":true}}`；`/sonata-status` 回「已装入 caption 协议…」、`/sonata-cancel` 回「没有可取消的后台任务…」，都正常。

### `ctx.planMode`（`dsh-plan-mode`，可选服务）

| 事实 | 出处 |
| --- | --- |
| 服务键 `planMode`（`PlanModeController`，`static inject = ['tools','systemPrompt','sessionProjections','agents']`）；可选包，agent loop 不依赖它 | `dsh-plan-mode/src/index.ts:178-180`、`docs/subsystems/plan.md:5` |
| **Web profile 会在 Host 根禁用 plan-mode**，由 agent preset 在隔离组里挂载；该组的服务不会沿 `agent.ctx` 的普通查找暴露给 Host 插件，要用 `ctx.get('agentPresets').serviceFor(agent, 'planMode')` 显式取（`agent.ctx.get` 与根 `ctx.get` 只作为非隔离组合的回落） | `dsh-web-app/cordis.patch.yml:661-662`、`dsh-web-app/presets/standard.patch.yml:48-55`、`dsh-agent-preset-registry/src/index.ts:371-379`、同包 `README.zh.md:58` |
| `get(agent)` → `{ active, pending? }`：`active` 是已落日志的状态，`pending` 是下一次被接受的 pre-step 才会写入的选择；`set(agent, active)` 返回 `committed / queued / cancelled / noop`，无 open turn 立即追加 `plan/mode`，open turn 内排队到下一次 pre-step | `src/index.ts:457-502`、`docs/subsystems/plan.md:11-17` |
| 激活时注册 `plan:policy` 系统段（部署方配置的 `section`，对模型是软指导）与 `plan:status`；**plan 模式不限制任何工具**，沙盒与审批仍由别的机制管 | `src/index.ts:202-229`、`README.md:12, 187` |
| 默认部署（`dsh-base`）的 `section` 明确：plan 模式期间只读探索，不写文件/不改配置/不提交；不要用 `todo_write` 追踪规划阶段；准备好后 `exit_plan_mode` 必须是那一轮**唯一且最后**的工具调用 | `dsh-base/cordis.patch.yml:357-371` |
| 命令 `/plan [off|message]`：空或带消息进入 plan 模式并把消息 `steer` 成下一条用户消息；`off` 离开；需要 commands 服务 | `src/index.ts:264-310` |
| `exit_plan_mode` 工具：plan 激活后按 agent 逐步披露；要求 plan 是 `#` 标题开头的 markdown；通过 `ctx.userQuestions.ask` 弹出 Approve / Keep planning；批准返回 `{ approved: true }` 并在下一次 pre-step 退出 plan 模式，**工具结果文案写「carry out the plan from your next step」**；Keep planning 抛 `PLAN_REVISION_REQUESTED`；子代理不能打开评审；无 userQuestions 时 fail closed | `src/index.ts:312-421`、`docs/subsystems/plan.md:31-35`、`README.md:180-191` |
| `set(agent, true)` 的 committed 路径会 `agent.inject(narration(active))` 一条 `source.kind: 'plan-mode'`、`form: 'notice'` 的 user message（`The user switched this session to plan mode.`）；queued 路径在下一个 accepted pre-step 的 `decision.messages` 里补同一条。Web 的 `turnTriggerDetails` 没有 `plan-mode` 分支，默认 title 就是 `message.trigger.request`（「收到执行请求」）→ 这条会和我们的协议消息各占一张一样的卡 | `dsh-plan-mode/src/index.ts:500-501, 521-530`、`dsh-client-ui-chat/lib/client.js` |
| 尚未被领走的 inbox 消息可以拿掉：`agent.inbox.nextStep` 是 next-step 的 `UserMessage[]`，`agent.inbox.remove(messageId)` 删一条（`agent.inject()` 的消息就在 nextStep） | `dsh-agent/src/runtime-types.ts:75-111, 271` |
| `agent/turn-stopping`：回合即将关闭、模型不再欠响应时点的 serial 事件（被 await）；payload `{agent, turn, signal}`。此时 turn 尚未 close（`turnBoundary` 的 `openTurnStartSeq` 仍非 null）→ `planMode.set(agent, false)` 只会 `queued`（pending 到下一个 pre-step，而本回合不会再有）；要当场落盘，直接 `agent.session.append('plan/mode', { active: false })`（`plan/mode` 是 log-only 整值替换事件，`Session.append(type, data)` 公开） | `dsh-agent/src/runtime-types.ts:418`、`dsh-session/src/session.ts:175` |

**本插件**：`/sonata-plan` 先用 `ctx.get('agentPresets')?.serviceFor(agent, 'planMode')` 取 preset 里的 plan 模式，再回落到 `agent.ctx.get('planMode')` / 根 `ctx.get('planMode')`，用它的 `set(agent, true)` 选中 plan 模式（`index.js` 的 `enterPlanMode`，经 SDK 的 `beforeInject` 在文本投递前调用），让方案评审用 DSH 自带的 `exit_plan_mode` UI；host 没有该服务或调用失败时退回自己的审批行，命令仍成功。`set` 的 narration 从 `agent.inbox.nextStep` 里按 `source.kind === 'plan-mode'` remove 掉，所以入口只有协议那一条消息。选中后还挂 `agent/turn-stopping` 的守卫（`watchPlanExit`，一次）：回合关闭时若 plan 模式仍 active（模型因缺 spec 停下、评审被 dismiss、回合被 abort 等非批准结束），直接 `agent.session.append('plan/mode', { active: false })` 关掉——try/finally 的 finally。**它是规划，不是执行：** plan 模式本身只是软指导，`exit_plan_mode` 批准后的 "carry out" 只属于 DSH 默认 plan 模式；`agents/plan` 明文要求批准后只写 `Approved: yes` 并交接 `/sonata-caption`，不写代码、不跑门禁，所有执行留在 caption。

### `ctx.systemPrompt`（`dsh-system-prompt`）

| 事实 | 出处 |
| --- | --- |
| `section({name, order, text, interpolate?, complete?, replacement?, retirement?})`；**同名重复不抛**，同一 scope 内最新注册胜出 | `src/index.ts:543-568` |
| `context({...})` 与之相反：**同名重复抛错** | `src/index.ts:589-604` |
| `order` 必须是有限数，且合规值只能来自封闭枚举：`getSectionOrder(name)`，不在表里返回 `undefined` | `src/index.ts:551-553, 571-578` |
| section 进 system 角色消息；context 物化成**用户角色快照**，每轮重算，压缩后下一轮重发 | `src/index.ts:113-125`、`dsh-agent-loop/src/runtime-context.ts:76-92` |

**本插件**：只用 `section()`（`sonata:persona-prefix` 给子 agent、`sonata:protocol` 给 in-session 协议），order 取 `getSectionOrder('DEPLOYMENT_PERSONA_PREFIX') ?? 100`——`DEPLOYMENT_PERSONA_PREFIX` 是**order 枚举的 key**，宿主那个槽位的 section 名叫 `deployment:persona-prefix`，别混。

### `ctx.workingDirectory`（`dsh-working-directory`）

| 事实 | 出处 |
| --- | --- |
| `get(session)` **永远返回一个目录**（上次迁移的目录 / 原始项目 / 部署默认值），不失败 | `README.md:38, 48`、`src/index.ts:157-163` |
| `session.header.cwd` 是**可选**的，且"仍然指最初的项目"，会话迁移后不跟着变 | 同上 |

**本插件**：`index.js` 的 `cwdOf(agent)` 一律先问 `workingDirectory.get(session)`，取不到才回落到 header。`.sonata/` 下的 caption、spec、product、plan 目录都走它。

### 其余服务

| 服务 | 事实 | 本插件 |
| --- | --- | --- |
| `ctx.subprocess` | `spawn(spec{argv, cwd, stdio, graceMs, signal?, env?})`：argv[0] 是程序，**不经 shell**，stdio 三路都要显式给；`done` 只给 exitCode/signal。**不过审批**（`dsh-subprocess/src/index.ts:140-169`） | `sdk/kit/gate.mjs` 跑台账里的门禁命令。审批只在工具管线里（`bash` 只有沙盒升级那一步走 `ctx.approval`） |
| `ctx.worktrees` | `create/enter/exit/restore`，全部通过 `workingDirectory.set` 搬动**会话工作目录** | 不使用。评测的临时树 helper 在 `evals/worktree.js`，它在宿主之外跑 |
| `ctx.approval` | 一次性决策，要求 open turn，无 answerer 时 fail-closed（`dsh-user-approval/README.md:12, 53`） | 不使用 |
| `ctx.settings` | Host 侧唯一读法是 `describe()`：数组，**`ns` 是 profile 条目 id**（`ns: entry.options.id`，`dsh-settings/src/index.ts:304-334`；文档同义："表单命名空间是当前 profile 中可唯一定位条目的本地 id"）。语言偏好在 `.value.preference` | `src/i18n.js` 读 locale，读不到回落 `zh`。随包组合里这一行的 id 就是 `locale`（`dsh-web-app/cordis.patch.yml` 的 `- id: locale`），所以今天读得到；**profile 若把这条改成别的 id，读取会静默回落**——这是唯一可能失效的方式 |
| `locale/*.json` | 插件元数据（title/description），由 app-boot 的 package-meta 与 plugin-detail 读（`dsh-app-boot/src/package-meta.ts:128`） | 只放元数据，**不放运行时消息**（那些在 `src/i18n.js`） |
| `ctx.schedule` | 只保证**入队**：送进目标 session 收件箱；不保证恰好一次；Host 不在时不投递；重启只补最近一次错过；被委派的子 agent 调用一律拒绝 | 不封装成命令；`schedule_create` 由人用，文档说清保证弱在哪 |

## 三、事件（`agent/*`）

| 事件 | 形态 | 关键事实 |
| --- | --- | --- |
| `agent/created` | serial | payload `{agent, source, signal?}`；creation resolve 前发完；**监听器抛错会让整个 creation 失败** |
| `agent/pre-step` | waterfall | payload `{agent, messages, turn, step, signal, modelSelection}`；`next()` 给 `{kind:'reject'} \| {kind:'enter', messages}`，**可以整批替换 messages** |
| `tools/result` | emit | `(exec: ToolExecution, result)`；`exec.name` / `exec.arguments`（unknown）；**监听器异常被吞** |
| `agent/turn-stopping` | serial | 回合即将关闭；监听器可以 steer 反对 |
| `agent/disposed` / `agent/status` / `agent/inbox/*` | emit | payload 分别带 `{agent}` / `{agent, status}` / 消息与 turn |

出处：`dsh-agent/src/runtime-types.ts:275-351, 401-418`、`dsh-tools/src/events.ts:42-49`。

**本插件**：`agent/created` 挂 persona（`sdk/integration/runtime.mjs`）；`agent/pre-step` 推每轮清单（`src/caption-sync.js`，与宿主自己的技能目录同一个通道）；`tools/result` 记模型上一次 `todo_write` 的入参。

## 四、消息与投递

| 事实 | 出处 |
| --- | --- |
| `UserMessage`：`id`、`role:'user'`、`content: ContentBlock[]`、`source` **全部必填**；`createUserMessage` 补 id 与 role 并深冻结 | `dsh-llm/src/message.ts:164-189, 246-278` |
| `TextBlock` 只有 `type:'text'` 与 `text` | `dsh-llm/src/types.ts:69-72` |
| `source.kind` 是 merge-extensible 集合（内建 user/model/tool/system-prompt），**没有 `plugin` 兜底 kind**，也没有默认值 | `message.ts:128-140` |
| 缺 `id`/`role`/`source.kind` 的 `user/message` 在**加载会话**时校验失败（`... lacks an identified message`），整个会话打不开 | `dsh-session/src/validation.ts:290-313` |
| `agent.send(msg, 'next-turn' \| 'next-step', wakeup)`：`followup` = next-turn+唤醒、`steer` = next-step+唤醒、`inject` = next-step**不唤醒** | `dsh-agent/src/runtime-types.ts:245-271` |
| 消息在 step 边界被 claim 后才写成 `user/message`；**被 reject 的 step 会让这条消息既不落盘也不再投递** | `dsh-agent-loop/src/agent.ts:290, 446-455`、`runtime-types.ts:319-322` |

**本插件**：`sdk/kit/delivery.mjs` 的 `userMessage()` 是唯一构造器，`source.kind = 'morning-start-sonata'`（插件自己的名字）。**已知差距**：`steer` 成功 ≠ 已落盘，`sdk/integration/session-command.mjs` 在其后写 journal 的 `installed` 是一个偏乐观的说法。

## 五、被否掉的候选（别再提第二次）

| 候选 | 为什么不用 |
| --- | --- |
| `ctx.approval` 做方案审批 | 它给的是"权限请求的一次性许可"；方案需要三种结果与理由，那是 `ask_user_question`。用它会让"批准我的方案"和"批准这条 shell 命令"变成同一件事 |
| `ctx.actionCards` 做 `/sonata-status` | 卡片是带 verb 的 UI 投影；状态是一行文字 |
| `ctx.agentTeams` 做 caption 计划 | 那是 Agent Teams 的任务板，按 Lead session 归属；台账是仓库里的文件，能进 diff。**不等于**「给 caption 开 Team 模式让子代理共用任务板」——那是另一回事，见 `ctx.agentTeams` 一节：开的是团队协作开关，台账仍在文件里 |
| `ctx.workflowEngine` 做六阶段 | 它是 `workflow` 工具下面的扇出引擎；caption 的阶段是协议，只有**扇出**该用 `workflow` |
| `ctx.workspaceChanges` 做 scope | 它服务每轮改动的记录；我们的 scope 是"这个分支 vs origin/main"这种跨度 |
| `todo_write` 与 goal 联动 | 宿主里两者零耦合：`dsh-tool-todo` 不碰 `ctx.goals`，goal round 不生成清单。联动是本插件做的（`src/caption-sync.js`） |

## 六、本插件由此守的硬约束

### 挂载位置决定可见性（预设 vs Host）

原文两处，合起来才是全貌：

- `ctx.commands` 的 `register`：「Plain-context definitions are global; definitions registered through a command-injected child of an agent context shadow globals for that agent.」（`docs/subsystems/commands.zh.md` 的 Cordis API 段）
- `dsh-agent-preset-registry`：「插件注册继承 preset scope，**Agent scope 的父链接决定可见性**」（`README.zh.md:56`）。

所以：Host 级挂载 → 全局，所有 agent 可见；预设内挂载 → 落 preset scope，**该预设的 agent 通过父链接看得见**，其他预设看不见。两者都是有效的组合方式，区别只在覆盖面。

一条容易被忽略的约束：**preset 的服务提供方与消费方必须共享同一个 `cordis:group` 隔离 realm**；条目局部隔离不沿 agent 注册 scope 传播，组外的查找（**包括 `agent.ctx`**）仍选 Host realm（`:58`）。把插件塞进预设却查不到宿主服务时，先看 realm，而不是先怀疑注册。

1. **不用 `ctx.foo` 直接取可选服务**，一律 `ctx.get('foo')`，否则宿主缺服务时整包不加载。
2. **不注册工具**（`ctx.tools.register` 一次都没有），只用 `restrict` 收窄孩子。
3. **消息一律用 `userMessage()`**，`source.kind` 用插件自己的名字，绝不冒充 `user`。
4. **`restrict` 只承诺"继承层"**：写"只读"时必须说清还剩下什么，别声称孩子只有三个工具。
5. **`section` 不靠抛错判重**：先 dispose 再注册；`context()` 才抛重名。
6. **goal 由命令用服务改**，模型的工具权限只决定它能不能自己去 close（goal round 里可以）。
7. **不改会话工作目录**，只读 `workingDirectory.get`。
8. **`subprocess` 不过审批**：跑门禁的前提是人敲了那条命令，文档必须这么写。

**Never tell a persona to spawn when the plugin already spawned for it.** `review sub`、`simplify sub`、`scrub sub` 的孩子由 `sdk/integration/runtime.mjs` 派出去；它们的 persona 一旦出现 `subagent`，孩子就会在刚建好的隔离里再扇出。`maxDepth` 的默认值会在运行时拒绝第二层，但拒的是一个已经烧掉一轮的孩子。只有跑在你自己会话里的 `/sonata-caption` 派工。

## 七、怎么重新核实

**先读官方文档**，安装版自带一整套，中英成对：

| 位置 | 讲什么 |
| --- | --- |
| `$DSH_INSTALL_DIR/docs/subsystems/<x>.zh.md` | 每个子系统一页：`commands` / `tools` / `skills` / `system-prompt` / `goal` / `subagent` / `settings` / `session` / `scope` / `subprocess` / `sandbox` / `approval` / `schedule` / `workflow` … 每页结尾是**从源码生成的 Cordis API** 段，带类型等价块 |
| `$DSH_INSTALL_DIR/docs/agent-lifecycle.zh.md` | agent 的创建、回合、步、事件顺序 |
| `$DSH_INSTALL_DIR/docs/capability-seams.md` | 哪些能力是"接缝"（可替换的 seam）而不是服务 |
| `$DSH_INSTALL_DIR/docs/cordis-*` | 作用域、事件分发模式、fiber 生命周期 |
| 各包自己的 `README.md` / `README.zh.md` | 行为说明与限制；源码在 `src/` |

文档给行为、源码给签名与校验，**两边不一致时以源码为准**，并把这一页改掉。

装的是 Desktop 打包版时，原生工具进不去 `app.asar`；用宿主自己的 Electron 当 node 读（文档也能这样读，`docs/` 就在 `$DSH_INSTALL_DIR` 下面）：

```powershell
@'
const fs = require("node:fs"), path = require("node:path")
const scope = path.resolve(process.env.DSH_INSTALL_DIR, "..")
const file = path.join(scope, "<包名>", "src", "index.ts")
fs.readFileSync(file, "utf8").split(/\r?\n/).forEach((l, i) => {
  if (/register|restrict|scopeOf/.test(l)) console.log((i + 1) + ": " + l.trim())
})
'@ | Set-Content -Encoding UTF8 tmp/probe.cjs
$env:ELECTRON_RUN_AS_NODE='1'
Start-Process -FilePath $env:DSH_NODE_EXECUTABLE -ArgumentList "$PWD/tmp/probe.cjs" -NoNewWindow -Wait `
  -RedirectStandardOutput tmp/out.txt -RedirectStandardError tmp/err.txt
Get-Content tmp/out.txt
```

顺序：先读包里的 `README.md`（行为说明），再对 `src/*.ts`（签名与校验）。**两边不一致时以源码为准**，并把这一页改掉。

## 八、维护规则

1. 只有这一页写契约。别处写"见 `docs/dsh-capabilities.md` 的 X 节"，不写细节。
2. 每次动到宿主接口（升级、换调用方式），改的是这一页 + 对应代码，不是散落的注释。
3. 新增一条时，必须同时写**坑**那一列；写不出坑，说明还没真的用过它。
