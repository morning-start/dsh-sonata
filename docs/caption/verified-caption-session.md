# 会话级验证：`/sonata-caption` 连按两次

- 目的：一条具体事实——**同一个会话里第二次 `/sonata-caption` 不会再死在
  `prompt section "CODE_TOOLKIT_PROTOCOL" is already registered in this scope`**。这条错误在真实会话里出现过 4 次（2026-12-05，用户重试四次后放弃）。
- 环境：独立沙盒（DSH_HOME 在系统临时目录、自己的 profile 与工作区副本），插件以 `link:` 指向本仓库、Host 级 `- insert:` 挂载。模型走本机网关，key 只进进程环境（`apiKeyEnv`），不落配置文件。

## 结论（2026-12-16，DSH 0.3.0-rc.3）

同一会话、同一个 agent，连续执行两次 `/sonata-caption`：

**2026-12-19 在 0.3.0-rc.4 上复验，结论不变**：`agent/created` 照常触发、命令面 13 条全在、连按两次都是 `success`（第 2 次回执仍是「caption 循环已在本次会话里，只补了任务」）。rc.3→rc.4 的升级指南目录为空（最新一节是 `v0.3.0-rc.2`），也没有 `skipping`/`incompatible` 行，所以这一版不需要改代码。

| 轮次 | 结果 |
| --- | --- |
| 第 1 次 | `success` —「已装入 caption 循环：台账写到 …/docs/caption … 两条决策规则已装进系统提示 … 已替你在本会话开目标（最多 8 轮）」 |
| 第 2 次 | `success` —「caption 循环已在本次会话里，只补了任务 … 两条决策规则已装进系统提示 … 已把本会话的目标换成这次的（一个会话只保留一个目标）」 |

第二次拿到的是**正常回执**，不是 `prompt section ... already registered`。这正是修复要保住的形状。

## 怎么拿到的

Host 级探针行 + 一个会话：

1. 探针在会话的 Agent 出现后调 `ctx.commands.list(agent)`，确认命令面里有全部 13 条 `sonata-*`；
2. 同一个 agent 上连调两次 `ctx.commands.execute(agent, '/sonata-caption …', [], signal)` —— 这是 Web UI 派发斜杠命令走的那一个入口（**四个参数**：`agent`、命令行、提交的附件数组、`signal`；按两参数调会直接 TypeError）；
3. 两次都拿到 `{ commandId, result }`，`result.kind === 'success'`（成败在 `.result` 上，`execute` 本身返回的是包了一层的结果），`commandId` 依次递增（`cmd-…-1`、`cmd-…-2`）。

同一轮还顺带证明了另一件事：`agent/created` 在 0.3 上**仍然触发**（探针是挂在那个事件上拿到 agent 的）。这是插件给隔离子 agent 附加 persona 的唯一通道，所以这条证据不只是给 caption 用的。

会话是用宿主的 `session/create` 网关接口造的（`cwd` 指向沙盒工作区），不需要模型凭据。

## 0.3 与 0.2 的语义差别（决定这条修复还要不要留）

- **0.2.x**：同一 scope 里重复注册同名 section 会 **throw**，所以第二次 caption 整条命令失败、任务已经投出去却拿不到回执。
- **0.3.0-rc.3**：`@deepseek-ai/dsh-system-prompt` 的 `section()` 改成了「同名取最新注册」，不再抛错。

所以这处修复在两个版本上各有意义：0.2 上防崩溃，0.3 上防重复堆叠（插件仍然先 dispose 再注册，保证提示里只有一份规则）。

## 当时以为拿到的结论：预设内挂载"不生效"——**这条已被文档与源码推翻**

当时的观察：把 sonata 行追加到 `preset-standard` 末尾时，会话命令面只剩 `compact / feedback / goal / permission / plan`；Host 级挂载时 13 条全在。

**这条不能当契约结论。** 官方文档与源码两边一致：

- 「插件注册继承 preset scope，**Agent scope 的父链接决定可见性**」（`dsh-agent-preset-registry/README.zh.md:56`）；
- `ctx.commands.register`：「Plain-context definitions are global; definitions registered through a command-injected child of an agent context shadow globals for that agent.」（`docs/subsystems/commands.zh.md` 的 Cordis API 段）；
- `list(agent)` 沿 agent 的 scope 链合并、近者覆盖（`dsh-commands/src/index.ts:470-472`），而每个 agent 的 scope 绑到自己的 preset generation（`dsh-agent-preset-registry/src/index.ts:309`）。

所以预设内挂载**对该预设的 agent 可见**。那次只剩 5 条，成因在别处，按概率排：那一行没被加载（`skipping` / `engines.dsh` 不满足）、包名或入口写错、YAML 嵌套位置错、观察发生在另一个 profile，**或 realm 不匹配**——「预设的服务提供方与消费方必须共享同一个 `cordis:group` 隔离 realm；组外的普通 Context 查找（**包括 `agent.ctx`**）仍选择 Host realm」（同 README `:58`）。最后这条最容易伪装成"命令没注册"。

保留的部分：本插件是命令行工具箱，**该覆盖全部会话**，所以挂 Host 级；`dsh_plugin_check` 的 `patch-scope` 警告不应采纳——理由是覆盖面，不是"预设内看不见"。

## 历史：为什么早先没验到

早期三轮尝试都失败，记录在此以免重复踩：

1. `dsh --profile web --session-id <刚建的 id>` 直接挂住（60s+ 无输出、无退出）；
2. cwd 不一致时报 `was recorded in "…", not "…"`，说明采用会话是通的，挂住发生在之后的装配；
3. 把「保持宿主存活」交给模型回合时，回合真的开始跑，40–60s 内还没轮到驱动行。

单进程内复用同一插件实例时 disposer 还在，restart 场景根本不成立——所以早先那次「`ctx.commands.execute()` 成功」并不能证明修复有效。真正有效的证据是上面 0.3 的连按两次。

## 单测侧的守卫

`inject: a lost section disposer does not fail the command` 与
`inject: a section failure is reported, not swallowed with the receipt` 两条在去掉修复后变红（变异实验见台账条目 1）。
