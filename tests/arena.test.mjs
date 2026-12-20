import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { buildVenuePreflightChecks, countProseWords, loadManuscript, locateQuoteInManuscript } from '../src/tex_analyzer.mjs';
import { resolveRootConversationId } from '../src/state.mjs';
import { BUILTIN_VENUES, DISCIPLINE_CATEGORIES, getVenueById } from '../src/venues.mjs';

const ROOT = resolve(import.meta.dirname, '..');

test('resolveRootConversationId traces subagent UUID back to root conversation', () => {
  const base = mkdtempSync(join(tmpdir(), 'pa-brain-'));
  try {
    const rootId = '11111111-1111-4111-8111-111111111111';
    const childId = '22222222-2222-4222-8222-222222222222';
    const rootLogs = join(base, rootId, '.system_generated', 'logs');
    const childLogs = join(base, childId, '.system_generated', 'logs');
    mkdirSync(rootLogs, { recursive: true });
    mkdirSync(childLogs, { recursive: true });
    writeFileSync(join(rootLogs, 'transcript.jsonl'), JSON.stringify({ step_index: 0, type: 'USER_INPUT', content: 'hi' }) + '\n');
    writeFileSync(
      join(childLogs, 'transcript.jsonl'),
      JSON.stringify({ step_index: 0, type: 'SYSTEM_MESSAGE', content: `[Message] sender=${rootId} content=work` }) + '\n'
    );
    assert.equal(resolveRootConversationId(childId, base), rootId);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('multi-file LaTeX \\input parsing, ESWA detection & Highlights 85-char check', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pa-tex-'));
  try {
    writeFileSync(
      join(dir, 'main.tex'),
      `\\documentclass[review]{elsarticle}
\\journal{Expert Systems with Applications}
\\newcommand{\\sampleRankIC}{0.1962}
\\newcommand{\\withArg}[1]{\\textbf{#1}}
\\begin{document}
\\begin{abstract}
Our expert system achieves fast and accurate industrial fault diagnosis under heavy noise.
\\end{abstract}
% \\input{commented_out}
\\input{sections/exp}
\\section*{CRediT authorship contribution statement}
Alice: Conceptualization.
\\end{document}
`
    );
    mkdirSync(join(dir, 'sections'), { recursive: true });
    writeFileSync(
      join(dir, 'highlights.tex'),
      `\\begin{highlights}
\\item Proposes a lightweight physics-guided expert system for real-time diagnosis.
\\item This highlight sentence is intentionally way too long and definitely exceeds the strict eighty-five character Elsevier limit.
\\item Validated across three industrial benchmarks with Wilcoxon tests.
\\end{highlights}
`
    );
    writeFileSync(
      join(dir, 'sections', 'exp.tex'),
      '\\section{Experiments}\nWe evaluate our model on three datasets with single-run accuracy of 95.2\\%.\n'
    );

    const ms = loadManuscript(join(dir, 'main.tex'));
    assert.equal(ms.files.length, 2);
    assert.equal(ms.preflight.detectedVenueId, 'elsevier_eswa');
    assert.equal(ms.preflight.isElsevierDetected, true);
    assert.equal(ms.preflight.highlights.found, true);
    assert.equal(ms.preflight.highlights.count, 3);
    assert.equal(ms.preflight.highlights.overLimitCount, 1);
    assert.equal(ms.preflight.hasCredit, true);
    assert.equal(ms.preflight.hasDataAvailability, false);
    assert.equal(ms.texMacros.sampleRankIC, '0.1962', 'must extract parameterless macros');
    assert.equal(ms.texMacros.withArg, undefined, 'must skip parameterized macros');

    const loc = locateQuoteInManuscript(ms, 'single-run accuracy of 95.2\\%.');
    assert.equal(loc.found, true);
    assert.equal(loc.relPath, 'sections/exp.tex');
    assert.equal(loc.sectionRole, 'experiment');

    assert.equal(countProseWords('Our method \\cite{a2024} improves accuracy by 3.2\\% under $x+y$.'), 8);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('L1/L2 hierarchy: 5 categories, 8 venues, alias fallback & dynamic cross-venue 0-Token preflight', () => {
  assert.equal(DISCIPLINE_CATEGORIES.length, 5);
  assert.equal(BUILTIN_VENUES.length, 8);
  assert.equal(getVenueById(mkdtempSync(join(tmpdir(), 'pa-alias-')), 'ieee_oe_long').id, 'ieee_transactions');

  for (const v of BUILTIN_VENUES) {
    const title = v.cleanTitle || v.name;
    assert.equal((title.match(/\(/g) || []).length, (title.match(/\)/g) || []).length, `unbalanced parens: ${title}`);
    assert.ok(DISCIPLINE_CATEGORIES.some((c) => c.id === v.categoryId), `invalid categoryId for ${v.id}`);
  }

  const dir = mkdtempSync(join(tmpdir(), 'pa-preflight-'));
  try {
    // AI 顶会：匿名泄露 + 缺失 Limitations / Checklist
    const aiTex = join(dir, 'neurips.tex');
    writeFileSync(
      aiTex,
      `\\documentclass{article}
\\usepackage{neurips_2025}
\\begin{document}
\\begin{abstract}We propose a fast model.\\end{abstract}
\\section{Method}
Code is available at https://github.com/alice/secret-repo.
\\begin{figure}\\label{fig:orphan}x\\end{figure}
\\section*{Acknowledgments}
Thanks to Prof. Bob.
\\end{document}`
    );
    const aiMs = loadManuscript(aiTex);
    assert.equal(aiMs.preflight.detectedVenueId, 'ai_conference');
    const aiVenue = getVenueById(dir, 'ai_conference');
    const aiChecks = buildVenuePreflightChecks(aiMs.preflight, aiMs.totalWords, aiVenue);
    assert.equal(aiChecks.find((c) => c.id === 'anonymity')?.status, 'danger');
    assert.equal(aiChecks.find((c) => c.id === 'limitations')?.status, 'warn');
    assert.equal(aiChecks.find((c) => c.id === 'checklist')?.status, 'warn');
    assert.equal(aiChecks.find((c) => c.id === 'uncited_media')?.status, 'warn');

    // IEEE Trans：摘要含引用且缺 IEEEkeywords
    const ieeeTex = join(dir, 'ieee.tex');
    writeFileSync(
      ieeeTex,
      `\\documentclass{IEEEtran}
\\begin{document}
\\begin{abstract}Our estimator improves prior work \\cite{smith2024} under heavy noise.\\end{abstract}
\\section{Introduction}Body text.
\\end{document}`
    );
    const ieeeMs = loadManuscript(ieeeTex);
    assert.equal(ieeeMs.preflight.detectedVenueId, 'ieee_transactions');
    const ieeeChecks = buildVenuePreflightChecks(ieeeMs.preflight, ieeeMs.totalWords, getVenueById(dir, 'ieee_transactions'));
    assert.equal(ieeeChecks.find((c) => c.id === 'abstract_clean')?.status, 'danger');
    assert.equal(ieeeChecks.find((c) => c.id === 'keywords')?.status, 'warn');

    // 生物医学 AI：缺少 IRB 伦理审批
    const bioChecks = buildVenuePreflightChecks(ieeeMs.preflight, ieeeMs.totalWords, getVenueById(dir, 'biomed_clinical_ai'));
    assert.equal(bioChecks.find((c) => c.id === 'ethics')?.status, 'danger');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('paper-arena MCP server enforces guardrails end-to-end', async () => {
  const workDir = mkdtempSync(join(tmpdir(), 'pa-e2e-'));
  const dataDir = join(workDir, 'data');
  const texPath = join(workDir, 'main.tex');
  writeFileSync(
    texPath,
    `\\documentclass[review]{elsarticle}
\\journal{Expert Systems with Applications}
\\begin{document}
\\begin{abstract}
We propose an expert diagnosis framework for real-time industrial monitoring with low latency.
\\end{abstract}
\\section{Experiments}
We evaluate our method on benchmark A and report 94.5\\% accuracy using a single run.
In addition, standard textbook definitions of recurrent neural networks are restated here for completeness and background reference.
\\section{Conclusion}
The proposed method resolves the latency bottleneck effectively.
\\end{document}
`
  );

  const transport = new StdioClientTransport({
    command: 'node',
    args: [join(ROOT, 'dist', 'server.cjs'), `--data-dir=${dataDir}`],
    env: { ...process.env, PAPER_ARENA_CONVERSATION_ID: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
  });
  const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: {} });

  try {
    await client.connect(transport);

    const tools = await client.listTools();
    const byName = new Map(tools.tools.map((t) => [t.name, t]));
    assert.ok(byName.has('arena_open'));
    assert.ok(byName.has('arena_lock_context'));
    assert.ok(byName.has('arena_publish_review'));
    assert.ok(byName.has('arena_export_artifact'));
    assert.deepEqual(byName.get('app_set_card_decision')._meta?.ui?.visibility, ['app']);
    assert.equal(byName.get('arena_open')._meta?.['com.google.antigravity/ui']?.entrypoints?.[0]?.hideFloatingComposer, true);

    // 确认 UI HTML 存在、无外部 CDN、无原生 <select>、期刊选项完整无截断
    const res = await client.readResource({ uri: 'ui://paper-arena/app.html' });
    const html = res.contents[0].text;
    assert.ok(html.includes('Paper Arena'));
    assert.ok(html.includes('pa-pop-menu'));
    assert.ok(html.includes('pa-thesis-metric'), 'must render primaryMetric in non-overflowing block');
    assert.ok(html.includes('pa-math-inline'), 'must include KaTeX MathML inline rendering');
    assert.ok(html.includes('pa-math-display'), 'must include KaTeX MathML display rendering');
    assert.ok(html.includes('pa-tex-macro-val'), 'must include simple LaTeX macro expansion rendering');
    assert.ok(html.includes('渲染') && html.includes('源码'), 'must include rendered/raw toggle');
    assert.ok(html.includes('修改正文'), 'must use self-check wording by default');
    assert.ok(html.includes('保持原文'), 'must use keep-original wording by default');
    assert.ok(html.includes('导出修改清单'), 'must use revision checklist export label by default');
    assert.ok(html.includes('app_confirm_all_decisions'), 'must support explicit confirm-all action');
    assert.ok(html.includes('改后复审'), 'must use intuitive re-review label');
    assert.ok(!html.includes('重新收敛审稿'), 'must not keep confusing jargon button label');
    assert.ok(!/<select\b/i.test(html), 'must not use ugly native <select>');
    assert.ok(!/\.slice\(0,\s*22\)/.test(html), 'must not truncate venue names mid-parenthesis');
    assert.ok(!/https?:\/\/(?:cdn\.|cdnjs|unpkg|fonts\.googleapis)/i.test(html));
    assert.ok(html.includes('com.google.antigravity/message'), 'must support target:new 1-click dispatch');
    assert.ok(html.includes('app_bind_session'), 'must bind draft session to spawned conversation');
    assert.ok(html.includes('app_direct_export'), 'must support 0-token direct export fallback');
    assert.ok(!html.includes('if (caps?.message && payload.prompt)'), 'must not pre-gate sendMessage on caps.message');

    // 0. 未加载论文前禁止发起审稿 / 引文核查
    const noFileReview = await client.callTool({
      name: 'app_build_action_payload',
      arguments: { action: 'review_now' },
    });
    assert.equal(noFileReview.isError, true);

    // 1. 锁定 ESWA 手稿
    const lockRes = await client.callTool({
      name: 'arena_lock_context',
      arguments: {
        manuscriptPath: texPath,
        mode: 'manuscript',
        coreThesis: { claim: '面向低延迟工业监控的轻量专家诊断框架', primaryMetric: '推理延迟与多噪声 F1', nonGoals: '离线极限精度冠军' },
      },
    });
    assert.ok(!lockRes.isError);
    assert.equal(lockRes.structuredContent.activeVenue.id, 'elsevier_eswa');
    assert.equal(lockRes.structuredContent.session.revisionStyle, 'elsevier_blue');
    for (const v of lockRes.structuredContent.venues) {
      const title = v.cleanTitle || v.name;
      const opens = (title.match(/\(/g) || []).length;
      const closes = (title.match(/\)/g) || []).length;
      assert.equal(opens, closes, `unbalanced parens in venue title: ${title}`);
    }

    // 2. 硬限校验：majorItems > 3 必须拒绝
    const makeCard = (i) => ({
      title: `Card ${i}`,
      critique: 'Test',
      verbatimQuote: 'We evaluate our method on benchmark A and report 94.5\\% accuracy using a single run.',
    });
    const tooManyRes = await client.callTool({
      name: 'arena_publish_review',
      arguments: { majorItems: [makeCard(1), makeCard(2), makeCard(3), makeCard(4)], polishItems: [] },
    });
    assert.equal(tooManyRes.isError, true);

    // 3. 原文锚定校验：虚构 quote 必须拒绝
    const badQuoteRes = await client.callTool({
      name: 'arena_publish_review',
      arguments: {
        majorItems: [{ title: 'Bad Quote', critique: 'Test', verbatimQuote: 'This sentence definitely does not exist in tex.' }],
        polishItems: [],
      },
    });
    assert.equal(badQuoteRes.isError, true);

    // 4. 合法发布：测试防御性补丁黄灯、off_axis 默认锁 rebuttal_only、以及对冲词数实算
    const pubRes = await client.callTool({
      name: 'arena_publish_review',
      arguments: {
        summary: 'ESWA 特化收敛审稿完成。',
        majorItems: [
          {
            perspective: 'venue_redline',
            title: '缺少多随机种子与统计显著性',
            critique: 'ESWA 拒绝单次跑分孤证。',
            verbatimQuote: 'We evaluate our method on benchmark A and report 94.5\\% accuracy using a single run.',
            proposedRewrite: 'We evaluate our method on benchmark A over 5 seeds (94.5\\% $\\pm$ 0.3\\%) with Wilcoxon tests ($p < 0.01$).',
            rebuttalDraft: 'We added 5-seed statistics and Wilcoxon test results.',
            trimCandidate: {
              verbatimQuote: 'In addition, standard textbook definitions of recurrent neural networks are restated here for completeness and background reference.',
              reason: '砍掉教科书式背景复述对冲篇幅',
            },
          },
          {
            perspective: 'method_boundary',
            title: '要求对比离线千亿参数大模型',
            critique: '偏离低延迟工业监控主线。',
            verbatimQuote: 'The proposed method resolves the latency bottleneck effectively.',
            proposedRewrite: 'Unfortunately, our method is clearly inferior to huge offline models.',
            thesisImpact: 'off_axis_warning',
          },
        ],
        polishItems: [],
      },
    });
    assert.ok(!pubRes.isError);
    const cards = pubRes.structuredContent.session.majorItems;
    assert.equal(cards[0].location.sectionRole, 'experiment');
    assert.ok(cards[0].trimCandidate.wordsSaved > 10);
    assert.equal(cards[1].decision, 'rebuttal_only');
    assert.equal(cards[1].guardrails.offAxisWarning, true);
    assert.equal(cards[1].guardrails.defensivePatchWarning, true);
    assert.equal(pubRes.structuredContent.balance.decided, 0, 'newly published cards must start unconfirmed');
    assert.ok(pubRes.structuredContent.contextSyncSummary.includes('[Paper Arena 自查修改结论'));
    assert.ok(
      cards[1].guardrails.warnings.some((w) => w.code === 'off_axis' && !w.message.includes('Rebuttal')),
      'self-check mode guardrails must not use Rebuttal wording'
    );
    assert.ok(Array.isArray(pubRes.structuredContent.venueChecks));
    assert.equal(pubRes.structuredContent.categories.length, 5);

    // 4b. 显式点击单卡决策 -> decided === 1；一键采纳全部 -> decided === total
    const decOneRes = await client.callTool({
      name: 'app_set_card_decision',
      arguments: { cardId: cards[0].id, decision: 'edit_body' },
    });
    assert.ok(!decOneRes.isError);
    assert.equal(decOneRes.structuredContent.balance.decided, 1);

    const confirmAllRes = await client.callTool({
      name: 'app_confirm_all_decisions',
      arguments: {},
    });
    assert.ok(!confirmAllRes.isError);
    assert.equal(confirmAllRes.structuredContent.balance.decided, confirmAllRes.structuredContent.balance.total);

    // 5. 默认自查模式导出《论文投稿前自查修改清单》，验证包含 Elsevier 标蓝 \textcolor{blue}{...} 且不含 Rebuttal 标题
    const expRes = await client.callTool({
      name: 'arena_export_artifact',
      arguments: { outputPath: join(workDir, 'checklist.md') },
    });
    assert.ok(!expRes.isError);
    assert.ok(expRes.structuredContent.exportedMarkdown.includes('# 论文投稿前自查修改清单'));
    assert.ok(expRes.structuredContent.exportedMarkdown.includes('\\textcolor{blue}{'));
    assert.ok(!expRes.structuredContent.exportedMarkdown.includes('Response to Reviewer'));

    // 6. 二轮改后复审记忆与自动磁盘重读验证
    const oldWords = pubRes.structuredContent.session.manuscriptTotalWords;
    writeFileSync(
      texPath,
      `\\documentclass[review]{elsarticle}
\\journal{Expert Systems with Applications}
\\begin{document}
\\begin{abstract}
We propose an expert diagnosis framework for real-time industrial monitoring with low latency.
\\end{abstract}
\\section{Experiments}
We evaluate our method on benchmark A over 5 seeds (94.5\\% $\\pm$ 0.3\\%) with Wilcoxon tests ($p < 0.01$) and report 1.8 ms latency.
\\section{Conclusion}
The proposed method resolves the latency bottleneck effectively.
\\end{document}
`
    );
    const reReviewRes = await client.callTool({
      name: 'app_build_action_payload',
      arguments: { action: 'review_now' },
    });
    assert.ok(!reReviewRes.isError);
    assert.equal(reReviewRes.structuredContent.contextLabel, '二轮改后复审记忆');
    assert.ok(reReviewRes.structuredContent.prompt.includes('二轮改后复审'));
    assert.ok(reReviewRes.structuredContent.contextBody.includes('已采纳改稿待核验'));
    assert.ok(reReviewRes.structuredContent.contextBody.includes('已锁定免改边界项'));
    assert.ok(reReviewRes.structuredContent.contextBody.includes('保持原文'));
    const reloadedState = await client.callTool({ name: 'app_get_state', arguments: {} });
    assert.notEqual(reloadedState.structuredContent.session.manuscriptTotalWords, oldWords);
  } finally {
    await client.close();
    rmSync(workDir, { recursive: true, force: true });
  }
});

test('workspace_draft isolation, app_bind_session, standalonePrompt & app_direct_export', async () => {
  const workDir = mkdtempSync(join(tmpdir(), 'pa-draft-'));
  const dataDir = join(workDir, 'data');
  const fakeBrain = join(workDir, 'brain');
  const otherConv = '99999999-9999-4999-8999-999999999999';
  const spawnedConv = '33333333-3333-4333-8333-333333333333';
  const otherLogs = join(fakeBrain, otherConv, '.system_generated', 'logs');
  mkdirSync(otherLogs, { recursive: true });
  writeFileSync(join(otherLogs, 'transcript.jsonl'), JSON.stringify({ step_index: 0, type: 'USER_INPUT', content: 'unrelated' }) + '\n');

  const texPath = join(workDir, 'paper.tex');
  writeFileSync(
    texPath,
    `\\documentclass{article}
\\begin{document}
\\begin{abstract}We study compact fault detection with sub-millisecond latency.\\end{abstract}
\\section{Experiments}
We report 92.1\\% accuracy on a single run.
\\end{document}
`
  );

  const envWithoutConv = { ...process.env, PAPER_ARENA_BRAIN_DIR: fakeBrain };
  delete envWithoutConv.PAPER_ARENA_CONVERSATION_ID;
  delete envWithoutConv.ANTIGRAVITY_LS_ADDRESS;
  delete envWithoutConv.ANTIGRAVITY_CSRF_TOKEN;
  delete envWithoutConv.ANTIGRAVITY_PROJECT_ID;

  const transport = new StdioClientTransport({
    command: 'node',
    args: [join(ROOT, 'dist', 'server.cjs'), `--data-dir=${dataDir}`],
    env: envWithoutConv,
  });
  const client = new Client({ name: 'test-draft', version: '1.0.0' }, { capabilities: {} });

  try {
    await client.connect(transport);

    // 1. 无 conversationId 时必须隔离为 workspace_draft，严禁串台到 otherConv
    const initState = await client.callTool({ name: 'app_get_state', arguments: {} });
    assert.equal(initState.structuredContent.session.conversationId, 'workspace_draft');
    assert.notEqual(initState.structuredContent.session.conversationId, otherConv);

    // 2. 在 workspace_draft 加载手稿并直接携带抽屉草稿调用 app_build_action_payload
    const loadRes = await client.callTool({ name: 'app_load_manuscript', arguments: { filePath: texPath } });
    assert.ok(!loadRes.isError);
    assert.equal(loadRes.structuredContent.session.conversationId, 'workspace_draft');

    const payloadRes = await client.callTool({
      name: 'app_build_action_payload',
      arguments: {
        action: 'review_now',
        reviewerInput: 'Reviewer #1: Please clarify multi-seed variance.',
        coreThesis: { claim: 'Sub-millisecond fault detection', primaryMetric: 'Latency & F1', nonGoals: 'Offline SOTA' },
      },
    });
    assert.ok(!payloadRes.isError);
    assert.equal(payloadRes.structuredContent.sessionId, 'workspace_draft');
    assert.ok(payloadRes.structuredContent.baselineUpdatedAt);
    assert.ok(payloadRes.structuredContent.standalonePrompt.includes('Reviewer #1: Please clarify multi-seed variance.'));
    assert.ok(payloadRes.structuredContent.standalonePrompt.includes('conversationId="workspace_draft"'));
    assert.ok(payloadRes.structuredContent.quickPrompt && !payloadRes.structuredContent.quickPrompt.includes('\n'), 'must return concise single-line quickPrompt');

    // 3. 绑定至自动新建的 spawnedConv 后发布审稿卡，前端按 spawnedConv 轮询可立即拿到卡片
    const bindRes = await client.callTool({
      name: 'app_bind_session',
      arguments: { fromConversationId: 'workspace_draft', toConversationId: spawnedConv },
    });
    assert.ok(!bindRes.isError);
    assert.equal(bindRes.structuredContent.session.conversationId, spawnedConv);
    assert.equal(bindRes.structuredContent.session.manuscriptPath, texPath);
    assert.equal(bindRes.structuredContent.session.reviewerInput, 'Reviewer #1: Please clarify multi-seed variance.');

    const pubRes = await client.callTool({
      name: 'arena_publish_review',
      arguments: {
        conversationId: spawnedConv,
        summary: 'Draft bound and reviewed.',
        majorItems: [
          {
            title: '补充多随机种子方差',
            critique: '单次跑分缺乏稳健性。',
            verbatimQuote: 'We report 92.1\\% accuracy on a single run.',
            proposedRewrite: 'We report 92.1\\% $\\pm$ 0.4\\% accuracy over 5 seeds.',
          },
        ],
        polishItems: [],
      },
    });
    assert.ok(!pubRes.isError);

    const polled = await client.callTool({ name: 'app_get_state', arguments: { conversationId: spawnedConv } });
    assert.equal(polled.structuredContent.session.majorItems.length, 1);

    // 4. 粘贴了真实审稿信时，0-Token 直接落盘导出 Rebuttal 矩阵
    const expRes = await client.callTool({ name: 'app_direct_export', arguments: { conversationId: spawnedConv } });
    assert.ok(!expRes.isError);
    assert.ok(expRes.structuredContent.writtenPath.endsWith('paper_rebuttal_matrix.md'));
    const exportedText = readFileSync(expRes.structuredContent.writtenPath, 'utf-8');
    assert.ok(exportedText.includes('# Point-by-Point Rebuttal 对照矩阵'));
    assert.ok(exportedText.includes('补充多随机种子方差'));

    // 5. 未注入 LS 环境变量时 app_try_server_dispatch 安全返回 dispatched:false
    const srvRes = await client.callTool({
      name: 'app_try_server_dispatch',
      arguments: { prompt: 'hello', conversationId: spawnedConv },
    });
    assert.ok(!srvRes.isError);
    assert.equal(srvRes.structuredContent.dispatched, false);

    // 6. panelBootedAt 自动跟进机制：不传时严格隔离，传入早于新会话的时间戳时自动跟进
    const futureTs = new Date(Date.now() + 60_000).toISOString();
    const pastTs = new Date(Date.now() - 60_000).toISOString();
    const isolatedRes = await client.callTool({ name: 'app_get_state', arguments: {} });
    assert.equal(isolatedRes.structuredContent.session.conversationId, 'workspace_draft');
    const noFollowFuture = await client.callTool({
      name: 'app_get_state',
      arguments: { panelBootedAt: futureTs },
    });
    assert.equal(noFollowFuture.structuredContent.session.conversationId, 'workspace_draft');
    const followedRes = await client.callTool({
      name: 'app_get_state',
      arguments: { panelBootedAt: pastTs },
    });
    assert.equal(followedRes.structuredContent.autoFollowed, true);
    assert.equal(followedRes.structuredContent.session.conversationId, spawnedConv);
    assert.equal(followedRes.structuredContent.session.majorItems.length, 1);

    // 7. pickConvId 安全性：args.conversationId='workspace_draft' 不得覆盖宿主注入的真实 UUID
    const metaPriorityRes = await client.callTool({
      name: 'app_get_state',
      arguments: { conversationId: 'workspace_draft' },
      _meta: { 'antigravity.google/conversation_id': spawnedConv },
    });
    assert.equal(metaPriorityRes.structuredContent.session.conversationId, spawnedConv);
  } finally {
    await client.close();
    rmSync(workDir, { recursive: true, force: true });
  }
});
