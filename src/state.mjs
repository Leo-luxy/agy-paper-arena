/**
 * Paper Arena 会话级状态机与膨胀均衡仪（Balance Meter）
 *
 * 按根会话 UUID 隔离持久化存储于 ${PLUGIN_DATA}/sessions/<rootConvId>.json
 * （每次更新采用 tmp + renameSync 原子写入）。
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DISCIPLINE_CATEGORIES, getVenueById, listAllVenues } from './venues.mjs';
import { buildVenuePreflightChecks } from './tex_analyzer.mjs';

const CONV_ID_RE = /^[0-9a-fA-F-]{8,64}$/;
const SENDER_RE = /sender=([0-9a-fA-F-]{8,64})/;

export function isUuidConversationId(raw) {
  return CONV_ID_RE.test(String(raw || '').trim());
}

export function sanitizeSessionId(raw) {
  const cleaned = String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned || 'workspace_draft';
}

export function resolveDataDir(argv = process.argv) {
  for (const arg of argv) {
    if (arg.startsWith('--data-dir=')) {
      const val = arg.slice('--data-dir='.length).trim();
      if (val && val !== '${PLUGIN_DATA}') return val;
    }
  }
  return process.env.PAPER_ARENA_DATA_DIR?.trim() || join(homedir(), '.gemini', 'antigravity', 'paper-arena-data');
}

export function resolveBrainDir() {
  if (process.env.PAPER_ARENA_BRAIN_DIR?.trim()) {
    return process.env.PAPER_ARENA_BRAIN_DIR.trim();
  }
  const appData = process.env.ANTIGRAVITY_APP_DATA_DIR?.trim() || join(homedir(), '.gemini', 'antigravity');
  return join(appData, 'brain');
}

function readHeadLines(filePath, maxLines = 12) {
  if (!existsSync(filePath)) return [];
  try {
    const raw = readFileSync(filePath, 'utf-8');
    const lines = raw.split(/\r?\n/).filter(Boolean).slice(0, maxLines);
    const rows = [];
    for (const line of lines) {
      try {
        rows.push(JSON.parse(line));
      } catch {
        // 跳过坏行
      }
    }
    return rows;
  } catch {
    return [];
  }
}

function isRootTranscript(rows) {
  return rows.some((r) => Number(r?.step_index) === 0 && r?.type === 'USER_INPUT');
}

function extractParentSender(rows) {
  for (const r of rows) {
    if (r?.type === 'SYSTEM_MESSAGE' && typeof r.content === 'string') {
      const m = r.content.match(SENDER_RE);
      if (m && m[1]) return m[1];
    }
  }
  return '';
}

/**
 * 根会话 UUID 向上溯源：若传入的是子代理 UUID，沿 SYSTEM_MESSAGE sender= 向上递归至根会话。
 */
export function resolveRootConversationId(candidateId, brainDir = resolveBrainDir()) {
  let cur = typeof candidateId === 'string' ? candidateId.trim() : '';
  if (cur && CONV_ID_RE.test(cur)) {
    const visited = new Set();
    for (let depth = 0; depth < 8; depth++) {
      if (visited.has(cur)) break;
      visited.add(cur);
      const logPath = join(brainDir, cur, '.system_generated', 'logs', 'transcript.jsonl');
      const rows = readHeadLines(logPath, 16);
      if (rows.length === 0) return cur;
      if (isRootTranscript(rows)) return cur;
      const parent = extractParentSender(rows);
      if (!parent || !CONV_ID_RE.test(parent)) return cur;
      cur = parent;
    }
    return cur;
  }

  // 无候选 ID：扫描 brainDir 中按 transcript.jsonl mtimeMs 降序排列的最近根会话
  if (!existsSync(brainDir)) return 'default';
  try {
    const entries = readdirSync(brainDir, { withFileTypes: true });
    const candidates = [];
    for (const ent of entries) {
      if (!ent.isDirectory() || !CONV_ID_RE.test(ent.name)) continue;
      const logPath = join(brainDir, ent.name, '.system_generated', 'logs', 'transcript.jsonl');
      if (!existsSync(logPath)) continue;
      try {
        const st = statSync(logPath);
        candidates.push({ id: ent.name, logPath, mtimeMs: st.mtimeMs });
      } catch {
        // 忽略
      }
    }
    candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const c of candidates.slice(0, 40)) {
      const rows = readHeadLines(c.logPath, 6);
      if (isRootTranscript(rows)) return c.id;
    }
    return candidates[0]?.id || 'default';
  } catch {
    return 'default';
  }
}

function atomicWriteJson(filePath, data) {
  mkdirSync(join(filePath, '..'), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  renameSync(tmpPath, filePath);
}

export function createEmptySession(convId) {
  return {
    conversationId: convId,
    mode: 'manuscript', // 'manuscript' | 'reading'
    revisionStyle: 'elsevier_blue', // 'elsevier_blue' | 'clean'
    venueId: 'elsevier_eswa',
    manuscriptPath: '',
    manuscriptFormat: '',
    manuscriptTotalWords: 0,
    preflight: null,
    sections: [],
    coreThesis: {
      claim: '',
      primaryMetric: '',
      nonGoals: '',
    },
    reviewerInput: '',
    summary: '',
    majorItems: [],
    polishItems: [],
    nitpicks: [],
    readingHighlights: null,
    lastExportPath: '',
    updatedAt: new Date().toISOString(),
  };
}

/**
 * 实时计算膨胀均衡仪（Balance Meter）。
 */
export function computeBalanceMeter(session, venue) {
  const activeCards = [...(session.majorItems || []), ...(session.polishItems || [])];
  const total = activeCards.length;
  let decided = 0;
  let editBodyCount = 0;
  let rebuttalOnlyCount = 0;
  let appendixCount = 0;
  let ignoredCount = 0;
  let netDeltaWords = 0;
  let warningCount = 0;

  for (const card of activeCards) {
    const decision = card.decision || 'rebuttal_only';
    if (card.userTouched || decision) decided++;
    if (card.guardrails?.defensivePatchWarning || card.guardrails?.topHeavyWarning || card.guardrails?.swapRequiredWarning) {
      warningCount++;
    }
    if (decision === 'edit_body') {
      editBodyCount++;
      const trimDelta = card.useTrimCandidate && card.trimCandidate ? -Math.abs(Number(card.trimCandidate.wordsSaved) || 0) : 0;
      netDeltaWords += (Number(card.actualDeltaWords) || 0) + trimDelta;
    } else if (decision === 'rebuttal_only') {
      rebuttalOnlyCount++;
    } else if (decision === 'appendix_todo') {
      appendixCount++;
    } else if (decision === 'ignore') {
      ignoredCount++;
    }
  }

  const maxNet = Number.isFinite(Number(venue?.maxNetWords)) ? Number(venue.maxNetWords) : 80;
  let status = 'lean'; // 'lean' | 'near_cap' | 'bloated'
  let label = '紧致';
  if (netDeltaWords > maxNet) {
    status = 'bloated';
    label = `偏胖（超出预算 +${netDeltaWords - maxNet} 词）`;
  } else if (venue?.wordBudgetMode === 'strict_zero' && netDeltaWords > 0) {
    status = 'near_cap';
    label = `微增（快报建议 Δ ≤ 0）`;
  } else if (netDeltaWords > maxNet * 0.7 && maxNet > 0) {
    status = 'near_cap';
    label = '接近预算上限';
  }

  return {
    total,
    decided,
    editBodyCount,
    rebuttalOnlyCount,
    appendixCount,
    ignoredCount,
    netDeltaWords,
    maxNetWords: maxNet,
    warningCount,
    status,
    label,
  };
}

function decisionShortLabel(decision) {
  switch (decision) {
    case 'edit_body':
      return '1-等量改稿';
    case 'rebuttal_only':
      return '2-仅Rebuttal';
    case 'appendix_todo':
      return '3-附录/局限';
    case 'ignore':
    default:
      return '4-忽略';
  }
}

export function buildLiveContextSummary(session, venue, balance) {
  const cards = [...(session.majorItems || []), ...(session.polishItems || [])];
  if (cards.length === 0) return '';
  const lines = [
    `[Paper Arena 已拍板审稿结论 · ${venue.shortLabel}]`,
    `手稿: ${session.manuscriptPath || '未指定'} | 核心立意: ${session.coreThesis?.claim || '（未锁定）'}`,
    `返修格式: ${session.revisionStyle === 'elsevier_blue' ? 'Elsevier 标蓝 (\\textcolor{blue}{...})' : '纯净正文'} | 净字数: ${balance.netDeltaWords >= 0 ? '+' : ''}${balance.netDeltaWords} / ${balance.maxNetWords} 词 (${balance.label})`,
    ...cards.map((c, idx) => {
      const pos = c.location?.found ? `${c.location.relPath}:L${c.location.startLine}` : '未定位';
      const trimNote = c.decision === 'edit_body' && c.useTrimCandidate && c.trimCandidate ? `（同步对冲删减 ${c.trimCandidate.relPath}:L${c.trimCandidate.startLine} -${c.trimCandidate.wordsSaved}词）` : '';
      return `${idx + 1}. [${c.bucket.toUpperCase()}][${decisionShortLabel(c.decision)}] ${c.title} @ ${pos}${trimNote}`;
    }),
  ];
  return lines.join('\n');
}

export class ArenaStateStore {
  constructor(dataDir = resolveDataDir()) {
    this.dataDir = dataDir;
    this.sessionsDir = join(dataDir, 'sessions');
    mkdirSync(this.sessionsDir, { recursive: true });
  }

  getSessionPath(convId) {
    const safe = String(convId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'default';
    return join(this.sessionsDir, `${safe}.json`);
  }

  loadSession(convId) {
    const p = this.getSessionPath(convId);
    if (!existsSync(p)) return createEmptySession(convId);
    try {
      const parsed = JSON.parse(readFileSync(p, 'utf-8'));
      return { ...createEmptySession(convId), ...parsed, conversationId: convId };
    } catch {
      return createEmptySession(convId);
    }
  }

  saveSession(session) {
    session.updatedAt = new Date().toISOString();
    atomicWriteJson(this.getSessionPath(session.conversationId), session);
    return session;
  }

  /**
   * 将草稿或来源会话的已加载手稿、期刊透镜、立意与已有卡片完整绑定至新会话 ID。
   */
  bindSession(fromConvId, toConvId) {
    const srcId = sanitizeSessionId(fromConvId || 'workspace_draft');
    const dstId = sanitizeSessionId(toConvId || '');
    if (!dstId || dstId === srcId) {
      return this.getSnapshot(dstId || srcId);
    }
    const src = this.loadSession(srcId);
    const cloned = {
      ...src,
      conversationId: dstId,
      coreThesis: { ...(src.coreThesis || { claim: '', primaryMetric: '', nonGoals: '' }) },
      sections: Array.isArray(src.sections) ? [...src.sections] : [],
      majorItems: Array.isArray(src.majorItems) ? src.majorItems.map((c) => ({ ...c })) : [],
      polishItems: Array.isArray(src.polishItems) ? src.polishItems.map((c) => ({ ...c })) : [],
      nitpicks: Array.isArray(src.nitpicks) ? src.nitpicks.map((n) => ({ ...n })) : [],
      preflight: src.preflight ? { ...src.preflight } : null,
      readingHighlights: src.readingHighlights ? { ...src.readingHighlights } : null,
    };
    this.saveSession(cloned);
    return this.getSnapshot(dstId);
  }

  getSnapshot(convId) {
    const session = this.loadSession(convId);
    const venues = listAllVenues(this.dataDir);
    const activeVenue = getVenueById(this.dataDir, session.venueId);
    const balance = computeBalanceMeter(session, activeVenue);
    const venueChecks = buildVenuePreflightChecks(session.preflight, session.manuscriptTotalWords, activeVenue);
    const contextSyncSummary = buildLiveContextSummary(session, activeVenue, balance);
    return {
      session,
      categories: DISCIPLINE_CATEGORIES,
      venues,
      activeVenue,
      venueChecks,
      balance,
      contextSyncSummary,
    };
  }
}
