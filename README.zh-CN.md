<div align="center">

<img src="docs/images/banner.svg" alt="Paper Arena for Antigravity" width="100%" />

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Antigravity-2.0%2B-0f766e.svg" alt="Antigravity 2.0+" />
  <img src="https://img.shields.io/badge/MCP%20App-零运行时依赖-1d4ed8.svg" alt="MCP App 零运行时依赖" />
  <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Linux%20%7C%20Windows-64748b.svg" alt="Cross Platform" />
  <a href="https://www.bilibili.com/video/BV1WRUpzyEqd/"><img src="https://img.shields.io/badge/B%20站-4K%20宣传演示视频-fb7299.svg" alt="B 站 4K 宣传演示视频" /></a>
  <a href="https://www.agensi.io/r/LEOLU?to=/skills/academic-paper-arena-anti-bloat-peer-review-rebuttal&utm_source=github"><img src="https://img.shields.io/badge/Agensi-跨%20Agent%20通用%20SKILL.md-7c3aed.svg" alt="Agensi 跨 Agent 通用 SKILL.md" /></a>
</p>

<p>
  <a href="README.md">English</a> | <strong>简体中文</strong> · <a href="https://www.bilibili.com/video/BV1WRUpzyEqd/">B 站 4K 宣传片</a> · <a href="https://leo-luxy.github.io/plugins/?tab=agy-paper-arena">在线交互体验台</a>
</p>

</div>

Antigravity 2.0 原生 **MCP App** 插件：科研论文 **“审稿人 #2 攻防台”**。内置面向开源社区的 **`L0 → L1 → L2 → L3` 四层分级审稿规则体系**（覆盖 5 大学科范式、8 大主流期刊/会议透镜），深度特化 **ESWA 等 Elsevier 系期刊**与 **LaTeX (`.tex`) 多文件工程**，内置五重防膨胀护栏与三重实时上下文闭环。

> **使用 Claude Code、Cursor、Codex CLI、Copilot 或 Gemini CLI？** 可在 Agensi 获取跨 20+ 智能体通用的独立 `SKILL.md` 版本（**Academic Paper Arena: Anti-Bloat Peer Review & Rebuttal**）：**[直达该技能](https://www.agensi.io/r/LEOLU?to=/skills/academic-paper-arena-anti-bloat-peer-review-rebuttal&utm_source=github)** · **[全部技能商店 (agensi.io/r/LEOLU)](https://www.agensi.io/r/LEOLU?to=/creators/leo-lu&utm_source=github)**

---

## 侧边栏实景预览

<div align="center">

**亮色模式 · ESWA / Elsevier 0-Token 预检、`\textcolor{blue}` 标蓝等量替换与膨胀均衡仪**
<img src="docs/images/workbench-eswa-light.png" alt="Paper Arena ESWA 亮色工作台" width="820" />

**亮色模式 · L1–L2 五大学科分类 × 8 大主流期刊透镜选择器**
<img src="docs/images/venue-lenses-light.png" alt="Paper Arena 期刊透镜分组菜单" width="820" />

**暗色模式 · IEEE Transactions 纯净模式与反防御性写作黄灯护栏**
<img src="docs/images/rebuttal-guardrail-dark.png" alt="Paper Arena 暗色反防御护栏与 Rebuttal 拍板" width="820" />

</div>

---

## 为什么做这个插件？

- **对抗 LLM 审稿“建议通胀”**：普通 AI 审稿动辄吐出十几条泛泛建议，全部照改会让论文头重脚轻、偏离主线。Paper Arena 在服务端硬限 `Major ≤ 3`、`Polish ≤ 3`，强制像领域主席（AC）一样合并裁剪。
- **拒绝幻觉引用**：跨 `\input` / `\include` 递归展开多文件 `.tex`，所有卡片的 `verbatimQuote` 必须在原文中精确命中，否则服务端直接拒收上屏。
- **与 Antigravity 官方工具正交耦合**：引文真伪一键交给官方 `citation-checker`，正文修改走原生 `edit_file` 红绿 Diff，Rebuttal 矩阵导出为可批注 Artifact。
- **完整规则随库开源**：详见 [docs/REVIEW_RULES_HIERARCHY.md](docs/REVIEW_RULES_HIERARCHY.md)（含与 `AI-Scientist`、`OpenReviewer`、`AgentLaboratory`、`gpt_academic` 的横向对比、四层分级明细与自定义期刊扩展指南）。

## MCP App 双向调用与三重上下文闭环

```mermaid
flowchart LR
    Agent["Agent (MCP Tools)"] -->|arena_lock_context / arena_publish_review| UI["Paper Arena 辅助面板 (aux_pane)"]
    UI -->|1. 静默实时同步 updateModelContext| Agent
    UI -->|2. 一键主动派发 sendMessage| Agent
    Agent -->|3. 随时回读 arena_open / arena_export_artifact| Store["会话级状态库 (JSON)"]
```

- **标准 MCP App**：基于 `@modelcontextprotocol/ext-apps` 构建，全内联离线单文件 `dist/app.html`（无外部 CDN）。
- **Agent 直接可调**：暴露 4 个模型可见工具：`arena_open`、`arena_lock_context`、`arena_publish_review`、`arena_export_artifact`。
- **拍板结论自动回传上下文**：审稿上屏及每次点击 `1–4` 拍板 / 勾选 `trimCandidate` 后，前端自动调用 `app.updateModelContext` 静默同步最新决策，底部亮起 `● 已同步 Agent 上下文`。
- **改后二轮复审记忆**：点击 **`改后复审`** 自动从磁盘重读最新 `.tex`，重点核验已采纳改稿项，绝不对已锁定的 `仅 Rebuttal / 忽略` 项翻旧账，核心硬伤清零时允许返回 `Major 0/3`。

## 安装（免构建即用）

仓库已包含全内联构建产物 `dist/server.cjs` 与 `dist/app.html`：

```bash
git clone https://github.com/Leo-luxy/agy-paper-arena.git ~/.gemini/config/plugins/paper-arena
```

在 Antigravity **Customizations → Plugins** 中启用 **`Paper Arena`**，然后从右侧辅助面板 **`+`** 菜单打开即可。

## 内置四层分级审稿规则速览

- **L0 跨学科铁律**：AC 硬限 `3+3`、原文精确锚定、核心立意锁（`off_axis_warning`）、黄金叙事区保护（摘要/引言开场/结论）、反防御性写作扫描、严苛版面加一删一对冲。
- **L1 五大学科范式**：工程智能长文 · CS/AI 顶会 · 光学物理测量 · 综合交叉子刊 · 实证与临床 AI。
- **L2 八大期刊透镜（按刊动态切换 0-Token 预检）**：
  - `elsevier_eswa`：Highlights 3–5 条 ≤ 85 字符、CRediT、COI、Data/Code、GenAI 声明、`\textcolor{blue}{...}` 标蓝返修
  - `ieee_transactions`：摘要 150–250 词无引用无公式、`IEEEkeywords`
  - `ai_conference`：双盲匿名泄露检测、`Limitations`、`Paper Checklist`
  - `optics_letters`：4 页快报字数红线、强制 Δ ≤ 0 对冲、`Funding`
  - `optics_express`：理论-仿真-实测三角互证、`Funding`、`Data/Code`
  - `nature_subjournal`：摘要 ≤ 200 词无引用、主图自解释
  - `quant_finance`：零未来函数、幸存者偏差与交易摩擦披露
  - `biomed_clinical_ai`：患者级隔离、`IRB / 伦理` 审批、`Limitations`
- **L3 四路拍板分流**：`[1]` 等量改稿 · `[2]` 仅 Rebuttal · `[3]` 附录/局限 · `[4]` 忽略（`J`/`K` 切卡，`1`–`4` 拍板）。

## 构建、测试与开源贡献

```bash
npm install
npm run build   # 生成 dist/server.cjs + 全内联 dist/app.html
npm test        # 运行单元测试与 MCP 端到端冒烟测试
```

欢迎参考 [docs/REVIEW_RULES_HIERARCHY.md](docs/REVIEW_RULES_HIERARCHY.md) 中的 JSON Schema 提交新期刊预设 PR。

## 开源协议

[MIT](LICENSE) © [Leo-luxy](https://github.com/Leo-luxy)
