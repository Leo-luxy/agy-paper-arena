<div align="center">

<img src="docs/images/banner.svg" alt="Paper Arena for Antigravity" width="100%" />

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Antigravity-2.0%2B-0f766e.svg" alt="Antigravity 2.0+" />
  <img src="https://img.shields.io/badge/MCP%20App-Zero%20Runtime%20Deps-1d4ed8.svg" alt="MCP App Zero Runtime Deps" />
  <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Linux%20%7C%20Windows-64748b.svg" alt="Cross Platform" />
  <a href="https://www.bilibili.com/video/BV1WRUpzyEqd/"><img src="https://img.shields.io/badge/Bilibili-4K%20Demo%20Video-fb7299.svg" alt="Bilibili 4K Demo Video" /></a>
  <a href="https://www.agensi.io/r/LEOLU?to=/skills/academic-paper-arena-anti-bloat-peer-review-rebuttal&utm_source=github"><img src="https://img.shields.io/badge/Agensi-Cross--Agent%20SKILL.md-7c3aed.svg" alt="Agensi Cross-Agent SKILL.md" /></a>
</p>

<p>
  <strong>English</strong> | <a href="README.zh-CN.md">简体中文</a> · <a href="https://www.bilibili.com/video/BV1WRUpzyEqd/">Bilibili 4K Video</a> · <a href="https://leo-luxy.github.io/plugins/?tab=agy-paper-arena">Live Interactive Demo</a>
</p>

</div>

**Paper Arena** is a native **Google Antigravity 2.0 MCP App** (`@modelcontextprotocol/ext-apps`) that turns your agent into a disciplined, venue-aware **"Reviewer #2" & Area Chair**. Instead of dumping 15+ verbose, generic critiques that bloat your manuscript, Paper Arena enforces hard anti-bloat guardrails (`Major ≤ 3`, `Polish ≤ 3`), exact multi-file `.tex` quote anchoring, and a live 4-way triage board (`Edit Body` / `Rebuttal Only` / `Appendix` / `Ignore`) synchronized directly back into your agent's context.

> **Using Claude Code, Cursor, Codex CLI, Copilot, or Gemini CLI?** Get the standalone cross-agent `SKILL.md` edition (**Academic Paper Arena: Anti-Bloat Peer Review & Rebuttal**) on Agensi: **[Install Skill](https://www.agensi.io/r/LEOLU?to=/skills/academic-paper-arena-anti-bloat-peer-review-rebuttal&utm_source=github)** · **[All Skills (agensi.io/r/LEOLU)](https://www.agensi.io/r/LEOLU?to=/creators/leo-lu&utm_source=github)**

---

## Sidebar Preview

<div align="center">

**Light Mode · ESWA / Elsevier 0-Token Preflight, `\textcolor{blue}` Diff & Balance Meter**
<img src="docs/images/workbench-eswa-light.png" alt="Paper Arena ESWA Light Workbench" width="820" />

**Light Mode · L1–L2 Grouped Venue Lenses (5 Paradigms × 8 Mainstream Venues)**
<img src="docs/images/venue-lenses-light.png" alt="Paper Arena Venue Lenses Dropdown" width="820" />

**Dark Mode · IEEE Transactions Clean Mode & Anti-Defensive Writing Guardrail**
<img src="docs/images/rebuttal-guardrail-dark.png" alt="Paper Arena Dark Anti-Defensive Guardrail" width="820" />

</div>

---

## Key Features

- **L0 → L1 → L2 → L3 Hierarchical Review Rules**: Open-source 4-layer rubric covering **5 discipline paradigms** and **8 built-in venue lenses** (`elsevier_eswa`, `ieee_transactions`, `ai_conference`, `optics_letters`, `optics_express`, `nature_subjournal`, `quant_finance`, `biomed_clinical_ai`). See full specification in [docs/REVIEW_RULES_HIERARCHY.md](docs/REVIEW_RULES_HIERARCHY.md).
- **Dynamic Venue-Specific 0-Token Preflight**:
  - **Elsevier / ESWA**: `Highlights` (3–5 bullets, `≤ 85 chars`), `CRediT`, `COI`, `Data/Code`, `GenAI` declaration, plus `\textcolor{blue}{...}` revision mode.
  - **IEEE Transactions**: Abstract word budget (150–250 words), zero `\cite` / display math in abstract, `IEEEkeywords`.
  - **AI Conferences (NeurIPS/ICLR/CVPR/ACL)**: Double-blind anonymity leak check (acknowledgments & non-anonymous GitHub URLs), `Limitations`, `Paper Checklist`.
  - **Optics Letters / Express**: 4-page letter word-budget warning & `Funding/Disclosures`.
  - **Biomedical / Clinical AI**: `IRB / Ethics` compliance check.
  - **All Venues**: Orphan `\label{fig:...}` / `\label{tab:...}` reference detection.
- **5-Layer Anti-Bloat Guardrails**:
  1. Hard Zod schema caps (`majorItems ≤ 3`, `polishItems ≤ 3`).
  2. Multi-file `.tex` (`\input` / `\include`) exact `verbatimQuote` verification — hallucinated quotes are rejected server-side.
  3. 1-sentence **Core Thesis lock** (`off_axis_warning` auto-routes off-scope critiques to `Rebuttal Only`).
  4. Protected golden sections (`Abstract`, `Intro lead`, `Conclusion`) + anti-defensive phrasing detector.
  5. Paired `trimCandidate` swap cuts for net-word balancing (`Balance Meter`).
- **Round-2 Re-Review With Decision Memory**: Click **`改后复审` (Re-Review)** after editing `.tex` — automatically reloads disk files, verifies accepted `edit_body` fixes, respects locked `rebuttal_only` / `ignore` boundaries (no moving goalposts), and allows `Major 0/3` when submission-ready.
- **Triple Context-Sync Loop**: Real-time `app.updateModelContext` on every decision click, active `app.sendMessage` dispatch (`Push Diff` / `Export Rebuttal`), and persistent JSON state readable via `arena_open`.
- **Orthogonal Coupling With Antigravity**: Citation verification delegates to `citation-checker`, edits trigger native `edit_file` diffs, and matrices export as annotatable Artifacts.

---

## Installation

Pre-built self-contained bundles (`dist/server.cjs` and `dist/app.html`) are committed for zero-dependency setup:

```bash
git clone https://github.com/Leo-luxy/agy-paper-arena.git ~/.gemini/config/plugins/paper-arena
```

Enable **`Paper Arena`** under **Customizations → Plugins**, then open **Paper Arena** from the Auxiliary Pane **`+`** menu.

---

## MCP Tools (Model-Visible)

| Tool | Description |
| :--- | :--- |
| `arena_open` | Open or inspect the Paper Arena workbench and latest user triage decisions. |
| `arena_lock_context` | Load `.tex` / `.md` / `.pdf` manuscript, run 0-Token preflight, lock `coreThesis` & `venueId`. |
| `arena_publish_review` | Submit AC-pruned cards (`Major ≤ 3`, `Polish ≤ 3`) with server-side anchor & guardrail checks. |
| `arena_export_artifact` | Export *Point-by-Point Rebuttal Matrix* or *Critical Reading Outline* Markdown. |

---

## Development & Testing

```bash
npm install
npm run build   # Builds dist/server.cjs + self-contained dist/app.html
npm test        # Runs unit & MCP stdio end-to-end tests
```

To contribute a new built-in journal preset, follow the schema in [docs/REVIEW_RULES_HIERARCHY.md](docs/REVIEW_RULES_HIERARCHY.md).

## License

[MIT](LICENSE) © [Leo-luxy](https://github.com/Leo-luxy)
