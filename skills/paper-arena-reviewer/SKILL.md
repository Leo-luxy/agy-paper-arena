---
name: paper-arena-reviewer
description: >-
  使用 Paper Arena MCP App 对科研手稿（支持 ESWA/Elsevier、IEEE Trans.、NeurIPS/ICLR/CVPR、Optics Letters/Express、Nature 子刊、量化实证、生物医学 AI 等 8 大透镜与 .tex 多文件工程）执行四层分级防膨胀审稿、真实审稿信收敛分流与外刊批判性精读。
---

# Paper Arena 四层分级防膨胀审稿协议（`L0 → L1 → L2 → L3`）

完整分级规则与自定义扩展规范见插件源码库 `docs/REVIEW_RULES_HIERARCHY.md`。

## 核心流程（严禁跳过）

1. **打开并锁定上下文**：
   - 先调用 `arena_open` 与 `arena_lock_context`，加载主手稿路径（如 `main.tex`），确认 `L2 venueId`（支持 8 大预设：`elsevier_eswa` / `ieee_transactions` / `ai_conference` / `optics_letters` / `optics_express` / `nature_subjournal` / `quant_finance` / `biomed_clinical_ai`；`.tex` 使用 `elsarticle`/`cas-sc`/`cas-dc` 自动采用 `elsevier_eswa`）。
   - 用 1 句话锁定 `coreThesis`（核心主张 `claim`、主战场指标 `primaryMetric`、不争维度 `nonGoals`）。
2. **四视角暗审 + 领域主席（AC）硬裁剪**：
   - 对照 **L0 通用铁律 + L1 学科范式 + L2 刊物红线与 0-Token 预检项**，完成暗审扫描：🧪 基线与统计显著性漏洞、📐 方法边界假设与冷读者断层、🎯 反防御性心虚表述（联动 `research-writing-skill`）、🏛️ 目标期刊秒拒红线。
   - AC 合并去重：**硬限 `majorItems` ≤ 3 条、`polishItems` ≤ 3 条**，次要问题折叠进 `nitpicks`。
3. **精准原文锚定与防膨胀替换**：
   - 每条卡片必须复制手稿中 **100% 精确存在** 的 `verbatimQuote`；
   - 若提出 `proposedRewrite`，严禁向 **Abstract / Intro 开场 / Conclusion** 塞免责声明补丁，禁止使用“遗憾的是/效果有限/unfortunately our method...”等自我削弱词；
   - 严苛限页期刊（或需补充实验参数）务必配对同章节冗余过程句作为 `trimCandidate` 对冲净字数。
4. **发布上屏、实时上下文回读与精准落地**：
   - 调用 `arena_publish_review` 上屏；若服务端因超限、未命中原文锚点而拒绝，按报错精准修正后重试。
   - 用户在面板点击 `1–4` 拍板后，决策会通过 `updateModelContext` **自动实时同步到当前会话上下文**；用户也可以随时直接说“按我选好的改”。
   - 仅对拍板为 `edit_body` 的条目调用 `edit_file` 弹出原生红绿 Diff（若 `revisionStyle="elsevier_blue"` 则用 `\textcolor{blue}{...}` 标蓝），并按需调用 `arena_export_artifact` 导出 Rebuttal 矩阵或组会大纲。
5. **改后再次审稿（二轮复审协议）**：
   - 当用户修改 `.tex` 后点击 **`改后复审`** 或在对话中要求“再审一次 / 复审 / 看看改得怎么样”时：先调用 `arena_open` 读取上一轮拍板记录，再调用 `arena_lock_context` 重读磁盘最新 `.tex`。
   - 重点核验上一轮拍板为 `edit_body` 的位置是否改到位且未引入新破绽；**绝对尊重**用户已锁定为 `rebuttal_only` / `ignore` 的边界问题（严禁翻旧账重复施压）。
   - **禁止移动球门凑数**：若重大硬伤均已解决，允许直接提交 `majorItems: []`（宣布达到投稿/返修就绪状态），仅保留真正遗留的问题。
