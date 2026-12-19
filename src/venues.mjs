/**
 * Paper Arena 四层分级期刊审稿特化透镜库（L0 → L1 → L2 → L3）
 *
 * - L0：跨学科通用铁律与五重防膨胀宪章（见 docs/REVIEW_RULES_HIERARCHY.md）
 * - L1：5 大科研学科与体裁范式（DISCIPLINE_CATEGORIES）
 * - L2：8 大主流期刊/会议特化透镜（BUILTIN_VENUES，支持自定义扩展持久化）
 * - L3：拍板分流动作（edit_body / rebuttal_only / appendix_todo / ignore）
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const DISCIPLINE_CATEGORIES = [
  {
    id: 'cat_engineering_ai',
    shortLabel: '工程智能长文',
    name: '智能系统与工程应用长文',
    description: '强调系统闭环、公平基准、统计显著性与计算开销权衡，忌黑盒模块拼凑。',
  },
  {
    id: 'cat_cs_conference',
    shortLabel: 'CS/AI 顶会',
    name: '计算机与 AI 双盲顶会',
    description: '严格限页 + 附录分流 + 双盲匿名合规，强调尖锐 Novelty 边界与可复现 Checklist。',
  },
  {
    id: 'cat_optics_physics',
    shortLabel: '光学物理测量',
    name: '光学、物理与精密测量',
    description: '严查物理机制闭环、标定参数完备性与理论-仿真-实测三角互证。',
  },
  {
    id: 'cat_multidisciplinary',
    shortLabel: '综合交叉子刊',
    name: '高影响综合与交叉子刊',
    description: '跨学科可读性与主图独立叙事决定初筛生杀，严格压缩摘要与正文篇幅。',
  },
  {
    id: 'cat_empirical_biomed',
    shortLabel: '实证与临床 AI',
    name: '量化金融与生物医学实证',
    description: '零容忍未来函数、患者级数据泄露、幸存者偏差与缺失伦理/摩擦披露。',
  },
];

const VENUE_ALIASES = {
  ieee_oe_long: 'ieee_transactions',
};

export const BUILTIN_VENUES = [
  {
    id: 'elsevier_eswa',
    categoryId: 'cat_engineering_ai',
    categoryLabel: '工程智能长文',
    shortLabel: 'ESWA / Elsevier',
    cleanTitle: 'Elsevier 智能与工程应用 (ESWA / KBS / EAAI / InfoFusion)',
    name: 'Elsevier 智能与工程应用 (ESWA / KBS / EAAI / InfoFusion)',
    peerReviewModel: 'double_anonymous',
    peerReviewBadge: '双盲/单盲',
    isBuiltin: true,
    wordBudgetMode: 'balanced',
    maxNetWords: 80,
    abstractRange: [150, 280],
    pageLimitHint: '重工程应用闭环与统计显著性（整篇净增建议 ≤ +80 词）',
    defaultRevisionStyle: 'elsevier_blue',
    supportsHighlightsCheck: true,
    preflightProfile: ['highlights', 'credit', 'coi', 'data', 'genai', 'uncited_media'],
    rhetoricPreference: '应用决策价值明确、机理协同清楚、实验统计严谨、忌教科书式背景堆砌',
    deskRejectTriggers: [
      '纯黑盒 A+B 模块拼接，缺少智能/专家系统定位与真实决策场景闭环',
      '缺少独立 Highlights 文件或任一条超过 85 字符（含空格）',
      '缺失 CRediT、利益冲突（COI）、数据可用性或 Generative AI 声明',
    ],
    redlines: [
      '智能/专家系统定位与决策应用闭环：严查纯黑盒 A+B 拼模块而无机理协同与实际工程/管理决策价值的秒拒风险。',
      '统计显著性与计算开销刚需：多随机种子均值±标准差、Wilcoxon/Friedman 显著性检验，以及参数量/FLOPs/推理耗时对比，拒绝单次跑分孤证。',
      '砍除教科书式背景堆砌：禁止大段复述标准 Transformer/LSTM/基础滤波公式充字数，改用 trimCandidate 对冲篇幅。',
      'Elsevier 投稿硬规范：Highlights 3–5 条且每条含空格 ≤ 85 字符，备齐 CRediT、利益冲突、数据可用性与 Generative AI 辅助声明。',
    ],
    detectPatterns: [
      /\\documentclass[^{]*\{(?:elsarticle|cas-sc|cas-dc)\}/i,
      /\\journal\s*\{[^}]*(?:Expert Systems|Knowledge-Based|Engineering Applications|Information Fusion|Elsevier)/i,
      /Expert Systems with Applications/i,
      /elsarticle/i,
    ],
  },
  {
    id: 'ieee_transactions',
    categoryId: 'cat_engineering_ai',
    categoryLabel: '工程智能长文',
    shortLabel: 'IEEE Trans.',
    cleanTitle: 'IEEE Transactions 信号/控制/测量长文 (TSP / TIM / TNNLS / TCYB)',
    name: 'IEEE Transactions 信号/控制/测量长文 (TSP / TIM / TNNLS / TCYB)',
    peerReviewModel: 'single_anonymous',
    peerReviewBadge: '单盲审稿',
    isBuiltin: true,
    wordBudgetMode: 'balanced',
    maxNetWords: 80,
    abstractRange: [150, 250],
    pageLimitHint: '摘要 150–250 词无引用无公式，重符号严谨与复杂度分析（≤ +80 词）',
    defaultRevisionStyle: 'clean',
    supportsHighlightsCheck: false,
    preflightProfile: ['abstract_len', 'abstract_clean', 'keywords', 'uncited_media', 'data'],
    rhetoricPreference: '符号首次定义严谨、假设边界明确、理论与实测相互印证、给出复杂度与硬件延迟',
    deskRejectTriggers: [
      '摘要超 250 词或包含 \\cite 引用与编号数学公式',
      '缺失 IEEEkeywords 索引词或存在未定义物理量符号/单位',
      '仅有孤立仿真结果而无硬件平台、实时性或实际测量验证',
    ],
    redlines: [
      '摘要合规铁律：严格控制在 150–250 词内，禁止嵌入引用编号与独立数学公式，独立自解释。',
      '理论假设与符号闭环：每个变量首次出现须交代物理意义、量纲与边界条件，定理推导须说明适用前提。',
      '计算复杂度与实时性：给出时间/空间复杂度、硬件平台与实测延迟，并辅以消融对照。',
    ],
    detectPatterns: [
      /\\documentclass[^{]*\{IEEEtran\}/i,
      /\\begin\{IEEEkeywords\}/i,
      /IEEE Transactions/i,
    ],
  },
  {
    id: 'ai_conference',
    categoryId: 'cat_cs_conference',
    categoryLabel: 'CS/AI 顶会',
    shortLabel: 'AI 顶会',
    cleanTitle: 'AI 与计算机顶会 (NeurIPS / ICLR / CVPR / ACL / ICML)',
    name: 'AI 与计算机顶会 (NeurIPS / ICLR / CVPR / ACL / ICML)',
    peerReviewModel: 'double_anonymous',
    peerReviewBadge: '双盲审稿',
    isBuiltin: true,
    wordBudgetMode: 'page_cap_appendix',
    maxNetWords: 40,
    pageLimitHint: '8–9 页正文死线（繁琐证明/次要消融强制分流 Appendix）',
    defaultRevisionStyle: 'clean',
    supportsHighlightsCheck: false,
    preflightProfile: ['anonymity', 'limitations', 'checklist', 'data', 'uncited_media'],
    rhetoricPreference: 'Novelty 边界锋利、公平 SOTA 同口径对比、核心消融扎实、双盲绝对匿名',
    deskRejectTriggers: [
      '双盲匿名泄露：未屏蔽致谢、机构名或裸 GitHub 个人仓库链接',
      '缺少 Paper Checklist 或 Limitations 章节（NeurIPS/ACL 等硬性秒拒项）',
      '正文超页或将关键主实验/消融塞进补充材料',
    ],
    redlines: [
      '双盲匿名与合规清单：清零机构/作者/未匿名代码仓线索，补齐 Limitations 与 Reproducibility Checklist。',
      'Novelty 边界切分：清晰对比最相近并发/近期工作，破除“工程拼凑 A+B”质疑。',
      '同口径公平 SOTA 对比：对齐算力预算、训练轮次、数据增强与评测协议，并将次要证明移入 Appendix。',
    ],
    detectPatterns: [
      /\\usepackage[^{]*\{(?:neurips|iclr|cvpr|acl|icml)/i,
      /\\documentclass[^{]*\{acmart\}/i,
      /(?:NeurIPS|ICLR|CVPR|ICML|ACL)/,
    ],
  },
  {
    id: 'optics_letters',
    categoryId: 'cat_optics_physics',
    categoryLabel: '光学物理测量',
    shortLabel: 'OL / 快报',
    cleanTitle: '光学与工程快报 (Optics Letters / IEEE PTL / SPL)',
    name: '光学与工程快报 (Optics Letters / IEEE PTL / SPL)',
    peerReviewModel: 'single_anonymous',
    peerReviewBadge: '单盲快报',
    isBuiltin: true,
    wordBudgetMode: 'strict_zero',
    maxNetWords: 0,
    abstractRange: [80, 150],
    pageLimitHint: '4 页死红线（强制 Δ ≤ 0，新增 > 15 词须配对删减冗余句）',
    defaultRevisionStyle: 'clean',
    supportsHighlightsCheck: false,
    preflightProfile: ['abstract_len', 'page_budget_letter', 'funding', 'uncited_media'],
    rhetoricPreference: '开门见山、物理机制直给、关键标定参数完备、砍光泛化背景综述',
    deskRejectTriggers: [
      '超 4 页排版死线（含摘要、图表、致谢与全部参考文献）',
      '缺失波长/SNR/分辨率/采样率/误差棒等核心标定参数',
      '泛化综述引言过长，缺乏快速传播的新物理效应或关键性能突破',
    ],
    redlines: [
      '4 页版面死红线：严禁扩写相关工作与背景综述，所有新增细节须与冗余过程句等量对冲（Δ ≤ 0）。',
      '物理机制自洽性：核心公式与实验现象必须形成因果闭环，禁止定性空话。',
      '关键标定参数完备：波长、SNR、分辨率、采样率、误差棒与资助声明（Funding/Disclosures）一次交代清楚。',
    ],
    detectPatterns: [
      /\\documentclass[^{]*\{(?:opticajnl|osajnl|optica)\}/i,
      /Optics Letters/i,
      /IEEE Photonics Technology Letters/i,
    ],
  },
  {
    id: 'optics_express',
    categoryId: 'cat_optics_physics',
    categoryLabel: '光学物理测量',
    shortLabel: 'Optics Express',
    cleanTitle: '光电与光学长文 (Optics Express / Photonics Research / JLT)',
    name: '光电与光学长文 (Optics Express / Photonics Research / JLT)',
    peerReviewModel: 'single_anonymous',
    peerReviewBadge: '单盲审稿',
    isBuiltin: true,
    wordBudgetMode: 'balanced',
    maxNetWords: 80,
    abstractRange: [100, 180],
    pageLimitHint: '中长篇幅，重理论-仿真-实测三角互证（净增建议 ≤ +80 词）',
    defaultRevisionStyle: 'clean',
    supportsHighlightsCheck: false,
    preflightProfile: ['abstract_len', 'funding', 'data', 'uncited_media'],
    rhetoricPreference: '光路与实验装置可复现、理论-仿真-实测定量对标、误差来源剖析清晰',
    deskRejectTriggers: [
      '仅给出孤立数值仿真，缺乏实验验证或关键噪声/公差敏感性分析',
      '缺失资助声明（Funding）、利益冲突（Disclosures）或数据可用性说明',
    ],
    redlines: [
      '理论-仿真-实测三角互证：定量对比趋势与偏差来源，避免只放孤立仿真图。',
      '实验装置与标定完备：给出光源参数、探测器噪声基底、校准步骤与不确定度传播。',
      '清晰展示可复现性与工程约束：补充工作带宽、功耗、稳定性及核心权衡边界。',
    ],
    detectPatterns: [
      /opex3|opticajnl.*express/i,
      /Optics Express/i,
      /Photonics Research/i,
      /Journal of Lightwave Technology/i,
    ],
  },
  {
    id: 'nature_subjournal',
    categoryId: 'cat_multidisciplinary',
    categoryLabel: '综合交叉子刊',
    shortLabel: 'Nature 子刊',
    cleanTitle: '高影响综合与交叉子刊 (Nature Comms / Light: Sci. & Appl.)',
    name: '高影响综合与交叉子刊 (Nature Comms / Light: Sci. & Appl.)',
    peerReviewModel: 'single_anonymous',
    peerReviewBadge: '可选双盲',
    isBuiltin: true,
    wordBudgetMode: 'strict_zero',
    maxNetWords: 0,
    abstractRange: [120, 200],
    pageLimitHint: '极度克制版面（摘要 ≤ 200 词无引用，强制 Δ ≤ 0），主图决定生杀',
    defaultRevisionStyle: 'clean',
    supportsHighlightsCheck: false,
    preflightProfile: ['abstract_len', 'abstract_clean', 'data', 'coi', 'uncited_media'],
    rhetoricPreference: '跨学科可读性高、去私有缩写行话、主图自解释叙事闭环',
    deskRejectTriggers: [
      '摘要超 200 词、含文献引用或塞满小同行私有缩写',
      '主图（Main Figures）脱离正文无法还原核心发现与统计显著性',
      '缺失 Data/Code Availability 或利益冲突声明',
    ],
    redlines: [
      '跨学科可读性：摘要控制在 150–200 词无引用，清除小同行生僻缩写，确保非细分领域读者 30 秒看懂价值。',
      '主图（Main Figures）独立叙事闭环：单看图与图注即可还原核心发现、样本量与统计检验信息。',
      '普适机理深度：从单一实验现象提炼可迁移规律，避免局限于特例调参或局部工程优化。',
    ],
    detectPatterns: [
      /\\documentclass[^{]*\{(?:sn-jnl|wlscirep|nature)\}/i,
      /Nature Communications|Light:\s*Science/i,
    ],
  },
  {
    id: 'quant_finance',
    categoryId: 'cat_empirical_biomed',
    categoryLabel: '实证与临床 AI',
    shortLabel: '量化实证',
    cleanTitle: '量化金融与数据实证 (Quantitative Finance / FinTech / Empirical Finance)',
    name: '量化金融与数据实证 (Quantitative Finance / FinTech / Empirical Finance)',
    peerReviewModel: 'double_anonymous',
    peerReviewBadge: '双盲审稿',
    isBuiltin: true,
    wordBudgetMode: 'balanced',
    maxNetWords: 80,
    abstractRange: [100, 220],
    pageLimitHint: '重样本外验证、零未来函数与交易摩擦披露（净增 ≤ +80 词）',
    defaultRevisionStyle: 'clean',
    supportsHighlightsCheck: false,
    preflightProfile: ['abstract_len', 'data', 'coi', 'uncited_media'],
    rhetoricPreference: '零未来函数、严格样本外切分、交易成本与不同市场周期稳健性全披露',
    deskRejectTriggers: [
      '存在未来函数（Look-ahead Bias）、全样本标准化或前视标签泄露',
      '未披露幸存者偏差（退市/停牌/财报滞后）及双边交易手续费与滑点',
    ],
    redlines: [
      '未来函数（Look-ahead Bias）与样本外切分：严格核查特征构建、标准化与滚动窗口的时间戳边界。',
      '幸存者偏差与数据清洗：确认涵盖退市标的、停牌、涨跌停及财报发布滞后。',
      '交易摩擦与稳健性：披露双边手续费、滑点、换手率敏感性与不同市场周期表现。',
    ],
    detectPatterns: [
      /(?:Quantitative Finance|Journal of Financial|FinTech|Empirical Finance|asset pricing|look-ahead bias)/i,
    ],
  },
  {
    id: 'biomed_clinical_ai',
    categoryId: 'cat_empirical_biomed',
    categoryLabel: '实证与临床 AI',
    shortLabel: '生物医学 AI',
    cleanTitle: '生物医学与临床智能 (MedIA / IEEE JBHI / Nature Medicine)',
    name: '生物医学与临床智能 (MedIA / IEEE JBHI / Nature Medicine)',
    peerReviewModel: 'double_anonymous',
    peerReviewBadge: '双盲/单盲',
    isBuiltin: true,
    wordBudgetMode: 'balanced',
    maxNetWords: 80,
    abstractRange: [150, 250],
    pageLimitHint: '严查患者级数据隔离、外部队列验证与 IRB 伦理审查（≤ +80 词）',
    defaultRevisionStyle: 'clean',
    supportsHighlightsCheck: false,
    preflightProfile: ['ethics', 'data', 'coi', 'limitations', 'uncited_media'],
    rhetoricPreference: '临床价值与可解释性优先、严禁患者级切片泄露、遵循 TRIPOD/CONSORT-AI 报告规范',
    deskRejectTriggers: [
      '缺少 IRB 伦理审批编号或知情同意声明',
      '切片级（而非患者级）随机划分导致严重数据泄露',
      '缺少置信区间、校准曲线或跨中心外部验证讨论',
    ],
    redlines: [
      '数据泄露防线：必须按患者/机构级划分训练与测试集，严禁同一患者图像/记录跨集合出现。',
      '伦理与合规声明：明确 IRB/伦理审批、知情同意、隐私脱敏及数据可用性限制说明。',
      '临床统计学严谨性：报告 AUROC 95% 置信区间、敏感度/特异度与临床决策收益，避免只报准确率。',
    ],
    detectPatterns: [
      /Medical Image Analysis|IEEE Journal of Biomedical|Nature Medicine|JBHI|clinical\s+cohort|IRB\s+approval/i,
    ],
  },
];

function atomicWriteJson(filePath, data) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  renameSync(tmpPath, filePath);
}

export function loadCustomVenues(dataDir) {
  const filePath = join(dataDir, 'venues.json');
  if (!existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf-8'));
    return Array.isArray(parsed) ? parsed.filter((v) => v && typeof v.id === 'string') : [];
  } catch {
    return [];
  }
}

export function listAllVenues(dataDir) {
  const custom = loadCustomVenues(dataDir);
  const byId = new Map();
  for (const v of BUILTIN_VENUES) {
    const { detectPatterns, ...serializable } = v;
    byId.set(v.id, serializable);
  }
  for (const v of custom) {
    byId.set(v.id, {
      categoryId: 'cat_engineering_ai',
      categoryLabel: '自定义期刊',
      peerReviewModel: 'double_anonymous',
      peerReviewBadge: '自定义',
      abstractRange: [120, 250],
      preflightProfile: ['abstract_len', 'data', 'coi', 'uncited_media'],
      deskRejectTriggers: [],
      ...v,
      isBuiltin: false,
    });
  }
  return [...byId.values()];
}

export function getVenueById(dataDir, venueId) {
  const normalizedId = VENUE_ALIASES[venueId] || venueId;
  const all = listAllVenues(dataDir);
  return all.find((v) => v.id === normalizedId) || all[0];
}

export function saveCustomVenue(dataDir, profile) {
  const safeId =
    String(profile.id || profile.name || '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || `custom_${Date.now()}`;

  const cat = DISCIPLINE_CATEGORIES.find((c) => c.id === profile.categoryId) || DISCIPLINE_CATEGORIES[0];

  const normalized = {
    id: safeId,
    categoryId: cat.id,
    categoryLabel: cat.shortLabel,
    shortLabel: String(profile.shortLabel || profile.name || safeId).slice(0, 20),
    cleanTitle: String(profile.cleanTitle || profile.name || safeId).slice(0, 120),
    name: String(profile.name || safeId).slice(0, 120),
    peerReviewModel: ['double_anonymous', 'single_anonymous', 'open_review'].includes(profile.peerReviewModel)
      ? profile.peerReviewModel
      : 'double_anonymous',
    peerReviewBadge: String(profile.peerReviewBadge || '自定义').slice(0, 16),
    isBuiltin: false,
    wordBudgetMode: ['strict_zero', 'balanced', 'page_cap_appendix'].includes(profile.wordBudgetMode)
      ? profile.wordBudgetMode
      : 'balanced',
    maxNetWords: Number.isFinite(Number(profile.maxNetWords))
      ? Math.max(-500, Math.min(500, Math.round(Number(profile.maxNetWords))))
      : profile.wordBudgetMode === 'strict_zero'
        ? 0
        : 80,
    abstractRange: Array.isArray(profile.abstractRange) && profile.abstractRange.length === 2
      ? profile.abstractRange.map((n) => Number(n) || 150)
      : [120, 250],
    pageLimitHint: String(profile.pageLimitHint || '自定义期刊版面预算').slice(0, 160),
    defaultRevisionStyle: profile.defaultRevisionStyle === 'elsevier_blue' ? 'elsevier_blue' : 'clean',
    supportsHighlightsCheck: Boolean(profile.supportsHighlightsCheck),
    preflightProfile: Array.isArray(profile.preflightProfile)
      ? profile.preflightProfile.map((s) => String(s)).slice(0, 8)
      : ['abstract_len', 'data', 'coi', 'uncited_media'],
    rhetoricPreference: String(profile.rhetoricPreference || '论证严密、紧扣核心主线、避免防御性冗余').slice(0, 240),
    deskRejectTriggers: Array.isArray(profile.deskRejectTriggers)
      ? profile.deskRejectTriggers.map((item) => String(item).trim()).filter(Boolean).slice(0, 5)
      : [],
    redlines: Array.isArray(profile.redlines)
      ? profile.redlines.map((item) => String(item).trim()).filter(Boolean).slice(0, 6)
      : [],
    updatedAt: new Date().toISOString(),
  };

  const existing = loadCustomVenues(dataDir).filter((v) => v.id !== normalized.id);
  existing.unshift(normalized);
  atomicWriteJson(join(dataDir, 'venues.json'), existing);
  return normalized;
}

export function detectVenueIdFromTex(combinedText) {
  const sample = String(combinedText || '');
  if (!sample) return { detectedVenueId: 'elsevier_eswa', matchedJournal: '', confidence: 'default' };

  const journalMatch = sample.match(/\\journal\s*\{([^}]{1,160})\}/i);
  const matchedJournal = journalMatch ? journalMatch[1].replace(/\s+/g, ' ').trim() : '';

  for (const venue of BUILTIN_VENUES) {
    for (const re of venue.detectPatterns) {
      if (re.test(sample)) {
        return {
          detectedVenueId: venue.id,
          matchedJournal,
          confidence: 'high',
        };
      }
    }
  }
  return { detectedVenueId: 'elsevier_eswa', matchedJournal, confidence: 'default' };
}
