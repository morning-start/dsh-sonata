# 十二个角色的现状、它们之间的连接，以及这次改了什么

这份文档回答三件事：**现在有哪些 agent、各自能做什么**；**它们之间当时是怎么连的（几乎没连）**；**这次把连接和"只属于自己的能力"怎么补上的**。读它是为了改 persona 或加角色之前先知道自己在动哪根线。

数据来源：`agents/*/AGENT.md`、`agents/*/references/*.md`、`index.js` 的 `SURFACE`、以及一次全库 `sonata-*` 交叉引用扫描。长度/余量/孤儿引用由 `.agents/skills/agent-creator/scripts/role-report.mjs` 报告。

## 一、十二个角色

`kind` 指命令把任务投到哪：`inject` = 当前会话，`task` = 隔离子 agent，`local` = 插件自己算完就返回。

| 角色 | 解决什么（一句话） | kind | 输出契约与落盘 | 工具面 | 可写 | 派工 |
| --- | --- | --- | --- | --- | --- | --- |
| `review` | 这次改动有没有问题；有就修掉 | `task`（默认在会话内，`sub` 隔离） | 恰好一个 JSON：`findings[]` / `overall_correctness` / `limitations[]` / `fixed[]`；会话内改成同内容 Markdown | read grep glob bash write | 整个工作区 | 否 |
| `simplify` | 功能不变的前提下说得更清楚 | `task` | Plan（scope、read-in-full 与 searched 两计数、逐条 type/now/change/why-unchanged/risk）→ Apply → Not handled | read grep glob bash write | 整个工作区 | 否 |
| `scrub` | 找出不该进仓库的密钥与个人信息 | `task` | 与 review 同一 envelope，标题带 `[P0]`；报告默认脱敏，从不复述原值 | read grep glob write | 整个工作区 | 否 |
| `audit` | 能力是真通了，还是只是看起来有 | `task`，只读 | 一个 JSON：`capabilities[]`（五态 `fake/half/broken/wired/missing` + `evidence{file,line_range}` + `batch`）/ `limitations[]` | read grep glob | **无** | 否 |
| `merge` | 这次合并哪几处必须人定 | `task`，只读 | 六段固定顺序：Baseline / Intent / Shared files（含 verdict）/ Disjoint / Not a git problem / Sequence | read grep glob bash | **无** | 否 |
| `ask` | 主线忙着时旁路问一句 | `task`，永远隔离 | 纯 Markdown，无信封；证据以 `path:line` 贴在支撑处；末尾一行说没查到什么 | read grep glob | **无** | 否 |
| `spec` | 把已决定的需求写成可验收的改动 | `inject` | `.sonata/spec/changes/<id>/` 四份文件（proposal / delta / design / tasks）；回复四行 | read grep glob write | `.sonata/spec/**` | 否 |
| `caption` | 复杂任务：跨轮、要验证、要台账 | `inject` | 六段过程 + `.sonata/caption/<slug>.md`（Head / Plan / Entries）；`todo_write` 每轮由 Plan 重算后推给会话 | read grep glob bash write subagent wait_agent todo_write | 整个工作区 | **是**（每波 ≤ 3） |
| `product` | 场景驱动：把"缺什么"压成需求、场景与优先级 | `inject` | 会话里六段 + `.sonata/product/` 固定编号文档；末行 **the requirements are ready, approve them or change them.** | read grep glob write | `.sonata/product/**` | 否 |
| `plan` | 把已决定的需求规划成可执行的实现路径 | `inject` | 会话里方案 + `.sonata/plan/<slug>.md`（Approach / 落点 / 批次 / 进度 / Tasks）；有 DSH plan 模式时用 `exit_plan_mode` 评审，否则末行 **the plan is ready, approve it or change it.**；批准后只交接 `/sonata-caption` | read grep glob write exit_plan_mode | `.sonata/plan/**` | 否 |
| `correct` | 把一类重复错误变成不可能再犯 | `inject` | 四段：Classes found / Fixed / Left open / Rule table；追加写入 `.sonata/correct/rules.md` | read grep glob bash write | 工作区 + `.sonata/correct/**` | 否 |
| `pua` | 给当前会话装纪律 | `inject` | 无产物；唯一效果是下一步的行动质量 | 无 | 无 | 否 |

`status` / `cancel` 是 `local`，没有 persona。

三个判据决定了它们**不是**同一件事的十二个马甲：能不能写盘、要不要跨轮、输出是给人看的还是给机器解的。`caption` 是唯一既跨轮又能派工、唯一有台账和连续门禁的角色。

## 二、它们之间当时是怎么连的

把全库 `sonata-*` 的提及画成有向图，只有一条链和一个死引用：

```text
product ──→ spec ──→ plan ──→ caption ──→ review / simplify / scrub（作为可派发的 slice）
   │
   └──→ audit（作为"现状"输入）

audit ──→ review（"能跑但不好"交给 review）
correct ──→ review, audit（"只发生一次就是 review 的发现"）
spec ──→ product（高度不同，明确不让位）
```

剩下的角色**出度为 0**：`merge`、`ask`、`scrub`、`simplify`、`pua` 在整个 persona 里没提过任何别的命令；`review` 的 `AGENT.md` 也一样（只在 references 里提）。而 `merge`、`ask`、`correct`、`pua` **入度为 0**：没有任何角色说过"这种情况交给它"。

还有一个更贵的问题：`agents/review/references/evidence.md` 让读者去 `/sonata-interrogate`——**这个命令不存在**，也从未存在。一条路由指向不存在的命令，读者学到的是"这些箭头不用当真"。

所以问题不是"角色写得不好"，而是：**每个角色都被写成了终点**。它们各自完整，但没有任何一处告诉读者"这里该换人了"，除了那三个人为约定的分界句。

## 三、这次改了什么

### 1. 交接有了契约（`shared/handoff.md`）

一份跨角色材料：交接什么时候成立、一行的确切格式、以及"信号 → 下一条命令"的路由表。每个 persona 末尾新增 `## Handoff` 段，写**只适用于它自己**的那两三行，并指向契约。

四条规定是这份契约的全部价值，也是它防的四种假交接：

- **一次只写一行**。两个下家就是让用户替你排序，那是个可以直接问的问题。
- **`why` 写下一个问题，不写你的结论**。"这个能力是 half" 是结论；"这三个缺口先补哪个"才是下一个问题。
- **`evidence` 必须可粘贴**：`path:line`、台账 slug、带退出码的门禁命令。指回自己的散文不算——下一个 agent 读不到这段对话。
- **没东西可交就不写**。干净的一次审查、没有共享文件的合并，本来就没有下家；为了显得周到而编一条，会让这条线被彻底忽略。

`pua` 是唯一写了"没有交接"的角色，并把原因写在段里——它改的是做事的方式，不是做的事。

### 2. 角色自己的技能：用时挂上，不用就没有

这是这次唯一的机制改动。

**位置**：`agents/<role>/skills/<name>/SKILL.md`。刻意**不在**宿主会扫的技能根（`.dsh/skills`、`.agents/skills`、用户根、bundled）下面——所以闲置时它不在任何会话的技能目录里。

**挂载**：命令跑起来时，插件把该角色 `SURFACE.skills` 声明的技能注册进**这次运行所属 agent 自己的 scope**（`agent.ctx.get('skills').register`，不能用 `agent.ctx.skills`——未声明的直接属性访问会被宿主的注入校验拒绝）。宿主每次 `agent/pre-step` 用 `scope` 读目录，所以下一个模型步就能看到；注册随 agent 的 scope 一起销毁。

**卸载**：同一个会话跑第二条命令时，前一个角色的技能被 dispose 掉再挂新的（`sdk/integration/session-command.mjs` 的 `MOUNTS`，一个 agent 一份）。子 agent 的技能随子 agent 结束而消失。

**退化**：宿主没有可选的 `skills` 服务（老版本或精简装配）时，不静默失败——回执里附一行技能目录路径，人格里也写了"目录里没有就直接读 `skills/<name>/SKILL.md`"。

结果就是这句话成立：**用这条命令时，它的技能在目录里；不用时，它谁也看不见。** 这也是 `SURFACE.skills` 第一次成为硬约束而不是建议——在此之前 `skills` 只是写给人看的一列。

现在带技能的角色有七个，选它们的理由是"这套步骤确实缺，而且只有它们会用"：

| 角色 | 技能 | 补的是哪一步 |
| --- | --- | --- |
| `audit` | `runtime-probe`、`audit-method` | 把"接线看着对"变成"我看到它闭合了"：三级取证、隔离 profile；以及链路追踪、三遍审计、证据分级 |
| `correct` | `regression-proof` | 守卫必须先红一次：破坏 → 留输出与退出码 → 还原 → 再绿，两次都进规则行 |
| `caption` | `parallel-dispatch`、`caption-ledger`、`caption-evidence`、`worktree-dev` | 主流程只留五阶段；并行派工、台账细节、证据/门禁、worktree 隔离执行分别按需加载 |
| `simplify` | `simplify-operations` | 六个简化操作、反模式与编辑/验证纪律 |
| `scrub` | `scrub-patterns` | 脱敏格式、敏感类别、误报清单、扫描与 redaction 流程 |
| `product` | `product-scenarios` | 四张底图、权限矩阵、场景枚举与卡片、按证据排序 |
| `plan` | `plan-method` | 计划文件骨架、批次与门禁、模型/端口、进度与回滚 |

其余角色 `skills: []`。**空不是缺陷**：`merge` 的 git 命令已经在 `references/method.md`，`review` 的判定表已经在 `references/rubric.md`——再包一层技能只是同一份材料换个入口。

### 3. 台账 → 清单：每一轮重算一次，并且和 goal 对上

原来的写法是"`todo_write` 镜像台账，每轮重写"。问题在"谁重写"：靠模型记忆，第 2 轮就会退回第 1 轮的形状，而且退错了看不出来——台账已经 tick 了三项，清单还停在原地。goal 又只按轮次续跑，不看清单，于是两边各讲各的。

现在由插件算：

- 台账 `## Plan` 一变（tick、拆分、丢弃、派工都算变），下一个 `agent/pre-step` 就把**整份清单**连同"这次变了什么"推进会话；计划没变就不推，避免每步重复一条而让人学会忽略它。
- 推送的不只是列表，还有 **goal 那一行**（`active · 第 3/8 轮`）和计划计数（完成 / 可开工 / 已派出 / 阻塞）——轮次来自 goal，条数来自 Plan，同一份文件里的两件事，所以不会再互相矛盾。
- 插件还听 `tools/result`，记住模型上一次 `todo_write` 的入参：和台账不一致就明说"你上次写的与台账不一致，用这份覆盖"，一致就说"一致，但仍整体覆盖一次让这一轮落地"。失败的工具调用不会被记成清单。
- 丢弃项（`[-]`）**不进清单**：它是决定，不是进度；把没人做的条目打成完成，是状态列表最不该撒的谎。

模型仍然做那次 `todo_write` 调用——插件不替它写工具调用（那会在会话里留下一条模型没发过的 tool_call）。插件负责的是"这一轮该有的清单是什么、和上一轮比差在哪"。

### 4. 顺手修掉的两处

- `agents/product` 的 `SURFACE.skills` 曾声明 `ui-design`——那是宿主的用户级技能，本仓库不发布它，所以挂载必然落空。已改为 `[]`，并让"设计类技能"留在 persona 的建议里。
- `agents/review/references/evidence.md` 的 `/sonata-interrogate` 改成 `/sonata-caption` 派三个专家，并说明"攻击者立场"由本角色给，树由循环给。
- `agents/product/AGENT.md` 里"批准后下一条命令是 caption"与新的 Handoff 段重复；现在的路由细节在 `agents/product/references/ranking.md` 与 `agents/plan/references/batches.md`。

## 四、加一个新技能（四步）

1. 建 `agents/<role>/skills/<name>/SKILL.md`，frontmatter 至少 `name` 与 `description`（`description` 是路由依据，写成"什么时候用它"而不是"它是什么"）。
2. 在 `index.js` 的 `SURFACE['sonata-<role>'].skills` 里加这个目录名——**没声明就不会挂载**，folder 不是权威，表才是。
3. 保证它写的是**步骤**，不是判定标准。判定标准属于 `references/`；技能里出现"要仔细"这类话，说明它本该是 reference。
4. `node evals/run.mjs`。测试会验三件事：声明的目录真的存在、它不在任何被扫描的技能根里、`apply()` 里没有任何技能注册。

## 五、验证状态

| 断言 | 证据 |
| --- | --- |
| 每个角色都写了 `## Handoff`，且只指向真实存在的命令 | `evals/run.mjs` 两条测试（含全库悬空命令扫描） |
| 技能位置在扫描根之外、声明与目录一致 | `node evals/run.mjs`（186 项全绿） |
| 挂载是"一次运行一份、可替换、无服务时回退" | 同上，`mountRoleSkills` 的三条断言 |
| `agent.ctx.get('skills').register` 真的落在该 agent 的 scope 里 | 通过 `ctx.get` 读可选服务，避开 `ctx.skills` 的直接属性注入校验；依据是 `@deepseek-ai/dsh-skill` 源码（`register` 用 `scopeOf(this.ctx)` 选层；每个 agent 有自己的 minted scope）与 `dsh-tool-skill` 的 `lookupFor`（`scope: agent`）。挂载失败会被 `try/catch` 兜住并退回"给路径"，所以最坏情况是少一个技能，不是命令报错 |
| 每轮清单由 `## Plan` 重算，只在计划变化时推一次，且能说出模型上次写的与台账不一致 | `evals/run.mjs` 三条测试：投影规则、round message 内容、监听器只在本 agent 上按状态变化推一次 |
| 推消息这条通道是宿主认可的 | 与宿主自己的技能目录同一个事件与同一个形状：`dsh-tool-skill` 也是在 `agent/pre-step` 里把目录消息追加进 `decision.messages`。差别只是它推技能目录，本插件推这一轮的清单 |

把最后一行补成硬证据的办法写在 `docs/caption/verified-caption-session.md`：同一个探针行，在 `ctx.commands.execute` 之后多读一次 `ctx.get('skills').list({ scope: agent })`，看 `runtime-probe` 是否只在跑过 `/sonata-audit` 的会话里出现。
