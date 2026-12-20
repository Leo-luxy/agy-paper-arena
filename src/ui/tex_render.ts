import katex from 'katex';

const UNICODE_SCRIPT_UPPER: Record<string, string> = {
  A: '𝒜', B: 'ℬ', C: '𝒞', D: '𝒟', E: 'ℰ', F: 'ℱ', G: '𝒢', H: 'ℋ', I: 'ℐ', J: '𝒥',
  K: '𝒦', L: 'ℒ', M: 'ℳ', N: '𝒩', O: '𝒪', P: '𝒫', Q: '𝒬', R: 'ℛ', S: '𝒮', T: '𝒯',
  U: '𝒰', V: '𝒱', W: '𝒲', X: '𝒳', Y: '𝒴', Z: '𝒵',
};

const UNICODE_DOUBLE_UPPER: Record<string, string> = {
  A: '𝔸', B: '𝔹', C: 'ℂ', D: '𝔻', E: '𝔼', F: '𝔽', G: '𝔾', H: 'ℍ', I: '𝕀', J: '𝕁',
  K: '𝕂', L: '𝕃', M: '𝕄', N: 'ℕ', O: '𝕆', P: 'ℙ', Q: 'ℚ', R: 'ℝ', S: '𝕊', T: '𝕋',
  U: '𝕌', V: '𝕍', W: '𝕎', X: '𝕏', Y: '𝕐', Z: 'ℤ',
};

const UNICODE_FRAKTUR_UPPER: Record<string, string> = {
  A: '𝔄', B: '𝔅', C: 'ℭ', D: '𝔇', E: '𝔈', F: '𝔉', G: '𝔊', H: 'ℌ', I: 'ℑ', J: '𝔍',
  K: '𝔎', L: '𝔏', M: '𝔐', N: '𝔑', O: '𝔒', P: '𝔓', Q: '𝔔', R: 'ℜ', S: '𝔖', T: '𝔗',
  U: '𝔘', V: '𝔙', W: '𝔚', X: '𝔛', Y: '𝔜', Z: 'ℨ',
};

function shiftAscii(ch: string, upperBase: number, lowerBase: number): string {
  const code = ch.charCodeAt(0);
  if (code >= 65 && code <= 90) return String.fromCodePoint(upperBase + (code - 65));
  if (code >= 97 && code <= 122) return String.fromCodePoint(lowerBase + (code - 97));
  return ch;
}

function mapMathVariantText(variant: string, text: string): string {
  return [...text]
    .map((ch) => {
      if (variant === 'script') {
        return UNICODE_SCRIPT_UPPER[ch] || shiftAscii(ch, 0x1d49c, 0x1d4b6);
      }
      if (variant === 'double-struck') {
        return UNICODE_DOUBLE_UPPER[ch] || shiftAscii(ch, 0x1d538, 0x1d552);
      }
      if (variant === 'fraktur') {
        return UNICODE_FRAKTUR_UPPER[ch] || shiftAscii(ch, 0x1d504, 0x1d51e);
      }
      if (variant === 'bold') {
        return shiftAscii(ch, 0x1d400, 0x1d41a);
      }
      if (variant === 'sans-serif') {
        return shiftAscii(ch, 0x1d5a0, 0x1d5ba);
      }
      return ch;
    })
    .join('');
}

/**
 * 将 KaTeX MathML 输出里的 mathvariant 转换为 Unicode 数学字母，
 * 避免 Chromium MathML Core 忽略 script / double-struck / bold 等字体变体。
 */
function normalizeMathMlVariants(html: string): string {
  return html.replace(
    /<mi\s+mathvariant="(script|double-struck|fraktur|bold|sans-serif)">([^<]+)<\/mi>/g,
    (_, variant: string, body: string) => `<mi>${mapMathVariantText(variant, body)}</mi>`
  );
}

function escHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function expandKnownMacros(expr: string, macros?: Record<string, string>): string {
  if (!macros) return expr;
  let out = expr;
  for (let round = 0; round < 2; round++) {
    let changed = false;
    out = out.replace(/\\([a-zA-Z]{2,60})(?:\{\})?/g, (match, name: string) => {
      if (Object.prototype.hasOwnProperty.call(macros, name)) {
        changed = true;
        return macros[name];
      }
      return match;
    });
    if (!changed) break;
  }
  return out;
}

function renderMathFormula(rawExpr: string, displayMode: boolean, macros?: Record<string, string>): string {
  const expanded = expandKnownMacros(rawExpr.trim(), macros);
  try {
    const rendered = katex.renderToString(expanded, {
      displayMode,
      output: 'mathml',
      throwOnError: false,
      strict: false,
      trust: false,
      errorColor: 'currentColor',
    });
    const normalized = normalizeMathMlVariants(rendered);
    return displayMode
      ? `<div class="pa-math-display">${normalized}</div>`
      : `<span class="pa-math-inline">${normalized}</span>`;
  } catch {
    return `<code class="pa-inline-code">${escHtml(rawExpr)}</code>`;
  }
}

interface Segment {
  kind: 'text' | 'inline_math' | 'display_math';
  value: string;
}

/**
 * 切分文本中的块级/行内数学公式，优先匹配块级环境与 $$...$$，
 * 跳过转义 \$ 与纯货币数字（如 $100）。
 */
function splitMathSegments(input: string): Segment[] {
  const text = String(input || '');
  const segs: Segment[] = [];
  let i = 0;
  let buf = '';

  const flush = () => {
    if (buf) {
      segs.push({ kind: 'text', value: buf });
      buf = '';
    }
  };

  while (i < text.length) {
    // \begin{equation[*]|align[*]|gather[*]}...\end{...}
    if (text[i] === '\\' && text.startsWith('\\begin{', i)) {
      const envMatch = text.slice(i).match(/^\\begin\{(equation\*?|align\*?|gather\*?)\}([\s\S]*?)\\end\{\1\}/);
      if (envMatch) {
        flush();
        segs.push({ kind: 'display_math', value: envMatch[2] });
        i += envMatch[0].length;
        continue;
      }
    }

    // \[ ... \]
    if (text[i] === '\\' && text[i + 1] === '[') {
      const endIdx = text.indexOf('\\]', i + 2);
      if (endIdx !== -1) {
        flush();
        segs.push({ kind: 'display_math', value: text.slice(i + 2, endIdx) });
        i = endIdx + 2;
        continue;
      }
    }

    // \( ... \)
    if (text[i] === '\\' && text[i + 1] === '(') {
      const endIdx = text.indexOf('\\)', i + 2);
      if (endIdx !== -1) {
        flush();
        segs.push({ kind: 'inline_math', value: text.slice(i + 2, endIdx) });
        i = endIdx + 2;
        continue;
      }
    }

    // $$ ... $$
    if (text[i] === '$' && text[i + 1] === '$' && (i === 0 || text[i - 1] !== '\\')) {
      const endIdx = text.indexOf('$$', i + 2);
      if (endIdx !== -1) {
        flush();
        segs.push({ kind: 'display_math', value: text.slice(i + 2, endIdx) });
        i = endIdx + 2;
        continue;
      }
    }

    // $ ... $（避免误把转义 \$ 或纯货币数字当公式）
    if (text[i] === '$' && (i === 0 || text[i - 1] !== '\\')) {
      let j = i + 1;
      let found = -1;
      while (j < text.length && j - i <= 260) {
        if (text[j] === '\n' && text[j + 1] === '\n') break;
        if (text[j] === '$' && text[j - 1] !== '\\') {
          found = j;
          break;
        }
        j++;
      }
      if (found > i + 1) {
        const inner = text.slice(i + 1, found);
        const looksLikeCurrencyOnly = /^\s*\d+(?:[.,]\d+)?\s*$/.test(inner) && !/[a-zA-Z\\^_=+\-*/<>]/.test(inner);
        const hasLeadingOrTrailingSpace = /^\s|\s$/.test(inner);
        if (!looksLikeCurrencyOnly && !hasLeadingOrTrailingSpace) {
          flush();
          segs.push({ kind: 'inline_math', value: inner });
          i = found + 1;
          continue;
        }
      }
    }

    buf += text[i];
    i++;
  }
  flush();
  return segs;
}

function readBracedArg(text: string, startBraceIdx: number): { content: string; endIdx: number } | null {
  if (text[startBraceIdx] !== '{') return null;
  let depth = 0;
  for (let i = startBraceIdx; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length) {
      i++;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return { content: text.slice(startBraceIdx + 1, i), endIdx: i + 1 };
      }
    }
  }
  return null;
}

function renderTexTextFragment(text: string, macros?: Record<string, string>, depth = 0): string {
  if (depth > 4) return escHtml(text);
  let out = '';
  let i = 0;

  while (i < text.length) {
    // 排版连字符与不换行空格
    if (text[i] === '~') {
      out += '&nbsp;';
      i++;
      continue;
    }
    if (text.startsWith('---', i)) {
      out += '—';
      i += 3;
      continue;
    }
    if (text.startsWith('--', i)) {
      out += '–';
      i += 2;
      continue;
    }

    if (text[i] === '\\' && i + 1 < text.length) {
      const next = text[i + 1];
      // 转义符号
      if (next === '%' || next === '&' || next === '_' || next === '$' || next === '#' || next === '{' || next === '}') {
        out += escHtml(next);
        i += 2;
        continue;
      }
      if (next === '\\') {
        out += '<br>';
        i += 2;
        continue;
      }
      if (next === ' ') {
        out += ' ';
        i += 2;
        continue;
      }

      const cmdMatch = text.slice(i).match(/^\\([a-zA-Z]+)\*?/);
      if (cmdMatch) {
        const full = cmdMatch[0];
        const name = cmdMatch[1];
        let cursor = i + full.length;

        // 跳过可选参数 [...]
        let optArg = '';
        if (text[cursor] === '[') {
          const closeOpt = text.indexOf(']', cursor + 1);
          if (closeOpt !== -1) {
            optArg = text.slice(cursor + 1, closeOpt);
            cursor = closeOpt + 1;
          }
        }

        // 无害排版指令
        if (name === 'medskip' || name === 'smallskip' || name === 'bigskip' || name === 'noindent' || name === 'allowbreak' || name === 'quad' || name === 'qquad') {
          out += ' ';
          i = cursor;
          continue;
        }
        if (name === 'item') {
          out += optArg ? `<strong>• ${escHtml(optArg)}</strong> ` : '• ';
          i = cursor;
          continue;
        }
        if (name === 'label') {
          const arg = readBracedArg(text, cursor);
          if (arg) {
            i = arg.endIdx;
            continue;
          }
        }

        // 文本样式包裹宏
        if (name === 'textbf' || name === 'textit' || name === 'emph' || name === 'texttt' || name === 'text' || name === 'textrm' || name === 'textsf' || name === 'paragraph') {
          const arg = readBracedArg(text, cursor);
          if (arg) {
            const innerHtml = renderTexTextFragment(arg.content, macros, depth + 1);
            if (name === 'textbf' || name === 'paragraph') out += `<strong>${innerHtml}</strong>`;
            else if (name === 'textit' || name === 'emph') out += `<em>${innerHtml}</em>`;
            else if (name === 'texttt') out += `<code class="pa-inline-code">${innerHtml}</code>`;
            else out += innerHtml;
            i = arg.endIdx;
            continue;
          }
        }

        if (name === 'textcolor') {
          const colorArg = readBracedArg(text, cursor);
          if (colorArg) {
            const bodyArg = readBracedArg(text, colorArg.endIdx);
            if (bodyArg) {
              out += renderTexTextFragment(bodyArg.content, macros, depth + 1);
              i = bodyArg.endIdx;
              continue;
            }
          }
        }

        // 交叉引用徽章
        if (name === 'ref' || name === 'eqref' || name === 'autoref' || name === 'cref' || name === 'Cref') {
          const arg = readBracedArg(text, cursor);
          if (arg) {
            const label = arg.content.replace(/^(?:tab|fig|sec|eq|alg):/i, '');
            out += `<span class="pa-tex-ref" title="${escHtml(arg.content)}">${escHtml(name === 'eqref' ? `(${label})` : label)}</span>`;
            i = arg.endIdx;
            continue;
          }
        }

        // 引用徽章
        if (name === 'cite' || name === 'citep' || name === 'citet' || name === 'citealp') {
          const arg = readBracedArg(text, cursor);
          if (arg) {
            const shortKey = arg.content.split(',').map((s) => s.trim()).filter(Boolean).join(', ');
            out += `<span class="pa-tex-cite" title="${escHtml(arg.content)}">[${escHtml(shortKey)}]</span>`;
            i = arg.endIdx;
            continue;
          }
        }

        // 自定义无参宏（支持尾随 {}）
        const emptyBrace = text.startsWith('{}', cursor) ? 2 : 0;
        if (macros && Object.prototype.hasOwnProperty.call(macros, name)) {
          const val = macros[name];
          const valHtml = renderRichProse(val, macros);
          out += `<span class="pa-tex-macro-val" title="\\${escHtml(name)}">${valHtml}</span>`;
          i = cursor + emptyBrace;
          continue;
        }

        if (emptyBrace || (name.length >= 4 && !/^(?:begin|end|section|subsection|subsubsection)$/.test(name))) {
          out += `<code class="pa-tex-macro">\\${escHtml(name)}</code>`;
          i = cursor + emptyBrace;
          continue;
        }
      }
    }

    out += escHtml(text[i]);
    i++;
  }

  return out;
}

function renderProseTextFragment(text: string, macros?: Record<string, string>): string {
  // 处理已知无参宏 \macro{} 与简单 markdown **加粗**、`代码`
  let s = text;
  const tokens: string[] = [];
  const push = (html: string) => {
    const key = `\u0000PA${tokens.length}\u0000`;
    tokens.push(html);
    return key;
  };

  s = s.replace(/`([^`\n]+)`/g, (_, code: string) => push(`<code class="pa-inline-code">${escHtml(code)}</code>`));
  s = s.replace(/\*\*([^*]+)\*\*/g, (_, bold: string) => push(`<strong>${escHtml(bold)}</strong>`));
  if (macros) {
    s = s.replace(/\\([a-zA-Z]{2,60})(?:\{\})?/g, (match, name: string) => {
      if (Object.prototype.hasOwnProperty.call(macros, name)) {
        return push(`<span class="pa-tex-macro-val" title="\\${escHtml(name)}">${escHtml(macros[name])}</span>`);
      }
      return match;
    });
  }

  let escaped = escHtml(s);
  escaped = escaped.replace(/\u0000PA(\d+)\u0000/g, (_, idx: string) => tokens[Number(idx)] || '');
  return escaped;
}

/**
 * 渲染散文类字段（summary / title / critique / rebuttalDraft / warnings / nitpicks）：
 * 支持 KaTeX MathML 行内与块级公式、已知无参宏、**加粗** 与 `行内代码`。
 */
export function renderRichProse(text: unknown, macros?: Record<string, string>): string {
  const raw = String(text ?? '');
  if (!raw) return '';
  const segs = splitMathSegments(raw);
  return segs
    .map((seg) => {
      if (seg.kind === 'display_math') return renderMathFormula(seg.value, true, macros);
      if (seg.kind === 'inline_math') return renderMathFormula(seg.value, false, macros);
      return renderProseTextFragment(seg.value, macros);
    })
    .join('');
}

/**
 * 渲染 LaTeX 源码片段（verbatimQuote / proposedRewrite / snippet）：
 * 先将数学公式替换为占位符，再执行 LaTeX 排版/引用/宏解析，最后还原 KaTeX MathML，
 * 确保 \textbf{... $x$ ...} 等跨公式嵌套花括号也能正确加粗与排版。
 */
export function renderRichTex(text: unknown, macros?: Record<string, string>): string {
  const raw = String(text ?? '');
  if (!raw) return '';
  const segs = splitMathSegments(raw);
  const mathTokens: string[] = [];
  const combined = segs
    .map((seg) => {
      if (seg.kind === 'display_math' || seg.kind === 'inline_math') {
        const idx = mathTokens.length;
        mathTokens.push(renderMathFormula(seg.value, seg.kind === 'display_math', macros));
        return `\u0000PAM${idx}\u0000`;
      }
      return seg.value;
    })
    .join('');

  const formatted = renderTexTextFragment(combined, macros);
  return formatted.replace(/\u0000PAM(\d+)\u0000/g, (_, idx: string) => mathTokens[Number(idx)] || '');
}
