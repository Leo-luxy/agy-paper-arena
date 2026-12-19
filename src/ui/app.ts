import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';

interface CategoryItem {
  id: string;
  shortLabel: string;
  name: string;
  description: string;
}

interface VenueItem {
  id: string;
  categoryId?: string;
  categoryLabel?: string;
  shortLabel: string;
  cleanTitle?: string;
  name: string;
  peerReviewBadge?: string;
  wordBudgetMode: 'strict_zero' | 'balanced' | 'page_cap_appendix';
  maxNetWords: number;
  pageLimitHint: string;
  defaultRevisionStyle: 'elsevier_blue' | 'clean';
  supportsHighlightsCheck: boolean;
  rhetoricPreference: string;
  deskRejectTriggers?: string[];
  redlines: string[];
}

interface VenueCheckItem {
  id: string;
  label: string;
  detail: string;
  status: 'ok' | 'warn' | 'danger' | 'info';
  expandable?: string;
}

interface ReviewCard {
  id: string;
  bucket: 'major' | 'polish';
  perspective: string;
  title: string;
  critique: string;
  verbatimQuote: string;
  proposedRewrite: string;
  rebuttalDraft: string;
  thesisImpact: string;
  location: {
    found: boolean;
    relPath: string;
    absPath: string;
    startLine: number;
    endLine: number;
    sectionRole: string;
    sectionTitle: string;
    snippet: string;
  };
  beforeWords: number;
  afterWords: number;
  actualDeltaWords: number;
  trimCandidate: {
    verbatimQuote: string;
    reason: string;
    relPath: string;
    startLine: number;
    wordsSaved: number;
    found: boolean;
  } | null;
  useTrimCandidate: boolean;
  guardrails: {
    defensivePatchWarning: boolean;
    topHeavyWarning: boolean;
    swapRequiredWarning: boolean;
    offAxisWarning: boolean;
    warnings: Array<{ code: string; severity: string; message: string }>;
  };
  decision: 'edit_body' | 'rebuttal_only' | 'appendix_todo' | 'ignore';
  userTouched: boolean;
}

interface ArenaSnapshot {
  session: {
    conversationId: string;
    mode: 'manuscript' | 'reading';
    revisionStyle: 'elsevier_blue' | 'clean';
    venueId: string;
    manuscriptPath: string;
    manuscriptFormat: string;
    manuscriptTotalWords: number;
    preflight: {
      detectedVenueId: string;
      matchedJournal: string;
      fileCount: number;
      isElsevierDetected: boolean;
      hasCredit: boolean;
      hasCompetingInterest: boolean;
      hasDataAvailability: boolean;
      highlights: {
        found: boolean;
        file: string;
        count: number;
        countValid: boolean;
        overLimitCount: number;
        ok: boolean;
        items: Array<{ index: number; text: string; length: number; overLimit: boolean }>;
      };
    } | null;
    coreThesis: { claim: string; primaryMetric: string; nonGoals: string };
    reviewerInput: string;
    summary: string;
    majorItems: ReviewCard[];
    polishItems: ReviewCard[];
    nitpicks: Array<{ id: string; title: string; detail: string; location: string }>;
    readingHighlights: { breakthrough: string; transferable: string } | null;
  };
  categories?: CategoryItem[];
  venues: VenueItem[];
  activeVenue: VenueItem;
  venueChecks?: VenueCheckItem[];
  balance: {
    total: number;
    decided: number;
    editBodyCount: number;
    rebuttalOnlyCount: number;
    appendixCount: number;
    ignoredCount: number;
    netDeltaWords: number;
    maxNetWords: number;
    warningCount: number;
    status: 'lean' | 'near_cap' | 'bloated';
    label: string;
  };
  contextSyncSummary?: string;
}

const ICON = {
  brand: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 15l2 2 4-4"/></svg>`,
  chevron: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>`,
  check: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="m5 12 5 5 9-10"/></svg>`,
  warn: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>`,
  shield: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
  folder: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`,
  refresh: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>`,
  ext: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 17 17 7M9 7h8v8"/></svg>`,
  inbox: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>`,
  cite: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
  sparkle: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/></svg>`,
};

const app = new App({ name: 'Paper Arena', version: '1.0.0' }, {});
let snap: ArenaSnapshot | null = null;
let selectedCardId = '';
let expandedCardIds = new Set<string>();
let venueMenuOpen = false;
let showManualPath = false;
let showThesisEditor = false;
let showReviewerDrawer = false;
let showNitpicks = false;
let showHighlightsDetail = false;
let customVenueDraft = '';
let manualPathDraft = '';
let reviewerDraft = '';
let isWide = false;
let busy = false;
let awaitingAgent = false;
let activeConvId = '';
let reviewPollTimer: number | null = null;
let reviewPollStartedAt = 0;
let contextSynced = false;
let notice = '';
let errorMsg = '';
let fallbackPrompt = '';
let savedPaPopScrollTop = 0;
let savedPaCardsScrollTop = 0;
let savedPaEvidenceScrollTop = 0;

function esc(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getAllCards(): ReviewCard[] {
  if (!snap) return [];
  return [...snap.session.majorItems, ...snap.session.polishItems];
}

function getSelectedCard(): ReviewCard | null {
  const cards = getAllCards();
  if (cards.length === 0) return null;
  return cards.find((c) => c.id === selectedCardId) || cards[0];
}

function effectiveDelta(card: ReviewCard): number {
  if (card.decision !== 'edit_body') return 0;
  const trim = card.useTrimCandidate && card.trimCandidate ? card.trimCandidate.wordsSaved : 0;
  return card.actualDeltaWords - trim;
}

function perspectiveLabel(p: string): string {
  const map: Record<string, string> = {
    baseline: '基线与统计',
    method_boundary: '边界假设',
    anti_defensive: '反防御叙事',
    venue_redline: '期刊红线',
    reading_insight: '精读洞察',
  };
  return map[p] || '审稿视角';
}

function sectionRoleLabel(role: string): string {
  const map: Record<string, string> = {
    abstract: 'Abstract 黄金区',
    intro_lead: 'Intro 开场黄金区',
    intro_contrib: 'Contributions',
    related_work: 'Related Work',
    method: 'Method',
    experiment: 'Experiments',
    discussion: 'Discussion',
    conclusion: 'Conclusion 黄金区',
    body: 'Body',
  };
  return map[role] || role || 'Body';
}

function venueDisplayTitle(v: VenueItem): string {
  return v.cleanTitle || v.name;
}

function venueShortSubtitle(v: VenueItem): string {
  const full = venueDisplayTitle(v);
  return full.split('(')[0].trim();
}

function renderBlueTex(text: string): string {
  return `<span class="pa-tex-cmd">\\textcolor{blue}{</span>${esc(text)}<span class="pa-tex-cmd">}</span>`;
}

function syncDecisionContextToHost(nextSnap: ArenaSnapshot): void {
  const total = nextSnap.session.majorItems.length + nextSnap.session.polishItems.length;
  if (total === 0) {
    contextSynced = false;
    return;
  }
  const summaryText = nextSnap.contextSyncSummary || '';
  if (!summaryText) return;
  const caps = app.getHostCapabilities?.();
  if (caps?.updateModelContext) {
    void app
      .updateModelContext({
        content: [
          {
            type: 'text',
            text: summaryText,
            _meta: { 'com.google.antigravity/ui': { label: `Paper Arena 拍板结论 (${nextSnap.balance.decided}/${total})` } },
          },
        ],
      })
      .then(() => {
        contextSynced = true;
      })
      .catch(() => {
        // 静默容错
      });
  } else if ((window as any).__PAPER_ARENA_PREVIEW_SNAP__) {
    contextSynced = true;
  }
}

function stopReviewPolling(): void {
  if (reviewPollTimer !== null) {
    window.clearInterval(reviewPollTimer);
    reviewPollTimer = null;
  }
  awaitingAgent = false;
}

function startReviewPolling(baselineUpdatedAt: string): void {
  stopReviewPolling();
  awaitingAgent = true;
  reviewPollStartedAt = Date.now();
  const maxDurationMs = 6 * 60 * 1000;
  reviewPollTimer = window.setInterval(async () => {
    if (Date.now() - reviewPollStartedAt > maxDurationMs) {
      stopReviewPolling();
      render();
      return;
    }
    try {
      const res = await app.callServerTool({
        name: 'app_get_state',
        arguments: activeConvId ? { conversationId: activeConvId } : {},
      });
      const next = res?.structuredContent as ArenaSnapshot | undefined;
      if (!next?.session) return;
      const changed = next.session.updatedAt && next.session.updatedAt !== baselineUpdatedAt;
      const hasResult =
        next.session.majorItems.length + next.session.polishItems.length > 0 || Boolean(next.session.summary?.trim());
      if (changed && hasResult) {
        stopReviewPolling();
        notice = '审稿完成！已自动同步最新审稿决策卡，请逐卡拍板（快捷键 1–4）。';
        applySnap(next);
      }
    } catch {
      // 轮询期间静默重试
    }
  }, 2000);
}

function applySnap(next: ArenaSnapshot | undefined): void {
  if (!next || !next.session) return;
  if (!activeConvId && next.session.conversationId) {
    activeConvId = next.session.conversationId;
  }
  snap = next;
  reviewerDraft = next.session.reviewerInput || reviewerDraft;
  const cards = getAllCards();
  if (cards.length > 0 && !cards.some((c) => c.id === selectedCardId)) {
    selectedCardId = cards[0].id;
    for (const c of cards) expandedCardIds.add(c.id);
  }
  syncDecisionContextToHost(next);
  render();
}

async function callAppTool(name: string, args: Record<string, unknown> = {}): Promise<any> {
  try {
    const mergedArgs =
      activeConvId && !args.conversationId && name !== 'app_bind_session'
        ? { ...args, conversationId: activeConvId }
        : args;
    const res = await app.callServerTool({ name, arguments: mergedArgs });
    if (res?.isError) {
      errorMsg = res.content?.[0]?.text || '调用失败';
      render();
      return null;
    }
    if (res?.structuredContent?.session) {
      applySnap(res.structuredContent as ArenaSnapshot);
    }
    return res?.structuredContent;
  } catch (err: any) {
    errorMsg = String(err?.message || err);
    render();
    return null;
  }
}

async function openFilePreview(absPath: string): Promise<void> {
  if (!absPath) return;
  try {
    await app.request(
      {
        method: 'com.google.antigravity/toggle-aux-pane',
        params: { tabType: 'fileView', uri: 'file://' + encodeURI(absPath) },
      },
      z.object({ isError: z.boolean().optional() }).passthrough()
    );
  } catch {
    errorMsg = `无法在预览标签打开：${absPath}`;
    render();
  }
}

async function triggerAgentAction(action: 'review_now' | 'apply_diff' | 'export_rebuttal' | 'check_citations'): Promise<void> {
  if ((action === 'review_now' || action === 'check_citations') && !snap?.session?.manuscriptPath?.trim()) {
    errorMsg = '请先选择或手填论文手稿文件（.tex / .pdf / .md）后再开始审稿。';
    notice = '';
    render();
    return;
  }

  // 自动采集打开中的抽屉输入，避免用户未点“暂存/保存”直接开审丢失内容
  const revInputEl = document.querySelector('#pa-reviewer-text') as HTMLTextAreaElement | null;
  let pendingReviewerInput: string | undefined;
  if (revInputEl) {
    reviewerDraft = revInputEl.value;
    pendingReviewerInput = reviewerDraft;
    showReviewerDrawer = false;
  }
  const thesisClaimEl = document.querySelector('#pa-thesis-claim') as HTMLInputElement | null;
  let pendingCoreThesis: { claim: string; primaryMetric: string; nonGoals: string } | undefined;
  if (thesisClaimEl) {
    pendingCoreThesis = {
      claim: thesisClaimEl.value.trim(),
      primaryMetric: (document.querySelector('#pa-thesis-metric') as HTMLInputElement | null)?.value.trim() || '',
      nonGoals: (document.querySelector('#pa-thesis-nongoal') as HTMLInputElement | null)?.value.trim() || '',
    };
    showThesisEditor = false;
  }

  busy = true;
  errorMsg = '';
  notice = '';
  fallbackPrompt = '';
  render();
  try {
    const payload = await callAppTool('app_build_action_payload', {
      action,
      customVenueName: customVenueDraft.trim() || undefined,
      reviewerInput: pendingReviewerInput,
      coreThesis: pendingCoreThesis,
      conversationId: activeConvId || undefined,
    });
    if (!payload) return;

    const standalonePrompt = String(payload.standalonePrompt || [payload.prompt, payload.contextBody].filter(Boolean).join('\n\n'));
    let dispatched = false;
    let spawnedNewConv = false;

    // 1. 尝试先附着上下文（失败不阻断一键发送）
    let contextAttached = false;
    if (payload.contextBody) {
      try {
        await app.updateModelContext({
          content: [
            {
              type: 'text',
              text: payload.contextBody,
              _meta: { 'com.google.antigravity/ui': { label: payload.contextLabel || 'Paper Arena' } },
            },
          ],
        });
        contextSynced = true;
        contextAttached = true;
      } catch {
        // 降级为自包含 prompt
      }
    }

    // 第 1 级：直接向当前所属对话发送消息（不以 caps?.message 前置死锁）
    try {
      const res: any = await app.sendMessage({
        role: 'user',
        content: [{ type: 'text', text: contextAttached ? payload.prompt : standalonePrompt }],
      });
      if (!res?.isError) {
        dispatched = true;
      }
    } catch {
      // 自动转入第 2 级
    }

    // 第 2 级：自动在当前项目拉起新对话（target: "new"）并绑定上下文
    if (!dispatched) {
      try {
        const resNew: any = await app.sendMessage({
          role: 'user',
          content: [{ type: 'text', text: standalonePrompt }],
          _meta: { 'com.google.antigravity/message': { target: 'new' } },
        } as any);
        if (!resNew?.isError) {
          dispatched = true;
          spawnedNewConv = true;
          const spawnedId = String(resNew?._meta?.['com.google.antigravity/message']?.conversationId || '').trim();
          if (spawnedId && spawnedId !== activeConvId) {
            const fromId = activeConvId || payload.sessionId || 'workspace_draft';
            activeConvId = spawnedId;
            await callAppTool('app_bind_session', {
              fromConversationId: fromId,
              toConversationId: spawnedId,
            });
          }
        }
      } catch {
        // 自动转入第 3 级
      }
    }

    // 第 3 级：服务端 0-Token 直出导出 或 ConversationService 直派兜底
    if (!dispatched) {
      if (action === 'export_rebuttal') {
        const exp = await callAppTool('app_direct_export', { conversationId: activeConvId || payload.sessionId });
        if (exp?.writtenPath) {
          void openFilePreview(exp.writtenPath);
          notice = `已一键导出至 ${exp.writtenPath}`;
          return;
        }
      } else {
        const srv = await callAppTool('app_try_server_dispatch', {
          prompt: standalonePrompt,
          title: 'Paper Arena 自动审稿',
          conversationId: activeConvId || payload.sessionId,
        });
        if (srv?.dispatched) {
          dispatched = true;
          spawnedNewConv = true;
          if (srv.conversationId) {
            activeConvId = srv.conversationId;
          }
        }
      }
    }

    if (dispatched) {
      if (action === 'review_now') {
        startReviewPolling(String(payload.baselineUpdatedAt || snap?.session?.updatedAt || ''));
        notice = spawnedNewConv
          ? '已自动在当前项目新建对话启动四层防膨胀审稿，完成后决策卡将自动上屏。'
          : '已一键启动四层防膨胀审稿，完成后决策卡将自动上屏。';
      } else if (action === 'apply_diff') {
        notice = spawnedNewConv
          ? '已自动新建对话发送最小改稿指令，请在编辑器确认原生红绿 Diff。'
          : '已发送最小改稿指令，请在主编辑器逐处确认原生红绿 Diff。';
      } else if (action === 'export_rebuttal') {
        notice = spawnedNewConv ? '已自动新建对话生成可批注 Artifact。' : '已请求生成可批注 Artifact。';
      } else {
        notice = spawnedNewConv ? '已自动新建对话启动官方引文核查。' : '已请求官方引文核查工具顺带核验。';
      }
    } else {
      // 仅当三级通道全部不可用（例如脱离项目的孤立全局视图）才兜底并自动复制
      try {
        await navigator.clipboard?.writeText(standalonePrompt);
      } catch {
        // 静默容错
      }
      fallbackPrompt = standalonePrompt;
      notice = '当前标签页未关联项目对话（指令已自动复制）：请在任意对话或新建对话右侧点「+ → Paper Arena」即可一键自动执行。';
    }
  } finally {
    busy = false;
    render();
  }
}

function renderCard(card: ReviewCard, indexInBucket: number, revisionStyle: 'elsevier_blue' | 'clean'): string {
  const isSelected = card.id === selectedCardId;
  const isExpanded = expandedCardIds.has(card.id) || isWide;
  const d = effectiveDelta(card);
  const deltaText =
    card.decision === 'edit_body'
      ? card.useTrimCandidate && card.trimCandidate
        ? `对冲后 ${d >= 0 ? '+' : ''}${d} 词`
        : `${d >= 0 ? '+' : ''}${d} 词`
      : 'Δ=0 (不动正文)';
  const locText = card.location?.found ? `${card.location.relPath}:L${card.location.startLine}` : '未定位';
  const isBlue = revisionStyle === 'elsevier_blue';
  const rankLabel = `${card.bucket === 'major' ? 'MAJOR' : 'POLISH'} #${indexInBucket + 1}`;

  return `
    <article class="pa-card ${card.bucket} ${isSelected ? 'selected' : ''}" data-card-id="${esc(card.id)}">
      <div class="pa-card-head" data-action="select-card" data-id="${esc(card.id)}">
        <div class="pa-row-between">
          <div class="pa-row">
            <span class="pa-card-rank ${card.bucket}">${rankLabel}</span>
            <span class="pa-chip">${perspectiveLabel(card.perspective)}</span>
            ${card.guardrails.offAxisWarning ? `<span class="pa-chip purple">${ICON.shield} 偏离主线·已隔离</span>` : ''}
            <span class="pa-chip ${card.location?.found ? 'ok' : 'warn'}">${esc(locText)}</span>
            <span class="pa-chip ${d > 15 ? 'warn' : 'ok'}">${esc(deltaText)}</span>
          </div>
          ${card.location?.absPath ? `<button class="pa-btn pa-btn-icon" data-action="open-file" data-path="${esc(card.location.absPath)}" title="在文件预览标签打开">${ICON.ext}</button>` : ''}
        </div>
        <div class="pa-card-title">${esc(card.title)}</div>
      </div>

      <div class="pa-card-critique">${esc(card.critique)}</div>

      ${card.guardrails.warnings
        .map(
          (w) =>
            `<div class="pa-warn-line ${w.code === 'off_axis' ? 'off-axis' : ''}">${w.code === 'off_axis' ? ICON.shield : ICON.warn}<span>${esc(w.message)}</span></div>`
        )
        .join('')}

      ${
        isExpanded
          ? `
        <div class="pa-diff-box">
          <div class="pa-diff-del"><div class="pa-diff-meta"><span>− 原文锚点</span><span>${card.beforeWords} 词</span></div><div class="pa-diff-text">${esc(card.verbatimQuote)}</div></div>
          ${
            card.proposedRewrite
              ? `<div class="pa-diff-add ${isBlue ? 'blue' : ''}"><div class="pa-diff-meta"><span>+ ${isBlue ? 'Elsevier 标蓝最小替换稿' : '最小替换稿'}</span><span>${card.beforeWords} → ${card.afterWords} 词（${card.actualDeltaWords >= 0 ? '+' : ''}${card.actualDeltaWords}）</span></div><div class="pa-diff-text">${isBlue ? renderBlueTex(card.proposedRewrite) : esc(card.proposedRewrite)}</div></div>`
              : ''
          }
        </div>
        ${
          card.trimCandidate
            ? `<label class="pa-trim-box">
                <input type="checkbox" data-action="toggle-trim" data-id="${esc(card.id)}" ${card.useTrimCandidate ? 'checked' : ''} />
                <span><strong>同章冗余对冲 (−${card.trimCandidate.wordsSaved} 词)</strong> · <span class="pa-mono">${esc(card.trimCandidate.relPath || '同章')}:L${card.trimCandidate.startLine || ''}</span> — ${esc(card.trimCandidate.reason)}</span>
              </label>`
            : ''
        }
        ${
          card.rebuttalDraft
            ? `<div class="pa-rebuttal-quote"><strong>Rebuttal 回复草稿：</strong>${esc(card.rebuttalDraft)}</div>`
            : ''
        }
      `
          : ''
      }

      <div class="pa-decisions">
        <button class="pa-dec-btn ${card.decision === 'edit_body' ? 'active-edit_body' : ''}" data-action="decide" data-id="${esc(card.id)}" data-val="edit_body" ${!card.proposedRewrite ? 'disabled title="此条无正文替换稿"' : ''}><span class="pa-kbd">1</span><span>等量改稿</span></button>
        <button class="pa-dec-btn ${card.decision === 'rebuttal_only' ? 'active-rebuttal_only' : ''}" data-action="decide" data-id="${esc(card.id)}" data-val="rebuttal_only"><span class="pa-kbd">2</span><span>仅 Rebuttal</span></button>
        <button class="pa-dec-btn ${card.decision === 'appendix_todo' ? 'active-appendix_todo' : ''}" data-action="decide" data-id="${esc(card.id)}" data-val="appendix_todo"><span class="pa-kbd">3</span><span>附录/局限</span></button>
        <button class="pa-dec-btn ${card.decision === 'ignore' ? 'active-ignore' : ''}" data-action="decide" data-id="${esc(card.id)}" data-val="ignore"><span class="pa-kbd">4</span><span>忽略</span></button>
      </div>
    </article>
  `;
}

function renderGroupedVenueOptions(categories: CategoryItem[], venues: VenueItem[], activeId: string): string {
  const byCat = new Map<string, VenueItem[]>();
  for (const v of venues) {
    const cid = v.categoryId || 'cat_engineering_ai';
    const arr = byCat.get(cid) || [];
    arr.push(v);
    byCat.set(cid, arr);
  }
  const orderedCats = [...categories];
  for (const cid of byCat.keys()) {
    if (!orderedCats.some((c) => c.id === cid)) {
      orderedCats.push({ id: cid, shortLabel: '自定义', name: '自定义期刊', description: '' });
    }
  }
  return orderedCats
    .filter((c) => (byCat.get(c.id) || []).length > 0)
    .map(
      (c) => `
      <div class="pa-pop-group-head">${esc(c.name)}</div>
      ${(byCat.get(c.id) || [])
        .map(
          (item) => `<button class="pa-pop-opt ${item.id === activeId ? 'active' : ''}" data-action="pick-venue" data-val="${esc(item.id)}">
            <div style="min-width:0;flex:1;">
              <div class="pa-pop-opt-title">${esc(venueDisplayTitle(item))}</div>
              <div class="pa-pop-opt-hint">${item.peerReviewBadge ? `[${esc(item.peerReviewBadge)}] ` : ''}${esc(item.pageLimitHint)}</div>
            </div>
            ${item.id === activeId ? `<span style="color:var(--pa-accent);flex-shrink:0;margin-top:2px;">${ICON.check}</span>` : ''}
          </button>`
        )
        .join('')}`
    )
    .join('');
}

function render(): void {
  const root = document.getElementById('root');
  if (!root) return;
  if (!snap) {
    root.innerHTML = `<div class="pa-loading">${errorMsg ? esc(errorMsg) : '正在连接 Paper Arena…'}</div>`;
    return;
  }
  const prevPop = root.querySelector('.pa-pop-menu') as HTMLElement | null;
  if (prevPop) savedPaPopScrollTop = prevPop.scrollTop;
  const prevCards = root.querySelector('.pa-cards-pane') as HTMLElement | null;
  if (prevCards) savedPaCardsScrollTop = prevCards.scrollTop;
  const prevEv = root.querySelector('.pa-evidence-pane') as HTMLElement | null;
  if (prevEv) savedPaEvidenceScrollTop = prevEv.scrollTop;

  const s = snap.session;
  const v = snap.activeVenue;
  const b = snap.balance;
  const pf = s.preflight;
  const checks = snap.venueChecks || [];
  const categories = snap.categories || [];
  const activeCard = getSelectedCard();

  const cap = Math.max(20, b.maxNetWords || 80);
  const gaugePct = b.total === 0 ? 0 : b.netDeltaWords <= 0 ? 10 : Math.min(100, Math.round((b.netDeltaWords / cap) * 100));

  const preflightHtml =
    pf && s.manuscriptFormat === 'tex'
      ? `
      <div class="pa-row">
        <span class="pa-chip info">${pf.fileCount} .tex · ${s.manuscriptTotalWords} 词</span>
        ${checks
          .map(
            (ch) =>
              `<${ch.expandable ? 'button' : 'span'} class="pa-chip ${ch.status === 'ok' ? 'ok' : ch.status === 'danger' ? 'danger' : ch.status === 'warn' ? 'warn' : ''} ${ch.expandable ? 'pa-chip-clickable' : ''}" ${ch.expandable ? `data-action="toggle-hl"` : ''} title="${esc(ch.detail)}">
                ${ch.status === 'ok' ? ICON.check : ICON.warn}
                ${esc(ch.label)}
              </${ch.expandable ? 'button' : 'span'}>`
          )
          .join('')}
      </div>
      ${
        showHighlightsDetail && pf.highlights.found
          ? `<div class="pa-drawer">
              ${pf.highlights.items
                .map(
                  (it) => `<div style="display:flex;flex-direction:column;gap:3px;">
                    <div class="pa-row-between" style="font-size:10.8px;">
                      <span>${it.index}. ${esc(it.text)}</span>
                      <span class="pa-chip ${it.overLimit ? 'danger' : 'ok'}">${it.length}/85</span>
                    </div>
                    <div class="pa-gauge-track" style="height:3px;">
                      <div class="pa-gauge-fill ${it.overLimit ? 'bloated' : ''}" style="width:${Math.min(100, Math.round((it.length / 85) * 100))}%;"></div>
                    </div>
                  </div>`
                )
                .join('')}
            </div>`
          : ''
      }`
      : '';

  root.innerHTML = `
    <header class="pa-hero ${busy || awaitingAgent ? 'is-working' : ''}">
      <div class="pa-row-between">
        <div class="pa-brand">
          <div class="pa-brand-icon">${ICON.brand}</div>
          <div>
            <div class="pa-brand-title">Paper Arena</div>
            <div class="pa-brand-sub">${s.mode === 'reading' ? '外刊批判性精读' : 'L0→L3 分级防膨胀审稿攻防台'}</div>
          </div>
        </div>
        <div class="pa-seg">
          <button class="${s.mode === 'manuscript' ? 'active' : ''}" data-action="set-mode" data-val="manuscript">我的手稿</button>
          <button class="${s.mode === 'reading' ? 'active' : ''}" data-action="set-mode" data-val="reading">外刊精读</button>
        </div>
      </div>

      <div class="pa-row-nowrap">
        <div class="pa-pop-wrap">
          <button class="pa-pop-trigger" id="pa-venue-trigger" aria-expanded="${venueMenuOpen ? 'true' : 'false'}" data-action="toggle-venue-menu">
            <div class="pa-pop-trigger-copy">
              ${v.categoryLabel ? `<span class="pa-cat-tag">${esc(v.categoryLabel)}</span>` : ''}
              <strong>${esc(v.shortLabel)}</strong>
              ${v.peerReviewBadge ? `<span class="pa-blind-badge">${esc(v.peerReviewBadge)}</span>` : ''}
              <span class="pa-pop-sub">${esc(venueShortSubtitle(v))}</span>
            </div>
            ${ICON.chevron}
          </button>
          ${
            venueMenuOpen
              ? `<div class="pa-pop-menu" id="pa-venue-menu">
                  ${renderGroupedVenueOptions(categories, snap.venues, s.venueId)}
                  <div class="pa-pop-divider"></div>
                  <div class="pa-row-nowrap" style="padding:2px;">
                    <input class="pa-input" id="pa-custom-venue-pop" placeholder="自定义目标期刊（如 Applied Optics）" value="${esc(customVenueDraft)}" style="flex:1;min-width:0;" />
                    <button class="pa-btn pa-btn-primary pa-btn-sm" data-action="apply-custom-venue">使用</button>
                  </div>
                </div>`
              : ''
          }
        </div>

        <div class="pa-seg" title="Elsevier 返修标记模式">
          <button class="${s.revisionStyle === 'elsevier_blue' ? 'active' : ''}" data-action="set-style" data-val="elsevier_blue">标蓝</button>
          <button class="${s.revisionStyle === 'clean' ? 'active' : ''}" data-action="set-style" data-val="clean">纯净</button>
        </div>
      </div>

      ${
        s.manuscriptPath
          ? `<div class="pa-file-bar">
              <span class="pa-mono pa-truncate" style="color:var(--pa-sub);" title="${esc(s.manuscriptPath)}">${esc(s.manuscriptPath.split('/').slice(-2).join('/'))}</span>
              <div class="pa-row">
                <button class="pa-btn pa-btn-ghost pa-btn-sm" data-action="reload-file" title="0-Token 重新读取磁盘最新保存的 .tex 文件，刷新字数与预检指标">${ICON.refresh} 重读</button>
                <button class="pa-btn pa-btn-ghost pa-btn-sm" data-action="pick-file">${ICON.folder} 换稿</button>
                <button class="pa-btn pa-btn-ghost pa-btn-sm" data-action="toggle-reviewer">${ICON.inbox} 贴审稿信</button>
                <button class="pa-btn pa-btn-ghost pa-btn-sm" data-action="action-cite" title="联动官方 citation-checker 核查引文真伪">${ICON.cite} 引文核查</button>
              </div>
            </div>`
          : ''
      }

      ${preflightHtml}

      ${
        showManualPath
          ? `<div class="pa-row-nowrap">
              <input class="pa-input" id="pa-manual-path" placeholder="/绝对路径/main.tex 或 paper.pdf" value="${esc(manualPathDraft || s.manuscriptPath)}" style="flex:1;min-width:0;" />
              <button class="pa-btn pa-btn-primary pa-btn-sm" data-action="load-manual">加载</button>
            </div>`
          : ''
      }

      ${
        s.manuscriptPath || s.coreThesis?.claim
          ? `<div class="pa-thesis-bar">
              <div style="flex:1;min-width:0;"><strong>主线锚点：</strong>${esc(s.coreThesis?.claim || '开审时自动提炼，可点右侧微调')}${s.coreThesis?.primaryMetric ? ` <span class="pa-chip info" style="margin-left:4px;">主指标: ${esc(s.coreThesis.primaryMetric)}</span>` : ''}</div>
              <button class="pa-btn pa-btn-sm" data-action="toggle-thesis">${showThesisEditor ? '收起' : '微调'}</button>
            </div>`
          : ''
      }

      ${
        showThesisEditor
          ? `<div class="pa-drawer">
              <input class="pa-input" id="pa-thesis-claim" placeholder="一句话核心主张" value="${esc(s.coreThesis?.claim)}" />
              <input class="pa-input" id="pa-thesis-metric" placeholder="核心主战场指标（如：低 SNR 实时延迟 / F1）" value="${esc(s.coreThesis?.primaryMetric)}" />
              <input class="pa-input" id="pa-thesis-nongoal" placeholder="不争夺的维度（如：离线极限精度冠军）" value="${esc(s.coreThesis?.nonGoals)}" />
              <div class="pa-row" style="justify-content:flex-end;">
                <button class="pa-btn pa-btn-primary pa-btn-sm" data-action="save-thesis">保存锚点</button>
              </div>
            </div>`
          : ''
      }

      ${
        showReviewerDrawer
          ? `<div class="pa-drawer">
              <div style="font-size:10.8px;color:var(--pa-sub);">粘贴真实 Reviewer 意见或 Deep Review 报告，开审时将自动收敛并锚定回原文：</div>
              <textarea class="pa-textarea" id="pa-reviewer-text" rows="4" placeholder="Reviewer #1: ...">${esc(reviewerDraft)}</textarea>
              <div class="pa-row" style="justify-content:flex-end;">
                <button class="pa-btn pa-btn-primary pa-btn-sm" data-action="save-reviewer">暂存意见</button>
              </div>
            </div>`
          : ''
      }

      ${errorMsg ? `<div class="pa-error">${esc(errorMsg)}</div>` : ''}
      ${notice ? `<div class="pa-notice">${esc(notice)}</div>` : ''}
    </header>

    <main class="pa-main ${isWide ? 'wide' : ''}">
      <aside class="pa-evidence-pane">
        <div class="pa-section-label"><span>原文证据对照</span><span class="pa-kbd">J/K · 1–4</span></div>
        ${
          activeCard
            ? `<div class="pa-evidence-card">
                <div class="pa-evidence-head">
                  <span class="pa-mono">${esc(activeCard.location?.relPath || 'main.tex')}:L${activeCard.location?.startLine || '-'}</span>
                  <span class="pa-chip info">${esc(sectionRoleLabel(activeCard.location?.sectionRole))}</span>
                </div>
                <div class="pa-evidence-body">${esc(activeCard.location?.snippet || activeCard.verbatimQuote)}</div>
              </div>
              <div class="pa-evidence-meta">
                <h4>${esc(v.shortLabel)} · 当前生效审稿红线</h4>
                <div><strong>预算模式：</strong>${esc(v.pageLimitHint)}</div>
                <div><strong>不争维度：</strong>${esc(s.coreThesis?.nonGoals || '（未设置）')}</div>
                ${(v.deskRejectTriggers || []).slice(0, 2).map((tr) => `<div>• ${esc(tr)}</div>`).join('')}
              </div>`
            : `<div style="color:var(--pa-sub);font-size:11.5px;">选择右侧任意审稿卡查看完整上下文。</div>`
        }
      </aside>

      <section class="pa-cards-pane">
        ${
          fallbackPrompt
            ? `<div class="pa-drawer">
                <div style="font-size:11px;font-weight:700;">可复制指令 / 导出内容：</div>
                <textarea class="pa-textarea pa-mono" rows="5" readonly>${esc(fallbackPrompt)}</textarea>
              </div>`
            : ''
        }

        ${
          s.majorItems.length === 0 && s.polishItems.length === 0
            ? `<div class="pa-onboard">
                <div>
                  <div class="pa-onboard-title">${esc(v.shortLabel)} · L2 特化审稿红线速览</div>
                  <div style="font-size:11px;color:var(--pa-sub);margin-top:2px;">${esc(v.pageLimitHint)}</div>
                </div>
                <ul class="pa-redline-list">
                  ${v.redlines.map((r, i) => `<li><span class="pa-redline-num">${i + 1}</span><span>${esc(r)}</span></li>`).join('')}
                </ul>
                <div class="pa-row">
                  <button class="pa-btn" data-action="pick-file">${ICON.folder} 选择 .tex / .pdf</button>
                  <button class="pa-btn pa-btn-ghost" data-action="toggle-manual">手填路径</button>
                  <button class="pa-btn pa-btn-primary" data-action="action-review" ${busy || !s.manuscriptPath ? 'disabled' : ''} title="${!s.manuscriptPath ? '请先选择 .tex / .pdf / .md 论文文件后再开始审稿' : '对当前手稿启动四层分级防膨胀审稿'}">开始防膨胀审稿</button>
                </div>
              </div>`
            : `
              <div class="pa-summary-banner">
                <div class="pa-summary-head">
                  <span class="pa-summary-title">${ICON.sparkle} AC 领域主席收敛结论</span>
                  <div class="pa-row">
                    <span class="pa-chip danger">Major ${s.majorItems.length}/3</span>
                    <span class="pa-chip info">Polish ${s.polishItems.length}/3</span>
                    ${s.nitpicks.length > 0 ? `<span class="pa-chip">折叠细节 ${s.nitpicks.length}</span>` : ''}
                  </div>
                </div>
                <div class="pa-summary-text">${esc(s.summary || '已完成四视角暗审与防膨胀合并裁剪，请逐卡拍板分流策略。')}</div>
              </div>
              ${
                s.majorItems.length > 0
                  ? `<div class="pa-section-label"><span>Major 核心必看质疑 (${s.majorItems.length}/3)</span><span style="font-weight:500;">J/K 切卡 · 1–4 拍板</span></div>${s.majorItems.map((c, idx) => renderCard(c, idx, s.revisionStyle)).join('')}`
                  : ''
              }
              ${
                s.polishItems.length > 0
                  ? `<div class="pa-section-label"><span>Polish 高回报精修 (${s.polishItems.length}/3)</span></div>${s.polishItems.map((c, idx) => renderCard(c, idx, s.revisionStyle)).join('')}`
                  : ''
              }
              ${
                s.nitpicks.length > 0
                  ? `<button class="pa-btn pa-btn-sm" data-action="toggle-nits" style="align-self:flex-start;">${showNitpicks ? '收起' : '展开'}已折叠次要细节 (${s.nitpicks.length}，默认不改正文)</button>
                    ${
                      showNitpicks
                        ? `<div class="pa-drawer">${s.nitpicks
                            .map((n) => `<div style="font-size:10.8px;">• <strong>${esc(n.title)}</strong> ${n.location ? `<span class="pa-mono">(${esc(n.location)})</span>` : ''} — ${esc(n.detail)}</div>`)
                            .join('')}</div>`
                        : ''
                    }`
                  : ''
              }
            `
        }
      </section>
    </main>

    <footer class="pa-footer">
      <div class="pa-balance-bar">
        <span>已拍板 <strong>${b.decided}/${b.total}</strong> · 正文 <strong>${b.editBodyCount}</strong> 处（净 <strong>${b.netDeltaWords >= 0 ? '+' : ''}${b.netDeltaWords}</strong> / ${b.maxNetWords} 词）· 仅 Rebuttal <strong>${b.rebuttalOnlyCount}</strong> 处</span>
        <div class="pa-row">
          <span class="pa-sync-pill ${contextSynced ? '' : 'idle'}"><span class="pa-sync-dot"></span>${contextSynced ? '已同步 Agent 上下文' : '待拍板同步'}</span>
          <span class="pa-chip ${b.status === 'bloated' ? 'danger' : b.status === 'near_cap' ? 'warn' : 'ok'}">${esc(b.label)}</span>
        </div>
      </div>
      <div class="pa-gauge-track"><div class="pa-gauge-fill ${b.status}" style="width:${gaugePct}%;"></div></div>
      <div class="pa-row-between">
        <button class="pa-btn pa-btn-sm" data-action="action-review" ${busy || !s.manuscriptPath ? 'disabled' : ''} title="${!s.manuscriptPath ? '请先选择 .tex / .pdf / .md 论文文件后再开始审稿' : b.total === 0 ? '对当前手稿启动四层分级防膨胀审稿' : '重读磁盘最新保存的 .tex 手稿并进行二轮复审（自动跳过已锁定的仅 Rebuttal / 忽略项，不强行凑数挑刺）'}">${b.total === 0 ? '开始审稿' : `${ICON.refresh} 改后复审`}</button>
        <div class="pa-row">
          ${s.mode === 'manuscript' ? `<button class="pa-btn pa-btn-indigo pa-btn-sm" data-action="action-diff" ${busy || b.editBodyCount === 0 ? 'disabled' : ''}>推送局部 Diff (${b.editBodyCount})</button>` : ''}
          <button class="pa-btn pa-btn-primary pa-btn-sm" data-action="action-export" ${busy || b.total === 0 ? 'disabled' : ''}>${s.mode === 'reading' ? '导出组会大纲' : '导出 Rebuttal 矩阵'}</button>
        </div>
      </div>
    </footer>
  `;

  const nextPop = root.querySelector('.pa-pop-menu') as HTMLElement | null;
  if (nextPop && savedPaPopScrollTop > 0) nextPop.scrollTop = savedPaPopScrollTop;
  const nextCards = root.querySelector('.pa-cards-pane') as HTMLElement | null;
  if (nextCards && savedPaCardsScrollTop > 0) nextCards.scrollTop = savedPaCardsScrollTop;
  const nextEv = root.querySelector('.pa-evidence-pane') as HTMLElement | null;
  if (nextEv && savedPaEvidenceScrollTop > 0) nextEv.scrollTop = savedPaEvidenceScrollTop;
  bindEvents(root);
}

function bindEvents(root: HTMLElement): void {
  root.querySelector('#pa-custom-venue-pop')?.addEventListener('input', (e) => {
    customVenueDraft = (e.target as HTMLInputElement).value;
  });

  root.querySelectorAll('[data-action]').forEach((el) => {
    const action = el.getAttribute('data-action');
    if (action === 'toggle-trim') {
      el.addEventListener('change', () => {
        const id = el.getAttribute('data-id') || '';
        const checked = (el as HTMLInputElement).checked;
        void callAppTool('app_set_card_decision', { cardId: id, useTrimCandidate: checked });
      });
      return;
    }

    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (action === 'toggle-venue-menu') {
        venueMenuOpen = !venueMenuOpen;
        if (!venueMenuOpen) savedPaPopScrollTop = 0;
        render();
      } else if (action === 'pick-venue') {
        const val = el.getAttribute('data-val') || '';
        venueMenuOpen = false;
        savedPaPopScrollTop = 0;
        customVenueDraft = '';
        void callAppTool('app_update_settings', { venueId: val });
      } else if (action === 'apply-custom-venue') {
        const inp = root.querySelector('#pa-custom-venue-pop') as HTMLInputElement | null;
        customVenueDraft = inp?.value.trim() || customVenueDraft.trim();
        venueMenuOpen = false;
        if (customVenueDraft) {
          notice = `已锁定自定义目标刊物「${customVenueDraft}」，点击「开始防膨胀审稿」时将自动构建三维审稿透镜。`;
        }
        render();
      } else if (action === 'set-mode') {
        const val = el.getAttribute('data-val') as 'manuscript' | 'reading';
        void callAppTool('app_update_settings', { mode: val });
      } else if (action === 'set-style') {
        const val = el.getAttribute('data-val') as 'elsevier_blue' | 'clean';
        void callAppTool('app_update_settings', { revisionStyle: val });
      } else if (action === 'reload-file') {
        errorMsg = '';
        notice = '';
        void callAppTool('app_reload_manuscript', {}).then((res) => {
          if (res?.reloaded) {
            notice = '已重读磁盘最新手稿并刷新字数与预检指标。';
            render();
          }
        });
      } else if (action === 'pick-file') {
        errorMsg = '';
        savedPaCardsScrollTop = 0;
        savedPaEvidenceScrollTop = 0;
        void callAppTool('app_load_manuscript', {});
      } else if (action === 'toggle-manual') {
        showManualPath = !showManualPath;
        render();
      } else if (action === 'load-manual') {
        const inp = root.querySelector('#pa-manual-path') as HTMLInputElement | null;
        manualPathDraft = inp?.value.trim() || '';
        if (manualPathDraft) {
          errorMsg = '';
          void callAppTool('app_load_manuscript', { filePath: manualPathDraft });
          showManualPath = false;
        }
      } else if (action === 'toggle-thesis') {
        showThesisEditor = !showThesisEditor;
        render();
      } else if (action === 'save-thesis') {
        const claim = (root.querySelector('#pa-thesis-claim') as HTMLInputElement | null)?.value.trim() || '';
        const primaryMetric = (root.querySelector('#pa-thesis-metric') as HTMLInputElement | null)?.value.trim() || '';
        const nonGoals = (root.querySelector('#pa-thesis-nongoal') as HTMLInputElement | null)?.value.trim() || '';
        showThesisEditor = false;
        void callAppTool('app_update_settings', { coreThesis: { claim, primaryMetric, nonGoals } });
      } else if (action === 'toggle-reviewer') {
        showReviewerDrawer = !showReviewerDrawer;
        render();
      } else if (action === 'save-reviewer') {
        reviewerDraft = (root.querySelector('#pa-reviewer-text') as HTMLTextAreaElement | null)?.value || '';
        showReviewerDrawer = false;
        void callAppTool('app_update_settings', { reviewerInput: reviewerDraft });
      } else if (action === 'toggle-hl') {
        showHighlightsDetail = !showHighlightsDetail;
        render();
      } else if (action === 'toggle-nits') {
        showNitpicks = !showNitpicks;
        render();
      } else if (action === 'select-card') {
        const id = el.getAttribute('data-id') || '';
        selectedCardId = id;
        if (expandedCardIds.has(id)) expandedCardIds.delete(id);
        else expandedCardIds.add(id);
        render();
      } else if (action === 'decide') {
        const id = el.getAttribute('data-id') || '';
        const val = el.getAttribute('data-val') || 'rebuttal_only';
        selectedCardId = id;
        void callAppTool('app_set_card_decision', { cardId: id, decision: val });
      } else if (action === 'open-file') {
        void openFilePreview(el.getAttribute('data-path') || '');
      } else if (action === 'action-review') {
        void triggerAgentAction('review_now');
      } else if (action === 'action-diff') {
        void triggerAgentAction('apply_diff');
      } else if (action === 'action-export') {
        void triggerAgentAction('export_rebuttal');
      } else if (action === 'action-cite') {
        void triggerAgentAction('check_citations');
      }
    });
  });
}

document.addEventListener('click', (e) => {
  if (!venueMenuOpen) return;
  const target = e.target as HTMLElement;
  if (!target.closest('.pa-pop-wrap')) {
    venueMenuOpen = false;
    render();
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && venueMenuOpen) {
    venueMenuOpen = false;
    render();
    return;
  }
  const tag = (e.target as HTMLElement)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  const cards = getAllCards();
  if (cards.length === 0) return;
  const idx = Math.max(0, cards.findIndex((c) => c.id === selectedCardId));

  if (e.key === 'j' || e.key === 'J') {
    const next = cards[Math.min(cards.length - 1, idx + 1)];
    selectedCardId = next.id;
    expandedCardIds.add(next.id);
    render();
    document.querySelector(`[data-card-id="${CSS.escape(next.id)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } else if (e.key === 'k' || e.key === 'K') {
    const prev = cards[Math.max(0, idx - 1)];
    selectedCardId = prev.id;
    expandedCardIds.add(prev.id);
    render();
    document.querySelector(`[data-card-id="${CSS.escape(prev.id)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } else if (['1', '2', '3', '4'].includes(e.key)) {
    const cur = cards[idx];
    const map: Record<string, ReviewCard['decision']> = {
      '1': 'edit_body',
      '2': 'rebuttal_only',
      '3': 'appendix_todo',
      '4': 'ignore',
    };
    const dec = map[e.key];
    if (dec === 'edit_body' && !cur.proposedRewrite) return;
    void callAppTool('app_set_card_decision', { cardId: cur.id, decision: dec });
  }
});

const ro = new ResizeObserver((entries) => {
  const width = entries[0]?.contentRect?.width || window.innerWidth;
  const nextWide = width >= 860;
  if (nextWide !== isWide) {
    isWide = nextWide;
    render();
  }
});
ro.observe(document.documentElement);

app.ontoolinput = () => {
  notice = '';
  errorMsg = '';
};
app.ontoolresult = (res: any) => {
  if (res?.structuredContent?.session) {
    applySnap(res.structuredContent as ArenaSnapshot);
  }
};
app.onhostcontextchanged = (ctx) => {
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function boot(): Promise<void> {
  isWide = window.innerWidth >= 860;
  const preview = (window as any).__PAPER_ARENA_PREVIEW_SNAP__;
  if (preview && preview.session) {
    applySnap(preview as ArenaSnapshot);
    return;
  }
  await app.connect();
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  await callAppTool('app_get_state', {});
}

void boot();
