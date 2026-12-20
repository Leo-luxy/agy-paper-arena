/**
 * Paper Arena LaTeX / Markdown / PDF 手稿分析器
 *
 * 能力：
 * 1. 多文件 .tex \input / \include 递归展开并保留精确源文件路径与行号
 * 2. 0-Token Elsevier 投稿规范预检（Highlights 3–5 条 & ≤85 字符、CRediT、利益冲突、数据可用性）
 * 3. LaTeX 净散文字数确定性计算（剔除注释、宏命令、引用与公式噪音）
 * 4. 原文精确/空白归一化锚定定位
 * 5. 五重防膨胀护栏扫描（防御性补丁词、摘要/引言开场/结论头重脚轻禁区、快报对冲要求）
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { detectVenueIdFromTex } from './venues.mjs';

const MAX_TEX_FILES = 40;
const MAX_SECTION_PREVIEW_CHARS = 240;

/**
 * 剥离单行内非转义的 LaTeX % 注释（保留 \%）。
 */
export function stripTexCommentLine(line) {
  let out = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '%' && (i === 0 || line[i - 1] !== '\\')) {
      break;
    }
    out += ch;
  }
  return out;
}

function stripTexComments(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map(stripTexCommentLine)
    .join('\n');
}

function classifySectionRole(headingText, { inAbstract = false, introHasContributions = false } = {}) {
  if (inAbstract) return 'abstract';
  const h = String(headingText || '').toLowerCase();
  if (/abstract|摘要/.test(h)) return 'abstract';
  if (/intro|引言|绪论/.test(h)) {
    return introHasContributions ? 'intro_contrib' : 'intro_lead';
  }
  if (/related\s*work|literature|background|preliminar|相关工作|研究现状|预备知识/.test(h)) {
    return 'related_work';
  }
  if (/conclusion|concluding|summary|结论|总结与展望/.test(h)) return 'conclusion';
  if (/discussion|limitation|讨论|局限/.test(h)) return 'discussion';
  if (/experiment|result|evaluation|case\s*study|ablation|实验|结果|评估|案例/.test(h)) {
    return 'experiment';
  }
  if (/method|approach|framework|model|algorithm|architecture|proposed|方法|模型|算法|框架/.test(h)) {
    return 'method';
  }
  return 'body';
}

function cleanTexInlineText(raw) {
  let s = stripTexComments(raw);
  // 移除常见包裹宏，保留内部文字
  for (let i = 0; i < 4; i++) {
    s = s.replace(/\\(?:textbf|textit|emph|text|textrm|textsf|texttt|textcolor\{[^}]*\}|underline|mbox)\{([^{}]*)\}/g, '$1');
  }
  s = s.replace(/\\(?:cite[a-zA-Z]*|ref|eqref|autoref|cref|Cref|label)\*?(?:\[[^\]]*\])?\{[^}]*\}/g, ' ');
  s = s.replace(/\$[^$]*\$/g, ' [MATH] ');
  s = s.replace(/\\[a-zA-Z]+\*?/g, ' ');
  s = s.replace(/\\[%&$#_{}~^]/g, (m) => m.slice(1));
  s = s.replace(/[{}]/g, '');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

/**
 * 确定性统计散文字数（兼容英文词 + 中文单字，剔除 LaTeX 宏与注释噪音）。
 */
export function countProseWords(text) {
  let s = stripTexComments(String(text || ''));
  // 块级公式折算为单个标记
  s = s.replace(/\\begin\{(?:equation|align|gather|multline|eqnarray)\*?\}[\s\S]*?\\end\{(?:equation|align|gather|multline|eqnarray)\*?\}/g, ' EQTOK ');
  s = s.replace(/\$\$[\s\S]*?\$\$/g, ' EQTOK ');
  s = s.replace(/\\\[[\s\S]*?\\\]/g, ' EQTOK ');
  s = s.replace(/\$[^$]+\$/g, ' EQTOK ');
  // 剥离引用与标签宏
  s = s.replace(/\\(?:cite[a-zA-Z]*|ref|eqref|autoref|cref|Cref|label|bibliography|bibliographystyle|includegraphics|input|include)\*?(?:\[[^\]]*\])?\{[^}]*\}/g, ' ');
  // 剥离 \begin{...} / \end{...} 与 \textcolor{blue}
  s = s.replace(/\\(?:begin|end)\{[^}]*\}(?:\[[^\]]*\])?/g, ' ');
  s = s.replace(/\\textcolor\{[^}]*\}/g, ' ');
  // 剥离其他控制命令名
  s = s.replace(/\\[a-zA-Z]+\*?/g, ' ');
  s = s.replace(/[{}\[\]()~]/g, ' ');

  const cjkChars = s.match(/[\u4e00-\u9fff]/g) || [];
  const nonCjk = s.replace(/[\u4e00-\u9fff]/g, ' ');
  const latinWords = nonCjk.match(/[A-Za-z0-9]+(?:['’.-][A-Za-z0-9]+)*/g) || [];
  return cjkChars.length + latinWords.length;
}

function resolveTexIncludePath(target, baseDir, rootDir) {
  const cleaned = target.trim().replace(/^["']|["']$/g, '');
  if (!cleaned) return '';
  const candidates = [];
  const withExt = extname(cleaned) ? cleaned : `${cleaned}.tex`;
  candidates.push(resolve(baseDir, cleaned), resolve(baseDir, withExt));
  if (rootDir !== baseDir) {
    candidates.push(resolve(rootDir, cleaned), resolve(rootDir, withExt));
  }
  for (const c of candidates) {
    try {
      if (existsSync(c) && statSync(c).isFile()) return c;
    } catch {
      // 忽略不可读路径
    }
  }
  return '';
}

function extractHighlightsCheck(files, rootDir) {
  const candidates = [...files];
  const siblingHighlights = join(rootDir, 'highlights.tex');
  if (existsSync(siblingHighlights) && !candidates.some((f) => f.absPath === siblingHighlights)) {
    try {
      candidates.push({
        absPath: siblingHighlights,
        relPath: relative(rootDir, siblingHighlights) || 'highlights.tex',
        content: readFileSync(siblingHighlights, 'utf-8'),
      });
    } catch {
      // 忽略
    }
  }

  for (const file of candidates) {
    const raw = stripTexComments(file.content);
    const blockMatch = raw.match(/\\begin\{highlights\}([\s\S]*?)\\end\{highlights\}/i);
    if (!blockMatch) continue;
    const body = blockMatch[1];
    const items = body
      .split(/\\item\b/)
      .slice(1)
      .map((part) => cleanTexInlineText(part))
      .filter(Boolean);

    const details = items.map((text, idx) => ({
      index: idx + 1,
      text,
      length: text.length,
      overLimit: text.length > 85,
    }));
    const overLimitCount = details.filter((d) => d.overLimit).length;
    const countValid = details.length >= 3 && details.length <= 5;
    return {
      found: true,
      file: file.relPath,
      count: details.length,
      countValid,
      overLimitCount,
      ok: countValid && overLimitCount === 0,
      items: details,
    };
  }

  return {
    found: false,
    file: '',
    count: 0,
    countValid: false,
    overLimitCount: 0,
    ok: false,
    items: [],
  };
}

function extractAbstractInfo(combinedNoComments) {
  let rawAbs = '';
  const envMatch = combinedNoComments.match(/\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/i);
  if (envMatch) {
    rawAbs = envMatch[1];
  } else {
    const cmdMatch = combinedNoComments.match(/\\abstract\s*\{([\s\S]*?)\}\s*(?:\n\s*\n|\\(?:begin|section|keywords))/i);
    if (cmdMatch) rawAbs = cmdMatch[1];
  }
  if (!rawAbs) {
    return { found: false, words: 0, hasCitation: false, hasDisplayMath: false };
  }
  const hasCitation = /\\cite[a-zA-Z]*\*?(?:\[[^\]]*\])?\{[^}]*\}/.test(rawAbs);
  const hasDisplayMath = /\\begin\{(?:equation|align|gather|multline|eqnarray)|\\\[|\$\$/.test(rawAbs);
  const words = countProseWords(rawAbs);
  return { found: true, words, hasCitation, hasDisplayMath };
}

function scanAnonymityIssues(combinedNoComments) {
  const issues = [];
  const hasReviewFlag = /\\documentclass\s*\[[^\]]*\b(?:review|anonymous|blind)\b[^\]]*\]/i.test(combinedNoComments)
    || /\\usepackage\s*\[[^\]]*\b(?:review|anonymous|blind)\b[^\]]*\]/i.test(combinedNoComments);
  const ackMatch = combinedNoComments.match(/\\section\*?\{(?:acknowledg(?:e)?ments?|致谢)\}/i);
  if (ackMatch && !hasReviewFlag) {
    issues.push('包含未屏蔽的 Acknowledgments 致谢段落');
  }
  const ghMatches = combinedNoComments.match(/https?:\/\/github\.com\/(?!anonymous\b)[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/gi) || [];
  if (ghMatches.length > 0) {
    issues.push(`发现 ${ghMatches.length} 处非匿名 GitHub 链接`);
  }
  return issues;
}

function scanUncitedMediaLabels(combinedNoComments) {
  const labelRe = /\\label\{((?:fig|tab|figure|table)[^}]*)\}/gi;
  const labels = new Set();
  let m;
  while ((m = labelRe.exec(combinedNoComments)) !== null) {
    labels.add(m[1].trim());
  }
  if (labels.size === 0) return [];
  const refRe = /\\(?:ref|eqref|autoref|cref|Cref|figref|tabref)\*?\s*\{([^}]+)\}/gi;
  const referenced = new Set();
  while ((m = refRe.exec(combinedNoComments)) !== null) {
    for (const part of m[1].split(',')) {
      referenced.add(part.trim());
    }
  }
  return [...labels].filter((lbl) => !referenced.has(lbl));
}

function countUniqueCitationKeys(combinedNoComments) {
  const citeRe = /\\cite[a-zA-Z]*\*?(?:\[[^\]]*\])?\{([^}]+)\}/g;
  const keys = new Set();
  let m;
  while ((m = citeRe.exec(combinedNoComments)) !== null) {
    for (const k of m[1].split(',')) {
      const clean = k.trim();
      if (clean) keys.add(clean);
    }
  }
  return keys.size;
}

/**
 * 0-Token 跨期刊 LaTeX 投稿合规预检。
 */
export function inspectLatexPreflight(files, rootDir) {
  const combinedRaw = files.map((f) => f.content).join('\n');
  const combinedNoComments = stripTexComments(combinedRaw);
  const detection = detectVenueIdFromTex(combinedNoComments);
  const highlights = extractHighlightsCheck(files, rootDir);
  const abstractInfo = extractAbstractInfo(combinedNoComments);
  const anonymityIssues = scanAnonymityIssues(combinedNoComments);
  const uncitedMediaLabels = scanUncitedMediaLabels(combinedNoComments);
  const citationKeyCount = countUniqueCitationKeys(combinedNoComments);

  const hasCredit = /CRediT|credit\s+authorship|printcredits|creditauthor/i.test(combinedNoComments);
  const hasCompetingInterest = /competing\s+interest|conflict(?:s)?\s+of\s+interest|declaration\s+of\s+interest/i.test(combinedNoComments);
  const hasDataAvailability = /data\s+availability|code\s+availability|availability\s+of\s+data/i.test(combinedNoComments);
  const hasKeywords = /\\begin\{(?:keyword|IEEEkeywords)\}|\\keywords\s*\{/i.test(combinedNoComments);
  const hasGenAiDeclaration = /generative\s+ai|ai-assisted\s+technolog|declaration\s+of\s+generative/i.test(combinedNoComments);
  const hasLimitations = /\\(?:sub)*section\*?(?:\[[^\]]*\])?\{[^}]*limitation/i.test(combinedNoComments);
  const hasChecklist = /paper\s+checklist|neurips.*checklist|reproducibility\s+checklist|\\section\*?\{[^}]*checklist/i.test(combinedNoComments);
  const hasEthicsStatement = /\bIRB\b|ethical\s+approval|ethics\s+committee|informed\s+consent|institutional\s+review\s+board/i.test(combinedNoComments);
  const hasFundingDisclosures = /\\(?:sub)*section\*?(?:\[[^\]]*\])?\{[^}]*(?:funding|disclosure|acknowledg)/i.test(combinedNoComments) || /\bFunding\.|\bDisclosures\./i.test(combinedNoComments);

  return {
    detectedVenueId: detection.detectedVenueId,
    matchedJournal: detection.matchedJournal,
    detectionConfidence: detection.confidence,
    fileCount: files.length,
    highlights,
    hasCredit,
    hasCompetingInterest,
    hasDataAvailability,
    abstractWords: abstractInfo.words,
    abstractFound: abstractInfo.found,
    abstractHasCitation: abstractInfo.hasCitation,
    abstractHasDisplayMath: abstractInfo.hasDisplayMath,
    hasKeywords,
    hasGenAiDeclaration,
    hasLimitations,
    hasChecklist,
    hasEthicsStatement,
    hasFundingDisclosures,
    anonymityIssues,
    uncitedMediaLabels,
    citationKeyCount,
    isElsevierDetected: detection.detectedVenueId === 'elsevier_eswa',
  };
}

/**
 * 根据当前选中的 L2 期刊透镜，动态生成 4–6 枚针对该刊的 0-Token 预检胶囊。
 */
export function buildVenuePreflightChecks(preflight, totalWords, venue) {
  if (!preflight || !venue) return [];
  const profile = Array.isArray(venue.preflightProfile)
    ? venue.preflightProfile
    : ['abstract_len', 'data', 'coi', 'uncited_media'];
  const checks = [];

  for (const key of profile) {
    if (key === 'highlights') {
      const hl = preflight.highlights || { found: false, count: 0, overLimitCount: 0, ok: false };
      checks.push({
        id: 'highlights',
        label: hl.found
          ? `Highlights ${hl.count}条${hl.overLimitCount ? ` (超${hl.overLimitCount})` : ''}`
          : 'Highlights 缺失',
        detail: hl.ok ? '符合 3–5 条且每条 ≤ 85 字符要求' : 'Elsevier 要求 3–5 条且含空格 ≤ 85 字符',
        status: hl.ok ? 'ok' : hl.found ? 'warn' : 'danger',
        expandable: hl.found ? 'highlights' : '',
      });
    } else if (key === 'credit') {
      checks.push({
        id: 'credit',
        label: 'CRediT',
        detail: preflight.hasCredit ? '已检测到 CRediT 作者贡献声明' : '未检测到 CRediT authorship contribution statement',
        status: preflight.hasCredit ? 'ok' : 'warn',
      });
    } else if (key === 'coi') {
      checks.push({
        id: 'coi',
        label: 'COI',
        detail: preflight.hasCompetingInterest ? '已包含利益冲突声明' : '缺失 Declaration of Competing Interest',
        status: preflight.hasCompetingInterest ? 'ok' : 'warn',
      });
    } else if (key === 'data') {
      checks.push({
        id: 'data',
        label: 'Data/Code',
        detail: preflight.hasDataAvailability ? '已包含数据/代码可用性声明' : '建议补充 Data / Code Availability 声明',
        status: preflight.hasDataAvailability ? 'ok' : 'warn',
      });
    } else if (key === 'genai') {
      checks.push({
        id: 'genai',
        label: 'GenAI 声明',
        detail: preflight.hasGenAiDeclaration ? '已包含 Elsevier 生成式 AI 辅助声明' : '若使用 AI 润色/辅助需补充 Declaration of Generative AI',
        status: preflight.hasGenAiDeclaration ? 'ok' : 'info',
      });
    } else if (key === 'abstract_len') {
      const [minW, maxW] = Array.isArray(venue.abstractRange) ? venue.abstractRange : [120, 250];
      const w = Number(preflight.abstractWords) || 0;
      const ok = preflight.abstractFound && w >= minW && w <= maxW;
      checks.push({
        id: 'abstract_len',
        label: preflight.abstractFound ? `摘要 ${w}词` : '摘要未检出',
        detail: `目标刊物建议摘要范围 ${minW}–${maxW} 词`,
        status: !preflight.abstractFound ? 'warn' : ok ? 'ok' : w > maxW ? 'danger' : 'warn',
      });
    } else if (key === 'abstract_clean') {
      const dirty = Boolean(preflight.abstractHasCitation || preflight.abstractHasDisplayMath);
      const reasons = [];
      if (preflight.abstractHasCitation) reasons.push('含 \\cite 引用');
      if (preflight.abstractHasDisplayMath) reasons.push('含独立公式');
      checks.push({
        id: 'abstract_clean',
        label: dirty ? '摘要违规元素' : '摘要纯净',
        detail: dirty ? `摘要中检测到：${reasons.join('、')}` : '摘要无引用、无编号公式，独立自解释',
        status: dirty ? 'danger' : 'ok',
      });
    } else if (key === 'keywords') {
      checks.push({
        id: 'keywords',
        label: 'Keywords',
        detail: preflight.hasKeywords ? '已检测到 IEEEkeywords / keywords' : '缺失 IEEEkeywords 索引词环境',
        status: preflight.hasKeywords ? 'ok' : 'warn',
      });
    } else if (key === 'anonymity') {
      const issues = Array.isArray(preflight.anonymityIssues) ? preflight.anonymityIssues : [];
      checks.push({
        id: 'anonymity',
        label: issues.length > 0 ? `匿名风险 ${issues.length}` : '双盲匿名',
        detail: issues.length > 0 ? issues.join('；') : '未检出明显致谢或非匿名仓库链接泄露',
        status: issues.length > 0 ? 'danger' : 'ok',
      });
    } else if (key === 'limitations') {
      checks.push({
        id: 'limitations',
        label: 'Limitations',
        detail: preflight.hasLimitations ? '已包含 Limitations 章节/段落' : '缺失独立 Limitations 讨论（顶会/临床 AI 常为硬门槛）',
        status: preflight.hasLimitations ? 'ok' : 'warn',
      });
    } else if (key === 'checklist') {
      checks.push({
        id: 'checklist',
        label: 'Checklist',
        detail: preflight.hasChecklist ? '已检测到 Reproducibility / Paper Checklist' : '未检测到 Paper Checklist（NeurIPS 等会议漏附可能秒拒）',
        status: preflight.hasChecklist ? 'ok' : 'warn',
      });
    } else if (key === 'ethics') {
      checks.push({
        id: 'ethics',
        label: 'IRB / 伦理',
        detail: preflight.hasEthicsStatement ? '已包含 IRB / 伦理审批声明' : '缺失 IRB 伦理审批或知情同意声明',
        status: preflight.hasEthicsStatement ? 'ok' : 'danger',
      });
    } else if (key === 'funding') {
      checks.push({
        id: 'funding',
        label: 'Funding',
        detail: preflight.hasFundingDisclosures ? '已包含 Funding / Disclosures 段落' : '缺失资助或利益披露声明（Optica 系投稿必填）',
        status: preflight.hasFundingDisclosures ? 'ok' : 'warn',
      });
    } else if (key === 'page_budget_letter') {
      const over = totalWords > 3600;
      checks.push({
        id: 'page_budget_letter',
        label: `快报体量 ${totalWords}词`,
        detail: over ? '净散文偏高，4 页快报排版可能溢出，建议对冲删减' : '体量处于 4 页快报合理区间',
        status: over ? 'warn' : 'ok',
      });
    } else if (key === 'uncited_media') {
      const uncited = Array.isArray(preflight.uncitedMediaLabels) ? preflight.uncitedMediaLabels : [];
      if (uncited.length > 0) {
        checks.push({
          id: 'uncited_media',
          label: `孤儿图表 ${uncited.length}`,
          detail: `以下 \\label 未在正文 \\ref 引用：${uncited.slice(0, 5).join(', ')}`,
          status: 'warn',
        });
      }
    }
  }

  return checks.slice(0, 6);
}

function readPdfTextFallback(filePath) {
  // 优先尝试 pdftotext，再尝试系统 python3 的 pypdf/fitz
  try {
    const out = execFileSync('pdftotext', ['-layout', filePath, '-'], {
      encoding: 'utf-8',
      timeout: 15000,
      maxBuffer: 12 * 1024 * 1024,
    });
    if (out && out.trim().length > 20) return out;
  } catch {
    // 优雅降级
  }
  const pyBins = ['/opt/anaconda3/envs/codex/bin/python', 'python3'];
  const pyCode = [
    'import sys',
    'p = sys.argv[1]',
    'text = ""',
    'try:',
    '    import fitz',
    '    doc = fitz.open(p)',
    '    text = "\\n\\n".join(page.get_text("text") for page in doc)',
    'except Exception:',
    '    from pypdf import PdfReader',
    '    r = PdfReader(p)',
    '    text = "\\n\\n".join((pg.extract_text() or "") for pg in r.pages)',
    'print(text)',
  ].join('\n');
  for (const bin of pyBins) {
    try {
      if (bin.startsWith('/') && !existsSync(bin)) continue;
      const out = execFileSync(bin, ['-c', pyCode, filePath], {
        encoding: 'utf-8',
        timeout: 20000,
        maxBuffer: 12 * 1024 * 1024,
      });
      if (out && out.trim().length > 20) return out;
    } catch {
      // 继续回退
    }
  }
  return '';
}

function buildLineSections(content, isTex) {
  const lines = content.split(/\r?\n/);
  const roles = new Array(lines.length).fill('body');
  const sectionTitles = new Array(lines.length).fill('');
  let currentRole = 'body';
  let currentTitle = '';
  let inAbstract = false;
  let seenIntroContrib = false;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const clean = isTex ? stripTexCommentLine(rawLine) : rawLine;

    if (isTex) {
      if (/\\begin\{abstract\}/i.test(clean)) {
        inAbstract = true;
        currentRole = 'abstract';
        currentTitle = 'Abstract';
      }
      const secMatch = clean.match(/\\(?:sub)*section\*?(?:\[[^\]]*\])?\{([^}]+)\}/);
      if (secMatch) {
        inAbstract = false;
        currentTitle = secMatch[1].replace(/\s+/g, ' ').trim();
        if (/intro|引言|绪论/i.test(currentTitle)) {
          seenIntroContrib = false;
        }
        currentRole = classifySectionRole(currentTitle, { introHasContributions: seenIntroContrib });
      }
      if (currentRole === 'intro_lead' && /(?:contributions?|贡献|创新点|\\begin\{itemize\}|\\begin\{enumerate\})/i.test(clean)) {
        seenIntroContrib = true;
        currentRole = 'intro_contrib';
      }
      roles[i] = currentRole;
      sectionTitles[i] = currentTitle;
      if (/\\end\{abstract\}/i.test(clean)) {
        inAbstract = false;
        currentRole = 'body';
      }
    } else {
      const mdMatch = clean.match(/^#{1,4}\s+(.+)$/);
      if (mdMatch) {
        currentTitle = mdMatch[1].trim();
        currentRole = classifySectionRole(currentTitle);
      }
      roles[i] = currentRole;
      sectionTitles[i] = currentTitle;
    }
  }

  return { roles, sectionTitles };
}

/**
 * 从 .tex 文件列表中提取无参简单宏定义（\newcommand / \renewcommand / \providecommand / \def），
 * 用于前端渲染时把 \dtnRollFiveRankIC{} 等结果宏还原为真实数值或符号。
 */
export function extractSimpleTexMacros(files) {
  const macros = {};
  let count = 0;
  const MAX_MACROS = 300;
  const cmdRe = /\\(?:newcommand|renewcommand|providecommand)\*?\s*\{?\\([a-zA-Z]{2,60})\}?\s*(?:\[[^\]]*\])?\s*\{([^{}]*)\}/g;
  const defRe = /\\def\s*\\([a-zA-Z]{2,60})\s*\{([^{}]*)\}/g;

  for (const f of files || []) {
    if (count >= MAX_MACROS) break;
    const content = stripTexComments(f?.content || '');
    for (const re of [cmdRe, defRe]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(content)) !== null) {
        if (count >= MAX_MACROS) break;
        const fullMatch = m[0];
        const name = m[1];
        const rawVal = String(m[2] || '').trim();
        // 跳过带参数的宏
        if (/\[[1-9]\]/.test(fullMatch) || /#[1-9]/.test(rawVal)) continue;
        if (!rawVal || rawVal.length > 80) continue;
        if (!(name in macros)) {
          macros[name] = rawVal;
          count++;
        }
      }
    }
  }
  return macros;
}

/**
 * 加载手稿（支持 .tex 多文件递归展开、.md/.txt 直读、.pdf 降级提取文本）。
 */
export function loadManuscript(entryPath) {
  const absEntry = resolve(String(entryPath || '').trim());
  if (!existsSync(absEntry) || !statSync(absEntry).isFile()) {
    throw new Error(`手稿文件不存在：${absEntry}`);
  }

  const ext = extname(absEntry).toLowerCase();
  const rootDir = dirname(absEntry);
  const files = [];

  if (ext === '.tex') {
    const visited = new Set();
    const visit = (fileAbs) => {
      if (visited.has(fileAbs) || files.length >= MAX_TEX_FILES) return;
      visited.add(fileAbs);
      let content = '';
      try {
        content = readFileSync(fileAbs, 'utf-8');
      } catch {
        return;
      }
      const relPath = relative(rootDir, fileAbs) || basename(fileAbs);
      const { roles, sectionTitles } = buildLineSections(content, true);
      files.push({
        absPath: fileAbs,
        relPath,
        content,
        roles,
        sectionTitles,
      });

      const dir = dirname(fileAbs);
      const lines = content.split(/\r?\n/);
      for (const rawLine of lines) {
        const clean = stripTexCommentLine(rawLine);
        const includeRe = /\\(?:input|include)\s*\{([^}]+)\}/g;
        let m;
        while ((m = includeRe.exec(clean)) !== null) {
          const resolvedChild = resolveTexIncludePath(m[1], dir, rootDir);
          if (resolvedChild) visit(resolvedChild);
        }
      }
    };
    visit(absEntry);
  } else if (ext === '.pdf') {
    const extracted = readPdfTextFallback(absEntry);
    if (!extracted) {
      throw new Error('无法从该 PDF 提取文本（请确认本机已安装 pdftotext、PyMuPDF 或 pypdf，或改用 .tex / .md 源稿）。');
    }
    const { roles, sectionTitles } = buildLineSections(extracted, false);
    files.push({
      absPath: absEntry,
      relPath: basename(absEntry),
      content: extracted,
      roles,
      sectionTitles,
    });
  } else {
    const content = readFileSync(absEntry, 'utf-8');
    const { roles, sectionTitles } = buildLineSections(content, false);
    files.push({
      absPath: absEntry,
      relPath: basename(absEntry),
      content,
      roles,
      sectionTitles,
    });
  }

  const totalWords = files.reduce((sum, f) => sum + countProseWords(f.content), 0);
  const texMacros = ext === '.tex' ? extractSimpleTexMacros(files) : {};
  const preflight =
    ext === '.tex'
      ? inspectLatexPreflight(files, rootDir)
      : {
          ...detectVenueIdFromTex(files.map((f) => f.content).join('\n')),
          fileCount: files.length,
          highlights: { found: false, ok: false, count: 0, overLimitCount: 0, items: [] },
          hasCredit: false,
          hasCompetingInterest: false,
          hasDataAvailability: false,
          isElsevierDetected: false,
        };

  // 提取章节目录摘要
  const sections = [];
  const seenSec = new Set();
  for (const f of files) {
    const lines = f.content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const title = f.sectionTitles[i];
      if (!title) continue;
      const key = `${f.relPath}::${title}`;
      if (seenSec.has(key)) continue;
      seenSec.add(key);
      sections.push({
        file: f.relPath,
        line: i + 1,
        title: title.slice(0, 80),
        role: f.roles[i],
        preview: cleanTexInlineText(lines.slice(i, i + 4).join(' ')).slice(0, MAX_SECTION_PREVIEW_CHARS),
      });
    }
  }

  return {
    entryPath: absEntry,
    rootDir,
    format: ext.replace(/^\./, '') || 'txt',
    totalWords,
    preflight,
    files,
    texMacros,
    sections: sections.slice(0, 32),
  };
}

function buildNormalizedIndexMap(text) {
  let norm = '';
  const map = [];
  let prevSpace = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      if (!prevSpace && norm.length > 0) {
        norm += ' ';
        map.push(i);
      }
      prevSpace = true;
    } else {
      norm += ch;
      map.push(i);
      prevSpace = false;
    }
  }
  return { norm: norm.trimEnd(), map };
}

function offsetToLine(content, offset) {
  let line = 1;
  for (let i = 0; i < offset && i < content.length; i++) {
    if (content[i] === '\n') line++;
  }
  return line;
}

/**
 * 在主文件与所有 \input 子文件中锚定原文片段（精确匹配 + 空白归一化匹配）。
 */
export function locateQuoteInManuscript(manuscript, verbatimQuote) {
  const quote = String(verbatimQuote || '').trim();
  if (!manuscript || !Array.isArray(manuscript.files) || !quote) {
    return { found: false, relPath: '', absPath: '', startLine: 0, endLine: 0, sectionRole: 'body', sectionTitle: '', matchedText: '', snippet: '' };
  }

  const normQuote = quote.replace(/\s+/g, ' ').trim();

  for (const file of manuscript.files) {
    let idx = file.content.indexOf(quote);
    let matchLen = quote.length;
    if (idx === -1 && normQuote.length >= 6) {
      const { norm, map } = buildNormalizedIndexMap(file.content);
      const normIdx = norm.indexOf(normQuote);
      if (normIdx !== -1 && map[normIdx] !== undefined) {
        idx = map[normIdx];
        const endMapIdx = normIdx + normQuote.length - 1;
        const endOrig = map[endMapIdx] !== undefined ? map[endMapIdx] + 1 : idx + normQuote.length;
        matchLen = Math.max(1, endOrig - idx);
      }
    }
    if (idx !== -1) {
      const startLine = offsetToLine(file.content, idx);
      const endLine = offsetToLine(file.content, idx + matchLen - 1);
      const roleIdx = Math.max(0, Math.min(file.roles.length - 1, startLine - 1));
      const matchedText = file.content.slice(idx, idx + matchLen);
      const allLines = file.content.split(/\r?\n/);
      const ctxStart = Math.max(0, startLine - 3);
      const ctxEnd = Math.min(allLines.length, endLine + 2);
      return {
        found: true,
        relPath: file.relPath,
        absPath: file.absPath,
        startLine,
        endLine,
        sectionRole: file.roles[roleIdx] || 'body',
        sectionTitle: file.sectionTitles[roleIdx] || '',
        matchedText,
        snippet: allLines.slice(ctxStart, ctxEnd).join('\n'),
      };
    }
  }

  return { found: false, relPath: '', absPath: '', startLine: 0, endLine: 0, sectionRole: 'body', sectionTitle: '', matchedText: '', snippet: '' };
}

const DEFENSIVE_PATTERNS = [
  /遗憾的是/,
  /效果有限/,
  /仍明显落后/,
  /存在严重不足/,
  /我们(?:的方法)?未能超过/,
  /需要指出的是.{0,12}(?:不足|局限|缺陷|失败)/,
  /\bunfortunately[, ]+(?:our|the proposed|this)/i,
  /\bfails?\s+to\s+(?:outperform|beat|achieve|handle)/i,
  /\bwe\s+(?:admit|acknowledge)\s+that\s+our\s+method\s+(?:is|has|suffers)/i,
  /\bit\s+should\s+be\s+noted[, ]+however[, ]+that\s+our\s+(?:method|approach|model)\s+(?:is\s+limited|fails|falls\s+short)/i,
  /\bclearly\s+inferior\b/i,
  /\bseverely\s+limited\b/i,
];

/**
 * 扫描五重防膨胀与反防御性写作护栏告警。
 */
export function scanGuardrailWarnings({
  sectionRole = 'body',
  proposedRewrite = '',
  actualDeltaWords = 0,
  wordBudgetMode = 'balanced',
  hasTrimCandidate = false,
  thesisImpact = 'core_aligned',
  isRebuttalMode = false,
}) {
  const warnings = [];
  let defensivePatchWarning = false;
  let defensiveHit = '';
  for (const re of DEFENSIVE_PATTERNS) {
    const m = String(proposedRewrite || '').match(re);
    if (m) {
      defensivePatchWarning = true;
      defensiveHit = m[0];
      warnings.push({
        code: 'defensive_patch',
        severity: 'warn',
        message: `疑似防御性补丁（命中“${m[0]}”）：建议改用条件收窄或权衡解释，避免自我削弱。`,
      });
      break;
    }
  }

  const protectedSection = ['abstract', 'intro_lead', 'conclusion'].includes(sectionRole);
  const topHeavyWarning = protectedSection && actualDeltaWords > 20;
  if (topHeavyWarning) {
    const roleLabel = sectionRole === 'abstract' ? '摘要' : sectionRole === 'conclusion' ? '结论' : '引言开场';
    warnings.push({
      code: 'top_heavy',
      severity: 'warn',
      message: isRebuttalMode
        ? `头重脚轻禁区：${roleLabel}不建议新增 +${actualDeltaWords} 词，优先仅在 Rebuttal 回复或就地收缩动词边界。`
        : `篇幅护栏：${roleLabel}属核心展示区，不建议净增 +${actualDeltaWords} 词，建议选择「保持原文」或就地精简替换。`,
    });
  }

  const swapRequiredWarning = wordBudgetMode === 'strict_zero' && actualDeltaWords > 15 && !hasTrimCandidate;
  if (swapRequiredWarning) {
    warnings.push({
      code: 'swap_required',
      severity: 'warn',
      message: `严苛限页预警：净增 +${actualDeltaWords} 词，快报模式要求配对 1 处可删减冗余句（trimCandidate）实现 Δ ≤ 0。`,
    });
  }

  const offAxisWarning = thesisImpact === 'off_axis_warning';
  if (offAxisWarning) {
    warnings.push({
      code: 'off_axis',
      severity: 'info',
      message: isRebuttalMode
        ? '偏离主战场预警：已默认锁定为“仅在 Rebuttal 界定范围，不改乱正文主线”。'
        : '主线保护：该项偏离核心主张，已默认建议「保持原文」，避免改散正文主线。',
    });
  }

  return {
    defensivePatchWarning,
    defensiveHit,
    topHeavyWarning,
    swapRequiredWarning,
    offAxisWarning,
    warnings,
  };
}
