# AGENTS.md

本文件是给在本仓库里工作的 agent 的项目约定。**先读完再动手。** 这里的流程不是仪式，而是这个插件唯一能证明自己有效的办法。

## 这个项目是什么

`@morning-start/dsh-sonata` 是 DeepSeek Harness 插件，提供 14 条 `/sonata-*` 命令：审查修复、精炼、隐私清理、能力审计、合并分析、旁路问答、规格改动、caption 执行循环、需求分析、实现规划、纠错、PUA 注入、状态、取消。

三件检查（review / simplify / scrub）与审计（audit）默认把任务交给**当前会话**，加 `sub` 才换成**独立上下文的原生 spawn agent**，加 `report` 只出报告不写盘。`/sonata-caption`、`/sonata-product`、`/sonata-plan`、`/sonata-pua` 不 spawn，只把文本注入当前会话。

## 每条命令的契约

14 条命令共用一个外壳（`SessionCommand`），但**不共用同一份契约**。外壳保证的是行为一致：秒回、定范围、失败发说明、写 journal。契约取决于这条命令要解决什么问题——把 caption 的循环套到 review 上，只会多一层空转。

「生命周期」的四个取值（`once` / `dialogue` / `loop` / `query`）与运行时状态机（family、state、迁移、取消语义）定义在 [docs/command-lifecycle.md](docs/command-lifecycle.md)；代码侧唯一来源是 `sdk/kit/lifecycle.mjs`（`src/lifecycle.js` 是兼容 shim）。改这一栏或改状态，先改契约。

| 命令 | 解决什么 | 生命周期 | 契约 | 能不能改文件 |
| --- | --- | --- | --- | --- |
| `/sonata-review` | 一次判断：这段改动有没有问题，并把它修掉 | `once` | 两段式：默认先报告再修（修完必须跑门禁），`report` 只出报告 | 是，默认改 |
| `/sonata-simplify` | 一次改造：功能不变的前提下简化 | `once` | 两段式：`report` 出方案 → 人看过 → 再跑一次执行 | 是，默认写 |
| `/sonata-scrub` | 一次清理：找出并移除隐私信息 | `once` | 同上，报告默认脱敏 | 是，默认写 |
| `/sonata-audit` | 一次判断：现有能力是「通」还是「看起来有」 | `once`（只读） | 单段：五态表 + `file:line` + `limitations`，没有 apply 路径 | **否** |
| `/sonata-merge` | 一次判断：这次合并要不要人定，定哪几处 | `once`（只读） | 分叉点 → 两侧意图 → 共享文件 base 行号求交 → 方案；冲突集由插件算，模型只判意图 | **否** |
| `/sonata-ask` | 旁路：主任务跑着时问一句 | `once`（只读） | 独立子代理 + 工具白名单（`allow: read/grep/glob`，无 shell），只回结论、不进主会话上下文 | **否** |
| `/sonata-spec` | 把一件已决定的事写成可验收的改动，等人批 | `dialogue`（多轮澄清） | 读 `.sonata/spec/specs/` 现状 → 写 `.sonata/spec/changes/<id>/` 四份文件；delta 三态，change-id 由模型起。**不做取舍、不排优先级**（那是 `/sonata-product`）。`verify <id>` 逐条核对代码，`archive <id>` 合并归档——两者先跑 `src/spec-check.js` 的形状校验 | 只写 `.sonata/spec/` |
| `/sonata-caption` | 复杂任务：跨轮、要验证、要台账 | `loop`（持续，多轮多步） | 完整契约：**推目标/判据/计划清单** → **人审** → 逐项执行并原地改清单 → 测试 → 人确认 → 改文档（或改文档流程） | 是，按方案；台账 `.sonata/caption/` |
| `/sonata-product` | 一次需求分析：把「缺什么」压成带证据的场景与优先级 | `dialogue`（多轮，随人回答推进） | 四张底图 → 角色/场景 → 排序/不做什么 → **人批**；止于需求方案，规划交 `/sonata-plan`。**不写 Requirement/Scenario**（那是 `/sonata-spec`），**不做实现规划** | 只写 `.sonata/product/`，不写代码 |
| `/sonata-plan` | 一次实现规划：把已决定的需求变成可执行路径 | `dialogue`（多轮，随人回答推进） | 读需求与规格 → 文件落点/模型端口/批次/门禁/回滚 → 宿主有 `ctx.planMode` 时打开 DSH plan 模式并用 `exit_plan_mode` 评审，否则自己的审批行 → **人批**；止于方案，执行交 `/sonata-caption`。不重新分析需求、不写验收标准 | 只写 `.sonata/plan/`，不写代码 |
| `/sonata-correct` | 一次纠错：把一类重复的错误变成不可能再犯 | `once` | 两次可引用证据 → 在最高层修掉 → 先红后绿证明 → 追加规则表 | 是，按修复范围；规则表 `.sonata/correct/rules.md` |
| `/sonata-pua` | 一次注入：给当前会话装纪律 | `once`（注入即结束） | 无审核环节——它不做事，只改做事的方式 | 否 |
| `/sonata-status` | 查询：干到哪了 | `query`（只读） | 无 | 否 |
| `/sonata-cancel` | 中断：停掉正在跑的 | `query`（只读） | 无 | 否 |

判据：**只有 caption 需要完整契约**，因为它是唯一要连续跑门禁、唯一有「方案被推翻要回头改」的命令。product 与 plan 也跨轮，但跨轮是为了跟人把需求与实现方案谈清楚，**止于方案**——所以它们没有执行台账，也没有门禁；产物是交付文档，不是进度账。其余命令是一次单独的行动——它们的「审核」要么压缩成一个开关（`report`），要么根本不存在（status、cancel）。

所以：**不要给一次性命令加循环、加台账、加审核门禁**；也不要因为外壳统一，就以为契约也该统一。新增命令时先回答上表那四列，再决定它属于哪一类。

## 命令之间怎么接力

- **product → spec → plan → caption** 是主链：product 决定「做什么」，spec 决定「什么算做完」，plan 决定「怎么实现」，caption 去做。前一条的产物是后一条的输入，配合走文件与 brief，不靠模型记忆。四条命令都止于各自的高度，只有 caption 执行并记台账。
- 每个 persona 末尾有一节 `## Handoff`，写只适用于它自己的两三行；格式与完整路由表在 [shared/handoff.md](shared/handoff.md)。**一次只写一行**，`why` 写下一条命令要回答的问题而不是结论，`evidence` 必须可粘贴，**没东西可交就不写**。`pua` 是唯一明写「没有交接」的角色。
- 交接是给**人**看的下一站，不是自动链式调用：命令由人触发，下一条命令什么时候跑由人决定。
- 只读命令也可以交接：audit 发现 `fake`/`half`/`broken` → `/sonata-product`；需要的是决定而不是事实 → 交回主会话。

## 目录契约

| 路径 | 放什么 | 谁读 |
| --- | --- | --- |
| `index.js` | 命令声明（每条一份 spec）、配置校验、persona 装载 | 宿主 |
| `src/` | 产品层运行时：内置流程（caption / spec / merge / product / pua / spec-check / surface）与产品文案表；纯能力（scope / 报告 / 门禁 / journal / 交付 / 身份 / 生命周期 / 命令外壳 / 隔离运行）是 `sdk/` 的兼容 shim | `index.js`、测试 |
| `sdk/` | **核心层**（两层结构的内层，暂不作为公开 SDK 发布）：`contract/` 命令契约与校验；`kit/` 不经宿主的独立半；`integration/` DSH 接入半；`testing/` 内存 journal / fake agent / conformance。边界见 [docs/SDK.md](docs/SDK.md) | `index.js`、测试（随插件**进 npm 包**，但 `package.json` 不导出子路径） |
| `examples/` | 不装宿主也能跑的独立示例（`standalone-kit/run.mjs`），是核心层自检 | 维护者（**不进 npm 包**） |
| `agents/<role>/AGENT.md` | 常驻 persona，注入子 agent 的 system prompt | 子 agent |
| `agents/<role>/references/` | 深度材料，按需读 | 子 agent |
| `agents/<role>/examples/` | 合格/不合格的样例 | 子 agent |
| `shared/` | 跨角色共用材料：原则、验证、状态机、spec 写法、交接契约。**不能放 `agents/` 下**（那里每个目录都被当作角色，要求 < 9KB 的 `AGENT.md` 和评测用例） | 各 persona 的 references（**进 npm 包**） |
| `.sonata/` | **命令产物根**：`product/`、`plan/`、`spec/`、`caption/`、`correct/`。根目录与子目录名只在 `src/paths.js` 定义。**本地工作记录，已 gitignore**；会写它的命令开始前自动创建 `.sonata/.gitignore`（内容 `*`，已有不覆盖） | 各命令、维护者（**不进 git，不进 npm 包**） |
| `evals/` | 确定性测试、评测用例、打分器、验收流程、结果记录 | 维护者、CI（**进 git，不进 npm 包**） |
| `locale/` | 插件元数据（标题、描述） | 宿主插件面板 |
| `.agents/skills/agent-creator/` | 本仓库自己的项目技能：创建 / 优化 / 测评角色人格 | 在本仓库工作的 agent（**不进 npm 包**） |
| `docs/dsh-capabilities.md` | **DSH 能力的唯一事实来源**：本插件用到的服务/事件/消息契约、出处、坑、被否掉的候选。别处只引用，不复述 | 维护者（**不进 npm 包**） |
| `docs/command-lifecycle.md` | **命令生命周期契约**：shape、family、state、迁移与取消规则、命令对照表 | 维护者（**不进 npm 包**） |
| `docs/service-standard.md` | 「命令即服务」的判据：每条命令的服务体、产物、状态来源、退化路径 | 维护者（**不进 npm 包**） |
| `docs/responsibility.md` | 职责边界：哪项能力调宿主、插件只管触发与状态、什么情况下才允许自己实现 | 维护者（**不进 npm 包**） |
| `docs/SDK.md` | **两层边界**：核心层 sdk/（contract / kit / integration / testing）与产品层的归属、import 方向、什么不进核心层、官方实现的 dogfooding；当前只发插件，SDK 暂不对外 | 维护者（**不进 npm 包**） |
| `tmp/` | 一次性产物，已 gitignore | 无 |

插件详情页回落到 `README.md`：宿主渲染详情文档时不支持图片，单图文档只会显示成一行 alt 文字，所以不要声明 `meta.detail`。

## 硬约束

**1. 不引入运行时依赖。** 这个插件以 `link:` 方式装在 profile 里，Node 从真实路径（`<repo>`）解析裸模块名，拿不到 profile 的 `node_modules`。只用 `node:` 内置模块和 `ctx` 上的服务。想要一个能力时先找宿主服务，找不到再考虑改设计，不要 `npm install`。

**2. 只注册 command，不注册 tool。** 模型不该在写代码时「顺手」调用审查或简化。命令由人触发，这是这个插件存在的意义之一。

**3. persona 必须分层，且常驻部分要短。** `AGENT.md` 控制在 **9KB 以内**（测试强制；12KB 是宿主上限，不是目标），深度内容进 `references/`，末尾必须有「什么时候读哪一份」的表。`AGENT.md` 是该角色**每次运行**都要付的固定成本，`references/` 才是按需的。

**4. 每份 references/examples 都必须被 `AGENT.md` 引用。** 没被引用的文件等于不存在——子 agent 永远不会知道该读它。测试会失败。

**5. 引用外部材料必须标来源。** 文件头写 `Source:`，带仓库/commit/许可。`references/rubric.md` 和 `references/anti-patterns.md` 是范例。

**6. persona 用英文写，输出语言由运行时决定。** `src/i18n.js` 的 `outputLanguage()` 会把目标语言拼进任务；同一份 persona 服务 8 种输出语言。不要为某种语言复制一份 persona。

**7. 新增 i18n key 必须同时进 `zh` 和 `en`。** 测试会扫描 `index.js` 里用到的 key。

**8. 新增目录要进 `package.json` 的 `files`。** 否则打包后运行时报找不到文件。测试会检查。

**9. 所有命令都通过 SDK 的命令外壳注册。** `index.js` 里只写 `defineCommand` 声明 → 一个 `defineCommandPack` → `connectCommandPack(ctx, pack, { host })`，不直接 `ctx.commands.register`；测试会检查。命令之间的一致性靠这个外壳保证，绕开它就等于又写了一遍。

**10. 投递给宿主的消息必须是完整的 `UserMessage`。** `agent.steer` / `agent.followup` / `agent.inject` 收的是完整消息；它在**下一个 step 边界被 claim 之后**才写成 `user/message`，所以「投递成功」不等于「已落盘」（被 reject 的 step 会让它既不落盘也不再投递）。手写 `{ content, source }` 会缺少 `id` 和 `role`，本次会话看不出异常，但**下次加载会话时校验失败，整个对话再也打不开**（`session event at seq N lacks an identified message`）。一律用 `sdk/kit/delivery.mjs` 的 `userMessage()` 构造（`src/delivery.js` 是兼容 shim）；测试会扫描 `.steer({` / `.followup({` 这类对象字面量调用。契约见 [docs/dsh-capabilities.md](docs/dsh-capabilities.md) §四。

**11. 会改文件的命令都走「方案 → 动手」。** 先把要改的写成方案（改什么、改哪、为什么、怎么证明），再动手。两步可以在同一轮里完成，但**顺序不能颠倒**，而且方案必须落盘——review 的 findings、simplify/scrub 的 plan、caption 的台账，不是脑子里的计划。只读命令止于方案（audit 不碰文件；product / plan 只写各自的 `.sonata/` 方案文档），status/cancel 没有方案。

**12. 两层边界由测试守着；当前只发插件，SDK 暂不对外。** `sdk/contract/` 与 `sdk/kit/` 不得 import 宿主、产品模块或第三方包（只能用 `node:` 与包内相对路径）；`sdk/integration/` 只 import kit/contract；官方实现只走公开入口（`sdk/kit/index.mjs`、`sdk/contract/index.mjs`、`sdk/integration/index.mjs`）。内置实现与未来第三方实现必须共用 `defineCommand` / `defineCommandPack` / `connectCommandPack` 与 `createCommandFlow`，不要为某个内置命令在核心层加分支或塞内置 persona/文案。`package.json` 的 `exports` 只保留插件入口 `"."` 与宿主需要的元数据路径，**不要导出 `./contract` / `./kit` / `./integration` / `./testing`**；以后要发 SDK 再加。`sdk/` 仍随插件进 npm 包（`index.js` 运行时 import 它），`examples/` 不进包。边界与归属见 [docs/SDK.md](docs/SDK.md)。

## 新能力的流程

**「新能力」指**：新增一个 agent role、新增一个命令、或对现有 persona 做实质性修改（改判定标准、改输出契约、加一类操作）。改错别字、调措辞不算。

新能力必须走完这五步，缺一步就是没做完。

### 1. 设计

写清楚五件事，可以直接写进 issue 或提交说明：

- **触发**：用户怎么用上它（命令名、参数、留空时的交互）。
- **特性**：先填「每条命令的契约」那张表的四列——解决什么、生命周期、契约、能不能改文件。填不出「生命周期」，就说明还没想清楚它是不是一次单独的行动。
- **输入**：它拿到什么（diff、文件、自定义说明），拿不到时怎么办。
- **输出契约**：返回什么结构，谁来解析，解析失败怎么退化。
- **失败模式**：最可能出的三种错（漏报、误报、格式崩），各自怎么被测试发现。

### 2. 分层写 persona

```
agents/<role>/AGENT.md         核心：角色、流程、判定标准、输出契约、reference 表
agents/<role>/references/*.md  深度：完整标准、判定锚点、检查清单、验证手段
agents/<role>/examples/*.md    样例：一个够好的、一个不够好的，并解释为什么
```

判据：`AGENT.md` 单独拿出来也要自足——读不到 references 时仍能工作，只是做得粗一点。

### 3. 建评测用例

**至少两个**，一正一反：

- 一个「应该发现问题 / 应该动手」的用例；
- 一个「不该报 / 不该动」的用例——误报比漏报更能杀死一个审查工具。

用例放在 `evals/cases/<NN>-<slug>/`，结构见下节。陷阱要满足一条：**只看 diff 会看错**。一眼就能看出来的用例测不出 persona 有没有用。

### 4. 跑基线对照

同一份任务、同一套输出格式，**不给 persona** 跑一遍。格式必须一致，否则比的是 JSON 合规度而不是判断质量。

### 5. 记录结果

写 `evals/results/iteration-N.md`：表格（用例 × 配置 × 指标）、哪几格真正有区分度、哪几格没有、下一步改什么。

**验收标准**（三条同时满足才算完成）：

1. `npm test` 全绿；
2. 至少一个用例能区分 persona 和基线，或者明确写下「本轮无用例具备区分度，原因是什么」；
3. 结果落盘，且写清下一轮要改的那一件事。

## 评测用例的格式

```
evals/cases/<NN>-<slug>/
  README.md        这个用例测什么、陷阱在哪、期望是什么
  before/          改动前的树（review）或当前代码（simplify）
  after/           改动后的树（review 用；simplify 不需要）
  expected.json    机器可读的标注
```

`expected.json` 两种：

```json
// review
{ "mode": "review", "clean": false, "scope": "uncommitted",
  "findings": [{ "id": "...", "file": "src/a.js", "line": 3, "lineTolerance": 2, "priority": 1, "description": "..." }],
  "allowedExtras": 1 }

// simplify
{ "mode": "simplify", "dryRun": true,
  "requireGroups": [["src/a.js"], ["nest", "flatten"], ["unchanged", "行为不变"]],
  "forbid": ["已修改"] }
```

标注的要求：**机器能判**。`line` 给容差，`priority` 允许差一级，`requireGroups` 每组至少命中一个词。判不了的东西（「计划写得好不好」）不要塞进 `expected.json`，写进 `README.md` 由人看。

## 新增一个角色

1. 建 `agents/<role>/AGENT.md` + 至少两份 references + 一份 examples。
2. 在 `index.js` 里用 `loadRole('<role>')` 取 persona，然后在 `defineCommandPack` 里加一条 `defineCommand({...})`（`kind: 'task' | 'inject' | 'local'`），不要自己注册命令。
3. 在 `evals/cases/` 加至少一个 `mode` 等于该 role 的用例——测试会检查每个 role 都有用例。
4. 更新 `README.md` 的命令表与结构树、`locale/*.json` 的描述。
5. `package.json` 不需要动（`agents` 已经在 `files` 里）。
6. 跑 `npm test`，跑一轮对照，写 `evals/results/iteration-N.md`。

完整清单（含每一处被哪条测试守着、以及漏了会红在哪）在 `.agents/skills/agent-creator/references/project-contract.md`；动手前先跑 `node .agents/skills/agent-creator/scripts/role-report.mjs` 看现状。

## 修改 persona

一次只改一处，改完重跑全部用例。对照结果决定改什么：

| 现象 | 该改什么 | 不该改什么 |
| --- | --- | --- |
| 漏报 | 加**步骤**（去哪看、看什么），不是加「要仔细」 | 不要把判定标准写成口号 |
| 误报 | 加**门槛**（什么条件下不算发现） | 不要写「保守一点」，模型没法按形容词校准 |
| 优先级错 | 给**具体锚点**（什么情况是 P0，什么只是 P1） | 不要加重形容词 |
| 格式崩 | 改 `AGENT.md` 里的 schema 块，使其与 `sdk/kit/report.mjs` 接受的一致（`src/report.js` 是 shim） | **不要**为通过测试放松解析器 |
| 跑得慢/啰嗦 | 删掉不产生判断的段落 | 不要靠「简洁」两个字 |

改完看的是原始回复，不只看分数——分数告诉你失败了，回复告诉你为什么。

## 常用命令

```powershell
npm test                                   # 确定性测试（不需要模型）
node evals/run.mjs --verbose               # 同上，逐项打印
node .agents/skills/agent-creator/scripts/role-report.mjs   # 各角色人格的长度/余量/孤儿引用
node evals/case-setup.mjs --case 03-shared-retry-counter --out tmp/eval/03
node evals/score.mjs --case 03-shared-retry-counter --report tmp/eval/03/with/report.txt
```

`evals/ACCEPTANCE.md` 是这套流程的完整说明（指标定义、跑法、方差、局限），改流程时两边一起改。

## 改 DSH 接口之前

这个插件用到的宿主契约只在 [docs/dsh-capabilities.md](docs/dsh-capabilities.md) 里写一遍（服务、事件、消息形状、技能分层、goal 权限、每个的出处与坑）。动它们之前：先读那一页，再加载 `dsh-doc` 技能读当前安装版本的文档与源码，别凭记忆写；要新增一个宿主能力时先查 `cordis_inspect_query` 的服务目录。**改动之后要改的也只有那一页**，别在别处补一份转述。

## 宿主升级之后

升级 DSH 不是「改个 `engines.dsh` 就完事」，按顺序做四件，少一件就可能拿着旧结论发版：

1. **先看 bundle 有没有被 skip**。`dsh --profile <有本插件的 profile> --dump-config 2>&1 | Select-String 'skipping|incompatible'`。范围不覆盖新版本时，整包被跳过，只在启动输出里留一行 `skipping profile bundle "@morning-start/dsh-sonata"`，会话里表现为「命令不见了」。
2. **读升级指南按区间读**，不是只读最新一节：`$DSH_INSTALL_DIR/docs/upgrade-guide/README.md` 里 `v<T>` 一节讲的是**从 vT 升到下一个版本**要改什么，从旧版本升到新版要逐节过。只挑涉及本插件接口的条目读（`ctx.commands`、`ctx.systemPrompt.section`、`ctx.subagents`、`ctx.goals`、`ctx.tools`、消息形状）。
3. **核对实际用到的契约，而不是只看名字还在**。已经踩过的：`TextBlock` 只有 `type` 和 `text`（不要给它加「数据位」）；`systemPrompt.section` 同名重复**不抛错**，同 scope 内最新注册胜出（`context()` 才抛）；`subagents` 的 `childId` 要求 provider `continuable`；`restrict` 只掩继承层，agent 自己 scope 注册的工具仍在。每条都在 `docs/dsh-capabilities.md` 里带出处，升级后逐条复查。
4. **在真宿主里验到命令真的跑**。`npm test` 绿只证明插件自己的代码自洽。最低证据是：命令出现在会话命令面（`ctx.commands.list(agent)`）、执行一次拿到 `kind: success` 与正常回执。做法见 [docs/caption/verified-caption-session.md](docs/caption/verified-caption-session.md)（沙盒 + Host 级探针 + `session/create`）。

两条边界：**不要为了通过兼容检查去申请版本豁免**——那是把风险转嫁给用户，正确做法是修范围或修代码；**不要因为 `dsh_plugin_check` 的 `patch-scope` 警告就把本插件塞进某个预设**——本插件是 Host 级工具，理由是该覆盖全部会话，不是「预设内看不见」。预设内注册会落 preset scope，该预设的 agent 通过父链接看得见（`dsh-agent-preset-registry/README.zh.md:56`），Host 级落全局；早先那次「只剩 5 条」的观察不再是契约结论，成因见 `docs/caption/verified-caption-session.md` 列的五种（含 realm 不共享）。

## 不要做

- 不要给一次性命令加循环、台账或审核门禁：它们是一次单独的行动，套上 caption 的契约只会多一层空转。
- 不要把 persona 合回一个文件。
- 不要把 `/sonata-caption` 改成 spawn 子 agent：它要跨轮、要问用户、要连续跑门禁，一次性的子 agent 会把这三件事都丢掉。
- 不要让 `/sonata-product` 执行：它止于方案，批准后的执行是 caption 的活。给它加台账或门禁，就是把同一条契约写两遍。
- 不要让 `/sonata-plan` 重新分析需求或写验收标准：它读 `.sonata/product/` 与 `.sonata/spec/` 的产物，只写 `.sonata/plan/`，执行交 `/sonata-caption`。
- 不要让 `/sonata-plan` 在 plan 模式批准后执行：`exit_plan_mode` 的「carry out」属于 DSH 默认 plan 模式，sonata 的规划角色只写 `Approved: yes` 并交接 `/sonata-caption`。
- 不要把命令产物写回 `docs/`：需求分析、实现计划、规格、执行台账、纠错规则分别落在 `.sonata/product/`、`.sonata/plan/`、`.sonata/spec/`、`.sonata/caption/`、`.sonata/correct/`；路径规则只在 `src/paths.js`。
- 不要让分派绕过独占路径：分析线只读可以并行，实现线两个写者碰同一个文件（含 barrel、配置、共用测试）就是设计出来的冲突，合并后没人能解释红在哪。
- 不要为让测试通过而放松解析器或删检查。
- 不要注册 tool，也不要给子 agent 开放委派类工具。
- 不要引入 npm 依赖。
- 不要在 `tmp/` 里放需要长期保留的东西。
- 不要在没跑对照的情况下声称「改进了」。
- 不要在文档里复述宿主已有的流程（goal 的阶段与校验、`todo_write` 的语义、子代理的上下文继承）——指过去，不抄过来；也不要在宿主已经提供的能力上再实现一份。判据与边界表在 `docs/responsibility.md`。
- 不要在 `sdk/kit/lifecycle.mjs`（`src/lifecycle.js` 是 shim）之外写 journal 状态字面量（`state: 'running'` 之类）：一律 `import { STATE }`，判定用 `statusOf` / `cancelAction`。生命周期契约见 `docs/command-lifecycle.md`。
