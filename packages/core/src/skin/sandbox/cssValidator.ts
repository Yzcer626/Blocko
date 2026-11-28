import { CSS_ANIMATION_NAME_REGEX } from '../../models/skin';
import { ALLOWED_CSS_AT_RULES } from './constants';

interface SelectorPart {
  combinatorBefore: '' | ' ' | '>' | '+' | '~';
  compound: string;
}

/**
 * Strips CSS comments and decodes CSS backslash/hex escape sequences for security scanning.
 */
export function normalizeCssForScan(rawCss: string): string {
  // Reject unclosed CSS comments
  let i = 0;
  let withoutComments = '';
  while (i < rawCss.length) {
    if (rawCss[i] === '/' && rawCss[i + 1] === '*') {
      const end = rawCss.indexOf('*/', i + 2);
      if (end === -1) {
        throw new Error('[Security] CSS 包含未闭合注释，已拒绝');
      }
      withoutComments += ' ';
      i = end + 2;
      continue;
    }
    withoutComments += rawCss[i];
    i++;
  }

  // Remove CSS backslash line continuations
  const noLineCont = withoutComments.replace(/\\\r?\n/g, '');

  // Decode hex escapes (\xxxxxx[optional whitespace]) and single-char escapes (\c)
  return noLineCont.replace(
    /\\([0-9a-fA-F]{1,6})\s?|\\([^\da-fA-F\r\n\f])/g,
    (_m, hex: string | undefined, ch: string | undefined) => {
      if (hex) {
        const code = parseInt(hex, 16);
        if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) {
          throw new Error('[Security] CSS 包含非法 Unicode 转义序列');
        }
        return String.fromCodePoint(code);
      }
      return ch ?? '';
    }
  );
}

/**
 * Checks whether decoded CSS text contains dangerous inline CSS function or script binding vectors.
 */
export function hasDangerousInlineCssVectors(decoded: string): boolean {
  return (
    /\burl\s*\(/i.test(decoded) ||
    /(?:-webkit-)?image-set\s*\(/i.test(decoded) ||
    /\bexpression\s*\(/i.test(decoded) ||
    /(?:javascript|vbscript)\s*:/i.test(decoded) ||
    /-moz-binding\s*:/i.test(decoded) ||
    /\bbehavior\s*:/i.test(decoded)
  );
}

function isDirectScopeRoot(compound: string, allowedScopes: readonly string[]): boolean {
  return allowedScopes.some(scope => {
    if (scope === ':root') return false;
    if (!compound.startsWith(scope)) return false;
    if (scope === '.blocko-') {
      return /^\.blocko-[a-zA-Z0-9_-]+/.test(compound);
    }
    if (scope === '[data-skin') {
      return /^\[data-skin(?:-id)?(?:[~|^$*]?=[^\]]*)?\]/.test(compound);
    }
    return true;
  });
}

function isValidRootSelfSelector(compound: string): boolean {
  // Only allow :root itself or :root with attached attribute selectors like :root[data-skin="..."]
  return /^:root(?:\[[a-zA-Z0-9_-]+(?:[~|^$*]?=(?:"[^"]*"|'[^']*'|[^\]]*))?\])*$/.test(compound);
}

function splitCompoundSelectors(selector: string): SelectorPart[] {
  const parts: SelectorPart[] = [];
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote: string | null = null;
  let current = '';
  let pendingCombinator: '' | ' ' | '>' | '+' | '~' = '';

  const flush = (nextComb: '' | ' ' | '>' | '+' | '~') => {
    const trimmed = current.trim();
    if (trimmed.length > 0) {
      parts.push({ combinatorBefore: pendingCombinator, compound: trimmed });
      pendingCombinator = nextComb;
      current = '';
    } else if (nextComb !== ' ') {
      pendingCombinator = nextComb;
    }
  };

  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i]!;
    if (quote) {
      current += ch;
      if (ch === '\\' && i + 1 < selector.length) {
        current += selector[++i];
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '(') {
      parenDepth++;
      current += ch;
      continue;
    }
    if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
      current += ch;
      continue;
    }
    if (ch === '[') {
      bracketDepth++;
      current += ch;
      continue;
    }
    if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
      current += ch;
      continue;
    }

    if (parenDepth === 0 && bracketDepth === 0) {
      if (ch === '>' || ch === '+' || ch === '~') {
        flush(ch);
        continue;
      }
      if (/\s/.test(ch)) {
        if (current.trim().length > 0) {
          flush(' ');
        }
        continue;
      }
    }

    current += ch;
  }

  const tail = current.trim();
  if (tail.length > 0) {
    parts.push({ combinatorBefore: pendingCombinator, compound: tail });
  }
  return parts;
}

function isSelectorScoped(selector: string, allowedScopes: readonly string[]): boolean {
  const trimmed = selector.trim();
  if (!trimmed) return false;

  const parts = splitCompoundSelectors(trimmed);
  if (parts.length === 0) return false;

  const first = parts[0]!;
  let subtreeDepth = 0;

  if (first.compound.startsWith(':root')) {
    if (!allowedScopes.includes(':root') || !isValidRootSelfSelector(first.compound)) {
      return false;
    }
    // :root alone (no combinators) is safe for CSS custom properties
    if (parts.length === 1) {
      return true;
    }
    // Any combinator after :root must immediately enter a scoped subtree (.blocko-* or [data-skin*])
    const second = parts[1]!;
    if (second.combinatorBefore === '+' || second.combinatorBefore === '~') {
      return false;
    }
    if (!isDirectScopeRoot(second.compound, allowedScopes)) {
      return false;
    }
    subtreeDepth = 1;
    for (let i = 2; i < parts.length; i++) {
      const part = parts[i]!;
      if (part.combinatorBefore === ' ' || part.combinatorBefore === '>') {
        subtreeDepth++;
      } else if (subtreeDepth === 0 && !isDirectScopeRoot(part.compound, allowedScopes)) {
        return false;
      }
    }
    return true;
  }

  if (!isDirectScopeRoot(first.compound, allowedScopes)) {
    return false;
  }

  for (let i = 1; i < parts.length; i++) {
    const part = parts[i]!;
    if (part.combinatorBefore === ' ' || part.combinatorBefore === '>') {
      subtreeDepth++;
    } else if (subtreeDepth === 0) {
      // Top-level sibling combinators (+, ~) outside any scoped parent must also target a scoped selector
      if (!isDirectScopeRoot(part.compound, allowedScopes)) {
        return false;
      }
    }
  }

  return true;
}

function splitTopLevelSelectors(selectorList: string): string[] {
  const result: string[] = [];
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote: string | null = null;
  let start = 0;

  for (let i = 0; i < selectorList.length; i++) {
    const ch = selectorList[i]!;
    if (quote) {
      if (ch === '\\') {
        i++;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '(') {
      parenDepth++;
    } else if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
    } else if (ch === '[') {
      bracketDepth++;
    } else if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (ch === ',' && parenDepth === 0 && bracketDepth === 0) {
      result.push(selectorList.slice(start, i));
      start = i + 1;
    }
  }
  result.push(selectorList.slice(start));
  return result;
}

/**
 * Validates CSS block structure, allowed @-rules, keyframes, and selector scoping.
 */
export function validateCssBlocks(
  css: string,
  allowedScopes: readonly string[],
  allowUnscoped: boolean,
  inKeyframes: boolean = false
): void {
  let i = 0;
  let headerStart = 0;
  let quote: string | null = null;
  let parenDepth = 0;
  let bracketDepth = 0;

  while (i < css.length) {
    const ch = css[i]!;
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      i++;
      continue;
    }
    if (ch === '(') {
      parenDepth++;
      i++;
      continue;
    }
    if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
      i++;
      continue;
    }
    if (ch === '[') {
      bracketDepth++;
      i++;
      continue;
    }
    if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
      i++;
      continue;
    }

    if (parenDepth === 0 && bracketDepth === 0) {
      if (ch === ';') {
        const statement = css.slice(headerStart, i).trim();
        if (statement.startsWith('@')) {
          throw new Error(`[Security] CSS 包含禁止的语句型 @ 规则: ${statement.slice(0, 40)}`);
        }
        headerStart = i + 1;
      } else if (ch === '{') {
        const header = css.slice(headerStart, i).trim();
        // Find matching closing '}'
        let depth = 1;
        let j = i + 1;
        let innerQuote: string | null = null;
        while (j < css.length && depth > 0) {
          const innerCh = css[j]!;
          if (innerQuote) {
            if (innerCh === '\\') j++;
            else if (innerCh === innerQuote) innerQuote = null;
          } else if (innerCh === '"' || innerCh === "'") {
            innerQuote = innerCh;
          } else if (innerCh === '{') {
            depth++;
          } else if (innerCh === '}') {
            depth--;
          }
          j++;
        }
        if (depth !== 0) {
          throw new Error('[Security] CSS 花括号不匹配');
        }
        const body = css.slice(i + 1, j - 1);

        if (header.startsWith('@')) {
          const match = /^@([a-zA-Z_-]+)\s*(.*)$/s.exec(header);
          const atName = match?.[1]?.toLowerCase() ?? '';
          const atArg = (match?.[2] ?? '').trim();
          if (!ALLOWED_CSS_AT_RULES.has(atName)) {
            throw new Error(`[Security] CSS 包含禁止的 @ 规则: @${atName}`);
          }
          if (atName === 'keyframes' || atName === '-webkit-keyframes') {
            if (!CSS_ANIMATION_NAME_REGEX.test(atArg)) {
              throw new Error(`[Security] CSS @keyframes 名称非法: ${atArg}`);
            }
            validateCssBlocks(body, allowedScopes, allowUnscoped, true);
          } else {
            validateCssBlocks(body, allowedScopes, allowUnscoped, false);
          }
        } else if (inKeyframes) {
          const stops = splitTopLevelSelectors(header);
          for (const stop of stops) {
            const s = stop.trim().toLowerCase();
            if (s !== 'from' && s !== 'to' && !/^\d+(?:\.\d+)?%$/.test(s)) {
              throw new Error(`[Security] @keyframes 包含非法帧选择器: ${stop.trim()}`);
            }
          }
        } else if (!allowUnscoped) {
          const selectors = splitTopLevelSelectors(header);
          for (const sel of selectors) {
            if (!isSelectorScoped(sel, allowedScopes)) {
              throw new Error(
                `[Security] CSS 存在未受控的全局选择器泄漏 (必须以 :root / .blocko-* / [data-skin*] 限定作用域): ${sel.trim()}`
              );
            }
          }
        }

        headerStart = j;
        i = j;
        continue;
      } else if (ch === '}') {
        throw new Error('[Security] CSS 包含多余的闭合花括号');
      }
    }
    i++;
  }

  const trailing = css.slice(headerStart).trim();
  if (trailing.length > 0 && trailing.startsWith('@')) {
    throw new Error(`[Security] CSS 包含禁止的 @ 规则: ${trailing.slice(0, 40)}`);
  }
}
