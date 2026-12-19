import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  ArenaStateStore,
  buildLiveContextSummary,
  computeBalanceMeter,
  isUuidConversationId,
  resolveBrainDir,
  resolveDataDir,
  resolveRootConversationId,
  sanitizeSessionId,
} from './state.mjs';
import {
  countProseWords,
  loadManuscript,
  locateQuoteInManuscript,
  scanGuardrailWarnings,
} from './tex_analyzer.mjs';
import { getVenueById, saveCustomVenue } from './venues.mjs';

const APP_URI = 'ui://paper-arena/app.html';
const MIME_TYPE = 'text/html;profile=mcp-app';

function getRootDir() {
  if (typeof __dirname !== 'undefined') {
    return resolve(__dirname, '..');
  }
  return resolve(dirname(fileURLToPath(import.meta.url)), '..');
}

function getAppHtmlPath() {
  if (process.env.PAPER_ARENA_APP_HTML?.trim()) {
    return resolve(process.env.PAPER_ARENA_APP_HTML.trim());
  }
  return join(getRootDir(), 'dist', 'app.html');
}

function pickConvId(args, extra) {
  const candidate = String(
    args?.conversationId ||
      extra?._meta?.['antigravity.google/conversation_id'] ||
      process.env.PAPER_ARENA_CONVERSATION_ID ||
      ''
  ).trim();
  if (!candidate) return 'workspace_draft';
  if (isUuidConversationId(candidate)) {
    return resolveRootConversationId(candidate, resolveBrainDir());
  }
  return sanitizeSessionId(candidate);
}

/**
 * 若新拉起会话尚未同步手稿上下文，但 workspace_draft 中已加载有效手稿，自动继承防止竞态。
 */
function hydrateFromDraftIfNeeded(store, session, convId) {
  if (convId === 'workspace_draft' || session.manuscriptPath?.trim()) return session;
  const draftPath = store.getSessionPath('workspace_draft');
  if (!existsSync(draftPath)) return session;
  const draft = store.loadSession('workspace_draft');
  if (!draft.manuscriptPath?.trim()) return session;
  const merged = {
    ...draft,
    conversationId: convId,
    coreThesis: { ...(draft.coreThesis || { claim: '', primaryMetric: '', nonGoals: '' }) },
    sections: Array.isArray(draft.sections) ? [...draft.sections] : [],
    majorItems: Array.isArray(draft.majorItems) ? draft.majorItems.map((c) => ({ ...c })) : [],
    polishItems: Array.isArray(draft.polishItems) ? draft.polishItems.map((c) => ({ ...c })) : [],
    nitpicks: Array.isArray(draft.nitpicks) ? draft.nitpicks.map((n) => ({ ...n })) : [],
    preflight: draft.preflight ? { ...draft.preflight } : null,
    readingHighlights: draft.readingHighlights ? { ...draft.readingHighlights } : null,
  };
  store.saveSession(merged);
  return merged;
}

function summarizeArena(snap) {
  const s = snap.session;
  const v = snap.activeVenue;
  const b = snap.balance;
  if (!s.manuscriptPath && s.majorItems.length === 0 && s.polishItems.length === 0) {
    return `Paper Arena 已就绪（当前期刊透镜：${v.shortLabel} · ${v.categoryLabel || ''}）。请先加载 .tex / .md / .pdf 手稿。`;
  }
  const base = [
    `Paper Arena [${s.mode === 'reading' ? '外刊精读' : '手稿攻防'}] · 期刊透镜：${v.shortLabel} (${v.peerReviewBadge || ''})`,
    s.manuscriptPath ? `手稿：${s.manuscriptPath}（净散文约 ${s.manuscriptTotalWords} 词）` : '手稿：未指定',
    `卡片：Major ${s.majorItems.length}/3 · Polish ${s.polishItems.length}/3 · Nitpicks ${s.nitpicks.length}`,
    `膨胀均衡仪：正文修改 ${b.editBodyCount} 处（净变化 ${b.netDeltaWords >= 0 ? '+' : ''}${b.netDeltaWords} 词 / 预算 ${b.maxNetWords} 词，${b.label}）· 仅 Rebuttal ${b.rebuttalOnlyCount} 处`,
  ];
  const liveCtx = snap.contextSyncSummary || buildLiveContextSummary(s, v, b);
  if (liveCtx) {
    const decisionLines = liveCtx.split('\n').slice(3);
    if (decisionLines.length > 0) {
      base.push('当前拍板状态：', ...decisionLines);
    }
  }
  return base.join('\n');
}

const DecisionEnum = z.enum(['edit_body', 'rebuttal_only', 'appendix_todo', 'ignore']);

const TrimCandidateSchema = z.object({
  verbatimQuote: z.string().min(1).describe('同章节内可删减的冗余过程句或教科书背景句（须原文精确匹配）'),
  reason: z.string().min(1).describe('为何可以安全删减以对冲新增字数'),
});

const ReviewCardInputSchema = z.object({
  id: z.string().optional(),
  perspective: z
    .enum(['baseline', 'method_boundary', 'anti_defensive', 'venue_redline', 'reading_insight'])
    .default('venue_redline')
    .describe('审稿视角'),
  title: z.string().min(1).max(120).describe('一句话直击要害的标题'),
  critique: z.string().min(1).max(800).describe('精确质疑点或精读洞察'),
  verbatimQuote: z.string().min(1).describe('原文精确引用片段（服务端将核验存在性与行号）'),
  proposedRewrite: z.string().default('').describe('最小替换改稿草稿（可选，留空表示仅在 Rebuttal 回复）'),
  rebuttalDraft: z.string().default('').describe('礼貌、坚定且不卑不亢的 Rebuttal 回复草稿'),
  suggestedDecision: DecisionEnum.optional().describe('建议默认分流决策'),
  thesisImpact: z
    .enum(['core_aligned', 'minor_clarification', 'off_axis_warning'])
    .default('core_aligned')
    .describe('与核心立意主战场的关系'),
  trimCandidate: TrimCandidateSchema.optional().describe('对冲删减候选（严苛版面或需补实验细节时配对）'),
});

const NitpickSchema = z.object({
  id: z.string().optional(),
  title: z.string().min(1).max(160),
  detail: z.string().max(400).default(''),
  location: z.string().max(120).default(''),
});

function buildCardRecord(raw, bucket, idx, manuscript, venue) {
  const id = raw.id || `${bucket}_${idx + 1}`;
  const loc = manuscript ? locateQuoteInManuscript(manuscript, raw.verbatimQuote) : {
    found: false,
    relPath: '',
    absPath: '',
    startLine: 0,
    endLine: 0,
    sectionRole: 'body',
    sectionTitle: '',
    matchedText: raw.verbatimQuote,
    snippet: raw.verbatimQuote,
  };

  const beforeWords = countProseWords(loc.matchedText || raw.verbatimQuote);
  const hasRewrite = Boolean(raw.proposedRewrite && raw.proposedRewrite.trim());
  const afterWords = hasRewrite ? countProseWords(raw.proposedRewrite) : beforeWords;
  const actualDeltaWords = hasRewrite ? afterWords - beforeWords : 0;

  let trimCandidate = null;
  if (raw.trimCandidate && raw.trimCandidate.verbatimQuote) {
    const trimLoc = manuscript ? locateQuoteInManuscript(manuscript, raw.trimCandidate.verbatimQuote) : null;
    const wordsSaved = countProseWords(trimLoc?.matchedText || raw.trimCandidate.verbatimQuote);
    trimCandidate = {
      verbatimQuote: raw.trimCandidate.verbatimQuote,
      reason: raw.trimCandidate.reason,
      relPath: trimLoc?.relPath || '',
      startLine: trimLoc?.startLine || 0,
      endLine: trimLoc?.endLine || 0,
      found: Boolean(trimLoc?.found),
      wordsSaved,
    };
  }

  const guardrails = scanGuardrailWarnings({
    sectionRole: loc.sectionRole,
    proposedRewrite: raw.proposedRewrite,
    actualDeltaWords,
    wordBudgetMode: venue.wordBudgetMode,
    hasTrimCandidate: Boolean(trimCandidate),
    thesisImpact: raw.thesisImpact,
  });

  // 护栏强制默认分流：偏离主战场 或 头重脚轻禁区 -> 默认锁定仅 Rebuttal
  let decision = raw.suggestedDecision || (hasRewrite ? 'edit_body' : 'rebuttal_only');
  if (guardrails.offAxisWarning || guardrails.topHeavyWarning) {
    decision = 'rebuttal_only';
  }
  if (!hasRewrite && decision === 'edit_body') {
    decision = 'rebuttal_only';
  }

  return {
    id,
    bucket,
    perspective: raw.perspective,
    title: raw.title.trim(),
    critique: raw.critique.trim(),
    verbatimQuote: raw.verbatimQuote.trim(),
    proposedRewrite: raw.proposedRewrite || '',
    rebuttalDraft: raw.rebuttalDraft || '',
    thesisImpact: raw.thesisImpact,
    location: {
      found: loc.found,
      relPath: loc.relPath,
      absPath: loc.absPath,
      startLine: loc.startLine,
      endLine: loc.endLine,
      sectionRole: loc.sectionRole,
      sectionTitle: loc.sectionTitle,
      snippet: loc.snippet,
    },
    beforeWords,
    afterWords,
    actualDeltaWords,
    trimCandidate,
    useTrimCandidate: Boolean(trimCandidate && venue.wordBudgetMode === 'strict_zero' && actualDeltaWords > 0),
    guardrails,
    decision,
    userTouched: false,
  };
}

function decisionLabel(decision) {
  switch (decision) {
    case 'edit_body':
      return '✂️ 等量替换正文';
    case 'rebuttal_only':
      return '🛡️ 仅 Rebuttal 回复（不碰正文）';
    case 'appendix_todo':
      return '🧪 附录 / 待补实验';
    case 'ignore':
    default:
      return '🗑️ 忽略';
  }
}

function buildRebuttalMarkdown(session, venue, balance) {
  const cards = [...session.majorItems, ...session.polishItems];
  const lines = [
    `# Point-by-Point Rebuttal 对照矩阵`,
    '',
    `- **目标期刊透镜**：${venue.name}`,
    `- **手稿文件**：\`${session.manuscriptPath || '未指定'}\`（${session.manuscriptFormat || 'tex'} · 净散文约 ${session.manuscriptTotalWords} 词）`,
    `- **核心立意锚点**：${session.coreThesis?.claim || '（未锁定）'}`,
    `- **返修标记风格**：${session.revisionStyle === 'elsevier_blue' ? 'Elsevier 标蓝模式（\\textcolor{blue}{...}）' : '纯净正文模式'}`,
    `- **膨胀均衡仪**：正文修改 **${balance.editBodyCount}** 处（净变化 **${balance.netDeltaWords >= 0 ? '+' : ''}${balance.netDeltaWords}** 词 / 预算 ${balance.maxNetWords} 词，${balance.label}） · 仅 Rebuttal **${balance.rebuttalOnlyCount}** 处 · 附录/待补 **${balance.appendixCount}** 处`,
    '',
    '## 决策总览矩阵',
    '',
    '| # | 级别 | 位置 | 质疑摘要 | 处置策略 | 净字数变化 |',
    '| --- | --- | --- | --- | --- | --- |',
  ];

  cards.forEach((c, idx) => {
    const pos = c.location?.found ? `\`${c.location.relPath}:${c.location.startLine}\`` : '未锚定';
    const delta =
      c.decision === 'edit_body'
        ? `${c.actualDeltaWords - (c.useTrimCandidate && c.trimCandidate ? c.trimCandidate.wordsSaved : 0) >= 0 ? '+' : ''}${c.actualDeltaWords - (c.useTrimCandidate && c.trimCandidate ? c.trimCandidate.wordsSaved : 0)} 词`
        : '0 词';
    lines.push(`| ${idx + 1} | ${c.bucket === 'major' ? 'Major' : 'Polish'} | ${pos} | ${c.title.replace(/\|/g, '/')} | ${decisionLabel(c.decision)} | ${delta} |`);
  });

  lines.push('', '## 逐条回复与最小修订明细', '');

  cards.forEach((c, idx) => {
    const pos = c.location?.found ? `${c.location.relPath}:${c.location.startLine}-${c.location.endLine}` : '全文';
    lines.push(`### ${idx + 1}. [${c.bucket === 'major' ? 'Major' : 'Polish'}] ${c.title}`);
    lines.push(`- **策略**：${decisionLabel(c.decision)}`);
    lines.push(`- **定位**：\`${pos}\`（章节角色：\`${c.location?.sectionRole || 'body'}\`）`);
    lines.push(`- **审稿质疑**：${c.critique}`);
    if (c.rebuttalDraft) {
      lines.push('', '**Response to Reviewer:**', '', `> ${c.rebuttalDraft.replace(/\n/g, '\n> ')}`);
    }
    if (c.decision === 'edit_body' && c.proposedRewrite) {
      const renderedAfter =
        session.revisionStyle === 'elsevier_blue'
          ? `\\textcolor{blue}{${c.proposedRewrite}}`
          : c.proposedRewrite;
      lines.push('', '**修改前原文：**', '```latex', c.verbatimQuote, '```');
      lines.push('**最小替换稿：**', '```latex', renderedAfter, '```');
      if (c.useTrimCandidate && c.trimCandidate) {
        lines.push(`**对冲删减项（省去 ${c.trimCandidate.wordsSaved} 词，\`${c.trimCandidate.relPath}:${c.trimCandidate.startLine}\`）：**`, '```latex', c.trimCandidate.verbatimQuote, '```');
      }
    }
    lines.push('');
  });

  if (session.preflight && venue.supportsHighlightsCheck) {
    const hl = session.preflight.highlights;
    lines.push('## Elsevier 投稿合规预检附录', '');
    lines.push(`- **Highlights**：${hl.found ? `${hl.count} 条（超 85 字符：${hl.overLimitCount} 条）` : '未检测到 \\begin{highlights}'}`);
    lines.push(`- **CRediT 作者贡献**：${session.preflight.hasCredit ? '已包含' : '待补充'}`);
    lines.push(`- **利益冲突声明**：${session.preflight.hasCompetingInterest ? '已包含' : '待补充'}`);
    lines.push(`- **数据可用性声明**：${session.preflight.hasDataAvailability ? '已包含' : '待补充'}`);
    lines.push('');
  }

  return lines.join('\n');
}

function buildReadingOutlineMarkdown(session, venue) {
  const cards = [...session.majorItems, ...session.polishItems];
  const rh = session.readingHighlights || {};
  const lines = [
    `# 外刊批判性精读与组会汇报大纲`,
    '',
    `- **参考透镜**：${venue.name}`,
    `- **文献路径**：\`${session.manuscriptPath || '未指定'}\``,
    `- **核心立意**：${session.coreThesis?.claim || '（待补充）'}`,
    '',
    '## 1. 核心破局点',
    rh.breakthrough || '（从下列关键洞察卡片提炼）',
    '',
    '## 2. 隐藏假设与基线盲区（组会提问弹药）',
    ...(cards
      .filter((c) => c.decision !== 'ignore')
      .map((c, idx) => `${idx + 1}. **${c.title}** — ${c.critique}（锚点：\`${c.location?.relPath || ''}:${c.location?.startLine || ''}\`）`)),
    '',
    '## 3. 可迁移到本课题的切入点',
    rh.transferable || '（结合实验设定与评价口径迁移）',
    '',
    '## 建议 10 页组会 PPT 结构',
    '1. 封面与一句话结论（这篇文章凭什么发该刊）',
    '2. 问题痛点与现有方法盲区',
    '3. 核心方法框架（仅讲破局模块，砍掉教科书公式）',
    '4. 关键实验结果与统计显著性',
    '5. 消融与计算开销（参数量 / 延迟 / 权衡）',
    '6. 批判性拆解：隐藏假设与基线漏洞（本组可提问点）',
    '7. 对本课题的可迁移启示与下一步验证计划',
    '',
  ];
  return lines.join('\n');
}

function buildEditInstructionPayload(session, venue) {
  const edits = [...session.majorItems, ...session.polishItems].filter(
    (c) => c.decision === 'edit_body' && c.proposedRewrite.trim()
  );
  if (edits.length === 0) {
    return '当前没有勾选「等量替换正文」的卡片，无需改动 .tex 原文。';
  }
  const styleHint =
    session.revisionStyle === 'elsevier_blue'
      ? '请使用 Elsevier 返修标蓝格式 `\\textcolor{blue}{...}` 包裹修改后新增或调整的核心片段。'
      : '请保持纯净正文格式，不添加颜色标记。';

  const blocks = edits.map((c, idx) => {
    const loc = c.location?.found ? `${c.location.absPath || c.location.relPath} (L${c.location.startLine}-L${c.location.endLine})` : '请在手稿中核对位置';
    const trimBlock =
      c.useTrimCandidate && c.trimCandidate
        ? `\n  - 同步对冲删减（${c.trimCandidate.relPath}:L${c.trimCandidate.startLine}）：\`${c.trimCandidate.verbatimQuote}\``
        : '';
    return [
      `${idx + 1}. **${c.title}** — 目标文件：\`${loc}\``,
      `  - 原文片段：\`${c.verbatimQuote}\``,
      `  - 替换为：\`${c.proposedRewrite}\`${trimBlock}`,
    ].join('\n');
  });

  return [
    `请根据我在 Paper Arena 拍板的最小修改方案，使用 \`edit_file\` 对手稿进行精准局部修改（切勿扩大重写范围，以便我通过原生红绿 Diff 逐处确认）：`,
    `- 期刊透镜：${venue.shortLabel}`,
    `- 标记规范：${styleHint}`,
    '',
    ...blocks,
  ].join('\n');
}

export function createPaperArenaServer(dataDir = resolveDataDir()) {
  const store = new ArenaStateStore(dataDir);
  const server = new McpServer(
    { name: 'paper-arena', version: '1.0.0' },
    { capabilities: { resources: {}, tools: {} } }
  );

  server.registerResource(
    'paper-arena-ui',
    APP_URI,
    {
      title: 'Paper Arena 审稿人 #2 攻防台',
      description: '防膨胀科研论文审稿拍板台（ESWA/Elsevier & LaTeX 深度特化）',
      mimeType: MIME_TYPE,
      _meta: { ui: { prefersBorder: false } },
    },
    async () => {
      const htmlPath = getAppHtmlPath();
      const html = existsSync(htmlPath)
        ? readFileSync(htmlPath, 'utf-8')
        : '<!doctype html><html><body><h3>Paper Arena UI 尚未构建，请运行 npm run build。</h3></body></html>';
      return {
        contents: [
          {
            uri: APP_URI,
            mimeType: MIME_TYPE,
            text: html,
            _meta: { ui: { prefersBorder: false } },
          },
        ],
      };
    }
  );

  // ========== 模型可见工具（仅 4 个） ==========

  server.registerTool(
    'arena_open',
    {
      title: '打开 Paper Arena 审稿攻防台',
      description: '在右侧辅助面板打开或刷新 Paper Arena（科研论文防膨胀审稿拍板台，ESWA/Elsevier & .tex 特化）。支持空参数调用。',
      inputSchema: {
        conversationId: z.string().optional().describe('可选：根会话 ID'),
      },
      _meta: {
        ui: { resourceUri: APP_URI },
        'com.google.antigravity/ui': {
          entrypoints: [
            {
              type: 'aux_pane',
              title: 'Paper Arena',
              hideFloatingComposer: true,
            },
          ],
        },
      },
    },
    async (args = {}, extra) => {
      const convId = pickConvId(args, extra);
      const snap = store.getSnapshot(convId);
      return {
        content: [{ type: 'text', text: summarizeArena(snap) }],
        structuredContent: snap,
      };
    }
  );

  server.registerTool(
    'arena_lock_context',
    {
      title: '锁定审稿手稿、核心立意与期刊透镜',
      description: '加载 .tex/.md/.pdf 手稿并运行 0-Token Elsevier 预检，锁定 1 句话核心立意（Core Thesis）和目标期刊透镜（支持保存自定义期刊）。',
      inputSchema: {
        manuscriptPath: z.string().optional().describe('主手稿绝对路径（支持 .tex 多文件递归展开、.md、.pdf）'),
        mode: z.enum(['manuscript', 'reading']).optional().describe('manuscript=我的手稿自审/Rebuttal，reading=外刊精读拆解'),
        venueId: z.string().optional().describe('期刊透镜 ID，如 elsevier_eswa / ieee_transactions / ai_conference / optics_letters / optics_express / nature_subjournal / quant_finance / biomed_clinical_ai'),
        revisionStyle: z.enum(['elsevier_blue', 'clean']).optional().describe('返修格式：elsevier_blue 标蓝 或 clean 纯净'),
        coreThesis: z
          .object({
            claim: z.string().max(260),
            primaryMetric: z.string().max(180).default(''),
            nonGoals: z.string().max(240).default(''),
          })
          .optional()
          .describe('1 句话核心立意与主战场锁定'),
        customVenueProfile: z
          .object({
            id: z.string().optional(),
            shortLabel: z.string().max(20).optional(),
            name: z.string().min(1).max(120),
            wordBudgetMode: z.enum(['strict_zero', 'balanced', 'page_cap_appendix']).default('balanced'),
            maxNetWords: z.number().optional(),
            pageLimitHint: z.string().optional(),
            defaultRevisionStyle: z.enum(['elsevier_blue', 'clean']).optional(),
            supportsHighlightsCheck: z.boolean().optional(),
            rhetoricPreference: z.string().optional(),
            redlines: z.array(z.string()).max(6).default([]),
          })
          .optional()
          .describe('可选：保存并激活自定义目标期刊三维配置'),
        conversationId: z.string().optional(),
      },
      _meta: { ui: { resourceUri: APP_URI } },
    },
    async (args, extra) => {
      const convId = pickConvId(args, extra);
      const session = hydrateFromDraftIfNeeded(store, store.loadSession(convId), convId);

      if (args.mode) session.mode = args.mode;
      if (args.revisionStyle) session.revisionStyle = args.revisionStyle;
      if (args.coreThesis) {
        session.coreThesis = {
          claim: args.coreThesis.claim.trim(),
          primaryMetric: (args.coreThesis.primaryMetric || '').trim(),
          nonGoals: (args.coreThesis.nonGoals || '').trim(),
        };
      }

      if (args.customVenueProfile) {
        const saved = saveCustomVenue(dataDir, args.customVenueProfile);
        session.venueId = saved.id;
        if (!args.revisionStyle) session.revisionStyle = saved.defaultRevisionStyle;
      } else if (args.venueId) {
        session.venueId = args.venueId;
      }

      let preflightNote = '';
      if (args.manuscriptPath) {
        try {
          const ms = loadManuscript(args.manuscriptPath);
          session.manuscriptPath = ms.entryPath;
          session.manuscriptFormat = ms.format;
          session.manuscriptTotalWords = ms.totalWords;
          session.preflight = ms.preflight;
          session.sections = ms.sections;
          if (!args.venueId && !args.customVenueProfile && ms.preflight?.detectionConfidence === 'high') {
            session.venueId = ms.preflight.detectedVenueId;
            const detectedVenue = getVenueById(dataDir, session.venueId);
            if (!args.revisionStyle && detectedVenue) {
              session.revisionStyle = detectedVenue.defaultRevisionStyle;
            }
          }
          const hl = ms.preflight?.highlights;
          if (hl?.found && hl.overLimitCount > 0) {
            preflightNote = `\n⚠️ Elsevier Highlights 预检发现 ${hl.overLimitCount} 条超过 85 字符上限（位于 ${hl.file}）。`;
          }
        } catch (err) {
          return {
            isError: true,
            content: [{ type: 'text', text: `加载手稿失败：${err?.message || String(err)}` }],
          };
        }
      }

      store.saveSession(session);
      const snap = store.getSnapshot(convId);
      return {
        content: [{ type: 'text', text: `${summarizeArena(snap)}${preflightNote}` }],
        structuredContent: snap,
      };
    }
  );

  server.registerTool(
    'arena_publish_review',
    {
      title: '发布防膨胀审稿卡片（硬限 Major≤3, Polish≤3）',
      description:
        '向 Paper Arena 推送经领域主席（AC）合并裁剪后的精简审稿建议。服务端硬校验 Major≤3、Polish≤3，验证 verbatimQuote 在原文中真实存在，确定性实算 LaTeX 净散文字数变化并标记防御性补丁/头重脚轻/偏离主战场告警。',
      inputSchema: {
        summary: z.string().max(400).default('').describe('1-2 句总评'),
        majorItems: z
          .array(ReviewCardInputSchema)
          .max(3, '防膨胀硬限：majorItems 最多只允许 3 条，请先合并裁剪！')
          .describe('核心必看质疑（硬限 0–3 条）'),
        polishItems: z
          .array(ReviewCardInputSchema)
          .max(3, '防膨胀硬限：polishItems 最多只允许 3 条，请先合并裁剪！')
          .describe('高回报精修点（硬限 0–3 条）'),
        nitpicks: z
          .array(NitpickSchema)
          .max(5)
          .default([])
          .describe('默认折叠的细枝末节（最多 5 条）'),
        readingHighlights: z
          .object({
            breakthrough: z.string().max(500).default(''),
            transferable: z.string().max(500).default(''),
          })
          .optional(),
        conversationId: z.string().optional(),
      },
      _meta: { ui: { resourceUri: APP_URI } },
    },
    async (args, extra) => {
      const convId = pickConvId(args, extra);
      const session = hydrateFromDraftIfNeeded(store, store.loadSession(convId), convId);
      const venue = getVenueById(dataDir, session.venueId);

      let manuscript = null;
      if (session.manuscriptPath && existsSync(session.manuscriptPath)) {
        try {
          manuscript = loadManuscript(session.manuscriptPath);
        } catch (err) {
          return {
            isError: true,
            content: [{ type: 'text', text: `无法重读已锁定手稿进行原文校验：${err?.message || String(err)}` }],
          };
        }
      }

      // 严格校验原文锚点存在性（manuscript 模式下禁止幻觉引用）
      if (session.mode === 'manuscript' && manuscript) {
        const missing = [];
        const allIncoming = [
          ...args.majorItems.map((c, i) => ({ label: `Major #${i + 1}「${c.title}」`, c })),
          ...args.polishItems.map((c, i) => ({ label: `Polish #${i + 1}「${c.title}」`, c })),
        ];
        for (const item of allIncoming) {
          const loc = locateQuoteInManuscript(manuscript, item.c.verbatimQuote);
          if (!loc.found) {
            missing.push(`${item.label} 未在手稿中找到 verbatimQuote`);
          }
        }
        if (missing.length > 0) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: `原文锚定校验未通过，已拒绝上屏（严禁幻觉引用）：\n- ${missing.join('\n- ')}\n请对照原 .tex/.md 文件复制精确原文片段后重新调用 arena_publish_review。`,
              },
            ],
          };
        }
      }

      session.summary = args.summary || '';
      session.majorItems = args.majorItems.map((item, i) => buildCardRecord(item, 'major', i, manuscript, venue));
      session.polishItems = args.polishItems.map((item, i) => buildCardRecord(item, 'polish', i, manuscript, venue));
      session.nitpicks = (args.nitpicks || []).map((n, i) => ({
        id: n.id || `nit_${i + 1}`,
        title: n.title,
        detail: n.detail || '',
        location: n.location || '',
        decision: 'ignore',
      }));
      if (args.readingHighlights) {
        session.readingHighlights = args.readingHighlights;
      }

      store.saveSession(session);
      const snap = store.getSnapshot(convId);
      const warningNotes = [...session.majorItems, ...session.polishItems]
        .flatMap((c) => c.guardrails.warnings.map((w) => `[${c.id}] ${w.message}`));
      const warnText = warningNotes.length > 0 ? `\n护栏触发提醒：\n- ${warningNotes.join('\n- ')}` : '';
      return {
        content: [{ type: 'text', text: `${summarizeArena(snap)}${warnText}` }],
        structuredContent: snap,
      };
    }
  );

  server.registerTool(
    'arena_export_artifact',
    {
      title: '导出 Rebuttal 矩阵或精读大纲',
      description: '基于用户在看板已拍板的卡片决策，生成《Point-by-Point Rebuttal 对照矩阵》或《外刊批判性精读与组会大纲》Markdown，并可选写入指定路径。',
      inputSchema: {
        outputPath: z.string().optional().describe('可选：将生成的 Markdown 写入指定绝对路径'),
        conversationId: z.string().optional(),
      },
      _meta: { ui: { resourceUri: APP_URI } },
    },
    async (args = {}, extra) => {
      const convId = pickConvId(args, extra);
      const session = store.loadSession(convId);
      const venue = getVenueById(dataDir, session.venueId);
      const balance = computeBalanceMeter(session, venue);
      const markdown =
        session.mode === 'reading'
          ? buildReadingOutlineMarkdown(session, venue)
          : buildRebuttalMarkdown(session, venue, balance);

      let writtenPath = '';
      if (args.outputPath && args.outputPath.trim()) {
        writtenPath = resolve(args.outputPath.trim());
        mkdirSync(dirname(writtenPath), { recursive: true });
        writeFileSync(writtenPath, markdown, 'utf-8');
        session.lastExportPath = writtenPath;
        store.saveSession(session);
      }

      return {
        content: [
          {
            type: 'text',
            text: writtenPath ? `已导出至 ${writtenPath}\n\n${markdown}` : markdown,
          },
        ],
        structuredContent: {
          ...store.getSnapshot(convId),
          exportedMarkdown: markdown,
          writtenPath,
        },
      };
    }
  );

  // ========== 前端专属隐藏工具（visibility: ['app']） ==========

  server.registerTool(
    'app_get_state',
    {
      title: '读取 Paper Arena 当前状态',
      inputSchema: { conversationId: z.string().optional() },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args = {}, extra) => {
      const convId = pickConvId(args, extra);
      const snap = store.getSnapshot(convId);
      return { content: [{ type: 'text', text: 'ok' }], structuredContent: snap };
    }
  );

  server.registerTool(
    'app_load_manuscript',
    {
      title: '选择或加载手稿文件',
      inputSchema: {
        filePath: z.string().optional().describe('手动输入绝对路径；留空则在 macOS 呼出系统文件选择框'),
        conversationId: z.string().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args = {}, extra) => {
      const convId = pickConvId(args, extra);
      let chosenPath = (args.filePath || '').trim();

      if (!chosenPath) {
        if (process.platform === 'darwin') {
          try {
            chosenPath = await new Promise((resolvePromise) => {
              execFile(
                'osascript',
                [
                  '-e',
                  'try',
                  '-e',
                  'POSIX path of (choose file with prompt "选择手稿文件（.tex / .md / .pdf）" of type {"tex","md","markdown","pdf","txt"})',
                  '-e',
                  'on error',
                  '-e',
                  'return ""',
                  '-e',
                  'end try',
                ],
                { timeout: 60000 },
                (err, stdout) => {
                  if (err) return resolvePromise('');
                  resolvePromise(String(stdout || '').trim());
                }
              );
            });
          } catch {
            chosenPath = '';
          }
        }
        if (!chosenPath) {
          return {
            content: [{ type: 'text', text: 'cancelled' }],
            structuredContent: { ...store.getSnapshot(convId), cancelled: true },
          };
        }
      }

      try {
        const ms = loadManuscript(chosenPath);
        const session = store.loadSession(convId);
        session.manuscriptPath = ms.entryPath;
        session.manuscriptFormat = ms.format;
        session.manuscriptTotalWords = ms.totalWords;
        session.preflight = ms.preflight;
        session.sections = ms.sections;
        if (ms.preflight?.detectionConfidence === 'high') {
          session.venueId = ms.preflight.detectedVenueId;
          const v = getVenueById(dataDir, session.venueId);
          session.revisionStyle = v.defaultRevisionStyle;
        }
        store.saveSession(session);
        return {
          content: [{ type: 'text', text: 'ok' }],
          structuredContent: { ...store.getSnapshot(convId), loaded: true },
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `加载失败：${err?.message || String(err)}` }],
        };
      }
    }
  );

  server.registerTool(
    'app_reload_manuscript',
    {
      title: '0-Token 重读磁盘最新手稿并刷新预检',
      inputSchema: {
        conversationId: z.string().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args = {}, extra) => {
      const convId = pickConvId(args, extra);
      const session = store.loadSession(convId);
      if (!session.manuscriptPath) {
        return {
          isError: true,
          content: [{ type: 'text', text: '尚未加载任何手稿文件。' }],
        };
      }
      try {
        const ms = loadManuscript(session.manuscriptPath);
        session.manuscriptFormat = ms.format;
        session.manuscriptTotalWords = ms.totalWords;
        session.preflight = ms.preflight;
        session.sections = ms.sections;
        store.saveSession(session);
        return {
          content: [{ type: 'text', text: 'ok' }],
          structuredContent: { ...store.getSnapshot(convId), reloaded: true },
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `重读手稿失败：${err?.message || String(err)}` }],
        };
      }
    }
  );

  server.registerTool(
    'app_update_settings',
    {
      title: '更新看板设置',
      inputSchema: {
        mode: z.enum(['manuscript', 'reading']).optional(),
        venueId: z.string().optional(),
        revisionStyle: z.enum(['elsevier_blue', 'clean']).optional(),
        coreThesis: z
          .object({
            claim: z.string().max(260),
            primaryMetric: z.string().max(180).default(''),
            nonGoals: z.string().max(240).default(''),
          })
          .optional(),
        reviewerInput: z.string().max(40000).optional(),
        conversationId: z.string().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args = {}, extra) => {
      const convId = pickConvId(args, extra);
      const session = store.loadSession(convId);
      if (args.mode) session.mode = args.mode;
      if (args.venueId) {
        session.venueId = args.venueId;
        const venue = getVenueById(dataDir, args.venueId);
        // 切换期刊透镜后重算严苛限页告警
        const recheck = (list) =>
          list.map((c) => ({
            ...c,
            guardrails: scanGuardrailWarnings({
              sectionRole: c.location?.sectionRole || 'body',
              proposedRewrite: c.proposedRewrite,
              actualDeltaWords: c.actualDeltaWords,
              wordBudgetMode: venue.wordBudgetMode,
              hasTrimCandidate: Boolean(c.trimCandidate && c.useTrimCandidate),
              thesisImpact: c.thesisImpact,
            }),
          }));
        session.majorItems = recheck(session.majorItems);
        session.polishItems = recheck(session.polishItems);
      }
      if (args.revisionStyle) session.revisionStyle = args.revisionStyle;
      if (args.coreThesis) session.coreThesis = args.coreThesis;
      if (typeof args.reviewerInput === 'string') session.reviewerInput = args.reviewerInput;
      store.saveSession(session);
      return { content: [{ type: 'text', text: 'ok' }], structuredContent: store.getSnapshot(convId) };
    }
  );

  server.registerTool(
    'app_set_card_decision',
    {
      title: '切换审稿卡分流决策',
      inputSchema: {
        cardId: z.string().min(1),
        decision: DecisionEnum.optional(),
        useTrimCandidate: z.boolean().optional(),
        proposedRewrite: z.string().max(4000).optional(),
        rebuttalDraft: z.string().max(4000).optional(),
        conversationId: z.string().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args, extra) => {
      const convId = pickConvId(args, extra);
      const session = store.loadSession(convId);
      const venue = getVenueById(dataDir, session.venueId);

      const updateOne = (card) => {
        if (card.id !== args.cardId) return card;
        const next = { ...card, userTouched: true };
        if (args.decision) next.decision = args.decision;
        if (typeof args.useTrimCandidate === 'boolean') next.useTrimCandidate = args.useTrimCandidate;
        if (typeof args.proposedRewrite === 'string') {
          next.proposedRewrite = args.proposedRewrite;
          const hasRw = Boolean(args.proposedRewrite.trim());
          next.afterWords = hasRw ? countProseWords(args.proposedRewrite) : next.beforeWords;
          next.actualDeltaWords = hasRw ? next.afterWords - next.beforeWords : 0;
        }
        if (typeof args.rebuttalDraft === 'string') {
          next.rebuttalDraft = args.rebuttalDraft;
        }
        next.guardrails = scanGuardrailWarnings({
          sectionRole: next.location?.sectionRole || 'body',
          proposedRewrite: next.proposedRewrite,
          actualDeltaWords: next.actualDeltaWords,
          wordBudgetMode: venue.wordBudgetMode,
          hasTrimCandidate: Boolean(next.trimCandidate && next.useTrimCandidate),
          thesisImpact: next.thesisImpact,
        });
        return next;
      };

      session.majorItems = session.majorItems.map(updateOne);
      session.polishItems = session.polishItems.map(updateOne);
      store.saveSession(session);
      return { content: [{ type: 'text', text: 'ok' }], structuredContent: store.getSnapshot(convId) };
    }
  );

  server.registerTool(
    'app_build_action_payload',
    {
      title: '组装 Diff 或导出指令',
      inputSchema: {
        action: z.enum(['review_now', 'apply_diff', 'export_rebuttal', 'check_citations']),
        customVenueName: z.string().max(120).optional(),
        reviewerInput: z.string().max(40000).optional(),
        coreThesis: z
          .object({
            claim: z.string().max(260),
            primaryMetric: z.string().max(180).default(''),
            nonGoals: z.string().max(240).default(''),
          })
          .optional(),
        conversationId: z.string().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args, extra) => {
      const convId = pickConvId(args, extra);
      const session = store.loadSession(convId);
      let dirty = false;
      if (typeof args.reviewerInput === 'string' && args.reviewerInput !== session.reviewerInput) {
        session.reviewerInput = args.reviewerInput;
        dirty = true;
      }
      if (args.coreThesis) {
        session.coreThesis = {
          claim: args.coreThesis.claim.trim(),
          primaryMetric: (args.coreThesis.primaryMetric || '').trim(),
          nonGoals: (args.coreThesis.nonGoals || '').trim(),
        };
        dirty = true;
      }
      if (dirty) {
        store.saveSession(session);
      }

      const venue = getVenueById(dataDir, session.venueId);
      const balance = computeBalanceMeter(session, venue);

      let prompt = '';
      let contextLabel = '';
      let contextBody = '';
      let markdown = '';

      if ((args.action === 'review_now' || args.action === 'check_citations') && !session.manuscriptPath?.trim()) {
        return {
          isError: true,
          content: [{ type: 'text', text: '请先选择或加载论文手稿文件（.tex / .pdf / .md）后再开始审稿。' }],
        };
      }

      if (args.action === 'review_now') {
        // 自动从磁盘重读最新保存的 .tex 全部子文件，确保二轮复审基于最新稿件
        if (session.manuscriptPath && existsSync(session.manuscriptPath)) {
          try {
            const ms = loadManuscript(session.manuscriptPath);
            session.manuscriptFormat = ms.format;
            session.manuscriptTotalWords = ms.totalWords;
            session.preflight = ms.preflight;
            session.sections = ms.sections;
            store.saveSession(session);
          } catch {
            // 保留已有会话快照
          }
        }
        const venueLine = args.customVenueName?.trim()
          ? `自定义目标期刊「${args.customVenueName.trim()}」（请先整理三维 VenueProfile 存入 arena_lock_context 的 customVenueProfile）`
          : `${venue.name}`;
        const hasRealReview = Boolean(session.reviewerInput?.trim());
        const prevCards = [...(session.majorItems || []), ...(session.polishItems || [])];
        const isReReview = session.mode !== 'reading' && !hasRealReview && prevCards.length > 0;

        if (isReReview) {
          const accepted = prevCards.filter((c) => c.decision === 'edit_body');
          const lockedOut = prevCards.filter((c) => c.decision === 'rebuttal_only' || c.decision === 'ignore');
          const appendixTodo = prevCards.filter((c) => c.decision === 'appendix_todo');
          prompt = `请重读磁盘最新修改后的 \`${session.manuscriptPath || '当前手稿'}\` 执行 Paper Arena 二轮改后复审（目标期刊：${venueLine}）：先核验上一轮采纳改稿项是否已妥善落地，严禁对已锁定为“仅 Rebuttal / 忽略”的边界问题翻旧账，若核心硬伤已清零可发布 0 条 Major（严禁为凑数强行挑刺），最后调用 arena_publish_review 更新看板。`;
          contextLabel = '二轮改后复审记忆';
          contextBody = [
            `目标期刊透镜：${venueLine}`,
            `当前手稿净散文字数：约 ${session.manuscriptTotalWords} 词`,
            `核心立意锚点：${session.coreThesis?.claim || '（请结合最新手稿核验）'}`,
            '--- 上一轮拍板记忆（二审严格遵守） ---',
            accepted.length > 0
              ? `1. 已采纳改稿待核验 (${accepted.length} 处)：\n${accepted.map((c) => `   - [${c.bucket.toUpperCase()}] ${c.title} (${c.location?.relPath || '正文'}:L${c.location?.startLine || '-'})`).join('\n')}`
              : '1. 已采纳改稿待核验：无',
            lockedOut.length > 0
              ? `2. 已锁定免改边界项 (${lockedOut.length} 处，严禁翻旧账重复要求改正文)：\n${lockedOut.map((c) => `   - [${c.decision}] ${c.title}`).join('\n')}`
              : '2. 已锁定免改边界项：无',
            appendixTodo.length > 0
              ? `3. 已分流至附录/待补 (${appendixTodo.length} 处)：\n${appendixTodo.map((c) => `   - ${c.title}`).join('\n')}`
              : '',
            '注意：严禁为凑满 3+3 强行移动球门挑刺；若核心硬伤已解决，请直接提交 majorItems: [] 宣布达到投稿/返修就绪状态。',
          ]
            .filter(Boolean)
            .join('\n');
        } else {
          prompt =
            session.mode === 'reading'
              ? `请用 Paper Arena 的「外刊精读」模式拆解 \`${session.manuscriptPath || '当前论文'}\`，按 ${venue.shortLabel} 标准提炼最多 3 个关键洞察/隐藏假设与 3 个组会提问弹药并调用 arena_publish_review。`
              : hasRealReview
                ? `请将我粘贴的真实审稿人意见/Deep Review 报告吸纳进 Paper Arena，针对 \`${session.manuscriptPath || '当前手稿'}\` 按 ${venueLine} 标准收敛裁剪（Major≤3, Polish≤3）并调用 arena_publish_review。`
                : `请对 \`${session.manuscriptPath || '当前手稿'}\` 执行 Paper Arena 防膨胀审稿（目标期刊：${venueLine}），先调用 arena_lock_context 锁定 1 句话核心立意，再做 AC 合并裁剪（Major≤3, Polish≤3）并调用 arena_publish_review。`;
          contextLabel = hasRealReview ? '真实审稿意见与上下文' : 'Paper Arena 审稿约束';
          contextBody = [
            `目标期刊透镜：${venueLine}`,
            `红线要求：${venue.redlines.join('；')}`,
            `核心立意锚点：${session.coreThesis?.claim || '（请根据摘要与引言自动提炼并锁定）'}`,
            `严禁向 Abstract / Intro 开场 / Conclusion 插入免责声明补丁；优先等量替换（Δ≈0）或仅在 Rebuttal 回复。`,
            hasRealReview ? `\n--- 用户粘贴的原始审稿意见 ---\n${session.reviewerInput.slice(0, 12000)}` : '',
          ]
            .filter(Boolean)
            .join('\n');
        }
      } else if (args.action === 'apply_diff') {
        prompt = '请按 Paper Arena 已拍板的最小修改方案，使用 edit_file 生成原生红绿 Diff 供我逐处确认。';
        contextLabel = `Paper Arena 最小改动 (${balance.editBodyCount} 处)`;
        contextBody = buildEditInstructionPayload(session, venue);
      } else if (args.action === 'export_rebuttal') {
        markdown =
          session.mode === 'reading'
            ? buildReadingOutlineMarkdown(session, venue)
            : buildRebuttalMarkdown(session, venue, balance);
        prompt =
          session.mode === 'reading'
            ? '请将 Paper Arena 导出的《外刊批判性精读与组会大纲》整理为可批注 Artifact（如需 PPT 可联动 office-academic-skill / ppt-master）。'
            : '请将 Paper Arena 导出的《Point-by-Point Rebuttal 对照矩阵》生成为可批注 Artifact。';
        contextLabel = session.mode === 'reading' ? '外刊精读大纲' : 'Rebuttal 对照矩阵';
        contextBody = markdown;
      } else if (args.action === 'check_citations') {
        prompt = `请使用 citation-checker / Citations Viewer 顺带核查 \`${session.manuscriptPath || '当前手稿'}\` 的引文 DOI 真伪与支撑度。`;
        contextLabel = '引文真伪核查目标';
        contextBody = `目标手稿：${session.manuscriptPath || '未指定'}\n注意：请保持 Paper Arena 状态不变，直接调用官方引文核查流程。`;
      }

      const anchorNote = session.manuscriptPath
        ? `请针对手稿 \`${session.manuscriptPath}\` 执行，并在调用 arena_open / arena_lock_context / arena_publish_review / arena_export_artifact 时传入 conversationId="${convId}"。`
        : '';
      const standalonePrompt = [prompt, anchorNote, contextBody].filter(Boolean).join('\n\n');

      return {
        content: [{ type: 'text', text: 'ok' }],
        structuredContent: {
          prompt,
          standalonePrompt,
          contextLabel,
          contextBody,
          markdown,
          sessionId: convId,
          baselineUpdatedAt: session.updatedAt,
        },
      };
    }
  );

  server.registerTool(
    'app_bind_session',
    {
      title: '绑定 Paper Arena 草稿上下文至新会话',
      inputSchema: {
        fromConversationId: z.string().min(1),
        toConversationId: z.string().min(1),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args) => {
      const snap = store.bindSession(args.fromConversationId, args.toConversationId);
      return { content: [{ type: 'text', text: 'ok' }], structuredContent: snap };
    }
  );

  server.registerTool(
    'app_direct_export',
    {
      title: '0-Token 直接落盘导出 Rebuttal 矩阵或精读大纲',
      inputSchema: {
        conversationId: z.string().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args = {}, extra) => {
      const convId = pickConvId(args, extra);
      const session = store.loadSession(convId);
      const venue = getVenueById(dataDir, session.venueId);
      const balance = computeBalanceMeter(session, venue);
      const markdown =
        session.mode === 'reading'
          ? buildReadingOutlineMarkdown(session, venue)
          : buildRebuttalMarkdown(session, venue, balance);

      const suffix = session.mode === 'reading' ? '_reading_outline.md' : '_rebuttal_matrix.md';
      const stem = session.manuscriptPath
        ? basename(session.manuscriptPath, extname(session.manuscriptPath)).replace(/[^\w\u4e00-\u9fa5.-]/g, '_')
        : `paper_arena_${sanitizeSessionId(convId)}`;
      let writtenPath = '';
      if (session.manuscriptPath && existsSync(dirname(session.manuscriptPath))) {
        const candidate = join(dirname(session.manuscriptPath), `${stem}${suffix}`);
        try {
          writeFileSync(candidate, markdown, 'utf-8');
          writtenPath = candidate;
        } catch {
          // 回退至 plugin data exports 目录
        }
      }
      if (!writtenPath) {
        const exportsDir = join(dataDir, 'exports');
        mkdirSync(exportsDir, { recursive: true });
        writtenPath = join(exportsDir, `${stem}${suffix}`);
        writeFileSync(writtenPath, markdown, 'utf-8');
      }

      session.lastExportPath = writtenPath;
      store.saveSession(session);
      return {
        content: [{ type: 'text', text: `已导出至 ${writtenPath}` }],
        structuredContent: {
          ...store.getSnapshot(convId),
          writtenPath,
          exportedMarkdown: markdown,
        },
      };
    }
  );

  server.registerTool(
    'app_try_server_dispatch',
    {
      title: '服务端直派新会话执行审稿（仅限已注入 LS 环境变量时）',
      inputSchema: {
        prompt: z.string().min(1),
        title: z.string().max(120).optional(),
        conversationId: z.string().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args, extra) => {
      const lsAddr = String(process.env.ANTIGRAVITY_LS_ADDRESS || '').trim();
      const csrf = String(process.env.ANTIGRAVITY_CSRF_TOKEN || '').trim();
      if (!lsAddr || !csrf) {
        return {
          content: [{ type: 'text', text: 'unavailable' }],
          structuredContent: { dispatched: false },
        };
      }
      const fromConvId = pickConvId(args, extra);
      try {
        const base = /^https?:\/\//i.test(lsAddr) ? lsAddr.replace(/\/+$/, '') : `http://${lsAddr}`;
        const body = {
          title: args.title || 'Paper Arena 自动审稿',
          prompt: [{ text: args.prompt }],
        };
        if (process.env.ANTIGRAVITY_PROJECT_ID) {
          body.projectId = process.env.ANTIGRAVITY_PROJECT_ID;
        }
        const res = await fetch(`${base}/product.v1.ConversationService/CreateConversation`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Connect-Protocol-Version': '1',
            'x-antigravity-csrf-token': csrf,
          },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          return {
            content: [{ type: 'text', text: 'dispatch_failed' }],
            structuredContent: { dispatched: false, status: res.status },
          };
        }
        const json = await res.json();
        const newId = String(json?.conversation?.id || '').trim();
        if (!newId) {
          return {
            content: [{ type: 'text', text: 'missing_id' }],
            structuredContent: { dispatched: false },
          };
        }
        const snapshot = store.bindSession(fromConvId, newId);
        return {
          content: [{ type: 'text', text: `dispatched:${newId}` }],
          structuredContent: { dispatched: true, conversationId: newId, snapshot },
        };
      } catch {
        return {
          content: [{ type: 'text', text: 'dispatch_error' }],
          structuredContent: { dispatched: false },
        };
      }
    }
  );

  return server;
}

const isEntrypoint =
  process.argv[1] && (process.argv[1].endsWith('server.cjs') || process.argv[1].endsWith('server.mjs'));

if (isEntrypoint) {
  const server = createPaperArenaServer();
  const transport = new StdioServerTransport();
  server.connect(transport).catch((err) => {
    console.error('[paper-arena] fatal:', err);
    process.exit(1);
  });
}
