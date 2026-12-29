# 两层结构：核心层（sdk/）与产品层

> **当前状态：只发插件，SDK 暂不对外发布。** `package.json` 只导出插件入口 `"."`；`./contract`、`./kit`、`./integration`、`./testing` 不是公开子路径。下面说的「SDK」是仓库内 `sdk/` 这一层的名字——两层结构与 import 边界保留，以后需要时再把它作为 SDK 对外发布。

这份文档回答：核心层（`sdk/`）与产品层各放什么、怎么互不越界，以及将来对外提供 SDK 时它提供什么。实现与测试是唯一事实来源；文档只负责解释取舍。

## 两个目标

- **目标 A：第三方快速接入。** 第三方插件用一小段注册，就能把一个命令声明接到和内置命令相同的会话外壳上：同一套范围/标志解析、同一份 journal 与生命周期、同一种交付消息、同一个报告解析与渲染、同一种技能挂载时机。
- **目标 B：不接宿主也能用。** 不装 DSH、不启动宿主进程，只在普通 Node 里 import SDK 的独立半，就能用契约校验、作用域解析、门禁执行、报告解析渲染、journal、生命周期和命令流程。

## 分层与归属

| 路径 | 层 | 放什么 | 谁 import |
| --- | --- | --- | --- |
| [`sdk/contract/`](../sdk/contract/index.mjs) | 契约 | `CONTRACT_VERSION`、`defineCommand`、`validateCommandSpec`、`defineCommandPack`、`validateCommandPack`、`REASON_CODES`、`COMMAND_KINDS` | kit、integration、第三方、测试 |
| [`sdk/kit/`](../sdk/kit/index.mjs) | 独立半 | 生命周期（`lifecycle.mjs`）、范围解析（`selection.mjs`）、报告解析渲染（`report.mjs`）、门禁（`gate.mjs`）、journal、交付消息构造（`delivery.mjs`）、身份（`identity.mjs`）、i18n 引擎、persona 读取、技能读取、命令流程（`flow.mjs`） | 第三方、testing、integration |
| [`sdk/integration/`](../sdk/integration/index.mjs) | 接入半 | `connectCommandPack`、`createDshHost`、`SessionCommand`、`runIsolatedAgent`、`mountRoleSkills`、`readHostLocale` | DSH 插件（含本仓库 [`index.js`](../index.js)） |
| [`sdk/testing/`](../sdk/testing/index.mjs) | 测试支撑 | `createMemoryJournal`、`createFakeAgent`、`checkCommandPack`（契约 + persona 文件检查） | 第三方测试、示例、本仓库测试 |
| `src/` | 产品层（运行时） | 内置流程：caption / spec / merge / product / pua / spec-check / surface；产品文案（`i18n.js` 的消息表） | `index.js`、测试 |
| `agents/`、`shared/`、`locale/` | 产品内容 | 内置角色的 persona、参考材料、共享契约、插件面板文案 | `index.js`、角色 |
| [`index.js`](../index.js) | 产品装配 | 内置命令声明（`defineCommand`）→ 一个 pack → `connectCommandPack`；配置校验与 persona 装配 | DSH 宿主 |

`src/` 里曾经承载纯能力的文件（`selection.js`、`report.js`、`gate.js`、`journal.js`、`delivery.js`、`identity.js`、`lifecycle.js`、`command.js`、`runtime.js`、`skills.js`）现在是兼容 shim：只做 `export * from '../sdk/…'`，旧 import 继续可用，实现只有一份。

### 不进 SDK 的东西

- 内置命令声明与 `SURFACE` 表（[`index.js`](../index.js)）——那是产品，不是契约。
- 内置流程模块：caption 台账、spec 检查、merge 分叉点、product 需求分析、plan 实现规划、pua 文案、spec-check、surface 渲染。
- 产品文案表（`src/i18n.js` 的 `MESSAGES`）。SDK 只提供 `createTranslator` 引擎；第三方传自己的字典。
- 内置角色 persona 与参考材料。
- DSH 服务策略：goal 开合、Agent Teams 开关、技能挂载的目标位置都在接入半的适配器里，不进入 kit。

## 依赖方向

```text
第三方插件 ──(可选)──> sdk/integration ──> sdk/kit ──> sdk/contract
                              └──────────────> sdk/contract
官方内置命令 ──只走公开入口──> sdk/integration + sdk/contract
sdk/testing ──> sdk/contract
```

规则：

- `sdk/contract/` 与 `sdk/kit/` 只能 import `node:` 内建模块、自己的相对路径，以及 kit 对 contract 的引用；**不能** import `sdk/integration`、`src/`、`index.js`、`agents/` 或任何第三方包。
- `sdk/integration/` 只能 import `node:`、`./`、`../kit/`、`../contract/`。
- `sdk/testing/` 只能 import `node:`、`./`、`../contract/`。
- 内置实现只从 `sdk/kit/index.mjs`、`sdk/contract/index.mjs`、`sdk/integration/index.mjs` 这些公开入口引入，不绕到 SDK 内部文件。

以上由 [`evals/run.mjs`](../evals/run.mjs) 的 import 边界测试守着；另有一条测试断言 SDK 目录里不出现任何内置命令名，也没有 `AGENT.md`。

## 目标 A：第三方怎么接

（以下 `@morning-start/dsh-sonata/...` 的 import 是**将来发布 SDK 时的目标形状**；当前包未导出这些子路径，仓库内测试与示例直接 import `sdk/.../index.mjs`。）

```js
import { loadPersona } from '@morning-start/dsh-sonata/kit'
import { connectCommandPack, defineCommandPack } from '@morning-start/dsh-sonata/integration'

export function apply(ctx) {
  connectCommandPack(ctx, defineCommandPack({
    id: 'my-plugin',
    sourceKind: 'my-plugin',            // 交付消息的 source.kind，缺省沿用 sonata 的
    commands: [{
      name: 'my-review',
      command: 'my-review',
      kind: 'task',
      description: 'My review command', // 也可以写 descriptionKey，交给 translate
      persona: loadPersona('/abs/path/to/my-role'),
      structured: true,
      defaultScope: 'branch',
    }],
  }))
}
```

- 接上以后和内置命令走同一套 `SessionCommand` 外壳：`sub` / `report` 标志、范围解析、journal 状态、失败交付、结构化报告解析渲染、角色技能挂载都是同一份代码。
- `connectCommandPack` 返回 `{ ok, registered, host, dispose }`；不合法 pack 在 connect 时抛出，错误里带每条问题的 `path` 和 `message`。
- 可选覆盖：`translate`（或 `messages` 字典）、`locale`、`reportDirectory`、`journal`、`runIsolatedAgent`、`sourceKind` 等，见 [`createDshHost`](../sdk/integration/host.mjs)。内置命令通过同一个适配器接入，只是传入了产品侧的 `translate` 与附加能力。
- 命令声明 `skills: ['my-skill']` 时，运行该命令会把 `persona.directory/skills/my-skill/SKILL.md` 挂到这次运行所属 agent 的 scope 上，和内置角色走同一套挂载与替换逻辑；不声明就不挂。
- 不接主机时，同一个 pack 仍可用 `validateCommandPack` / `checkCommandPack` 自检。

## 目标 B：不装宿主怎么用

```js
import {
  createCommandFlow,
  createTranslator,
  defineCommand,
  loadPersona,
} from '@morning-start/dsh-sonata/kit'
import { createFakeAgent, createMemoryJournal } from '@morning-start/dsh-sonata/testing'

const spec = defineCommand({
  name: 'example-review',
  kind: 'task',
  description: 'Example review',
  persona: loadPersona('/abs/path/to/my-role'),
  structured: true,
})

const flow = createCommandFlow({
  spec,
  ports: {
    journal: createMemoryJournal(),
    translate: createTranslator({ messages: { en: { 'cmd.queued': 'queued {scope}' } }, fallback: 'en' }),
    cwdOf: () => process.cwd(),
    now: () => Date.now(),
    planMaxAgeMs: 60 * 60_000,
    roleSkills: () => ({ skills: [], missing: [] }),
    runIsolatedAgent: async () => '{"overall_explanation":"done","findings":[]}',
  },
})

const agent = createFakeAgent({ cwd: process.cwd(), sessionId: 'example' })
const signal = new AbortController().signal
const task = await flow.resolveTask(agent, '', signal, 'en', (key) => key, 'example', true, false)
const prompt = await flow.prepare(agent, '', signal, 'en', (key) => key, 'example', true)
const text = await flow.execute(agent, task, signal, 'en', (key) => key, 'example')
```

流程的全部宿主交互都是 `ports` 里的函数：`journal`、`translate`、`cwdOf`、`now`、`planMaxAgeMs`、`parseReport`、`renderReport`、`runIsolatedAgent`、`roleSkills`、`ctx`。默认实现是内存/标准库级别，import 时无副作用。

完整可运行示例在 [`examples/standalone-kit/run.mjs`](../examples/standalone-kit/run.mjs)：

```text
node examples/standalone-kit/run.mjs
```

它只 import 仓库内的 `sdk/kit/index.mjs` 与 `sdk/testing/index.mjs`，在临时目录里跑完「声明 → 契约校验 → resolveTask → prepare → execute → 读 journal」并输出 JSON（含 `"dshLoaded": false`）。测试会 spawn 这个脚本并断言 `submitted > running > finished` 与报告渲染结果。

## 官方实现吃自己的狗粮

- [`index.js`](../index.js) 的 14 条命令现在全部由 `defineCommand` 声明，汇成一个 `defineCommandPack({ id, commands })`，最后只调一次 `connectCommandPack(ctx, pack, { host })`；不再直接 `new SessionCommand(...)`。
- `SessionCommand` 不再自带任务流程：`resolveTask` / `prepare` / `execute` / `buildPrompt` / `approvedPlan` 全部委托给 [`createCommandFlow`](../sdk/kit/flow.mjs)，所以内置命令与第三方命令跑的是同一份 scope/模式/提示词/journal/子代理/报告逻辑。
- 宿主适配集中在 [`createDshHost`](../sdk/integration/host.mjs)：journal 默认路径、`workingDirectory` → `session.header.cwd` 回退、locale 读取、`followup` 交付、隔离运行器都只有这一份。
- 产品层（内置流程、persona、文案）仍然只由 `index.js` / `src/` / `agents/` 提供，没被塞进 SDK。

## 契约与版本

- `CONTRACT_VERSION = '1.0'`（见 [`sdk/contract/command.mjs`](../sdk/contract/command.mjs)）。破坏性改动升主版本；只增字段/只增可选能力升次版本。
- `validateCommandSpec` / `validateCommandPack` 返回 `{ ok, problems: [{ path, code, message }] }`，`code` 来自 `REASON_CODES`（`unknown-field`、`missing-field`、`invalid-type`、`invalid-name`、`duplicate-name`、`invalid-spec`、`invalid-pack`）。
- `defineCommand` 归一化默认值：`kind` 缺省为 `task`；`task` 命令的 `command`（journal 标签）缺省为 `name`。未知字段直接报错，不静默吞掉。
- 契约要求每条命令至少有 `descriptionKey` 或 `description`；`task` 必须有 `persona { directory, text }`；`inject` 必须有 `buildText` + `receipt`；`local` 必须有 `run`。可选字段里与 SDK 能力直接相关的有 `skills`（要挂载的技能目录名）、`allow`（隔离运行的工具白名单）、`structured`（报告按结构化信封解析渲染）、`beforeInject`（`inject` 文本落消息前的异步钩子，可操作宿主状态；返回值 `prepared` 同时交给 `buildText` 与 `receipt`，失败不阻塞投递）。
- 新能力先加到契约与 kit；产品默认值（比如消息文案、默认目录）可以留在 SDK 里，但必须可被调用方覆盖。

## 验证

- `node evals/run.mjs`：226 项全绿（原有行为断言全部保留 + 核心层断言）。
- SDK 断言覆盖：契约校验与默认值、pack 重名拒绝、`checkCommandPack` 的 persona 文件检查、import 边界、SDK 里无内置命令/persona、内置入口 dogfooding、第三方 pack 接入、kit flow 的 `submitted > running > finished`、独立示例在普通 Node 跑通。
- 原有行为测试（命令回执、作用域、隔离运行、技能挂载、生命周期、journal、报告渲染）在拆分后未改动语义，全部通过。
- 本轮**未在真宿主重跑**命令；SDK 拆分没有改命令名、参数或交付契约。下次发版前按 [AGENTS.md](../AGENTS.md) 的宿主升级/验证流程在沙盒里补一次命令级真宿主验证。
