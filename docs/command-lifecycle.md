# 命令生命周期契约

一条命令从被受理到结束，会经过哪些阶段、每个阶段谁负责、留下什么记录、能不能被取消——这些
以前散在 `AGENTS.md` 的「生命周期」一栏、`sdk/integration/session-command.mjs` 的 `state` 字符串和 `/sonata-status`
的 `if` 里。现在只有一份：**本文件是叙述，`sdk/kit/lifecycle.mjs` 是数据，测试是守卫**。

改状态名或迁移时三处同改：`sdk/kit/lifecycle.mjs`、本文件、`evals/run.mjs` 里的生命周期测试。

## 两个轴，别混

| 轴 | 问的是什么 | 取值 | 谁决定 |
| --- | --- | --- | --- |
| **family**（族） | 这次运行为什么形态：谁在干活、插件能不能停、插件知不知道结束 | `protocol` / `inline` / `isolated` / `sync` | 命令声明的 `kind` + 运行时是否 `sub`（`familyOf(spec, {sub})`） |
| **state**（记录状态） | 插件最后一次知道的"走到哪了"，写在 `$DSH_HOME/sonata/<hash>.json` | `installed` / `submitted` / `running` / `finished` / `failed` / `done` | 写入方见 §3 |

一句话：family 是**怎么跑**，state 是**跑到了哪**。同一个 family 只有一个 state（`isolated` 例外），
所以 state 不是"阶段机"，是"当前快照"。

## 0. 交互形态（shape）：人在用的时候看到什么

`AGENTS.md` 那张命令表里的「生命周期」一栏说的是**交互形态**，不是上表的 family。它只回答一个问题：
**这条命令要占用人几轮？** 四种取值：

| shape | 人看到什么 | 什么时候算完 | 命令 |
| --- | --- | --- | --- |
| `once` | 一条命令把任务交出去（给会话或给子代理），一轮或几轮后拿到结果 | 那一次运行结束 | review、simplify、scrub、audit、merge、ask、pua |
| `dialogue` | 命令装好协议，之后多轮问答把人拉进需求/规格/规划，人批了才继续 | 人批准，或人明确停下 | spec（多轮澄清）、product（随人回答推进）、plan（随人回答推进） |
| `loop` | 命令装好协议 + 台账 + goal，多轮多步**自动续跑**，写 `## Close` 才收口 | 台账出现 `## Close`，命令关闭 goal | caption |
| `query` | 立即回答一行状态，不产生任何运行 | 立即 | status、cancel |

shape 是**文档事实**（记在命令表与本节），不写进代码；family 才由 `familyOf` 计算、被代码消费。
一条 `loop` 命令（caption）的 family 仍是 `protocol`——loop 体现在台账与 goal 上，不在 journal state 里。
这样分层，是为了让"人怎么用"和"插件怎么记"各自改、互不牵连。

## 1. 四个族

| family | 何时选中 | 阶段序列 | 谁在干活 | 插件能停吗 | 插件怎么知道结束 |
| --- | --- | --- | --- | --- | --- |
| `protocol` | `kind: 'inject'` | 受理 → `installed` | **会话里的模型**：协议作为 steered 消息进了会话 | 不能。`/sonata-cancel` 只会告诉你：打断当前回合 | 不知道。记录停在 `installed`，直到下一次运行覆盖它或会话结束 |
| `inline` | `kind: 'task'`，没有 `sub`，且不是 `alwaysIsolated` | 受理 → `submitted` | **会话里的模型**：任务作为 followup 消息进了会话 | 不能 | 不知道。记录停在 `submitted` |
| `isolated` | `kind: 'task'` 加 `sub`，或命令声明了 `alwaysIsolated`（`/sonata-ask`） | 受理 → `running` → `finished` \| `failed` | **插件派出的子 agent**（`ctx.subagents` spawn） | **能**：单飞槽里有 abort 句柄，`/sonata-cancel` abort 它 | 子返回报告（`finished`）、子/运行抛错（`failed`）、被人 abort（停在 `running`，见 §4 第 6 条） |
| `sync` | `kind: 'local'`（status / cancel） | 受理 → 回答 | **插件自己**：handler 内同步完成 | 不需要 | 立即 |

`familyOf(spec, {sub})` 是唯一的判定入口：`local → sync`，`inject → protocol`，
`task + (sub 或 alwaysIsolated) → isolated`，否则 `inline`。

## 2. 状态表

| state | 含义 | 谁写 | 之后可能变成 |
| --- | --- | --- | --- |
| `installed` | 协议已投进会话，活是模型自己的回合 | `inject` 成功 | —（下一次运行覆盖） |
| `submitted` | 任务已交给当前会话的模型 | `command.js` 的 `prepare` | — |
| `running` | 子 agent 正在跑，槽里有 abort 句柄 | `execute` 开始时 | `finished` / `failed`；被 abort 则**停在 `running`** |
| `finished` | 子返回了报告并已交付 | `execute` 结束时 | 终态 |
| `failed` | 子或运行失败，没有报告（`result` 里是原因） | `startIsolated` 的失败路径 | 终态 |
| `done` | 插件侧的同步操作得到了裁决（今天只有 `/sonata-caption gate`） | `runGate` 的收尾 | 终态 |

`LIFECYCLES` 里每个族声明了 `initial`（第一条记录的状态）、`states`（该族允许出现的状态）、
`next`（唯一允许的后继）、`terminal`、`cancellable`。初始记录：`protocol → installed`、
`inline → submitted`、`isolated → running`；`sync` 不写记录。

## 3. 不变量（改代码前先读这六条）

1. **一条记录只属于一个族。** `state` 必须在该族的 `states` 里；`protocol` 不可能写出 `running`。
2. **只有 `isolated` 有后继。** `running → finished | failed` 是唯一合法的迁移（`canTransition`）。其余状态写成即终态。
3. **一个会话一份记录，后写覆盖前写。** journal 记的是「最近一次运行」，不是历史；历史在会话日志里。
4. **"还在跑"只认槽，不认记录。** 活着 = `host.running` 里有这个会话的条目；记录写着 `running` 而槽里没有 = 进程重启过或运行死了，`/sonata-status` 说 `interrupted`，`/sonata-cancel` 说 `stale`。
5. **回执 ≠ 结果。** 命令 handler 返回 `{kind:'success', text}` 只表示**受理**（秒回）。只有 `finished` 的记录带结果；`submitted` / `installed` 的活由模型那一轮负责，成败插件看不见。
6. **abort 不写 `failed`。** 人按 `/sonata-cancel` 中断隔离运行，记录停在 `running`（`/sonata-status` 说 interrupted）；`failed` 表示运行**自己**失败。两者含义不同。

## 4. 谁写、谁读

| 读/写方 | 做什么 | 用到的契约 |
| --- | --- | --- |
| `sdk/integration/session-command.mjs` 的 `inject` | 交付后写 `installed` | `STATE.INSTALLED` |
| `sdk/integration/session-command.mjs` 的 `prepare` | 内联任务排队后写 `submitted` | `STATE.SUBMITTED` |
| `sdk/integration/session-command.mjs` 的 `execute` | 开跑写 `running`，返回写 `finished` | `STATE.RUNNING` / `STATE.FINISHED` |
| `sdk/integration/session-command.mjs` 的 `startIsolated` 失败路径 | 有运行且非 abort 时写 `failed` | `failureRecord()` |
| `index.js` 的 `runGate` 收尾 | 写 `done` | `STATE.DONE` |
| `/sonata-status` | `statusOf(record)` → `none` / `installed` / `submitted` / `interrupted` / `failed` / `finished` / `done` / `unknown`，再叠台账等产物 | `statusOf` |
| `/sonata-cancel` | `cancelAction({hasSlot, record})` → `abort` / `injected` / `stale` / `none` | `cancelAction` |
| `approvedPlan` | 只认 `finished` 且 `mode === 'dry-run'` 的记录 | `STATE.FINISHED` |

**状态字面量只允许出现在 `sdk/kit/lifecycle.mjs`**；其余文件 `import { STATE }`。

## 5. 命令对照表

| 命令 | shape | `kind` | 实际族 | 状态序列 |
| --- | --- | --- | --- | --- |
| `/sonata-review` `/sonata-simplify` `/sonata-scrub` `/sonata-audit` `/sonata-merge` | `once` | `task` | 默认 `inline`；加 `sub` → `isolated` | `submitted`，或 `running → finished \| failed` |
| `/sonata-ask` | `once` | `task` + `alwaysIsolated` | `isolated` | `running → finished \| failed` |
| `/sonata-pua` | `once` | `inject` | `protocol` | `installed` |
| `/sonata-spec` | `dialogue` | `inject` | `protocol` | `installed` |
| `/sonata-product` | `dialogue` | `inject` | `protocol` | `installed` |
| `/sonata-plan` | `dialogue` | `inject` | `protocol` | `installed`；宿主有可选 `ctx.planMode` 时同时选中 plan 模式（`plan/mode` 另由宿主记录，不是 journal state；回合结束仍未获批准时由 `agent/turn-stopping` 守卫自动退出） |
| `/sonata-caption` | `loop` | `inject` | `protocol` | `installed`（进度看台账 `runPhase`）；另把会话的 Team 开关打开（`ctx.agentTeams`），不改变 family/state |
| `/sonata-correct` | `once` | `inject` | `protocol` | `installed` |
| `/sonata-status` `/sonata-cancel` | `query` | `local` | `sync` | 无记录，立即回答 |
| `/sonata-caption gate …`（caption 的子操作） | — | 无 `kind` | 插件侧同步操作 | `done` |

**caption 有两条时间线，别混**：journal 里它是 `protocol / installed`（协议已装）；它做到哪了由**台账的产物阶段**表达——`runPhase(ledger)` ∈ `plan / executing / verifying / done`（`src/caption.js`）。前者是"插件最后一次写了什么状态"，后者是"产物能证明什么"。没有任何代码把 `runPhase` 写成 journal state。

## 6. 新增命令 / 新增状态

- **不要新增 `kind`**。新命令只能是 `task` / `inject` / `local` 之一，族由 `familyOf` 算出来。
- 需要新状态 → 先改 `sdk/kit/lifecycle.mjs`（`STATE`、`LIFECYCLES` 的 `states` / `next` / `terminal`），同 commit 改本文件，再加测试。
- 写记录一律走 `this.record(...)`（`command.js`），别直接 `journal.write`；`done` 那种插件侧操作除外。
- 状态判断不要自己写 `record.state === '...'`：`statusOf` / `cancelAction` 就是给调用方用的。

## 7. 这张契约被什么守着

- `evals/run.mjs` 的生命周期测试：`familyOf` 的四种判定、`canTransition` 的合法/非法迁移、`statusOf` 的每个分支、`cancelAction` 的四种动作、源码里 `state:` 字面量只能来自 `STATE`。
- 删除或改名 `STATE` 里任何一项而不改上述测试 → `npm test` 红。
- 行为层的证据（失败 / 取消两条路径在 0.3.0-rc.4 真宿主里跑出来的状态与回执）见 §8。

## 8. 真宿主验证（2026-12-24，DSH 0.3.0-rc.4）

环境：沙盒 profile `sb-upgrade03`（Host 级挂载 sonata 包、`link:` 指向本仓库），DSH_HOME 在系统临时目录。
会话由 Host 级探针经 `ctx.sessionController.create({ cwd })` 创建（与 Web UI 的 `session/create` 同一个控制器），
在 `agent/created` 拿到 agent 后调 `ctx.commands.execute(agent, line, [], signal)`。
模型网关被一层 `--patch` 覆盖成指向死端口（`127.0.0.1:9`）——只改沙盒配置，不动产品代码——让隔离子代理必然传输失败。

**失败路径**（`/sonata-ask what changed?` → `isolated`）：

| 时刻 (UTC) | 事件 |
| --- | --- |
| 03:12:06.408 | `execute` 回执 `kind: success`：「已交给独立子 agent，范围：what changed?；完成后结果会作为一条消息发回。」 |
| 03:12:06.407 | journal：`state: running`，`command: ask`，`mode: dry-run` |
| 03:12:22.571 | journal：`state: failed`，`result: 子 agent 没有返回报告。 (error — Subagent failure (code: TRANSPORT))` |
| 03:12:22.831 | `/sonata-status`：「上一次任务失败了：what changed? · dry-run」+ 上面那段原因 |
| 03:12:22.904 | `/sonata-cancel`：「没有正在运行的代码工具箱任务。」 |

**取消路径**（同一条命令，`/sonata-cancel` 打在运行中）：

| 时刻 (UTC) | 事件 |
| --- | --- |
| 03:13:52.749 | journal：`state: running` |
| 03:13:53.059 | `/sonata-cancel` →「已请求取消。」 |
| 03:13:54.119 | `/sonata-status` →「正在运行：旁路问一句，不动主任务」（槽还在，如实回答） |
| 03:14:08.816 | `/sonata-status` →「上次任务有启动记录但没有完成报告，可以重新运行。」（槽已释放） |
| 03:14:08.817 | journal 仍是 `running`，`result` 为空——abort 不写 `failed` |
| 03:14:08.853 | `/sonata-cancel` →「有一条启动记录但没有活着的运行（进程重启过或那次运行已经结束），没有可取消的东西…」 |

两条结论：

- 失败与取消在真宿主里走的是契约写的那两条不同的路：失败写 `failed` + 原因，取消留在 `running` 由 `statusOf` 读成 `interrupted`。
- **取消不是瞬时的。** 这轮里子代理正卡在传输重试，`/sonata-cancel` 立刻回了「已请求取消」，但槽到约 16 秒后才释放（与那次传输失败的时刻吻合）。期间 `/sonata-status` 仍说「正在运行」——这是槽还在时的正确回答，不是状态错。要瞬时杀掉一个卡在网络重试上的子代理，得宿主支持（我们只拿着 `AbortSignal`，传播到那次请求是运行时的责任）。

探针脚本（`tmp/probe-plugin/index.js`、`tmp/lifecycle-fail.patch.yml`、两份 JSONL 日志）留在 `tmp/`，不提交。
