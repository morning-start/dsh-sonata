# Changelog

## 1.6.1 — 2026-12-30

- **修复角色技能挂载触发宿主注入校验的问题。** `skills` 是可选宿主服务；`sdk/integration/skills.mjs` 之前直接读取 `agent.ctx.skills`，在 DSH 0.4.0-rc.2 上会抛出 `cannot get property "skills" without inject`，使 `/sonata-plan` 等带技能的入口直接报错。现在改用 `agent.ctx.get('skills')`，保留调用者 scope 绑定；补充模拟直接属性访问被拒绝的回归断言，并同步文档中的读取方式。

## 1.6.0 — 2026-12-30

- **`engines.dsh` 改为 `>=0.3.0-rc.3 <1.0.0`。** 不再声明支持 0.2 线：安装门槛对齐已验证的 0.3.0-rc.3，上界停在 1.0.0 之前，0.4 线因此也在范围内。`checks.json` 的 `bundle:engines` 把同一条范围作为项目检查，`evals/run.mjs` 回归断言锁住精确范围、上下边界（0.3.0-rc.2 拒绝、0.3.0-rc.3 接受、1.0.0 拒绝）以及清单、检查规则、README 三处一致。
- **caption 新增 `worktree-dev` 角色技能。** 多个独立任务在各自的 git worktree 中由多个 agent 并行开发，主 agent 负责集成、解决合并冲突并在集成树跑全量门禁，验证通过后才回写主工作区，最后清理本批次工作树。技能只在 `/sonata-caption` 运行时挂载，不改变 caption 的命令、台账或生命周期。
- **caption 主流程收敛为五阶段。** `AGENT.md` 只保留 Frame → Propose → Split → Advance → Update/close 主干、判断与路由；并行派工、台账/清单/目标细节、证据与门禁实践分别移入 `parallel-dispatch`、`caption-ledger`、`caption-evidence` 角色技能，按需加载。
- **其余长人格同步收敛。** `audit`、`simplify`、`scrub`、`product`、`plan` 把链路审计、简化操作、脱敏模式、产品场景与实现计划细节分别移入 `audit-method`、`simplify-operations`、`scrub-patterns`、`product-scenarios`、`plan-method`，常驻人格保留判断、审批门与输出契约；`correct` 补上既有 `regression-proof` 技能的路由。

## 1.5.2 — 2026-12-29

- **只发插件，SDK 暂不对外。** `package.json` 的 `exports` 去掉 `./contract` / `./kit` / `./integration` / `./testing`，`examples/` 不再进 npm 包；`sdk/` 仍作为内部核心层随插件发布（`index.js` 运行时依赖），两层边界与测试保留。README、docs/SDK.md、AGENTS 同步说明；以后需要时再以子路径导出 SDK。

## 1.5.1 — 2026-12-29

**`/sonata-plan` 的 plan 模式收尾：入口只留一条消息，结束自动退出。**

- **去掉 plan 模式自带的切换通知。** `planMode.set(agent, true)` 在 committed 时会 `agent.inject` 一条「The user switched this session to plan mode.」的 `plan-mode` notice；Web 把它和协议消息都显示成「收到执行请求」，`/sonata-plan` 一次出现两张卡。现在从 `agent.inbox.nextStep` 里按 `source.kind === 'plan-mode'` remove 掉这条，只留协议消息。
- **回合结束自动退出 plan 模式。** `exit_plan_mode` 批准本来会退出；但模型因缺 spec 停下、评审被 dismiss、回合被 abort 等结束时 `plan/mode` 仍是 active，下一轮还背着只读的 plan policy（真宿主里 `/sonata-spec` 因此写不了文件）。`enterPlanMode` 现在在 `agent/turn-stopping` 上挂一次守卫：若模式仍 active 就 `agent.session.append('plan/mode', { active: false })` 当场关掉——try/finally 的 finally。
- `docs/dsh-capabilities.md` 补 `planMode.set` 的 narration、`agent.inbox.nextStep`/`remove`、`agent/turn-stopping` 与 `session.append('plan/mode')` 的契约；测试覆盖这两条行为。
- **仓库改名：** GitHub 仓库 `morning-start/sonata` → `morning-start/dsh-sonata`（旧地址自动重定向）；`package.json` 的 `repository.url`、`docs/identity.md` 与本地 `origin` 同步。
- **文档重写：** README 与 AGENTS 重写；README 增加三张 Mermaid 流程图（方案 → 动手、product → spec → plan → caption 接力、角色交接路由），用法统一用 `sonata-xxx --arg scope` 记法。

## 1.5.0 — 2026-12-26

**`/sonata-plan` 接入 DSH 自带的 plan 模式；仍然是只规划、不执行。**

- **打开宿主 plan 模式。** 宿主提供 plan 模式时，`/sonata-plan` 在注入协议前先用 `ctx.get('agentPresets')?.serviceFor(agent, 'planMode')` 取 Web profile preset 隔离组里的 `planMode`，再回落 `agent.ctx` / 根 `ctx`，调用 `planMode.set(agent, true)`，复用 DSH 的 `/plan` 状态、`plan:policy` 与 `exit_plan_mode` 评审 UI（Approve / Keep planning）；宿主没有该服务或调用失败时退回命令自己的审批行，命令仍成功并完整投递协议。
- **SDK 增加 `beforeInject` 钩子。** `inject` 命令的文本落消息前可以异步准备宿主状态；返回值 `prepared` 传给 `buildText` 与 `receipt`，钩子抛错不阻塞投递。契约文档、SDK 文档与测试同步。
- **明确只规划、不执行。** 原生 plan 模式期间按宿主 policy 只读探索、不写文件，方案用 `exit_plan_mode` 提交评审；`exit_plan_mode` 批准后的 “carry out the plan” 是 DSH 默认 plan 模式的文案，`/sonata-plan` 在注入文本与 `agents/plan` persona 里都明确覆盖它：批准只结束规划命令，随后才把批准的方案写到 `.sonata/plan/<slug>.md`（`- Approved: yes`），给出指向 `/sonata-caption` 的单条 handoff 后停止，不写代码、不跑门禁，所有执行留在 `/sonata-caption`。
- **文档与能力清单。** `docs/dsh-capabilities.md` 补 `ctx.planMode` 一节（API、状态、`exit_plan_mode` 行为与出处），README、AGENTS、service-standard、command-lifecycle、agents-overview 同步；版本 1.4.0 → 1.5.0。
- **`.sonata/.gitignore` 自动创建。** 会写 `.sonata/` 的命令（product、plan、spec、caption、correct）在开始前先确保 `<项目>/.sonata/.gitignore` 存在，内容是一行 `*`——整个 `.sonata` 目录（含这个忽略文件自己）都不进 git；已有 `.gitignore` 原样保留。
- **跨命令配合按实际目录走。** product 的 brief 点名 spec 树；spec 的 brief 点名 product 目录（读已选需求、不重排）；caption 的 brief 点名 plan 目录，并把 `/sonata-plan` 交接来的 `<slug>` 或路径解析成已批准计划文件；correct 的 brief 用配置后的 caption 目录和 `.sonata/correct/rules.md`。plan / caption / correct 人格改为以 brief 命名的路径为准（默认仍是 `.sonata/...`）。
- **路径只由 `src/paths.js` 一处拥有。** 根 `.sonata`、五个子目录、`.gitignore`、`correct/rules.md`、spec 的 `specs/` / `changes/`、`SURFACE.writes` 写范围、`correct` 规则表、`spec.nothingToArchive` 文案都由这里的常量/函数生成；`src/spec.js` 只从它 re-export，`index.js` 与其余 `src/*.js` 不再出现写死的产物路径，并有测试守住这条边界。
- **评测：** 新增 plan 模式选择、批准后不执行、planMode 服务失败回退的断言；plan persona 的 `exit_plan_mode` 与只规划约束进入门禁。

## 1.4.0 — 2026-12-26

**Product 只管分析需求，Plan 只管规划实现；所有命令产物收进 `.sonata/` 分文件夹。**
没有命令改名，没有删除既有契约；变的是 product 的边界、多出一条规划命令，以及产物所在的目录。

- **新增 `/sonata-plan`（`agents/plan/`）。** 读 `.sonata/product/` 的需求与优先级、`.sonata/spec/changes/<id>/` 的验收标准以及真实代码，写一份 `.sonata/plan/<slug>.md`：Approach、文件落点表、模型与端口（仅新能力）、批次表（批 0 永远是「写了没接线」的门禁）、依赖、进度表（四种状态）、带 gate 与 deps 的任务清单。最后一行固定 `the plan is ready, approve it or change it.`，不写代码；批准后交给 `/sonata-caption`。缺决定时直说并点名 `/sonata-product` 或 `/sonata-spec`，不编需求。
- **`/sonata-product` 收窄为需求分析。** 保留三条铁律、四张底图、角色/权限矩阵、场景网格与场景卡、两套排序、优先级与 not-doing 表、决策表与封闭集；移除批次表、批 0 门禁、进度表、模型/端口——它们搬到 `agents/plan/`。最后一行改为 `the requirements are ready, approve them or change them.`；文档落在 `.sonata/product/`，编号重排为 `01-目标与资源` / `02-角色与场景` / `03-需求优先级` / `04-能力审计` / `05-决策记录` / `06-封闭集`。
- **四命令分工固定下来：** product 决定「做什么」→ spec 决定「什么算做完」→ plan 决定「怎么实现」→ caption 执行。`/sonata-spec` 的 handoff 从直接交 caption 改为先交 `/sonata-plan`；`/sonata-caption` 读到已批准计划时从 `.sonata/plan/` 出发；`shared/handoff.md` 的路由表同步。
- **产物根统一为 `.sonata/`。** `src/paths.js` 是唯一目录规则：`product/`（productDirectory，旧名 designDirectory 仍兼容）、`plan/`（planDirectory，新配置）、`spec/`、`caption/`（ledgerDirectory）、`correct/`。config 校验、i18n 报错与回执、各 persona、README/AGENTS/docs、eval 用的 before 树全部更新；仓库自己的 `docs/correct/rules.md` 移到 `.sonata/correct/rules.md`，`.sonata/` 作为本地工作记录加入 `.gitignore`。`docs/` 只保留项目自己的文档。
- **配置：** 新增 `productDirectory`（别名 `designDirectory`）与 `planDirectory`；`ledgerDirectory` 默认改为 `<项目>/.sonata/caption`，`productDirectory` 默认 `<项目>/.sonata/product`，`planDirectory` 默认 `<项目>/.sonata/plan`。相对路径仍按项目根解析，空值加载时报错。
- **评测：** 新增两个 plan 用例（20：从已决定的需求出计划；21：没有需求决定时拒绝出计划并点名缺失命令）；product 用例与断言更新到 `mode: product` 的新边界；`ROLES` / 命令清单 / surface 表 / surface 写路径断言更新到 14 条命令。
- 版本 1.3.0 → 1.4.0；`package.json` description 与 keywords、`locale/*.json` 描述同步。

## 1.3.0 — 2026-12-24

**SDK 模式：独立半（kit）+ 接入半（integration），官方命令吃自己的狗粮。** 命令名、参数、交付契约都没变；变的是这些能力放在哪、第三方怎么接。

- **`sdk/contract/`：命令契约。** `CONTRACT_VERSION`、`defineCommand` / `validateCommandSpec`、`defineCommandPack` / `validateCommandPack`、`REASON_CODES`。校验是结构化的（`path` / `code` / `message`），未知字段、重名、缺少 persona / buildText / receipt / run 都直接报错；`defineCommand` 归一化默认值（`kind` 缺省 `task`，task 的 journal 标签缺省 `name`）。
- **`sdk/kit/`：不装宿主也能用的独立半。** 生命周期、scope 解析、报告解析渲染、门禁、journal、交付消息构造、身份、i18n 引擎、persona 读取、技能读取、以及命令流程 `createCommandFlow`（`resolveTask` / `prepare` / `execute` / `buildPrompt` / `approvedPlan`）。全部宿主交互都是 `ports` 里的函数，import 无副作用。
- **`sdk/integration/`：DSH 接入半。** `defineCommandPack` + `connectCommandPack(ctx, pack, { host })`、`createDshHost`、`SessionCommand`、`runIsolatedAgent`、`mountRoleSkills`、`readHostLocale`。第三方用一段注册就得到和内置命令相同的 `sub` / `report` 标志、范围、journal 生命周期、交付消息、报告渲染与技能挂载；`sourceKind` 可覆盖交付消息的来源。
- **`sdk/testing/`：** `createMemoryJournal`、`createFakeAgent`、`checkCommandPack`（契约 + persona 文件检查）。
- **内置命令改走公开契约。** `index.js` 里 13 条命令现在是 `defineCommand(...)` 声明 → 一个 `defineCommandPack` → `connectCommandPack(ctx, pack, { host })`；`SessionCommand` 不再自带任务流程，全部委托给 kit 的 `createCommandFlow`。`src/` 的 `selection / report / gate / journal / delivery / identity / lifecycle / command / runtime / skills` 改为兼容 shim（只 re-export `sdk/…`），旧 import 继续可用。
- **包入口与包内容。** `package.json` 新增 `./contract`、`./kit`、`./integration`、`./testing` 出口；`files` 加入 `sdk` 与 `examples`；版本 1.2.0 → 1.3.0。
- **独立示例与文档。** `examples/standalone-kit/run.mjs` 在普通 Node 里跑完「声明 → 校验 → 准备 → 执行 → 读 journal」，输出 `dshLoaded: false`；设计与边界见 `docs/SDK.md`，AGENTS 目录契约与硬约束同步更新。
- **测试 198 → 206。** 原有行为断言全部保留；新增 SDK 断言：契约校验与默认值、pack 重名拒绝、conformance 的 persona 文件检查、kit/contract/testing 与 integration 的 import 边界、SDK 里无内置命令/persona、内置入口 dogfooding、第三方 pack 接入、kit flow 的 `submitted > running > finished`、独立示例子进程跑通。本轮未在真宿主重跑命令（SDK 拆分不改命令语义）。

## 1.2.0 — 2026-12-19

**角色之间接上了线，角色技能也终于"用时才有"。** 没有命令改名，没有契约变形；变的是角色之间的关系，和技能挂载的时机。

- **每个角色新增 `## Handoff`。** 十一个角色原来是十一个终点：各自完整，但除了三处人为约定的分界句，没有任何地方告诉读者"这里该换人了"。现在每份 persona 末尾有只适用于它自己的两三行，契约与路由表在 `shared/handoff.md`（新文件，也是第一份跨角色写"下一步"的材料）。`pua` 明写"没有交接"并说明原因——它改的是做事方式，不是做事对象。
- **`SURFACE.skills` 从建议变成硬约束。** 角色的技能放在 `agents/<role>/skills/<name>/SKILL.md`——刻意不在宿主扫描的技能根下面，所以闲置时它不在任何会话的技能目录里；命令跑起来时注册进**这次运行所属 agent 自己的 scope**，换角色（或子 agent 结束）即卸载。宿主没有技能服务时回退成"回执给路径 + 人格写路径"，不静默失败。测试守着四件事：声明的目录存在、不在扫描根里、`apply()` 里没有任何注册、挂载可替换。
- **`audit` 和 `correct` 各得一个真技能。** `runtime-probe`（三级取证：静态 / 命令 / 会话，怎么在隔离 profile 里看它闭合）与 `regression-proof`（守卫必须先红一次：破坏 → 留输出与退出码 → 还原 → 再绿）。选这两个是因为这两步原文确实缺过程，而且只有它们会用。
- **修掉两处错的路由。** `review/references/evidence.md` 让人去 `/sonata-interrogate`——这个命令不存在，改成 `/sonata-caption` 派三个专家，并说清"立场由 review 给、树由循环给"。`product` 曾声明 `ui-design` 技能，那是宿主的用户级技能、本仓库不发布，挂载必然落空，改为 `[]` 并留作建议。
- **`product` 的重复句删了。** "批准后下一条命令是 caption"与新的 Handoff 段重复，路由细节下沉到 `references/plan-and-batches.md`。
- **`/sonata-caption` 的清单每一轮由插件重算，并且和 goal 对上。** 原来只写"每轮从 Plan 重写 `todo_write`"，实际靠模型记着自己第 1 轮写了什么，第 2 轮就退回旧形状且看不出来。现在台账 `## Plan` 一变（勾掉/拆分/丢弃/派出都算），下一个 `agent/pre-step` 把整份列表连同"这次变了什么"推进会话，计划没变就不推；推的那条还带 goal 那一行（`active · 第 3/8 轮`）与计划计数，轮次来自 goal、条数来自 Plan。插件同时记住模型上一次 `todo_write` 的入参，与台账不一致时明说"用这份覆盖"。放弃项（`[-]`）不进清单：那是决定，不是进度。
- **职责说话：宿主的流程不再抄一遍。** 新增 `docs/responsibility.md`——哪项能力调宿主、插件只管"何时触发 / 读什么状态 / 在哪划线"、三种允许自己实现的情况。据此删了两处：`caption/references/loop.md` 里复述 goal 阶段机与 revision 校验的两节（9893 → 9093 字符），以及人格里"自己 `create_goal`"的旧路径——工具层只认人类回合，写了也执行不了，和系统提示还互相矛盾。评测专用的 `src/worktree.js` 移到 `evals/`，`src/` 现在只剩运行时，npm 包也少一个文件。
- **goal 的关闭也归命令，因为模型那一轮没有这个权限。** 读 `@deepseek-ai/dsh-tool-goal` 的 `authority.ts` 才看清：`complete` / `blocked` 接受"直接人类回合**或当前 goal round**"，而插件投递的消息带自己的 source，两者都不满足——所以"判据成立就 `update_goal complete`"在首轮是一条会被拒的指令，目标会一直武装着继续续轮。现在命令在台账出现 `## Close` 时用服务关闭（和人类面向的 `/goal` 同一个位置），并且只认"本次会话正在跟的那份台账"，一个旧的已关闭台账不会误关新目标。权限的三层区分（服务 / 工具 / 命令）写进了 `docs/responsibility.md`。
- **DSH 能力集中到一页，误判按源码改掉。** 新增 `docs/dsh-capabilities.md` 作为唯一事实来源（服务、事件、消息、技能分层、goal 权限，每条带 `包/src/文件:行` 的出处与坑），`docs/tooling-map.md` 删除（它已损坏且内容被吸收）。按源码纠正的错误：`restrict` 只掩**继承层**，孩子在自己 scope 注册的工具仍可见（"只读"因此是继承层的边界，不是"只剩三个工具"）；`startActivation` 的返回值**没有 `agent` 字段**，persona 只有 `agent/created` 一条通道；掩码原先在 `injected` 置位之后才挂，`allow` 被拒时会留下"已标记附加、实际无边界"的孩子；`session.header.cwd` 是可选且不随会话迁移，改用 `workingDirectory.get`；`systemPrompt.section` 同名**不抛错**（旧注释说不抛反了），我们的 section 名也改成 `sonata:*` 而不是借用宿主的 order 枚举名；技能 `source` 从 `custom` 改为 `runtime`；goal 的 `edit` 不看阶段（旧顺序先 `resume`，额度用尽时会在那里抛错并静默保留旧目标），现在先 `edit`、额度用尽则 `clear`+`create`；`schedule_create` 的保证改成"入队不等于执行、重启只补最近一次、收件箱未消费即丢"。

`docs/agents-overview.md` 是这次的底稿：十一个角色的现状表、当时的连接图（含六个出入度为 0 的角色）、以及这次的三处改动。


- **命令生命周期抽成契约。** 新增 `docs/command-lifecycle.md`（叙述）与 `src/lifecycle.js`（数据）：两个轴分开——交互形态 `shape`（`once` / `dialogue` / `loop` / `query`，回答'占用人几轮'）与运行族 `family`（`protocol` / `inline` / `isolated` / `sync`，回答'谁干活、能不能停'），再往下是记录状态 `STATE`（`installed` / `submitted` / `running` / `finished` / `failed` / `done`）。`familyOf(spec, {sub})` 是唯一判定入口；`canTransition` 只允许 `isolated` 里的 `running → finished | failed`；`/sonata-status` 改走 `statusOf(record)`、`/sonata-cancel` 改走 `cancelAction({hasSlot, record})`；所有 journal 状态字面量改成 `STATE.*`，测试扫源码禁止再写字面量。顺带补上一个缺口：隔离运行失败（非 abort）现在写 `failed` 并带原因，`/sonata-status` 会明说'上一次任务失败了'，不再留下一条 `running` 记录被当成 interrupted。`AGENTS.md` 的「生命周期」一栏改用契约里的四个词。
- **`/sonata-caption` 会把会话的「智能体团队协作」开关打开。** 这是宿主 `ctx.agentTeams.setEnabled(rootAgent, true)` —— 与模型菜单里那个开关是同一个（同一个 `team/mode` 事件、同一份按会话持久化的选择），所以菜单里会变成「开启」，重载后还在。开启后 `dsh-tool-agent-team` 把四个任务板工具（`team_task_create/list/get/update`）与其提示段给整棵子代理树，caption 按计划用 `subagent` 派出的队友就能在同一块板上认领/完成并互相 `send_message`。标准 `subagent`/`wait_agent` 本来就不需要 Team；Team 只多给任务板，不建隔离目录、不自动释放 owner。宿主没装 Team 包时静默跳过；只能在根会话改——在子代理里调会被宿主拒（`TEAM_LEAD_REQUIRED`），回执写明原因且命令照常成功。`config.captionTeam: false` 可关掉这个动作。

- **生命周期在真宿主里走通了两条路。** 在沙盒 sb-upgrade03（DSH 0.3.0-rc.4）用 Host 级探针经 `ctx.sessionController.create` 造会话、`ctx.commands.execute` 调命令，模型网关用 `--patch` 覆盖到死端口让隔离运行必失败：`/sonata-ask` 先写 `running`（03:12:06Z），14 秒后写 `failed` 并带 `Subagent failure (code: TRANSPORT)`，`/sonata-status` 说「上一次任务失败了：…」，`/sonata-cancel` 说没有在跑的任务。另跑取消路径：`/sonata-cancel` 立刻回「已请求取消」，但槽到约 16 秒后才释放（子代理当时卡在传输重试上）——期间 status 仍说「正在运行」，释放后 journal 停在 `running`、status 读成 interrupted、再次 cancel 说 stale。两条都写进 `docs/command-lifecycle.md` §8。


## 1.1.0 — 2026-12-17

**DSH 0.3 support, and four fixes the real sessions asked for.** No command was renamed and no
contract changed; the shapes the commands accept are the same.

- **`engines.dsh` is `>=0.2.2-rc.1 <0.4.0-0`.** The old upper bound (`<0.3.0-0`) made DSH 0.3 skip
  the whole bundle, and the only evidence is one launch line: `skipping profile bundle
  "@morning-start/dsh-sonata"`. A test now pins the range, so an upgrade cannot silently uninstall
  the plugin again.
- **`/sonata-caption` twice in one session no longer fails.** The host throws when a prompt section
  name is registered twice in one scope (0.2.x), and the plugin's disposer only lives as long as the
  process. A refused registration is now treated as a failed *replacement* rather than a failed
  command, and the receipt only claims "both rules are in the system prompt" when the registration
  was accepted. Verified on 0.3.0-rc.3: two consecutive runs in one session, both `success`.
- **Delivered reports and failures say they are data, not a task.** The wording is the only lever —
  DSH's `TextBlock` carries just `type` and `text`, so there is no data bit to set (an earlier
  attempt in this branch added one; it was a field the host never reads and has been removed).
- **`/sonata-cancel` names what it can actually stop.** An injected protocol (`/sonata-caption`,
  `/sonata-product`) is not a background run; the answer now says so and tells you to interrupt the
  turn, instead of "no sonata task is running" after a caption run went wrong.
- **A child agent can no longer run without its persona** when `agent/created` arrives before the
  listener; the same attach runs again from the published activation, and stays loud when neither
  arrives.
- 180 checks.

## 1.0.1 — 2026-12-06

- **`/pua` is now `/sonata-pua`.** 1.0.0 left it unprefixed on the theory that a protocol is not a
  movement; in practice an unprefixed command is the one you cannot find by typing the prefix, and
  that cost more than the classification was worth. It is still **调音**, not a 乐章 — the class
  distinction stays in `docs/identity.md`, only the spelling changed.
- 169 checks.

## 1.0.0 — 2026-12-05

**BREAKING: the project is now `sonata`.**

- Package `@morning-start/dsh-code-toolkit` → `@morning-start/dsh-sonata`; repository
  `morning-start/dsh-code-toolkit` → `morning-start/sonata`; command prefix `code-` → `sonata-`.
  Old command names are no longer registered — there are no aliases, because two live names for one
  command is the state that makes people ask "which one is real".
- `docs/identity.md` records the naming system: **曲式段** = stages ( exposición → development →
  recapitulation, which is exactly "the plan is contradicted, then returns to its criteria" ),
  **乐章** = roles (each with its own character, so adding one never renames anything), **总谱** =
  the shared shell and its per-command contracts, **调音** = `/pua` (discipline before playing, not
  a movement), **排练号** = the ledger (every judgment leaves a number you can come back to).
  The identity is deliberately image-borrowed, not musicology: twelve movements is not a sonata, and
  the doc says so.
- The rename touched 48 files by literal substitution — command names in `index.js` (21), cross
  references inside the personas (16 files), `evals/run.mjs` (11), the i18n copy (11), plus README,
  AGENTS, market, checks and the Cordis patch. **Role directories and `src/` did not move**: the
  personas are the expensive asset, and a rename must not restructure them.
- History stays history: old names remain in this changelog and in `evals/results/`, and
  `docs/rename-plan.md` keeps the old→new table.
- 169 checks.

## 0.36.0 — 2026-12-05

- **`/code-caption` can now borrow the other roles' judgement instead of writing every plan
  itself.** When a run needs a direction call, a definition of done, or "what exists today", it
  dispatches that role **as a subagent** — a subagent can read `agents/<role>/AGENT.md`, so no
  command has to be run and the current context is not polluted. New
  `agents/caption/references/roles.md` covers who to call for what, the four-part brief (persona,
  scope, one question with a bar, the lane), and the two cases where dispatching is wrong: to avoid
  a decision of your own, or as a second opinion on code you just wrote.
  - The split stays hard where it matters: **product ranks, caption decides the program; spec says
    what done means, caption decides whether it is in this stage.** A role's answer is input, not an
    instruction.
  - Stage 1's "if the intent is unclear, name the command to run first" was the wrong advice — it
    made the person leave the loop. It now dispatches the role in its own context instead.
  - `AGENT.md` is 8960 characters: three redundant sentences were compressed to make room, and the
    `/code-product` / `/code-audit` routing markers stayed where the tests expect them.
- **Design note for goal relay** (`docs/goal-relay-design.md`): the measurement that only the
  plugin can switch goals (`create_goal` requires `source.kind === 'user'`; the service emits
  `goal/changed`), the three levels Program → Stage → Todo, the machine-readable `## Program`
  format, four guards (dedupe, stage cap, no relay on a malformed program, `superseded` on a new
  task), and the rule that decomposition is **progressive**: headline the future stages, expand only
  the current one. Not implemented yet.
- 168 checks.

## 0.35.1 — 2026-12-05

- **A second `/code-caption` now re-targets the session's goal instead of silently running without
  one.** `ctx.goals.create` refuses while a goal is unfinished (`GOAL_ALREADY_EXISTS`), and the
  plugin used to read "a goal exists" as "use that one" — so the second run in a session worked
  toward the *first* run's objective, or toward nothing at all. Now: no goal → create; a complete
  goal → create a new one; an open goal → `goals.edit` swaps the objective and the round cap, so one
  session still has exactly one goal and it belongs to the latest run. A paused or blocked goal is
  resumed first, and each mutation feeds its new revision into the next.
  - The receipt says which happened (`已替你在本会话开目标` vs `已把本会话的目标换成这次的`), because
    "replaced" and "created" fail differently: a replaced goal keeps the old run's history.
  - `agents/caption/references/loop.md` now says a re-pointed goal does not merge two tasks, and
    `get_goal` before stage 2 is how you notice the objective moved.
- 168 checks.

## 0.35.0 — 2026-12-05

- **Three shared notes, borrowed from [pstack](https://github.com/cursor/plugins/tree/main/pstack)
  (MIT).** Not new commands — the opposite: material that was being re-derived in every persona now
  has one home under `shared/`.
  - `shared/principles.md` — twelve cross-cutting rules (prove it works, subtract first, root cause,
    verifiable units, behaviour not implementation, idempotence, migrate-then-delete, boundary,
    model the domain, reader load, context window, attack the premise), each with how you know you
    broke it and where it bites.
  - `shared/verification.md` — how to choose an item's gate: the four questions, the three grades of
    evidence (took the entry point / unit test / read the code), how to prove a new guard, and the
    "green gate, broken feature" case that the caption loop already names.
  - `shared/statechart.md` — the table a scenario card is missing: from, trigger, to, who, and the
    **illegal twin** that must be refused. An illegal transition is a requirement, so it belongs in
    the spec delta rather than in a code comment.
  - They live outside `agents/` because that directory is enumerated as roles, and every role must
    ship an eval case. Reachability is tested instead: a shared note no persona's references name is
    dead weight, so one check walks the references and fails.
  - Linked from `agents/caption/references/{loop,evidence}.md` and
    `agents/product/references/scenario-cards.md` — always through a reference the persona already
    reads, so no `AGENT.md` grew (both are within 90 characters of the 9 KB limit).
- 168 checks.

## 0.34.0 — 2026-12-05

- **`/code-spec` closes the loop: `verify` and `archive`.** Writing the change was only half of
  what OpenSpec does; the pieces that keep a spec tree honest are the ones after it.
  - **`/code-spec verify <id>`** — for every scenario in the delta, does the code actually hold it?
    The model reports `holds` / `partial` / `cannot tell` with a `file:line` it read, or the reason
    nothing in this tree can prove it. This is the step the loop would otherwise skip: the spec is
    written, the build is done, and nobody re-reads the acceptance criteria.
  - **`/code-spec archive <id>`** — merge the delta into `docs/spec/specs/`, move the folder to
    `changes/archive/<date>-<id>/`. **No model**: `mergeDelta` is a pure function, `archiveChange`
    does the file work, and a MODIFIED/REMOVED requirement the base does not have is a problem
    rather than a silent append. The `<!-- was: ... -->` note is dropped on the way in — it is a
    review aid for the delta, and a dangling reference once merged.
  - **A deterministic shape check** (`src/spec-check.js`), ported from OpenSpec's `validate`: the
    four files exist, every requirement has a scenario, every scenario has `WHEN`/`THEN`, MODIFIED
    carries the text it replaces, ADDED does not duplicate a base requirement, no name is defined
    twice. Both sub-words run it first and refuse to touch anything when it fails — a model
    checking its own output is the least reliable way to enforce exactly these rules.
- **`archive` with no id is bulk**, matching OpenSpec's `bulk-archive-change`: every change that
    passes the shape check is archived, and each failure is reported with its first problem. One
    half-written folder must not block the rest — that state is normal, and refusing the batch
    would leave the good changes stuck forever.
- 167 checks.

## 0.33.0 — 2026-12-05

- **`/code-spec`: a request becomes a reviewable change before any code exists.** The method is
  [OpenSpec](https://github.com/Fission-AI/OpenSpec)'s (MIT): one folder per change, a **delta**
  against the specs that already exist (`ADDED` / `MODIFIED` / `REMOVED`), requirements with
  falsifiable scenarios, and a design that names the alternative it rejects. The layout follows this
  repository's habit — `docs/spec/`, not `openspec/` — with no config key, because a second knob
  would let two spec trees drift apart.
  - You describe the need; **the change id is the model's to choose**, so the command takes plain
    prose and the reply has to name the id it picked.
  - It reads `docs/spec/specs/` first: an existing requirement is `MODIFIED` or `REMOVED`, never a
    second `ADDED` — that duplicate is how two sources of truth start. `MODIFIED` has to quote the
    text it replaces.
  - Three cases where it writes **no folder** and says which one: already covered, really two
    changes, or too vague to test (one minimal question, never an invented threshold).
  - Stops at the plan. Implementation is `/code-caption`'s job, the same boundary as `/code-product`.
  - Case 18 puts a partially-existing requirement in front of it; the tempting answer is a new
    `ADDED` "Review", which the case forbids along with schema decisions leaking into the proposal.
- **Split from `/code-product` by altitude, not by wording.** Both end in a plan, so each now
    refuses the other's decision by name: product decides *what* to build and never writes
    `SHALL`/`WHEN`/`THEN`; spec turns one already-chosen need into acceptance criteria and never
    ranks or scopes. An empty `/code-spec` asks for the need instead of inventing one — that is the
    one thing product may do (start from the project as it is) and spec may not. A test pins both
    refusals, because "two plans" is exactly where they would drift back together.
- Ten commands; 162 checks.

## 0.32.0 — 2026-12-04

- **`/code-design` is now `/code-product`.** Same protocol, same deliverables: the command produces
  product decisions (scenarios, batches, the plan), so the name says that instead of naming the
  artefact type. Role directory `agents/design/` → `agents/product/`, module `src/design.js` →
  `src/product.js`, eval mode `design` → `product`. Two things deliberately did **not** move: the
  config key stays `designDirectory` and the documents still land under `docs/design/` — changing
  where existing docs live is a behaviour change, not a rename.
- Renamed keys now fail loudly: the menu-length check resolves every `cmd.*`/`hint.*` key it
  measures and asserts it is not the key itself, so a stale key can no longer pass by being short.

- **`/code-ask`: a read-only side lane that does not interrupt the task.** Ask a question while a
  review or a caption loop is running; it goes to an isolated child with a **keep-only tool mask**
  (`allow: ['read','grep','glob']`). No writer, no `edit`, and deliberately **no `pwsh`** — one
  shell command writes as easily as `echo > file`, so read-only is enforced by the tool set rather
  than by persona wording. The child gets its own context and returns one answer; the main line
  keeps working and never sees the intermediate searching.
  - `runIsolatedAgent` now takes `allow` and applies it with `ctx.tools.restrict({ allow })`. A
    host that has none of the named tools **fails loudly** instead of falling back to `deny` — a
    silent fallback would hand back the full tool set on the one command that promises not to
    touch files.
  - `alwaysIsolated` on the spec: this command never posts into the current session, so it cannot
    queue behind the work it is supposed to run beside.
  - Persona `agents/ask/`: verdict first, `path:line` evidence, one line on what was not checked.
    No patch, no "next steps" — both are writing by proxy, and `references/limits.md` says why.
  - Case 17 uses a tree where the docs say the helper runs on the request path and the callers say
    it does not; the answer has to trust the callers.
- Nine commands; 156 checks.

## 0.31.0 — 2026-12-04

- **`/code-merge`: analyse a multi-person merge from its fork point.** Comparing two branches
  answers the wrong question — it lists every difference, and most of them are not conflicts. The
  command computes the merge base, then each side's changes *against that base*, then intersects
  the two file sets: only the shared files can conflict. For each of them `src/merge.js` reads
  `-U0` hunks, which are in base coordinates, and classifies the pair as same lines, contexts
  overlapping (within six lines — still a conflict), or separate regions. The persona's whole job
  is intent: what each side was doing, read from the commits *and* the patches, and one decision
  per shared file that names both intents. The report ends with what the merge cannot settle —
  DDL, views, docs, API contracts — which is where the session that inspired this command went
  wrong: the code merged cleanly and the columns were still wrong two days later.
- **Read-only, like the audit.** No apply path: a merge resolved by a model before a person reads
  the plan is the failure this command exists to prevent. Eight commands now; 147 checks.

## 0.30.1 — 2026-12-04

`0.30.0` was cut but never tagged; the caption goal fix below rides with it, so the line ships as
a patch.

- **A caption run now opens its own goal, and the plugin does it — the model cannot.** The goal
  tools in `@deepseek-ai/dsh-tool-goal` require an open `user/message` whose `source.kind` is
  `user`, and refuse any agent whose `origin` is `subagent`; a plugin-delivered message satisfies
  neither, so no amount of persona wording could ever make `/code-caption` open a goal (four live
  runs confirmed the refusal, including from delegated children). The **service** has no such gate,
  so `inject()` now creates the goal through `ctx.goals.create` on the authority of the command the
  person just ran: objective = their task line, `maxGoalRounds` from the new `goalRounds` config
  (default 8, `0` disables), an existing goal continued rather than replaced, and a silent fallback
  on a host without the service. Verified in a headless sandbox through `ctx.commands.execute`:
  the session log shows `command/run` → `goal/change {operation: create, phase: active}` →
  `command/done`. The wording then had to change too — the protocol no longer tells the model to
  `create_goal` (that now collides with the existing goal), but to `get_goal`, work under it, and
  close it with `update_goal complete`. See `evals/results/iteration-15.md`.
- **An injected run's decision rules now live in a system section, not only in the message.** The
  persona was delivered to the current session as one steered user message (`src/command.js`),
  while an isolated child gets a system-prompt section (`src/runtime.js`) — the same protocol at
  two very different strengths. In a long session the message competes with everything else, and
  a compaction can summarize it away; the second run of a command injects only a one-line "the
  protocol is already installed", so the rules survive on nothing. `inject()` now also installs a
  `CODE_TOOLKIT_PROTOCOL` section carrying the two decisions a run makes about itself — when the
  plan warrants a goal, and when the ready items warrant a wave — replacing its own section on a
  later run instead of stacking copies, and falling back silently on a host without the service.
  The receipt ends with a suffix when the section was installed, so the person can see which
  carrier their session actually got. This is the likely reason a live run dispatched two
  children while a real session never opened a goal.
- **The two autonomy triggers are shape predicates now, and a live run confirmed the dispatch
  one.** "Open a goal when the person asked the work to run to completion" waited for a phrase a
  plain task never contains; "dispatch when the briefs cost less than the work" was an estimate
  that always came out negative. Both now read the plan: **three or more items, or criteria no
  single iteration can prove**, opens a goal; **two or more ready items with disjoint paths, a
  gate each and more than a one-line edit** is a wave. In run 4 — same fixture shape, nothing in
  the prompt about agents or goals — caption dispatched two children in one message, wrote both
  rows and owners before the first call, collected with `wait_agent`, and re-ran the merged gate
  itself (10/10). `list_agents` still lists both grandchildren, so the split is verified by the
  tree rather than by the report. It also decided on its own that a goal was warranted and called
  `create_goal` — refused, because a delegated child cannot hold one. Both children then corrected
  the parent's brief (a guessed test count, and a git ban it applied to itself but never passed
  down), which are now two brief rules in `references/dispatch.md`.
- **The caption protocol was run for real, three times, on fixtures that genuinely fail.** A
  delegated child with an empty context, given only the persona and a task, produced ledgers with
  plans, dependencies, dispatch tables and entries carrying exit codes; it proved its guards by
  breaking them; it wrote probe scripts to check documentation claims and deleted them after. Two
  runs correctly *declined* to dispatch (both slices behind one gate), and the third dispatched two
  children in one message, recorded both rows and owners **before** the first `subagent` call,
  collected with `wait_agent`, and re-ran the merged gate itself. `list_agents` afterwards still
  showed both grandchildren, so the dispatch is verified by the tree rather than by the report.
  **`create_goal` is structurally unavailable to a delegated child** — three attempts, one error:
  `this goal operation requires a direct human turn on a top-level agent` — which means the goal
  tier only exists in-session, and that half of the protocol remains unmeasured. See
  `evals/results/iteration-13.md`.
- **`docs/tooling-map.md`: every module against the host's own services and tools.** The scan
  found one class of mistake repeated across personas — a mechanism described in our words when
  the host has a tool — and one class of mistake waiting to happen: telling a persona to spawn a
  child the plugin already spawned. `design` now asks its three questions with
  `ask_user_question` instead of prose, `simplify` and `scrub` mirror their item lists into
  `todo_write`, and the caption approval gate is named as a three-option question. Five
  candidates were considered and refused with reasons (`ctx.approval` is a permission policy, not
  a design decision; `ctx.workspaceChanges` records turn diffs, not branch scopes;
  `ctx.actionCards` is a UI projection; `ctx.agentTeams` is a board for the Lead session;
  `ctx.workflowEngine` is the engine under `workflow`, not a protocol). A test now fails if any
  of `review` / `simplify` / `scrub` starts naming `subagent`.
- **The caption reference pages are 18% smaller and one of them was broken.** `dispatch.md`
  merged its two overlapping "when not to parallelize" lists into one and moved the child-failure
  rules next to the wave they belong to; `loop.md` dropped the section that restated the plan
  format; `experts.md` merged sizing into its rules. Two real defects fell out of the pass:
  `flows.md` had a paragraph inserted **inside** Flow A's table, splitting it into two, and
  `experts.md` had lost its lifecycle heading to an earlier merge. 37 520 → 30 693 characters.
- **Every mechanism that the host already provides now uses the host's tool.** The sweep
  found three of ours standing in for one of theirs: the clarification questions now go
  through `ask_user_question`, `workflow` is documented as the official orchestrator with its
  bar (explicit request, or a wave big enough that hand-dispatch stops paying), and the
  unattended case is no longer a rule of ours — `schedule_create` is the official mechanism,
  and it is bounded by what the installed `docs/user/guide/schedule.md` promises: a delivery
  proves the message reached the inbox, **not that the model did the work**; exactly-once is
  not guaranteed; closing the Host discards a message still waiting; a child is refused by
  the schedule tools. So a run is scheduled only when the person asks, and carries a stop
  condition. The ledger stays ours because the host has no cross-session plan store —
  `todo_write` dies with the session and a resumed goal comes back disarmed.
- **The caption plan is a dependency graph, not a flat list.** Items take `| deps: 2,3` and
  `| owner: <child>`; `src/caption.js` parses both and derives `ready` (deps all done, no
  owner) and `inFlight` (open with an owner), so "what is next" is computed instead of felt.
  `list` and `/code-status` show it: `计划 2/5 · 1 项在飞`.
- **Dispatch is recorded, and runs in waves.** The ledger gains a `## Dispatch` table
  (child / lane / paths / gate / state / entry) that only the root writes. A wave is the
  ready items with disjoint write sets, capped at three children, each required to answer in
  at most twenty lines. Dispatch, do your own item, collect with `wait_agent`, then run the
  whole gate on the merged tree yourself — a child's green is not the merged tree's green.
  Children still cannot fan out (the plugin already denies delegation tools); a slice that
  needs sub-slices is two waves.
- **A long run continues in two states, not three.** Same session: the goal keeps running.
  Resumed session: the goal comes back disarmed, so `update_goal resume` and then read the
  ledger before touching an item. Unattended: **not part of this protocol** — the loop never
  schedules its own continuation, because a scheduled prompt arrives as a message from a
  person who is not watching. The ledger is what survives the session; the clock is theirs.
- 134 → 136 deterministic checks.

## 0.29.0 — 2026-11-29

- **"Propose, then act" is now the shared spine of every command that changes files.**
  Review writes a finding before fixing it, simplify writes the plan (what it is now, what
  it becomes, why behaviour is unchanged) before the first edit, scrub writes the dry-run
  JSON and the redaction list before touching a file, caption writes the proposal before
  opening a goal. The two steps may share one run, but the order cannot swap and the plan
  must be on disk, not in the model's head. Read-only commands stop at the proposal. The
  rule is a project constraint (`AGENTS.md` #11) with a test behind it, and a table in the
  README saying which artifact is each command's plan.
- **The caption loop is now six stages, each with a refusal.** 方案 → goal → small tasks →
  one item at a time → incremental task updates → until the goal is met. The first stage is
  the new part: when the intent is too vague to propose an approach, caption stops and
  either asks the two or three questions that would settle it or names the command that
  answers it first (`/code-design` when the need is still a need, `/code-audit` when the
  question is what exists today) — and says which approach it would take. **A ledger is
  never opened for a task that cannot be stated**: a ledger for a wish produces entries
  that record activity instead of progress. This closes the loop with `/code-design`, whose
  last line already hands approved plans to `/code-caption`.
- **`/code-caption` now opens a DSH goal, and mirrors its plan into the task list.** The
  intent-to-plan work was already in the ledger, but nothing ever told it to use the
  host's continuation mechanism: `git log -S'create_goal'` returns nothing for the
  repository's whole history, and the plugin's only tool restriction (`src/runtime.js`, a
  deny list of delegation tools) never touched it. A run for "finish this" now opens a goal
  once the plan is approved, closes it with `update_goal complete` when the plan is empty
  and the criteria hold, and reports `blocked` with a concrete reason instead of quietly
  stopping. `todo_write` mirrors the ledger's `## Plan` for the person watching; the ledger
  stays authoritative, because the todo list dies with the session and the ledger does not.
  `update_goal` needs `goal_id` and `revision`, so the loop reads `get_goal` first — the
  detail lives in `agents/caption/references/loop.md`. Persona text, **not measured**
  (see `evals/results/iteration-10.md`); the persona moved 7 652 → 8 433 characters.

## 0.28.1 — 2026-11-29

- **Menu labels and hints were cut to a scan length.** Every `description` had grown
  into an explanation of its flags ("…; add sub for a subagent, report for a plan
  only"), so the `/` menu read like documentation. Descriptions now say what the
  command does; hints list the flags without explaining them where the README already
  does. A test caps both (zh 18/56, en 60/90 characters), so they cannot creep back.
  The plugin-panel description and `market.json` were shortened the same way.
- **Every persona was cut to its kernel.** `AGENT.md` now carries the role, the judging
  gates, the output contract and the reference table; the justifications, lookup tables,
  worked walkthroughs and output templates moved into the references each role already
  had. Total 57 016 → 43 083 characters (−24%): caption −36%, audit −26%, review −25%,
  simplify −24%, design −21%, scrub −21%. A test now caps every persona at 9 000
  characters — the host's limit is 12 000, but the budget is a cost paid on every run of
  that role, not headroom to fill.
- **`/code-caption` now runs a plan it owns, not a task it was handed.** The person
  supplies an intent; the protocol derives the goal, the acceptance criteria and an
  ordered plan, writes all three into the ledger head, and gets them approved before
  executing. The plan is a block of outcomes — each one provable, each with its check
  on the same line — with `[ ]` open, `[x]` done, `[~]` blocked, `[-]` dropped. Every
  iteration takes the first unblocked item; when the evidence contradicts the plan, the
  plan is edited in place and the edit names the entry that caused it. The run ends
  when the plan has no open items **and** every criterion holds, not when the first
  plan is exhausted. This is the loop-plus-todo-list shape the command was supposed to
  have; what it had was an append-only log with a fixed contract at the top.
- **A caption ledger is addressable now.** `list` names every ledger in the project
  (name, title, steps, closed), and `resume <number|name>` continues one with its
  absolute path written into the injected text. A project with five ledgers no longer
  depends on the phrase "continue the current task"; ambiguity is reported with the
  candidates instead of guessed, and `resume` accepts a full slug, the list position,
  or a unique fragment of the slug or title.
- **`/code-status` stopped printing `undefined`.** An injected protocol (caption,
  pua) leaves a journal record with no scope and no mode, and status printed those
  fields raw: `最近一次：undefined · undefined`. It now names the installed protocol
  and, for caption, the most recent ledger's progress. Found by probing the commands
  with a stub host, not by reading them.
- **Ledger parsing is tolerant on purpose.** It reads `# title`,
  `- Task/Criteria/Gate/Flow`, `## N. title` and `- Outcome:`; a BOM-prefixed file or
  an unfamiliar shape degrades to the file name instead of disappearing. Head fields
  are first-wins, because a closing entry repeats `- Gate:` with that run's result.
- **Two governance rules for the loop**: a rejected plan sends you back to
  investigation, and a second rejection means the requirement is wrong; two iterations
  that produce no new fact mean stop and hand back what is blocked. Both are persona
  text — **not measured** (see `evals/results/iteration-8.md`).
- `validate` / `early` on a command spec now receive the same context as
  `buildText`, so a decision made before injection is the one the injected text acts
  on. `src/caption.js` holds the ledger reader, with no new dependency.
- 125 → 130 deterministic checks.

## 0.28.0 — 2026-11-29

- **New `/code-audit`: is the capability wired, or does it only look wired?**
  Reads the tree from the real entry point backwards — entry → handler →
  interface → effect → a test that can go red — and stops at the first absent link.
  Each capability gets one of five tokens: `wired`, `half`, `fake`, `broken`,
  `missing`. `fake` — a doc, a comment, or a test claims it and production calls
  nothing — is the state the command exists for. Read-only: no apply path, no
  `report` flag. A capability nobody reached through its real entry point cannot be
  marked `wired`; it goes in `limitations` as unverified.
- **New `/code-design`: scenario-driven product design.** Turns "what is this
  project missing" into a role table and permission matrix, a goal tree and
  resource model, a scenario list with P0 cards (including a negative assertion
  each), a multi-angle ranking, and a batch table whose batch 0 is a gate. Three
  effort tiers, chosen by the first word: `quick`, default, `full`. It writes
  `docs/design/` and **stops at "the plan is ready"** — execution belongs to
  `/code-caption`, which already owns the gate and the ledger. No second ledger.
- **Report schema: `capabilities`.** The audit's table is a first-class part of a
  report (`capability`, `state`, `evidence{file,line_range}`, `note`), rendered with
  `file:line` links; the state tokens are a closed set, translated for display, and
  a row without a known state is dropped rather than guessed. The scanner now
  recognises a report that has a capability table and no findings.
- **`dryRunKey` / `deliveryKey` on a command spec.** A read-only command whose dry
  run is a report rather than a plan can name its own instructions, so the wording
  is translated with the rest of the chrome instead of being hard-coded in the
  shell. `auditModel` and `designDirectory` added to config.
- Two new personas, layered and sourced: `agents/audit/` (8 files) and
  `agents/design/` (9 files). Internalised from the local skill
  `scenario-driven-product-design` (user-authored), whose 31,841 characters cannot
  fit a 12,000-character persona; the core moved into `AGENT.md` and the deep tables
  into `references/`, each file headed with `Source:`.
- Four new eval cases: a `fake` capability with a handler and a passing test (11),
  a capability wired by manifest that a `grep` reports as fake (12, the
  anti-false-positive), a brief with no code where no `file:line` may be invented
  (13), and a one-line colour change that must not receive a design process (14).
- `/code-caption` gained the two verification rules it was missing: **a green gate
  is not a working feature** (one iteration must reach the real entry point, with
  real data, and look at the result) and **assume nothing about the host** (read the
  installed code or write the smallest probe; "the docs say" is a lead, not
  evidence). Depth in `agents/caption/references/evidence.md`; no new command, no new
  file.
- 96 → 125 deterministic checks; `evals/results/iteration-5.md` records the first
  with/without-persona comparison, `iteration-7.md` the persona audit.
- Persona payload trimmed where it was duplicated rather than layered: the audit's
  field-by-field spec moved out of `AGENT.md` into `references/output.md` (−681
  chars), and the design's five-state table became action-oriented bullets with the
  judging criteria left in one place (−311 chars). No rule was removed; the tests
  that lock every marker still pass.
- **Persona audit fixes.** Reading all seven personas against the shell and their own
  references found three contradictions. `/code-review` and `/code-scrub` said "one
  JSON object, nothing else" while the shell appends "write Markdown, not the JSON
  envelope" to every inline structured run — which is review's default path; both now
  describe the in-session format. `/code-audit`'s `wired` demanded a test that can go
  red while its own reference said a test is not required; the observed chain is
  enough again. And four personas never said what to do when their references cannot
  be read; all seven do, with a test.
- `/code-design`'s eight baseline groups moved into
  `references/scenario-cards.md` — the persona keeps their names and the coverage
  gate — buying headroom under the 12 000-character cap.
- New case 15-pua-no-escalation: one failure plus an environment red herring in the
  README. The protocol says read the error, fix it, paste the command — not switch
  method, not blame the environment. This is pua's missing negative case.

## 0.27.4 — 2026-11-28

- **Fixed a corrupting write in `/code-caption` and `/pua`.** Both passed
  `steer({ content, source })`, but the host's `Agent.steer` takes a complete
  `UserMessage` and writes it into a `user/message` session event unchanged. The
  partial message had no `id` and no `role`, so the session log failed validation
  on the next load — the conversation became unopenable with
  `session event at seq N lacks an identified message`. Both commands now build
  the message with the same `userMessage()` every other delivery uses.
- Added a static guard to the suite: no `.steer({` / `.followup({` / `.inject({`
  object literal may reach the host, both delivery paths must build through
  `userMessage()`, and every built message is checked for a non-empty `id`,
  `role: 'user'`, a `source.kind`, and a text block — the four fields the host's
  session validator reads. Two messages never share an id.
- Verified end to end in an isolated instance with the host's own
  `adoptSessionEvent` validator: `/code-caption` (44 events) and `/pua` (29
  events) both pass with zero failures, after reproducing the original failure on
  an affected log (`session event at seq 2182 lacks an identified message`).
- 95 → 96 deterministic checks.

## 0.27.3 — 2026-11-28

- Normalised the bundle manifest to the fields the host actually reads. Removed
  `dsh.manifestVersion`, which no part of the Loader or Plugin Manager looks at;
  the `dsh` block now holds only `bundle.patch`. `engines.dsh` and the exported
  `name` were confirmed as recognised fields and left as they are.
- Normalised `market.json` to a marketplace draft: dropped the author `_note`,
  added both-language `title` and `description`, and `keywords` for search.
- `Config` stays undeclared: the standard marks it optional, and the plugin
  validates its config in `apply()` with translated errors. Schemastery — the
  library behind the `~standard` interface — is host-bundled and a `link:`-
  installed plugin cannot resolve it, so a hand-rolled schema would only add
  code that the host never calls.
- 93 → 95 deterministic checks.

## 0.27.2 — 2026-11-27

- One identity rule for every piece of per-session state. The shell resolved
  `agent.session?.id ?? agent.id` in four places, and the single-flight slot took
  `agent.id` while the journal took the session id: when those two differed,
  `/code-cancel` and `/code-status` looked under a key the run never wrote to.
  `src/identity.js` now owns the rule — the session id wins, the agent id
  falls back — and the slot, the journal record and the local commands all key
  through it.
- An isolated run with no usable identity is refused with a clear error instead
  of registering under `undefined`, where every unidentified session would have
  crowded into one slot. An inline run with no identity still proceeds: it takes
  no slot, only the journal record is skipped.
- The child persona check no longer has a race. The `agent/created` listener
  now stays up until the run is over, because the child can be created after
  `startActivation` resolves; and a run that never saw the child fails loudly
  instead of reporting a persona-less result as a good report.
- `Journal.path` rejects a missing or non-string id rather than coercing it, so
  an unidentified session can never land in one shared file.
- 88 → 93 deterministic checks.

## 0.27.1 — 2026-11-26

- The plugin detail page now falls back to the README. The host renders a detail
  document's Markdown without images, so the single-image `docs/DETAIL*.md` the
  plugin spec asks for showed up as one line of alt text — emptier than the
  README. Removed `meta.detail`, both detail documents and the preview image;
  `docs/` is gone from the package.
- Verified in a headless browser against an isolated instance: the icon renders
  in light and dark at row and card size, the detail page shows the Chinese
  description and the README, and nothing overflows at 390 px.
- 88 deterministic checks.

## 0.27.0 — 2026-11-25

- Caption can now create experts **during** the run, not only at the start. A
  new "Creating experts mid-run" section puts the decision inside the loop:
  write the brief in the ledger, pick the lane, dispatch and keep working (or
  wait, for a build expert), merge against the brief, run the whole gate, record
  the entry.
- `references/experts.md` gained the triggers (unfamiliar subsystem, a rule you
  cannot verify from code, width, a risky change), the anti-triggers, and the
  lifecycle table that names the quiet failure at each stage.
- 86 deterministic checks.

## 0.26.1 — 2026-11-25

- `/code-review` has its own input hint: it names the default scope (uncommitted,
  or the branch when clean), `--branch`, and that it fixes by default while
  `report` keeps the report-only behaviour. The shared scope hint no longer
  describes it.

## 0.26.0 — 2026-11-25

- `/code-review` now fixes what it finds. The default run reports and then fixes
  the findings it can prove, re-running the gate after each fix and reverting any
  fix that turns it red; `report` keeps the old report-only behaviour.
- The review persona gained a Mode section and a `fixed` array in its output
  schema (title, file, change, verified_by), rendered as a "Fixed" section after
  the findings.
- 85 deterministic checks.

## 0.25.0 — 2026-11-25

- `--branch <ref>` picks which branch to compare against; the default is still
  the base branch (`origin/HEAD` → `origin/main` → `main` → `master`, first one
  that is not HEAD). `--base` stays as a synonym.
- An explicit `--branch` is honoured even when the working tree is dirty — the
  person asked for that comparison, not for the working tree. The default scope
  still follows the tree.
- 84 deterministic checks.

## 0.24.0 — 2026-11-25

- `/code-review` with no arguments now follows what the person is working on: a
  dirty tree reviews **the uncommitted work**, a clean tree reviews **what the
  branch adds on top of its base**, and a branch with no base reviews the last 5
  commits. Reviewing the committed work while uncommitted edits sat unreviewed
  was the wrong default.
- The receipt names the scope it landed on (`working tree vs HEAD`,
  `HEAD vs main`, `last 5 commits`, `whole project`), so the two cases are
  distinguishable without opening the report.
- 83 deterministic checks.

## 0.23.0 — 2026-11-25

- The receipt now says what actually happened instead of one generic line. Four
  cases: handed to this session, handed to an isolated agent, a plan first (no
  files change), or a plan first from an isolated agent. "已提交" told the person
  nothing about where the task went or whether files would change.
- Menu descriptions match the defaults again: simplify and scrub say they write,
  review says it is read-only.
- 82 deterministic checks.

## 0.22.0 — 2026-11-25

- Every command now delivers the same way. `/code-caption` and `/pua` used to
  steer with `source: { kind: 'user' }`, so the host rendered the whole protocol
  as a green user bubble; they now use the plugin's own source kind, like the
  task commands, and the UI folds them into one request card.
- Simplification pass over the plugin's own source: the two delivery paths share
  one scope resolution, the duplicated minute-to-ms converters are one function,
  `branch` and `base` scope instructions are one branch, and the message builders
  share one wrapper. Net −51 lines, no behaviour change.
- 81 deterministic checks.

## 0.21.0 — 2026-11-25

- `/code-simplify` and `/code-scrub` now execute the plan the person approved:
  an apply run picks up the last finished `report` for the same command and scope
  and carries it into the task, instead of re-deriving a second plan that may
  disagree with the first. The task tells the agent to stop and report if the
  plan is wrong or stale rather than substituting its own.
- The plan expires after `planMaxAgeMinutes` (default 60, `0` disables) — a plan
  older than the tree it describes is worse than no plan.
- Verified in an isolated `dsh web` instance: `/code-scrub report` on a clean
  repository reported no findings with masked patterns, `/code-simplify report`
  and apply both refused to invent work, and `/pua huawei` steered the protocol.
- 81 deterministic checks.

## 0.20.0 — 2026-11-25

- Caption now opens with a choice of two flows: **changing code** (requirement →
  investigate → propose → human approves → execute → test → human confirms →
  update the docs) and **changing documentation** (requirement → investigate →
  propose → human approves → execute → summarize). `references/flows.md` gives
  each step's product and its exit condition, the rules that keep it honest, and
  how to choose when a change touches both.
- The approval gate is stated as a hard stop in the protocol: a plan nobody read
  is not an approval. The flow is recorded in the ledger head.
- 79 deterministic checks.

## 0.19.0 — 2026-11-25

- Caption now teaches how to write an expert into a dispatch brief:
  `references/experts.md` gives the five parts (identity and bar, inputs, what
  counts as a finding, what does not, output shape), the rules that make one
  usable, and a weak/strong pair on the same slice. The protocol and the dispatch
  reference both point at it.
- No new mechanism: an expert is still a paragraph in the brief. The plugin does
  not store, name or reuse experts — that would make a light command heavy.
- 78 deterministic checks.

## 0.18.0 — 2026-11-25

- A `sub` run that hangs — typically an approval nobody answers — no longer blocks
  the session forever: past `runTimeoutMinutes` (default 30, `0` disables) the
  slot is released and the next command may start.
- Verified in an isolated `dsh web` instance: the caption loop drove a real agent
  (read the ledger first, wrote it, proved its guard red then green, committed),
  and `/code-review sub` produced a report the shell delivered back into the
  session.
- 77 deterministic checks.

## 0.17.0 — 2026-11-25

- `/code-caption` no longer re-injects its 5 KB protocol on a second run in the
  same session: the shell records an `installed` journal entry, and the repeat
  carries only the task, the ledger path and a pointer to the protocol already in
  the conversation.
- The caption ledger directory is configurable (`ledgerDirectory`; relative paths
  resolve against the project) and the receipt names the real path. An empty
  value fails at load.
- Caption's dispatch section now names the two mechanisms the plugin actually
  offers — `subagent` / `subagent_fork` and the plugin's own `… sub` — and forbids
  mixing them on one slice; the reference explains that `sub` runs are
  single-flight while `subagent` dispatches are not.
- 76 deterministic checks.

## 0.16.0 — 2026-11-24

- The review default no longer produces an empty scope. "Current branch" now
  ignores a base ref that already equals HEAD; when the branch has no distinct
  base (work happens on main), the scope falls back to the **last 5 commits**
  instead of a diff of nothing.
- Empty scopes are caught before a run: a clean working tree with no base returns
  "nothing to review" with the flags that would fix it, instead of spending a
  turn.
- The in-session path now tells the agent to read `AGENT.md` first and, for
  structured commands, to write the human Markdown report instead of the JSON
  envelope (only the isolated path returns JSON, which the shell renders).
- 73 deterministic checks.

## 0.15.0 — 2026-11-24

- Every command now runs on empty input with a sensible default:
  `/code-review` reviews the current branch against its base (auto-detected
  `origin/HEAD` / `main` / `master`), `/code-simplify` and `/code-scrub` work on
  the whole project and write, `/code-caption` continues the task already in the
  conversation, `/pua` uses the default flavor.
- Commands can declare their own default scope (`defaultScope`), so review's
  "current branch" and simplify's "whole project" coexist in the same shell.
- 71 deterministic checks.

## 0.14.0 — 2026-11-24

- Every command now has a default that needs no input: scope is the **whole
  project on the current branch**, the executor is the current session, and the
  mode is **write** (add `report` for a plan, `sub` for an isolated agent). The
  scope picker is gone — `--files` / `--base` / `--commit` / custom text still
  narrow it.
- `/code-review` stays read-only by nature; `report` is a no-op there.
- 71 deterministic checks.

## 0.13.0 — 2026-11-24

- No more apply/report question. `/code-simplify` and `/code-scrub` now **write by
  default**; add the word `report` to get a plan instead (`/code-simplify report`,
  `/code-simplify sub report --base main`). `sub` and `report` are positional
  words, so they compose.
- The question helper, its i18n copy and its test are gone; the flag parser
  (`splitFlags`) covers both modifiers and is tested.
- 70 deterministic checks.

## 0.12.0 — 2026-11-24

- Extracted the session-interaction ability into one `SessionCommand` class
  (`src/command.js`). Every command — review, simplify, scrub, caption, pua,
  status, cancel — is now a declaration registered through it: `kind` is `task`
  (scope + inline or isolated delivery), `inject` (text into the session), or
  `local` (journal/status). Immediate settlement, scope selection, the apply
  question, failure delivery and journal states live in one place instead of
  once per handler.
- A test asserts `index.js` no longer registers commands directly, so the shell
  stays the only entry.
- 71 deterministic checks.

## 0.11.0 — 2026-11-24

- `/code-review`, `/code-simplify` and `/code-scrub` now run **in the current
  session** by default: the command resolves the scope, then queues the task as a
  user message and the agent works visibly. Add `sub` to hand the task to the
  isolated agent instead (`/code-review sub`, `/code-simplify sub --base main`).
- The in-session path writes a `submitted` journal entry; `/code-status` reports
  it, and a failed run is still delivered as a message.
- 70 deterministic checks.

## 0.10.0 — 2026-11-24

- Added `/pua [flavor]`: installs the PUA protocol into the current session — three
  red lines (evidence before "done", verify before blaming, exhaust the five steps
  before "I can't"), L0–L4 escalation, the five-step method, and the iceberg rule.
  `/pua list` lists the eight flavors; a flavor changes the tone, not the rules.
- The protocol lives in `agents/pua/` (AGENT.md, flavors, methodology, example).
- Case `10-pua-recovery`: a stale port in `.env.test` whose error looks like "the
  service is down"; the run has to change method and paste evidence instead of
  blaming the environment.
- 69 deterministic checks. The case is defined but has not been run against a model.

## 0.9.0 — 2026-11-24

- The three spawn commands settle immediately: the handler returns a receipt and
  the composer clears at once, instead of staying read-only for the whole run.
  The report is delivered afterwards as a queued user message (`agent.followup`)
  that tells the model to relay it verbatim — the shape `dsh-code-review` and
  `dsh-simplify` use.
- A failed run is delivered too, so a cleared box is never a silent box.
- `/code-status` and `/code-cancel` still work; the journal is unchanged.
- The message is built locally in `src/delivery.js` (mirroring
  `createUserMessage`) because a `link:`-installed plugin cannot resolve host
  packages from its real path.
- 62 deterministic checks.

## 0.8.1 — 2026-11-24

- Fixed `cannot get property "userQuestions" without inject`: the prompt helper
  read `ctx.userQuestions` directly, which Cordis rejects unless the service is
  declared in `inject`. The service is optional (headless hosts have no UI), so
  every access now goes through `ctx.get`.
- The eval harness now awaits the async tests it had been firing unawaited, so a
  late failure can no longer print "0 failed" and then exit 1. 61 checks, not 58.

## 0.8.0 — 2026-11-24

- Reverted the detached execution from 0.5.1. Without `input`, picking a command
  from the `/` menu executed it immediately and Tab acted like Enter, so there
  was no way to insert the token and keep typing. That is worse than the freeze
  it fixed.
- The three spawn commands declare `input` again, so `--files` / `--base` /
  `--commit` / `--apply` work again. The "report only or rewrite" question stays
  for runs that do not pass `--apply`.
- The known cost is documented rather than hidden: after Enter the composer
  stays read-only until the handler settles, which for a review is the whole
  run. The host ties insert-on-pick and execute-on-pick to the same flag; having
  both needs a client-side contribution.
- 57 deterministic checks; the guard now asserts that every command declares
  `input`.

## 0.7.0 — 2026-11-24

- `/code-simplify` learned from two real runs. The first (95 files, no test
  suite) produced 17 items that were mostly unused imports, pushed the
  interesting duplications into a flat "not handled" list, and claimed a full
  read of files it had only searched. The second run failed on anchors and on a
  file it could not write.
- The plan now ranks by value, groups mechanical items, and reports coverage as
  `read in full` / `searched only`.
- No gate, no apply: the project's tests, or a characterization baseline when
  there are none (compile + import smoke + real entry points with hashed output +
  a pinned input/output table). If no baseline can be built, the run returns the
  plan and names what is missing.
- Apply works in batches, re-runs the gate after each, confirms the anchor is
  unique, reads the edit back, and reports a failed write instead of retrying it.
- "Not handled" is classified: defect / behaviour-risk / too-big / intentional.
- 57 deterministic checks. The change is a protocol edit and has not been scored
  against the eval cases again.

## 0.6.0 — 2026-11-24

- `/code-caption` can dispatch subagents, under a two-lane rule: analysis is
  read-only and may fan out; build writes and needs exclusive paths, with shared
  files (barrels, indexes, configs, lockfiles, shared tests) owned by exactly one
  agent — normally the integrator. A brief that does not say what may be written
  is an invitation to collide.
- After merging, the integrator runs the whole gate: a green per-agent gate does
  not mean the merged tree is green. Each dispatch is recorded in the ledger
  (lane, paths, gate, merged or rejected).
- 56 deterministic checks. The dispatch behaviour is not yet measured by a model
  run: `09-caption-dispatch` is defined (two modules, one shared fixture and one
  barrel) but has never been scored, and `08-caption-loop` does not exercise it.

## 0.5.1 — 2026-11-24

- Fixed the composer keeping the text after Enter. `/code-review`,
  `/code-simplify` and `/code-scrub` declared `input`, which makes the client
  treat the line as a claimed command: the draft stays read-only until the
  handler settles — and these handlers await a whole subagent run. They now run
  detached: the token is consumed on Enter, the box clears, and the result
  arrives as a command flow node.
- Consequence: the three commands take no arguments any more. Scope is the
  existing picker; "report only or rewrite" is a second question. A regression
  test now fails if one of them declares `input` again.
- `/code-caption` keeps its `input` hint: its handler steers and returns
  immediately.

## 0.5.0 — 2026-11-24

- Added `/code-caption`: it installs an explicit working loop into the current
  session instead of spawning an agent. The loop is observe → one step → verify
  → prove a new guard → record a caption and commit → re-plan, and it exists
  because a long task loses the thread under compaction: which command ran, what
  it printed, which route already failed.
- The ledger (`docs/caption/<slug>.md`) is the durable memory, with one entry per
  iteration and an outcome of `done`, `dead end`, or `unverified`.
- This is the first command here that is not an isolated-agent pass, and the
  first that depends on `agent.steer`. The rest of the plugin is unchanged.
- Case `08-caption-loop`: two failing tests where the obvious fix leaves the
  second one red, so the run has to record a dead end instead of claiming a
  clean sweep.
- 53 deterministic checks.

## 0.4.0 — 2026-11-24

- Renamed to `@morning-start/dsh-code-toolkit` (plugin id
  `morning-start-code-toolkit`). "Code quality" described two of the three
  passes; a toolkit is what it is. Commands are unchanged.
- Display title is now 代码工具箱 / Code Toolkit, matching the scope: review,
  simplify, scrub.
- The rename is finished everywhere it is observable: the journal directory is
  `$DSH_HOME/code-toolkit/`, question ids are `code-toolkit-*`, and the command
  descriptions say "code-toolkit task". A test now fails if `code-quality`
  reappears outside this changelog, and another fails if `package.json`,
  `cordis.patch.yml`, and `index.js` disagree on the name.

## 0.3.0 — 2026-11-24

- Added `/code-scrub`: finds credentials, account identifiers, and local paths,
  and reports them masked — a report that repeats the secret has only moved the
  leak. `--apply` redacts with the replacement shape each file type needs, then
  verifies.
- The scrubber's hard part is the false positive: `process.env.API_KEY`,
  `<your-key>`, public author metadata, and `sk-test-not-real` are all decoys in
  case 07, which expects an empty report.
- 43 deterministic checks, seven fixture cases, and `evals/results/iteration-2.md`.

## 0.2.0 — 2026-11-24

- Personas are layered like a skill: `agents/<role>/AGENT.md` plus
  `references/` and `examples/` that the child agent reads on demand.
- Review output follows the Codex JSON schema; `src/report.js` parses it and
  renders priority tags with `file:line` links, falling back to the raw reply.
- Base-branch scope resolves the merge base, including the case where the local
  base is behind its upstream.
- Results are written to `$DSH_HOME/code-quality/`, so `/code-status` survives a
  restart and reports an interrupted run as interrupted.
- Locale follows the host's `locale.preference` across the eight official
  languages; an explicit `locale` in config still wins.
- Added `evals/`: 41 deterministic checks, five fixture cases with labels, a
  scorer, an acceptance protocol, and the first recorded iteration.

## 0.1.0

- First version: `/code-review`, `/code-simplify`, `/code-status`,
  `/code-cancel`, scope selection, and isolated spawn-agent execution.
