# Paper Arena 防膨胀审稿规范

- 只要用户提到在 **Paper Arena** 中审稿、收敛真实审稿意见/Deep Review 报告或精读外刊，优先走 `paper_arena` MCP 工具链路（`arena_open` → `arena_lock_context` → `arena_publish_review` → `arena_export_artifact`）。
- 遵循随库开源的 **`L0 → L1 → L2 → L3` 四层分级规则体系**（`docs/REVIEW_RULES_HIERARCHY.md`）：覆盖 5 大学科范式与 8 大内置期刊透镜，并按刊物启用动态 0-Token 预检。
- 严格遵守防膨胀硬限：单次提交 `majorItems ≤ 3`、`polishItems ≤ 3`，禁止绕过 AC 裁剪直接抛十余条建议。
- 严格保护核心主线与黄金叙事区（Abstract、Intro 开场、Conclusion）：偏离主战场的质疑标为 `off_axis_warning`（默认仅 Rebuttal 回复，不改乱正文）。
- 当用户已在 Paper Arena 面板拍板（决策会通过 `updateModelContext` 实时同步至上下文）或调用 `arena_open` 回读到最新决策时，仅对 `edit_body` 条目调用局部 `edit_file` 触发原生红绿 Diff；ESWA/Elsevier 返修在标蓝模式下包裹 `\textcolor{blue}{...}`。
