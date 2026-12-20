# Paper Arena 防膨胀审稿规范

- 只要用户提到在 **Paper Arena** 中审稿、收敛真实审稿意见/Deep Review 报告或精读外刊，优先走 `paper_arena` MCP 工具链路（`arena_open` → `arena_lock_context` → `arena_publish_review` → `arena_export_artifact`）。
- 遵循随库开源的 **`L0 → L1 → L2 → L3` 四层分级规则体系**（`docs/REVIEW_RULES_HIERARCHY.md`）：覆盖 5 大学科范式与 8 大内置期刊透镜，并按刊物启用动态 0-Token 预检。
- 严格遵守防膨胀硬限：单次提交 `majorItems ≤ 3`、`polishItems ≤ 3`，禁止绕过 AC 裁剪直接抛十余条建议。
- 严格保护核心主线与黄金叙事区（Abstract、Intro 开场、Conclusion）：偏离主战场的质疑标为 `off_axis_warning`（默认仅 Rebuttal 回复，不改乱正文）。
- 未粘贴真实审稿信时，默认按面向作者的「投稿前自查修改」口吻撰写诊断与备忘说明（严禁套用回复审稿人模板）；仅在用户粘贴审稿信时切入 Rebuttal 回复口吻。
- 仅在用户明确点击确认（`1–4` / `采纳全部建议` / 勾选删减）后通过 `updateModelContext` 同步决策上下文；当调用 `arena_publish_review` 发布完成后，顺手再调用一次 `arena_open`（传入相同 `conversationId`）主动刷新已打开的右侧面板；当回读到最新决策时，仅对 `edit_body` 条目调用局部 `edit_file` 触发原生红绿 Diff；ESWA/Elsevier 返修在标蓝模式下包裹 `\textcolor{blue}{...}`。
