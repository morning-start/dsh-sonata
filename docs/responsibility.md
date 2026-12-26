# 职责边界：哪些是宿主的，哪些是我们的

这个插件不是"在 DSH 里再实现一遍 agent"，而是在 DSH 已有的服务上装一层更完整的用法。所以先有一条判据，再谈实现：

> **宿主已经实现的，我们只负责「何时触发、读什么状态、在哪里划线」；我们自己实现的，只允许是宿主没有的那个维度。**

每条能力的契约、出处与坑只写在 [dsh-capabilities.md](dsh-capabilities.md)，本文件只谈**谁做什么**。

违反这条判据有两种典型代价：一是文档里复述一遍宿主流程，用户读到的是一份会过期的转述（宿主改了阶段或校验，我们的文档不会跟着改）；二是代码里重写一遍宿主的机制，于是同一个东西有两份真值。

## 一张表

| 能力 | 官方实现 | 插件负责什么 | 插件不做什么 |
| --- | --- | --- | --- |
| 目标 / 续轮 | 服务 `ctx.goals`（`get` / `create` / `edit` / `resume` / `complete`）+ 工具 `dsh-tool-goal` + 续轮驱动 | 装协议时开目标（objective = 用户那句、`goalRounds` 默认 8）；同会话第二次**改写**现有目标；台账写出 `## Close` 时**自己关掉**；把新 revision 喂给下一次调用 | 不复述阶段机、轮次预算、revision 校验、`blocked` 的三轮门槛——那些是服务的规则，文档里只留一行"读它的文档" |
| 任务清单 | `todo_write` 工具 | 台账 `## Plan` 一变，就在下一个 `agent/pre-step` 把整份列表连同 delta 推进会话；记住模型上次的入参以指出走样 | 不代替模型发工具调用（那会在会话日志里留一条模型没发过的 `tool-call`），不维护第二份列表 |
| 子代理 | `ctx.subagents.startActivation` + `subagent` 工具 | 用 `agent/created` 给子 agent 附加 persona，用 `ctx.tools.restrict` 收窄工具面，跑完取回文本。persona 只有这一条通道：`startActivation` 的返回值上没有 `agent` 字段 | 不排队、不重试、不做上下文继承——`inheritsParentContext` 为 true 的 provider 直接拒绝。工具的 `persona`/`toolFilter` 参数已删，别指望 |
| 技能 | `ctx.skills`（分层 registry）+ `skill` 工具 | 角色技能放 `agents/<role>/skills/`，命令运行时注册进该次运行的 agent scope，换角色即卸载 | 不把角色技能放进被扫描的技能根，也不改宿主的目录内容 |
| 提示词 | `ctx.systemPrompt.section` / `context` | 用 section 承载不能随压缩丢失的决策规则（caption 的收口规则、pua 的纪律） | 不自己拼 system prompt，不假设消息顺序 |
| 命令 | `ctx.commands.register` | 14 条命令的声明、输入提示、回执文案 | 不注册工具：模型不该在写代码时"顺手"触发审查 |
| 工具白名单 | `ctx.tools.get` / `restrict` | `SURFACE` 一张表声明工具、可写路径、派工、技能；**隔离子 agent** 用 `allow` 掩码 | 只对派出去的孩子成立，而且只掩**继承层**：孩子在自身 scope 注册的工具（CUA、按需加载的 MCP）仍可见。in-session 角色没有掩码，`writes`/`spawns` 只是文案——所以"只读"在会话内是纪律，不是边界 |
| 会话日志 / 压缩 | 宿主 session log + `compaction` | 只写三个东西：跨会话的 journal 记录、仓库里的台账、`docs/` 下的交付文档 | 不接管会话事件，不做自己的上下文裁剪 |
| 审批 / 权限 | `ctx.approval` + 会话的 permission 设置 | 无（只读角色的工具面里根本没有写器和 shell） | 不自己实现确认流程。但要说清一条：`ctx.subprocess.spawn` 是**裸进程接缝，不过审批**（审批只在工具管线里，`bash` 也只有沙盒升级那一步走它），所以 `/sonata-caption gate` 执行的是台账里那行由模型写下的命令——跑它的前提是人敲了这条命令 |
| 工作树 / 沙盒 | `ctx.worktrees`、sandbox 策略 | 无 | 不实现树的管理。评测用的临时树 helper 放在 `evals/`，因为它在宿主之外跑，且不进 npm 包 |
| 调度 | `schedule_create` | 只在文档里说明它的保证弱于一个循环需要的（送达 ≠ 干活），并且由人拥有 | 不封装成命令，也不假装它能驱动 caption |
| i18n | `ctx.get('settings')` 决定 locale | 命令标题、回执、系统提示的文案字典 | `locale/*.json` 只放插件元数据，不放运行时消息 |
| 报告解析 | — | `sdk/kit/report.mjs`：把模型输出解析成结构化发现并渲染 | 这里没有官方对应物，属于我们的判断 |

## 什么时候可以自己实现

只有一种情况：官方能力存在，但缺一个**这个插件必须有的维度**。三个现成的例子：

1. **persona 注入**。`subagent` 工具没有"系统提示"参数，而人格必须进 system prompt 才生效，所以 `sdk/integration/runtime.mjs` 自己注册 section。这是补维度，不是重写。
2. **工具掩码**。工具参数里没有白名单，但"只读"必须由代码保证而不是靠自律，所以走 `ctx.tools.restrict`（官方 API，我们的声明）。
3. **按轮重算清单**。`todo_write` 只是"整表替换"，没有"从某个真值派生"的概念，而台账就是那个真值，所以插件负责算、模型负责调用。

反例（不算补维度，是重复）：自己在会话里维护一份运行状态机、自己做上下文裁剪、自己实现审批。这些宿主都有，重写只会多一份真值。

## 目标（goal）的三层权限——别把它们混成一句

| 层 | 谁能改 | 依据 |
| --- | --- | --- |
| 服务 `ctx.goals` | 任何拿到这个 service 的调用者，**人类和 agent 一样** | `dsh-goal` README：*users and agents can create, edit, pause, resume, complete, block, or clear it* |
| 工具 `create_goal` / `update_goal` | `create` / `edit` / `pause` / `resume` 要求**直接人类回合**；`complete` / `blocked` 另外接受**当前 goal round** | `dsh-tool-goal` README 的 Authority rules 与 `src/authority.ts` 的 `requireDirectHuman` / `completionAuthority` |
| `/goal` 命令 | 人类，在 UI 命令面执行，不进模型请求 | `dsh-command-goal` |
| 本插件 | 用**服务**：开、改写、按台账 `## Close` 关闭 | 它替人办事，和 `/goal` 站在同一侧 |

我们投递的消息带 `source.kind = 'morning-start-sonata'`（`sdk/kit/delivery.mjs`），所以工具眼里的那个回合**不算人类回合**。这不是宿主禁止插件，是我们不愿意把插件写的文字冒称成用户说的话——报告转述的措辞、goal 的权限都依赖这个区分。代价是：在那种回合里 `create_goal` / `update_goal` 会被拒，于是创建和关闭都由命令通过服务完成；模型读 `get_goal`，并且**在 goal round 里可以自己收口**（那是工具明确允许的第二种权限）。

## 文档怎么写

三条：

1. **不复述流程**。写"这个服务有阶段和校验，读它的文档"，比抄一遍阶段名更耐用。
2. **只写我们的决定和不显而易见的原因**。比如"为什么由命令开 goal 而不是模型"值得写（服务对任何调用者开放，工具把变更收紧到人类回合或当前 goal round，而我们的消息带自己的 source——这是反直觉的）；"goal 有 active/paused/blocked/complete"不值得写。
3. **能指过去就指过去**。`shared/` 与 `agents/*/references/` 之间的引用是超链接，不是复制；跨仓库指向宿主时，指到概念（`ctx.goals`、`todo_write`），不指到具体版本的实现细节。

## 这次精简落点

| 位置 | 改了什么 |
| --- | --- |
| `agents/caption/references/loop.md` | goal / task list 两节从"复述流程"改成"只留我们必须守的规则 + 指向宿主"（9893 → 9093 字符） |
| `agents/caption/AGENT.md` | 第 2 步删掉「自己 `create_goal`」的旧路径——工具层会拒绝，写了也执行不了 |
| `README.md` | "三层"表加了"谁的"一列；长段落压成两句 |
| `src/worktree.js` → `evals/worktree.js` | 只被评测使用，却在 `src/` 里被打进 npm 包；`src/` 现在只剩运行时 |
| 本文件 | 新增：判据、边界表、允许自己实现的三种情况 |
