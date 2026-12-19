# Paper Arena 四层分级审稿规则体系规范（`L0 → L1 → L2 → L3`）

> 本规范随 `agy-paper-arena` 开源代码库一起维护与分发，定义了一套面向 **LaTeX (`.tex`) 多文件科研手稿**、可跨学科扩展且内置**防膨胀护栏**的审稿规则体系。

---

## 一、设计哲学与横向架构对比

学术论文审稿工具的核心矛盾，不是“模型能不能挑出更多毛病”，而是：**如何在有限版面与清晰主线下，挑出真正决定录用/拒稿的少数核心缺陷，避免把论文改得头重脚轻、充满防御性废话。**

### 与 Antigravity 官方审稿能力及 GitHub 高星开源项目的横向对比

| 维度 | Antigravity 官方 (`citation-checker` + `Citations Viewer` + IDE Diff) | `SakanaAI/AI-Scientist` | `OpenReviewer` / `Reviewer2` | `AgentLaboratory` | `gpt_academic` | **Paper Arena（本插件）** |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **核心职责** | 引文 DOI 元数据核验、被引全文事实支撑度（Claim Entailment）、最终文件 Diff 审阅 | 全自动科研生成闭环中的内部反思评分（`num_reflections`） | 模拟顶会审稿人生成多维 Concerns Table | 研究全流程 Critic 阶段门控 | 通用 PDF/LaTeX 润色翻译与批注对话 | **期刊特化审稿收敛 + 防膨胀拍板台 + Rebuttal 分流** |
| **建议数量控制** | 不限制 | 多轮反思长文 | 通常输出 8–15 条清单 | 偏全量检查 | 无硬限，容易冗长 | **Schema 硬限：`Major ≤ 3`、`Polish ≤ 3`** |
| **原文行级硬校验** | 支持被引论文全文高亮 | 弱（多为整篇上下文） | 文本引用无强制校验 | 依赖代码/文档路径 | 无校验，易幻觉 | **服务端跨 `\input` 精确锚定，未命中直接拒绝上屏** |
| **防膨胀 & 反防御护栏** | 无 | 无 | 无 | 无 | 无 | **五重护栏 + 黄金叙事区保护 + 字数对冲 `trimCandidate`** |
| **期刊特化 0-Token 预检** | 专注文献真实性 | 主要面向 ML 顶会 | 主要面向 AI 会议 | 主要面向 CS 实验 | 通用 Prompt 模板 | **8 大主流期刊/会议动态预检（ESWA/IEEE/OL/OE/顶会/子刊/量化/临床 AI）** |
| **与编辑器/Rebuttal 耦合** | 原生文件 Diff & Artifact | 自动重写脚本 | 独立文本报告 | 自动迭代代码 | 复制粘贴 Web UI | **四路拍板实时同步 Agent 上下文 + Elsevier 标蓝局部 Diff + Rebuttal 矩阵导出** |

> **协作关系**：Paper Arena 不重复造轮子，而是与 Antigravity 官方工具**正交耦合**：引文真伪一键交给 `citation-checker`，代码/正文落盘走原生 `edit_file` Diff，导出报告走可批注 Artifact。

---

## 二、四层分级审稿规则体系

```mermaid
flowchart TD
    L0["L0: 跨学科通用铁律与五重防膨胀宪章 (不可绕过)"] --> L1["L1: 5 大学科与体裁范式 (叙事重心 / 篇幅预算 / 统计标准)"]
    L1 --> L2["L2: 8 大目标期刊/会议特化透镜 (盲制 / 0-Token 预检 / 秒拒红线)"]
    L2 --> L3["L3: 四路拍板分流动作 (1 改稿 / 2 仅 Rebuttal / 3 附录局限 / 4 忽略)"]
```

### L0：跨学科通用铁律与五重防膨胀宪章（全刊强制生效）

| 编号 | 规则名称 | 强制机制（服务端 / 协议层） |
| :--- | :--- | :--- |
| `L0-1` | **AC 建议数量硬上限** | `arena_publish_review` 使用 Zod 硬校验 `majorItems ≤ 3`、`polishItems ≤ 3`，次要细节一律折叠进 `nitpicks`。 |
| `L0-2` | **原文精确锚定（防幻觉）** | 所有卡片必须携带在主 `.tex` 或任意 `\input`/`\include` 子文件中真实存在的 `verbatimQuote`，未命中直接拒收。 |
| `L0-3` | **核心立意主线锁（Anti-Drift）** | 开审前锁定 1 句话 `coreThesis`（核心主张、主战场指标、不争夺维度）；偏离主战场的质疑标为 `off_axis_warning`，默认锁定 **`仅 Rebuttal`**。 |
| `L0-4` | **黄金叙事区保护（防头重脚轻）** | 对 `Abstract`、`Intro 开场`、`Conclusion` 三个高敏感区，若建议净增字数 `> 20` 词，自动触发 `top_heavy` 预警并默认改为 **`仅 Rebuttal`**。 |
| `L0-5` | **反防御性写作扫描** | 正则扫描“遗憾的是 / 效果有限 / 仍明显落后 / unfortunately our method / clearly inferior”等自我削弱词，触发 `defensive_patch` 黄灯提醒。 |
| `L0-6` | **严苛版面加一删一对冲** | 在 `strict_zero`（快报/子刊）模式下，任何净增 `> 15` 词的建议若未配对 `trimCandidate`（同章节可删冗余句），触发 `swap_required` 预警。 |

---

### L1：五大学科与体裁范式

| `categoryId` | 学科体裁大类 | 核心叙事重心 | 默认字数预算策略 | 代表性统计/证据门槛 |
| :--- | :--- | :--- | :--- | :--- |
| `cat_engineering_ai` | 智能系统与工程应用长文 | 系统定位、机理协同、工程/管理决策闭环 | `balanced`（净增 ≤ +80 词） | 多随机种子均值±标准差、显著性检验、FLOPs/延迟 |
| `cat_cs_conference` | 计算机与 AI 双盲顶会 | 锋利 Novelty 边界、SOTA 公平对标、机制消融 | `page_cap_appendix`（净增 ≤ +40 词，证明移附录） | 同算力/同协议对比、双盲匿名、Checklist |
| `cat_optics_physics` | 光学、物理与精密测量 | 物理因果闭环、标定参数与理论-仿真-实测互证 | 快报 `strict_zero`（Δ ≤ 0）；长文 `balanced`（≤ +80） | 波长/SNR/分辨率/误差棒、光路可复现 |
| `cat_multidisciplinary` | 高影响综合与交叉子刊 | 跨学科可读性、主图独立叙事、普适规律提炼 | `strict_zero`（Δ ≤ 0） | 摘要无引用无私缩写、主图自解释、开放数据 |
| `cat_empirical_biomed` | 量化金融与生物医学实证 | 零数据泄露、严格样本外/外部队列验证、合规声明 | `balanced`（净增 ≤ +80 词） | 交易摩擦/退市幸存者偏差；患者级划分/IRB/95% CI |

---

### L2：八大主流期刊 / 会议特化透镜详表

| ID | 目标刊物 / 会议家族 | 所属 L1 | 审稿盲制 | 0-Token 静态预检指标 | 典型编辑部秒拒红线（Desk-Reject Triggers） | 审稿人 #2 高频攻击点 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `elsevier_eswa` | **Elsevier 智能与工程应用**<br>*(ESWA / KBS / EAAI / InfoFusion)* | 工程智能长文 | 双盲 / 单盲 | `Highlights` (3–5 条 ≤85 字符)、`CRediT`、`COI`、`Data/Code`、`GenAI 声明`、孤儿图表 | 纯黑盒 A+B 拼接无智能系统决策闭环；Highlights 超 85 字符；缺失 CRediT/COI/AI 声明 | 单次跑分无显著性检验（Wilcoxon/Friedman）、缺参数量与推理耗时、教科书公式堆砌 |
| `ieee_transactions` | **IEEE Transactions 长文**<br>*(TSP / TIM / TNNLS / TCYB)* | 工程智能长文 | 单盲审稿 | 摘要词数 (150–250)、摘要纯净度（无引用/公式）、`IEEEkeywords`、孤儿图表、`Data/Code` | 摘要超 250 词或嵌引用/公式；缺失 `IEEEkeywords`；无硬件/实测验证 | 符号量纲未首次定义、定理假设边界含糊、复杂度与实时性缺失 |
| `ai_conference` | **AI 与计算机顶会**<br>*(NeurIPS / ICLR / CVPR / ACL / ICML)* | CS/AI 顶会 | 双盲审稿 | **双盲匿名泄露**（致谢/裸 GitHub 链）、`Limitations`、`Checklist`、`Data/Code`、孤儿图表 | 匿名信息泄露；漏附 `Paper Checklist` 或 `Limitations`；正文超页 | 与最新并发工作 Novelty 区分不清、基线预算不公平、关键消融缺失 |
| `optics_letters` | **光学与工程快报**<br>*(Optics Letters / IEEE PTL / SPL)* | 光学物理测量 | 单盲快报 | 摘要词数 (80–150)、快报总词数红线、`Funding/Disclosures`、孤儿图表 | 超 4 页排版死线（含参考文献）；缺少关键标定参数 | 引言综述冗长、物理机制停留在定性描述、缺误差棒与 SNR |
| `optics_express` | **光电与光学长文**<br>*(Optics Express / Photonics Research / JLT)* | 光学物理测量 | 单盲审稿 | 摘要词数 (100–180)、`Funding/Disclosures`、`Data/Code`、孤儿图表 | 仅放孤立仿真无实测或公差分析；缺失资助/数据声明 | 装置标定细节不足以复现、仿真与实测偏差未定量剖析 |
| `nature_subjournal` | **高影响综合与交叉子刊**<br>*(Nature Comms / Light: Sci. & Appl.)* | 综合交叉子刊 | 可选双盲 | 摘要词数 (120–200)、摘要纯净度（无引用）、`Data/Code`、`COI`、孤儿图表 | 摘要超 200 词或塞满小同行私有缩写；主图无法独立叙事 | 创新局限在局部工程调参、缺乏跨领域普适机理 |
| `quant_finance` | **量化金融与数据实证**<br>*(Quantitative Finance / FinTech / Empirical)* | 实证与临床 AI | 双盲审稿 | 摘要词数 (100–220)、`Data/Code`、`COI`、孤儿图表 | 未来函数（Look-ahead Bias）或全样本标准化泄露；未披露成本 | 幸存者偏差（退市/停牌）、缺双边手续费/滑点/换手率敏感性 |
| `biomed_clinical_ai` | **生物医学与临床智能**<br>*(MedIA / IEEE JBHI / Nature Medicine)* | 实证与临床 AI | 双盲 / 单盲 | **`IRB / 伦理声明`**、`Data/Code`、`COI`、`Limitations`、孤儿图表 | 缺失 IRB 伦理审批编号；切片级划分致患者数据泄露 | 缺 AUROC 95% 置信区间与校准曲线、缺跨中心外部队列验证 |

---

### L3：四路拍板分流路由矩阵

| 快捷键 | 处置动作 | 适用条件 | 正文改动 | 对 Agent 的后续动作 |
| :---: | :--- | :--- | :---: | :--- |
| **`1`** | **等量改稿 (`edit_body`)** | 直击核心缺陷、位于正文/实验/方法区且已核验 `verbatimQuote` | 有（建议配 `trimCandidate` 对冲） | 调用 `edit_file` 触发原生红绿 Diff（Elsevier 模式自动包裹 `\textcolor{blue}{...}`） |
| **`2`** | **仅 Rebuttal (`rebuttal_only`)** | 审稿人误读、偏离主战场 (`off_axis_warning`) 或会破坏黄金叙事区 (`top_heavy`) | **0 词** | 不碰 `.tex` 正文，仅写入礼貌、坚定的逐条 Rebuttal 回复矩阵 |
| **`3`** | **附录 / 局限 (`appendix_todo`)** | 有价值但繁琐的推导、敏感性附加表、或需补跑的长周期实验 | **0 词** | 记入待办 / Appendix 分流清单，正文仅保留一句话索引 |
| **`4`** | **忽略 (`ignore`)** | 低价值主观偏好、与本稿定位无关的苛求 | **0 词** | 从修改计划与导出矩阵中剔除 |

---

## 三、开源扩展指南：如何新增自定义期刊透镜

任何用户或贡献者都可以通过两种方式扩展自己的目标刊物：

1. **会话/本机快速持久化（免改源码）**：在 Paper Arena 顶部期刊选择器底部输入刊名点击「使用」，或让 Agent 在调用 `arena_lock_context` 时传入 `customVenueProfile`，规则自动保存至 `${PLUGIN_DATA}/venues.json`。
2. **向开源仓库提交 PR（贡献内置预设）**：在 `src/venues.mjs` 的 `BUILTIN_VENUES` 中追加对象，并确保包含以下字段：

```js
{
  id: 'my_journal_id',                   // 全局唯一小写 snake_case
  categoryId: 'cat_engineering_ai',      // 归属 L1 大类（见 DISCIPLINE_CATEGORIES）
  categoryLabel: '工程智能长文',
  shortLabel: 'MyJournal',               // 选择器紧凑徽章
  cleanTitle: 'My Journal Full Name (MJ)', // 括号须严格配对
  name: 'My Journal Full Name (MJ)',
  peerReviewModel: 'double_anonymous',   // 'double_anonymous' | 'single_anonymous' | 'open_review'
  peerReviewBadge: '双盲审稿',
  isBuiltin: true,
  wordBudgetMode: 'balanced',            // 'strict_zero' | 'balanced' | 'page_cap_appendix'
  maxNetWords: 80,                       // strict_zero 建议设为 0
  abstractRange: [150, 250],
  pageLimitHint: '简要说明版面预算与核心导向',
  defaultRevisionStyle: 'clean',         // 'elsevier_blue' | 'clean'
  supportsHighlightsCheck: false,
  preflightProfile: ['abstract_len', 'abstract_clean', 'data', 'coi', 'uncited_media'],
  rhetoricPreference: '一句话总结修辞偏好',
  deskRejectTriggers: ['秒拒红线 1', '秒拒红线 2'],
  redlines: ['核心审稿红线 1', '核心审稿红线 2'],
  detectPatterns: [/My Journal Full Name/i],
}
```

运行 `npm run build && npm test` 验证所有括号平衡、预检规则与 MCP 端到端测试通过后即可提交 PR。
