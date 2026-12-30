# 第四层：surface（工具、技能、可写路径、派工）

三层（AGENT.md / references / examples）写的是**判断**；surface 决定的是**能不能**。两者不能互相替代：

- 文字写「审计只读」，模型仍然可以跑 `npm install`；
- tools 白名单写 `['read','grep','glob']`，它连装包的工具都看不见。

所以 surface 必须用代码声明，由宿主执行。本文件是模板与判据。

## 一个角色要回答四件事

| 字段 | 问什么 | 填不出的含义 |
| --- | --- | --- |
| `tools` | 它需要哪些工具名 | 不知道它要做什么 |
| `writes` | 它能写哪些路径（前缀） | 它是只读的，写 `[]` |
| `spawns` | 它能不能再派子代理 | 默认 `false`；只有编排角色能 `true` |
| `skills` | 它能挂哪些技能（目录名） | 不需要技能就写 `[]` |

在 `index.js` 的 spec 里声明，示例：

```js
surface: {
  tools: ['read', 'grep', 'glob', 'bash', 'write'],
  writes: ['docs/spec/**'],
  spawns: false,
  skills: [],
}
```

## 硬规则

1. **只读角色 `writes: []`**，并且不出现 `write` / `bash` 之外能改盘的工具。审计、合并分析、旁路问答属于这一类。
2. **能写代码的角色必须列路径前缀**，不允许“整个仓库”——那是没有边界。
3. **`spawns: true` 只给编排角色**（本仓库是 `/sonata-caption`），且每波 ≤ 3 个子代理。
4. **`tools` 只列它真的会用的**。为了“以防万一”全开，等于没声明。
5. **未声明 surface = 全部工具**——这是最危险的状态，比声明错了更危险。

## 怎么验证（每条都要有测试）

- 每个命令的 spec 都有 `surface`：缺了报红，而不是回落到全工具。
- `writes: []` 的角色，spec 里不出现 `write` 工具名。
- `spawns: false` 的**隔离子**（`sub` 路径）拿不到委派工具。

**这张表的执行力度不一样，写 persona 时别混**：

- `writes` 与 in-session 的 `spawns` 是**文案**：`src/surface.js` 只把它们渲染进提示，没有任何代码执行。会话内运行的角色靠纪律，不靠边界。
- 隔离子 agent 才是真的掩码，而且只掩**继承层**：`ctx.tools.restrict({allow})` 会让"没列出的继承工具"消失，但孩子在**自己 scope** 里注册的工具（CUA、按需加载的 MCP）仍然可见。所以"只读、无 shell"的准确说法是"继承层里没有写器和 shell"。
- `allow` 里每个名字必须是孩子**继承到**的工具；点名一个继承不到的名字会让 `restrict` 抛错（`deny` 可以点名任何名字）。
- 子 agent 的 scope 是**独立根**（`createScope(loopCtx, this)`，不传 parent），父 scope 的注册不下传——所以给孩子的掩码要在孩子自己的 `agent.ctx` 上做，别在父上做。
- 写盘测试：在临时目录里跑一次，确认它只能写到声明的前缀内。
- `role-report.mjs` 打印每个角色的 `tools` / `writes` / `spawns`，未声明的标红。

## 技能能按 agent 挂载——已经确认了，`skills` 是硬约束

早期这个文件写的是"没有证据说明子代理能被限定到某几个技能，所以 `skills` 只能当建议"。**现在不是了。**

宿主的技能注册表是分层 registry：`register()` 把技能归到**调用它的那个 context 的 scope**，读的时候按 `scope` 合并"全局层 + 该 scope 的链"。每个 agent 有自己的 scope（AgentLoop 构造时 `createScope(loopCtx, this)`，不传 parent），所以：

- `agent.ctx.get('skills').register(...)` → 只对这个 agent 可见，随它的 scope 一起销毁；直接写 `agent.ctx.skills` 会被宿主的注入校验拒绝；
- 插件 `apply()` 里 register → 落到全局层，所有会话都看得见（**不要这么做**）。

本仓库的落地方式（`src/skills.js` + `src/command.js`）：

| 环节 | 做法 |
| --- | --- |
| 位置 | `agents/<role>/skills/<name>/SKILL.md`，**不在** `.dsh/skills` / `.agents/skills` 下面，所以闲置时不在任何目录里 |
| 声明 | `SURFACE['sonata-<role>'].skills` 列目录名；**表是权威**，目录存在但没声明就不挂载 |
| 挂载 | 命令跑起来时挂到该次运行的 agent（inject 挂会话 agent，task 挂子 agent） |
| 卸载 | 一个 agent 一份挂载：换角色先 dispose 再挂；子 agent 结束随 scope 消失 |
| 退化 | 宿主没有可选的 `skills` 服务时不静默失败：回执给目录路径，人格写"目录里没有就直接读文件" |

所以现在可以理直气壮写"这个角色只能用它自己的技能"——那是代码保证的，不是形容词。加一个新技能要同时改 `SURFACE`，测试会验目录存在、不在扫描根、`apply()` 里零注册。

## 与其他三层的关系

```
AGENT.md   判断标准（够短，9KB 内）
references 深度材料（按需读）
examples   合格/不合格样例
surface    工具、可写路径、派工、技能（代码声明，宿主执行）
```

一个人格写得再好，surface 开成全部工具，它就只是"建议别这么干"；surface 定死了，人格才能少写一半的"不要"。**先定 surface，再写人格**：能写别的路径时，写「不要改无关文件」是无效的约束。
