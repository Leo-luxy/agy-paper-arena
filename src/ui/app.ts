import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';
import { renderRichProse, renderRichTex } from './tex_render';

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
    texMacros?: Record<string, string>;
    updatedAt?: string;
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
let pinnedConvId = '';
const panelBootedAt = new Date().toISOString();
let liveSyncTimer: number | null = null;
let liveSyncInFlight = false;
let reviewPollStartedAt = 0;
let contextSynced = false;
let showRawTex = false;
let notice = '';
let errorMsg = '';
let fallbackPrompt = '';
let fallbackHasContext = false;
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

function perspectiveLabel(p: string, isRebuttalMode = false): string {
  const map: Record<string, string> = {
    baseline: '基线与统计',
    method_boundary: isRebuttalMode ? '边界假设' : '方法边界',
    anti_defensive: isRebuttalMode ? '反防御叙事' : '叙事表达',
    venue_redline: isRebuttalMode ? '期刊红线' : '期刊规范',
    reading_insight: '精读洞察',
  };
  return map[p] || (isRebuttalMode ? '审稿视角' : '自查维度');
}

function getReviewMode(): 'self_check' | 'rebuttal' | 'reading' {
  if (snap?.session.mode === 'reading') return 'reading';
  if (snap?.session.reviewerInput?.trim()) return 'rebuttal';
  return 'self_check';
}

function getDecisionMeta(mode: 'self_check' | 'rebuttal' | 'reading'): Record<
  ReviewCard['decision'],
  { label: string; tip: string }
> {
  if (mode === 'rebuttal') {
    return {
      edit_body: { label: '改正文', tip: '用最小替换稿修改 .tex 正文' },
      rebuttal_only: { label: '仅回复审稿人', tip: '不改正文，仅在 Rebuttal 信中解释回应' },
      appendix_todo: { label: '放附录/补实验', tip: '列入补充实验或附录待办清单' },
      ignore: { label: '忽略', tip: '暂不处理此条意见' },
    };
  }
  if (mode === 'reading') {
    return {
      edit_body: { label: '记入要点', tip: '纳入精读大纲核心要点' },
      rebuttal_only: { label: '记录质疑', tip: '记录为隐藏假设或局限性' },
      appendix_todo: { label: '组会提问', tip: '加入组会讨论提问清单' },
      ignore: { label: '忽略', tip: '跳过此条内容' },
    };
  }
  return {
    edit_body: { label: '修改正文', tip: '采纳建议，用最小替换稿修改 .tex 原文' },
    rebuttal_only: { label: '保持原文', tip: '不改动正文，仅保留备忘说明' },
    appendix_todo: { label: '补实验/放附录', tip: '列入待补实验或附录优化项，暂不改正文主干' },
    ignore: { label: '忽略', tip: '跳过此条自查建议' },
  };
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

const UUID_RE = /^[0-9a-fA-F-]{8,64}$/;

function isUuidId(val: unknown): boolean {
  return UUID_RE.test(String(val || '').trim());
}

function getMacros(): Record<string, string> {
  return snap?.session?.texMacros || {};
}

function renderProse(text: unknown): string {
  return showRawTex ? esc(text) : renderRichProse(text, getMacros());
}

function renderTex(text: unknown): string {
  return showRawTex ? esc(text) : renderRichTex(text, getMacros());
}

function renderBlueTex(text: string): string {
  if (showRawTex) {
    return `<span class="pa-tex-cmd">\\textcolor{blue}{</span>${esc(text)}<span class="pa-tex-cmd">}</span>`;
  }
  return renderRichTex(text, getMacros());
}

function syncDecisionContextToHost(nextSnap: ArenaSnapshot): void {
  const total = nextSnap.session.majorItems.length + nextSnap.session.polishItems.length;
  if (total === 0 || nextSnap.balance.decided === 0) {
    contextSynced = false;
    return;
  }
  const summaryText = nextSnap.contextSyncSummary || '';
  if (!summaryText) return;
  const isReading = nextSnap.session.mode === 'reading';
  const isRebuttal = !isReading && Boolean(nextSnap.session.reviewerInput?.trim());
  const pillLabel = isReading
    ? `Paper Arena 精读标记 (${nextSnap.balance.decided}/${total})`
    : isRebuttal
      ? `Paper Arena 拍板结论 (${nextSnap.balance.decided}/${total})`
      : `Paper Arena 修改确认 (${nextSnap.balance.decided}/${total})`;
  const caps = app.getHostCapabilities?.();
  if (caps?.updateModelContext) {
    void app
      .updateModelContext({
        content: [
          {
            type: 'text',
            text: summaryText,
            _meta: { 'com.google.antigravity/ui': { label: pillLabel } },
          },
        ],
      })
      .then(() => {
        contextSynced = true;
        render();
      })
      .catch(() => {
        // 静默容错
      });
  } else if ((window as any).__PAPER_ARENA_PREVIEW_SNAP__) {
    contextSynced = true;
  }
}

function stopReviewPolling(): void {
  awaitingAgent = false;
}

function startReviewPolling(_baselineUpdatedAt: string): void {
  awaitingAgent = true;
  reviewPollStartedAt = Date.now();
  startLiveSync();
}

function isUserEditingOrMenuOpen(): boolean {
  if (venueMenuOpen || showThesisEditor || showReviewerDrawer || showManualPath) return true;
  const tag = (document.activeElement as HTMLElement | null)?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA';
}

async function pollLiveState(force = false): Promise<void> {
  if (liveSyncInFlight) return;
  if (!force && (document.visibilityState === 'hidden' || busy || isUserEditingOrMenuOpen())) return;
  if (awaitingAgent && reviewPollStartedAt > 0 && Date.now() - reviewPollStartedAt > 6 * 60 * 1000) {
    stopReviewPolling();
    render();
  }
  liveSyncInFlight = true;
  try {
    const args: Record<string, unknown> = pinnedConvId
      ? { conversationId: pinnedConvId }
      : { panelBootedAt };
    const res = await app.callServerTool({
      name: 'app_get_state',
      arguments: args,
    });
    const next = res?.structuredContent as ArenaSnapshot | undefined;
    if (!next?.session) return;

    const prevUpdatedAt = snap?.session?.updatedAt || '';
    const prevConvId = snap?.session?.conversationId || '';
    const prevCardCount = snap ? snap.session.majorItems.length + snap.session.polishItems.length : 0;
    const nextCardCount = next.session.majorItems.length + next.session.polishItems.length;
    const changed = next.session.updatedAt !== prevUpdatedAt || next.session.conversationId !== prevConvId;

    if (!changed) return;

    if (awaitingAgent && (nextCardCount > 0 || Boolean(next.session.summary?.trim()))) {
      stopReviewPolling();
      fallbackPrompt = '';
      fallbackHasContext = false;
      const mode = next.session.mode === 'reading' ? 'reading' : next.session.reviewerInput?.trim() ? 'rebuttal' : 'self_check';
      notice =
        mode === 'rebuttal'
          ? '分析完成！已自动同步最新审稿建议，请逐条选择处理方案（快捷键 1–4）。'
          : mode === 'reading'
            ? '精读完成！已自动同步最新要点，请逐条标记（快捷键 1–4）。'
            : '自查完成！已自动同步修改建议清单，请逐条确认是否改正文（快捷键 1–4）。';
    } else if (!awaitingAgent && nextCardCount > prevCardCount && prevCardCount === 0) {
      fallbackPrompt = '';
      fallbackHasContext = false;
      notice = '已自动同步最新审稿结果。';
    }
    applySnap(next);
  } catch {
    // 静默容错，下次轮询自动重试
  } finally {
    liveSyncInFlight = false;
  }
}

function startLiveSync(): void {
  if (liveSyncTimer !== null) return;
  liveSyncTimer = window.setInterval(() => {
    void pollLiveState(false);
  }, 2000);
}

function applySnap(next: ArenaSnapshot | undefined): void {
  if (!next || !next.session) return;
  // 仅锁定真实会话 UUID，绝不锁定占位符 'workspace_draft'
  if (isUuidId(next.session.conversationId)) {
    pinnedConvId = next.session.conversationId;
  }
  snap = next;
  reviewerDraft = next.session.reviewerInput || '';
  const cards = getAllCards();
  if (cards.length > 0 && !cards.some((c) => c.id === selectedCardId)) {
    selectedCardId = cards[0].id;
    for (const c of cards) expandedCardIds.add(c.id);
  }
  if (next.balance.decided === 0) {
    contextSynced = false;
  }
  render();
}

async function callAppTool(name: string, args: Record<string, unknown> = {}): Promise<any> {
  try {
    const mergedArgs =
      pinnedConvId && !args.conversationId && name !== 'app_bind_session'
        ? { ...args, conversationId: pinnedConvId }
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
    errorMsg = '请先选择或手填论文手稿文件（.tex / .pdf / .md）后再开始检查。';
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
  fallbackHasContext = false;
  render();
  try {
    const payload = await callAppTool('app_build_action_payload', {
      action,
      customVenueName: customVenueDraft.trim() || undefined,
      reviewerInput: pendingReviewerInput,
      coreThesis: pendingCoreThesis,
      conversationId: pinnedConvId || undefined,
    });
    if (!payload) return;

    const standalonePrompt = String(payload.standalonePrompt || [payload.prompt, payload.contextBody].filter(Boolean).join('\n\n'));
    const quickPrompt = String(payload.quickPrompt || payload.prompt || standalonePrompt);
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

    // 第 2 级：改用 app.request 直接发送 ui/message + target: "new"，防止 SDK schema 剥离返回的 _meta.conversationId
    if (!dispatched) {
      try {
        const resNew: any = await app.request(
          {
            method: 'ui/message',
            params: {
              role: 'user',
              content: [{ type: 'text', text: standalonePrompt }],
              _meta: { 'com.google.antigravity/message': { target: 'new' } },
            },
          },
          z.object({ isError: z.boolean().optional(), _meta: z.record(z.string(), z.unknown()).optional() }).passthrough()
        );
        if (!resNew?.isError) {
          dispatched = true;
          spawnedNewConv = true;
          const spawnedId = String((resNew?._meta as any)?.['com.google.antigravity/message']?.conversationId || '').trim();
          if (isUuidId(spawnedId) && spawnedId !== pinnedConvId) {
            const fromId = pinnedConvId || payload.sessionId || 'workspace_draft';
            pinnedConvId = spawnedId;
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
        const exp = await callAppTool('app_direct_export', { conversationId: pinnedConvId || payload.sessionId });
        if (exp?.writtenPath) {
          void openFilePreview(exp.writtenPath);
          notice = `已一键导出至 ${exp.writtenPath}`;
          return;
        }
      } else {
        const srv = await callAppTool('app_try_server_dispatch', {
          prompt: standalonePrompt,
          title: 'Paper Arena 自动审稿',
          conversationId: pinnedConvId || payload.sessionId,
        });
        if (srv?.dispatched) {
          dispatched = true;
          spawnedNewConv = true;
          if (isUuidId(srv.conversationId)) {
            pinnedConvId = srv.conversationId;
          }
        }
      }
    }

    // 若成功在新对话中派发，清理刚才附着在原对话框上方的多余胶囊；
    // 若三级均不可派发但 contextAttached=true，则保留胶囊方便用户在当前新对话直接回车启动！
    if (contextAttached && spawnedNewConv) {
      try {
        await app.updateModelContext({ content: [] });
      } catch {
        // 静默容错
      }
      contextSynced = false;
    }

    if (dispatched) {
      const mode = getReviewMode();
      if (action === 'review_now') {
        startReviewPolling(String(payload.baselineUpdatedAt || snap?.session?.updatedAt || ''));
        if (mode === 'rebuttal') {
          notice = spawnedNewConv
            ? '已自动在当前项目新建对话收敛分析审稿信，完成后将自动上屏。'
            : '已一键启动审稿信分析，完成后将自动上屏。';
        } else if (mode === 'reading') {
          notice = spawnedNewConv
            ? '已自动在当前项目新建对话启动外刊精读，完成后将自动上屏。'
            : '已一键启动外刊精读，完成后将自动上屏。';
        } else {
          notice = spawnedNewConv
            ? '已自动在当前项目新建对话启动投稿前自查，完成后修改清单将自动上屏。'
            : '已一键启动投稿前自查，完成后修改清单将自动上屏。';
        }
      } else if (action === 'apply_diff') {
        notice = spawnedNewConv
          ? '已自动新建对话发送正文修改指令，请在编辑器确认原生红绿 Diff。'
          : '已发送正文修改指令，请在主编辑器逐处确认原生红绿 Diff。';
      } else if (action === 'export_rebuttal') {
        notice = spawnedNewConv ? '已自动新建对话生成可批注 Artifact。' : '已请求生成可批注 Artifact。';
      } else {
        notice = spawnedNewConv ? '已自动新建对话启动官方引文核查。' : '已请求官方引文核查工具顺带核验。';
      }
    } else if (contextAttached) {
      if (action === 'review_now') {
        startReviewPolling(String(payload.baselineUpdatedAt || snap?.session?.updatedAt || ''));
      }
      fallbackPrompt = '';
      fallbackHasContext = true;
      notice = '已将本次任务附着到左侧输入框上方，直接发送任意消息或回车即可启动；完成后右侧面板会自动刷新。';
    } else {
      if (action === 'review_now') {
        startReviewPolling(String(payload.baselineUpdatedAt || snap?.session?.updatedAt || ''));
      }
      try {
        await navigator.clipboard?.writeText(quickPrompt);
      } catch {
        // 静默容错
      }
      fallbackPrompt = quickPrompt;
      fallbackHasContext = false;
      notice = '';
    }
  } finally {
    busy = false;
    render();
  }
}

function renderCard(
  card: ReviewCard,
  indexInBucket: number,
  revisionStyle: 'elsevier_blue' | 'clean',
  mode: 'self_check' | 'rebuttal' | 'reading'
): string {
  const isRebuttal = mode === 'rebuttal';
  const isReading = mode === 'reading';
  const isSelected = card.id === selectedCardId;
  const isExpanded = expandedCardIds.has(card.id) || isWide;
  const d = effectiveDelta(card);
  let deltaText = '不动正文';
  if (card.decision === 'edit_body') {
    const base = d === 0 ? '不增字数' : d > 0 ? `净增 +${d} 词` : `净减 ${Math.abs(d)} 词`;
    deltaText = card.useTrimCandidate && card.trimCandidate ? `对冲后${base}` : base;
  }
  const locText = card.location?.found ? `${card.location.relPath}:L${card.location.startLine}` : '未定位';
  const isBlue = revisionStyle === 'elsevier_blue';
  const rankLabel = isReading
    ? `${card.bucket === 'major' ? '洞察' : '追问'} #${indexInBucket + 1}`
    : isRebuttal
      ? `${card.bucket === 'major' ? 'MAJOR' : 'POLISH'} #${indexInBucket + 1}`
      : `${card.bucket === 'major' ? '必改' : '优化'} #${indexInBucket + 1}`;
  const critiquePrefix = isReading ? '精读洞察：' : isRebuttal ? '审稿质疑：' : '问题诊断：';
  const draftPrefix = isReading ? '组会讨论要点：' : isRebuttal ? 'Rebuttal 回复草稿：' : '保留理由 / 备忘说明：';
  const decMeta = getDecisionMeta(mode);
  const decKeys: Array<{ key: string; val: ReviewCard['decision'] }> = [
    { key: '1', val: 'edit_body' },
    { key: '2', val: 'rebuttal_only' },
    { key: '3', val: 'appendix_todo' },
    { key: '4', val: 'ignore' },
  ];

  return `
    <article class="pa-card ${card.bucket} ${isSelected ? 'selected' : ''}" data-card-id="${esc(card.id)}">
      <div class="pa-card-head" data-action="select-card" data-id="${esc(card.id)}">
        <div class="pa-row-between">
          <div class="pa-row">
            <span class="pa-card-rank ${card.bucket}">${rankLabel}</span>
            <span class="pa-chip">${perspectiveLabel(card.perspective, isRebuttal)}</span>
            <span class="pa-chip ${card.userTouched ? 'ok' : ''}">${card.userTouched ? `${ICON.check} 已确认` : '待确认'}</span>
            ${card.guardrails.offAxisWarning ? `<span class="pa-chip purple">${ICON.shield} ${isRebuttal ? '偏离主线·已隔离' : '主线保护·不改'}</span>` : ''}
            <span class="pa-chip ${card.location?.found ? 'ok' : 'warn'}">${esc(locText)}</span>
            <span class="pa-chip ${d > 15 ? 'warn' : 'ok'}">${esc(deltaText)}</span>
          </div>
          ${card.location?.absPath ? `<button class="pa-btn pa-btn-icon" data-action="open-file" data-path="${esc(card.location.absPath)}" title="在文件预览标签打开">${ICON.ext}</button>` : ''}
        </div>
        <div class="pa-card-title">${renderProse(card.title)}</div>
      </div>

      <div class="pa-card-critique"><strong>${critiquePrefix}</strong>${renderProse(card.critique)}</div>

      ${card.guardrails.warnings
        .map(
          (w) =>
            `<div class="pa-warn-line ${w.code === 'off_axis' ? 'off-axis' : ''}">${w.code === 'off_axis' ? ICON.shield : ICON.warn}<span>${renderProse(w.message)}</span></div>`
        )
        .join('')}

      ${
        isExpanded
          ? `
        <div class="pa-diff-box ${showRawTex ? '' : 'rendered'}">
          <div class="pa-diff-del"><div class="pa-diff-meta"><span>− 原文片段</span><span>${card.beforeWords} 词</span></div><div class="pa-diff-text">${renderTex(card.verbatimQuote)}</div></div>
          ${
            card.proposedRewrite
              ? `<div class="pa-diff-add ${isBlue ? 'blue' : ''}"><div class="pa-diff-meta"><span>+ ${isBlue ? '建议修改（Elsevier 标蓝）' : '建议修改'}</span><span>${card.beforeWords} → ${card.afterWords} 词（${card.actualDeltaWords >= 0 ? '+' : ''}${card.actualDeltaWords}）</span></div><div class="pa-diff-text">${isBlue ? renderBlueTex(card.proposedRewrite) : renderTex(card.proposedRewrite)}</div></div>`
              : ''
          }
        </div>
        ${
          card.trimCandidate
            ? `<label class="pa-trim-box">
                <input type="checkbox" data-action="toggle-trim" data-id="${esc(card.id)}" ${card.useTrimCandidate ? 'checked' : ''} />
                <span><strong>同步删减同章冗余句（省 ${card.trimCandidate.wordsSaved} 词，控制篇幅）</strong> · <span class="pa-mono">${esc(card.trimCandidate.relPath || '同章')}:L${card.trimCandidate.startLine || ''}</span> — ${renderProse(card.trimCandidate.reason)}</span>
              </label>`
            : ''
        }
        ${
          card.rebuttalDraft
            ? `<div class="pa-rebuttal-quote"><strong>${draftPrefix}</strong>${renderProse(card.rebuttalDraft)}</div>`
            : ''
        }
      `
          : ''
      }

      <div class="pa-decisions">
        ${decKeys
          .map(({ key, val }) => {
            const isChoice = card.decision === val;
            const cls = isChoice ? (card.userTouched ? `active-${val}` : `suggested-${val}`) : '';
            const disabled = val === 'edit_body' && !card.proposedRewrite;
            const tip = disabled ? '此条无正文替换稿' : decMeta[val].tip;
            const sugBadge = isChoice && !card.userTouched ? `<span class="pa-sug-tag">建议</span>` : '';
            return `<button class="pa-dec-btn ${cls}" data-action="decide" data-id="${esc(card.id)}" data-val="${val}" ${disabled ? 'disabled' : ''} title="${esc(tip)}"><span class="pa-kbd">${key}</span><span>${esc(decMeta[val].label)}</span>${sugBadge}</button>`;
          })
          .join('')}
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
  const mode = getReviewMode();
  const isRebuttal = mode === 'rebuttal';
  const isReading = mode === 'reading';
  const hasReviewerText = Boolean(s.reviewerInput?.trim());
  const startBtnText = isReading ? '开始外刊精读' : isRebuttal ? '分析审稿信' : '开始自查';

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
            <div class="pa-brand-sub">${isReading ? '外刊批判性精读' : isRebuttal ? '审稿意见返修与回复台' : '投稿前防膨胀自查修改台'}</div>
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
                <button class="pa-btn ${hasReviewerText ? 'pa-btn-indigo' : 'pa-btn-ghost'} pa-btn-sm" data-action="toggle-reviewer" title="${hasReviewerText ? '当前已切入审稿意见返修模式，点击查看或清空切回自查' : '若已收到真实审稿意见，粘贴后可切入返修回复模式'}">${ICON.inbox} ${hasReviewerText ? '已贴审稿信' : '贴审稿信'}</button>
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
              <div class="pa-thesis-body">
                <div class="pa-thesis-claim"><strong>主线锚点：</strong>${renderProse(s.coreThesis?.claim || '自查时自动提炼，可点右侧微调')}</div>
                ${s.coreThesis?.primaryMetric ? `<div class="pa-thesis-metric"><strong>主指标：</strong>${renderProse(s.coreThesis.primaryMetric)}</div>` : ''}
              </div>
              <button class="pa-btn pa-btn-sm" style="flex-shrink:0;" data-action="toggle-thesis">${showThesisEditor ? '收起' : '微调'}</button>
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
                ${hasReviewerText ? `<button class="pa-btn pa-btn-ghost pa-btn-sm" data-action="clear-reviewer">清空切回自查</button>` : ''}
                <button class="pa-btn pa-btn-primary pa-btn-sm" data-action="save-reviewer">保存并切为返修模式</button>
              </div>
            </div>`
          : ''
      }

      ${errorMsg ? `<div class="pa-error">${esc(errorMsg)}</div>` : ''}
      ${notice ? `<div class="pa-notice">${esc(notice)}</div>` : ''}
    </header>

    <main class="pa-main ${isWide ? 'wide' : ''}">
      <aside class="pa-evidence-pane">
        <div class="pa-section-label">
          <span>原文证据对照</span>
          <div class="pa-row">
            <div class="pa-seg pa-seg-compact" title="切换公式/富文本渲染或原始 LaTeX 源码">
              <button class="${!showRawTex ? 'active' : ''}" data-action="set-tex-view" data-val="rendered">渲染</button>
              <button class="${showRawTex ? 'active' : ''}" data-action="set-tex-view" data-val="raw">源码</button>
            </div>
            <span class="pa-kbd">J/K · 1–4</span>
          </div>
        </div>
        ${
          activeCard
            ? `<div class="pa-evidence-card">
                <div class="pa-evidence-head">
                  <span class="pa-mono">${esc(activeCard.location?.relPath || 'main.tex')}:L${activeCard.location?.startLine || '-'}</span>
                  <span class="pa-chip info">${esc(sectionRoleLabel(activeCard.location?.sectionRole))}</span>
                </div>
                <div class="pa-evidence-body ${showRawTex ? '' : 'rendered'}">${renderTex(activeCard.location?.snippet || activeCard.verbatimQuote)}</div>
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
            ? `<div class="pa-fallback-bar">
                <div><strong>新对话需先发送首条消息以建立会话连接：</strong>已自动复制简短指令并暂存你选好的手稿与期刊，在左侧输入框按 <code>⌘V</code> 回车后，右侧面板将自动刷新结果（无需关闭重开）。</div>
                <div class="pa-fallback-cmd">${esc(fallbackPrompt)}</div>
                <div class="pa-row" style="justify-content:flex-end;">
                  <button class="pa-btn pa-btn-sm" data-action="dismiss-fallback">收起</button>
                  <button class="pa-btn pa-btn-primary pa-btn-sm" data-action="copy-fallback">重新复制</button>
                </div>
              </div>`
            : ''
        }

        ${
          s.majorItems.length === 0 && s.polishItems.length === 0
            ? `<div class="pa-onboard">
                <div>
                  <div class="pa-onboard-title">${esc(v.shortLabel)} · ${isReading ? '外刊精读关注点' : isRebuttal ? '返修收敛红线速览' : '投稿自查红线速览'}</div>
                  <div style="font-size:11px;color:var(--pa-sub);margin-top:2px;">${esc(v.pageLimitHint)}</div>
                </div>
                <ul class="pa-redline-list">
                  ${v.redlines.map((r, i) => `<li><span class="pa-redline-num">${i + 1}</span><span>${esc(r)}</span></li>`).join('')}
                </ul>
                <div class="pa-row">
                  <button class="pa-btn" data-action="pick-file">${ICON.folder} 选择 .tex / .pdf</button>
                  <button class="pa-btn pa-btn-ghost" data-action="toggle-manual">手填路径</button>
                  <button class="pa-btn pa-btn-primary" data-action="action-review" ${busy || !s.manuscriptPath ? 'disabled' : ''} title="${!s.manuscriptPath ? '请先选择 .tex / .pdf / .md 论文文件后再开始检查' : '对当前手稿启动四层分级防膨胀检查'}">${startBtnText}</button>
                </div>
              </div>`
            : `
              <div class="pa-summary-banner">
                <div class="pa-summary-head">
                  <span class="pa-summary-title">${ICON.sparkle} ${isReading ? '外刊精读总评' : isRebuttal ? '审稿意见收敛总评' : '自查总评与修改建议'}</span>
                  <div class="pa-row">
                    <div class="pa-seg pa-seg-compact" title="切换公式/富文本渲染或原始 LaTeX 源码">
                      <button class="${!showRawTex ? 'active' : ''}" data-action="set-tex-view" data-val="rendered">渲染</button>
                      <button class="${showRawTex ? 'active' : ''}" data-action="set-tex-view" data-val="raw">源码</button>
                    </div>
                    <span class="pa-chip danger">${isReading ? '核心洞察' : isRebuttal ? 'Major' : '必改项'} ${s.majorItems.length}/3</span>
                    <span class="pa-chip info">${isReading ? '延伸追问' : isRebuttal ? 'Polish' : '优化项'} ${s.polishItems.length}/3</span>
                    ${s.nitpicks.length > 0 ? `<span class="pa-chip">次要细节 ${s.nitpicks.length}</span>` : ''}
                  </div>
                </div>
                <div class="pa-summary-text">${renderProse(
                  s.summary ||
                    (isReading
                      ? '已完成外刊批判性精读与要点提炼，请逐条标记需要带进组会的内容。'
                      : isRebuttal
                        ? '已完成审稿意见合并裁剪，请逐条选择处理方案。'
                        : '已完成投稿前自查并筛选核心问题，请逐条选择下方处理方案。')
                )}</div>
              </div>
              ${
                s.majorItems.length > 0
                  ? `<div class="pa-section-label"><span>${isReading ? '核心洞察与隐藏假设' : isRebuttal ? 'Major 核心质疑' : '优先必改项'} (${s.majorItems.length}/3)</span><span style="font-weight:500;">点击下方按钮逐条确认 · J/K 切条, 1–4 选择</span></div>${s.majorItems.map((c, idx) => renderCard(c, idx, s.revisionStyle, mode)).join('')}`
                  : ''
              }
              ${
                s.polishItems.length > 0
                  ? `<div class="pa-section-label"><span>${isReading ? '组会追问弹药' : isRebuttal ? 'Polish 高回报精修' : '高回报优化项'} (${s.polishItems.length}/3)</span></div>${s.polishItems.map((c, idx) => renderCard(c, idx, s.revisionStyle, mode)).join('')}`
                  : ''
              }
              ${
                s.nitpicks.length > 0
                  ? `<button class="pa-btn pa-btn-sm" data-action="toggle-nits" style="align-self:flex-start;">${showNitpicks ? '收起' : '展开'}已折叠次要细节 (${s.nitpicks.length}，默认不改正文)</button>
                    ${
                      showNitpicks
                        ? `<div class="pa-drawer">${s.nitpicks
                            .map((n) => `<div style="font-size:10.8px;">• <strong>${renderProse(n.title)}</strong> ${n.location ? `<span class="pa-mono">(${esc(n.location)})</span>` : ''} — ${renderProse(n.detail)}</div>`)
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
        <span>${
          isRebuttal
            ? `已拍板 <strong>${b.decided}/${b.total}</strong> · 改正文 <strong>${b.editBodyCount}</strong> 处（净 <strong>${b.netDeltaWords >= 0 ? '+' : ''}${b.netDeltaWords}</strong> / ${b.maxNetWords} 词）· 仅回复 <strong>${b.rebuttalOnlyCount}</strong> 处`
            : isReading
              ? `已标记 <strong>${b.decided}/${b.total}</strong> · 要点 <strong>${b.editBodyCount}</strong> 条 · 质疑 <strong>${b.rebuttalOnlyCount}</strong> 条 · 追问 <strong>${b.appendixCount}</strong> 条`
              : `已确认 <strong>${b.decided}/${b.total}</strong> · 计划改正文 <strong>${b.editBodyCount}</strong> 处（净 <strong>${b.netDeltaWords >= 0 ? '+' : ''}${b.netDeltaWords}</strong> / ${b.maxNetWords} 词）· 保持原文 <strong>${b.rebuttalOnlyCount}</strong> 处`
        }</span>
        <div class="pa-row">
          <span class="pa-sync-pill ${contextSynced ? '' : 'idle'}"><span class="pa-sync-dot"></span>${contextSynced ? `已同步至对话 (${b.decided}/${b.total})` : '待选择后同步'}</span>
          <span class="pa-chip ${b.status === 'bloated' ? 'danger' : b.status === 'near_cap' ? 'warn' : 'ok'}">${esc(b.label)}</span>
        </div>
      </div>
      <div class="pa-gauge-track"><div class="pa-gauge-fill ${b.status}" style="width:${gaugePct}%;"></div></div>
      <div class="pa-row-between">
        <button class="pa-btn pa-btn-sm" data-action="action-review" ${busy || !s.manuscriptPath ? 'disabled' : ''} title="${!s.manuscriptPath ? '请先选择 .tex / .pdf / .md 论文文件' : b.total === 0 ? '对当前手稿启动四层分级防膨胀检查' : '重读磁盘最新保存的 .tex 手稿并进行二轮复审（自动跳过已确认的保持原文 / 忽略项，不强行凑数挑刺）'}">${b.total === 0 ? (isReading ? '开始精读' : isRebuttal ? '分析审稿信' : '开始自查') : `${ICON.refresh} 改后复审`}</button>
        <div class="pa-row">
          ${b.total > 0 && b.decided < b.total ? `<button class="pa-btn pa-btn-sm" data-action="confirm-all" ${busy ? 'disabled' : ''} title="将所有尚未点击的建议一次性标记为已确认，并同步至对话">采纳全部建议</button>` : ''}
          ${s.mode === 'manuscript' ? `<button class="pa-btn pa-btn-indigo pa-btn-sm" data-action="action-diff" ${busy || b.editBodyCount === 0 ? 'disabled' : ''}>应用正文修改 (${b.editBodyCount})</button>` : ''}
          <button class="pa-btn pa-btn-primary pa-btn-sm" data-action="action-export" ${busy || b.total === 0 ? 'disabled' : ''}>${isReading ? '导出组会大纲' : isRebuttal ? '导出 Rebuttal 矩阵' : '导出修改清单'}</button>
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
        void callAppTool('app_set_card_decision', { cardId: id, useTrimCandidate: checked }).then((res) => {
          if (res?.session) syncDecisionContextToHost(res as ArenaSnapshot);
        });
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
      } else if (action === 'set-tex-view') {
        showRawTex = el.getAttribute('data-val') === 'raw';
        render();
      } else if (action === 'copy-fallback') {
        if (fallbackPrompt) {
          void navigator.clipboard?.writeText(fallbackPrompt).then(() => {
            notice = '已重新复制简短指令，到左侧输入框按 ⌘V 回车即可。';
            render();
          }).catch(() => {});
        }
      } else if (action === 'dismiss-fallback') {
        fallbackPrompt = '';
        render();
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
      } else if (action === 'clear-reviewer') {
        reviewerDraft = '';
        showReviewerDrawer = false;
        notice = '已清空审稿信，切回「投稿前自查修改」模式。';
        void callAppTool('app_update_settings', { reviewerInput: '' });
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
        void callAppTool('app_set_card_decision', { cardId: id, decision: val }).then((res) => {
          if (res?.session) syncDecisionContextToHost(res as ArenaSnapshot);
        });
      } else if (action === 'confirm-all') {
        void callAppTool('app_confirm_all_decisions', {}).then((res) => {
          if (res?.session) {
            notice = '已采纳全部建议并同步至对话。';
            syncDecisionContextToHost(res as ArenaSnapshot);
            render();
          }
        });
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
    void callAppTool('app_set_card_decision', { cardId: cur.id, decision: dec }).then((res) => {
      if (res?.session) syncDecisionContextToHost(res as ArenaSnapshot);
    });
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
  await callAppTool('app_get_state', { panelBootedAt });
  startLiveSync();
  window.addEventListener('focus', () => {
    void pollLiveState(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void pollLiveState(true);
    }
  });
}

void boot();
