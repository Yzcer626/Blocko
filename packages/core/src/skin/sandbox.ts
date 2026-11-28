import type { SkinManifest } from '../models/skin';
import {
  CSS_ANIMATION_NAME_REGEX,
  CSS_TOKEN_KEY_REGEX,
  SkinManifestSchema
} from '../models/skin';

// Dynamic node crypto resolver to maintain isomorphic compatibility in browsers
let nodeCrypto: typeof import('crypto') | null = null;
function getNodeCrypto() {
  if (nodeCrypto) return nodeCrypto;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    nodeCrypto = require('crypto');
  } catch {
    // In browser/bundler environment without Node crypto shim
  }
  return nodeCrypto;
}

/**
 * Forbidden file extensions that could lead to remote code execution (RCE) or active HTML execution
 */
export const FORBIDDEN_EXTENSIONS = [
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.jsx',
  '.wasm',
  '.html',
  '.htm',
  '.xhtml',
  '.hta',
  '.svgz',
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.so',
  '.dll',
  '.dylib',
  '.com',
  '.vbs',
  '.ps1',
  '.py',
  '.php',
  '.jar',
  '.lnk',
  '.scr',
  '.msi',
  '.reg'
] as const;

/**
 * Strict allowlist of permitted static file extensions inside a skin package
 */
export const ALLOWED_SKIN_EXTENSIONS = [
  '.json',
  '.css',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.woff2',
  '.lottie',
  '.riv'
] as const;

/**
 * Windows reserved device names (case-insensitive)
 */
export const WINDOWS_RESERVED_NAMES = [
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9'
] as const;

const PROTO_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ALLOWED_CSS_AT_RULES = new Set(['keyframes', '-webkit-keyframes', 'media', 'supports']);
const DEFAULT_MAX_ARCHIVE_ENTRIES = 200;
const DEFAULT_MAX_FILE_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_TOTAL_BYTES = 20 * 1024 * 1024;

export interface SkinPackageFile {
  path: string;
  data: Uint8Array;
}

export interface CssValidationOptions {
  allowedScopes?: readonly string[];
  allowUnscoped?: boolean;
}

export interface ArchiveLimitsOptions {
  maxEntries?: number;
  maxFileBytes?: number;
  maxTotalBytes?: number;
}

/**
 * Escapes HTML special characters to neutralize DOM XSS when rendering untrusted metadata.
 */
export function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/`/g, '&#96;');
}

/**
 * Recursively asserts an object/array tree contains no __proto__, constructor, or prototype own keys.
 */
export function assertNoPrototypePollution(value: unknown, currentPath = 'root'): void {
  if (value === null || typeof value !== 'object') {
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertNoPrototypePollution(value[i], `${currentPath}[${i}]`);
    }
    return;
  }

  const record = value as Record<string, unknown>;
  for (const key of Object.getOwnPropertyNames(record)) {
    if (PROTO_POLLUTION_KEYS.has(key)) {
      throw new Error(`[Security] 检测到原型链污染威胁键名 (${currentPath}.${key})`);
    }
    assertNoPrototypePollution(record[key], `${currentPath}.${key}`);
  }
}

/**
 * Parses JSON securely while blocking __proto__, constructor, and prototype keys.
 */
export function safeJsonParse<T = unknown>(jsonText: string, maxBytes: number = 2 * 1024 * 1024): T {
  if (typeof jsonText !== 'string' || jsonText.trim().length === 0) {
    throw new Error('[Security] JSON 内容不能为空');
  }
  if (jsonText.length > maxBytes) {
    throw new Error('[Security] JSON 内容超出大小限制');
  }
  const parsed = JSON.parse(jsonText, (key, val) => {
    if (key && PROTO_POLLUTION_KEYS.has(key)) {
      throw new Error(`[Security] JSON 包含禁止的原型链键名: ${key}`);
    }
    return val;
  }) as T;

  assertNoPrototypePollution(parsed);
  return parsed;
}

/**
 * Strips CSS comments and decodes CSS backslash/hex escape sequences for security scanning.
 */
function normalizeCssForScan(rawCss: string): string {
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
  return noLineCont.replace(/\\([0-9a-fA-F]{1,6})\s?|\\([^\da-fA-F\r\n\f])/g, (_m, hex: string | undefined, ch: string | undefined) => {
    if (hex) {
      const code = parseInt(hex, 16);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) {
        throw new Error('[Security] CSS 包含非法 Unicode 转义序列');
      }
      return String.fromCodePoint(code);
    }
    return ch ?? '';
  });
}

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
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

interface SelectorPart {
  combinatorBefore: '' | ' ' | '>' | '+' | '~';
  compound: string;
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

function validateCssBlocks(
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

export class SkinSecurityScanner {
  /**
   * Scans a file path for directory traversal (Zip-Slip), drive letters, ADS, encoded dots, and reserved OS names
   */
  static validatePath(filePath: string): void {
    if (typeof filePath !== 'string' || filePath.trim().length === 0) {
      throw new Error('[Security] 目录穿透 (Zip-Slip) 威胁已拦截: 空路径');
    }

    // Reject null bytes and ASCII control characters
    if (hasControlChars(filePath)) {
      throw new Error(`[Security] 目录穿透 (Zip-Slip) 威胁已拦截 (包含控制字符/空字节): ${filePath}`);
    }

    // Reject URL-encoded traversal or null payloads (%2e, %2f, %5c, %00)
    if (/%(?:2e|2f|5c|00)/i.test(filePath)) {
      throw new Error(`[Security] 目录穿透 (Zip-Slip) 威胁已拦截 (URL 编码路径): ${filePath}`);
    }

    // Reject Windows drive letters (C:, C:\) and NTFS Alternate Data Streams (file:stream)
    if (filePath.includes(':')) {
      throw new Error(`[Security] 目录穿透 (Zip-Slip) 威胁已拦截 (驱动器盘符或冒号): ${filePath}`);
    }

    // Normalize path separators to forward slashes
    const normalized = filePath.replace(/\\/g, '/');

    // Reject leading/trailing slashes, UNC paths (//...), and empty segments
    if (normalized.startsWith('/') || normalized.endsWith('/')) {
      throw new Error(`[Security] 目录穿透 (Zip-Slip) 威胁已拦截: ${filePath}`);
    }

    const segments = normalized.split('/');
    for (const segment of segments) {
      if (!segment || segment === '.' || segment === '..') {
        throw new Error(`[Security] 目录穿透 (Zip-Slip) 威胁已拦截: ${filePath}`);
      }
      // Reject trailing dots or spaces that Windows filesystem strips silently
      if (/[\s.]$/.test(segment)) {
        throw new Error(`[Security] 包含非法路径段尾部空格或点号: ${segment}`);
      }
      const cleaned = segment.replace(/[\s.]+$/, '');
      const baseName = (cleaned.split('.')[0] ?? '').replace(/[\s.]+$/, '').toUpperCase();
      if ((WINDOWS_RESERVED_NAMES as readonly string[]).includes(baseName)) {
        throw new Error(`[Security] 包含操作系统保留设备命名: ${segment}`);
      }
    }
  }

  /**
   * Inspects extension against both forbidden list and strict safe static asset allowlist
   */
  static validateExtension(filePath: string): void {
    if (typeof filePath !== 'string' || hasControlChars(filePath) || /[?#]/.test(filePath) || /[\s.]$/.test(filePath)) {
      throw new Error(`[Security] 皮肤包包含非法文件名或可执行脚本 (${filePath})，已被系统拒绝`);
    }

    const normalized = filePath.replace(/\\/g, '/');
    const fileName = normalized.split('/').pop() ?? '';
    const lower = fileName.toLowerCase();

    for (const ext of FORBIDDEN_EXTENSIONS) {
      if (lower.endsWith(ext)) {
        throw new Error(`[Security] 皮肤包包含非法可执行脚本或二进制 (${ext})，已被系统拒绝: ${filePath}`);
      }
    }

    const dotIdx = lower.lastIndexOf('.');
    const ext = dotIdx >= 0 ? lower.slice(dotIdx) : '';
    if (!(ALLOWED_SKIN_EXTENSIONS as readonly string[]).includes(ext)) {
      throw new Error(`[Security] 皮肤包包含未在白名单内的文件扩展名 (${ext || '无扩展名'}): ${filePath}`);
    }
  }

  /**
   * Guards against Zip bomb / excessive archive entries or byte sizes
   */
  static validateArchiveLimits(
    entries: readonly { path: string; content?: string | Uint8Array; data?: Uint8Array }[],
    limits?: ArchiveLimitsOptions
  ): void {
    const maxEntries = limits?.maxEntries ?? DEFAULT_MAX_ARCHIVE_ENTRIES;
    const maxFileBytes = limits?.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
    const maxTotalBytes = limits?.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES;

    if (entries.length > maxEntries) {
      throw new Error(`[Security] 皮肤包文件数量 (${entries.length}) 超出安全上限 (${maxEntries})`);
    }

    let totalBytes = 0;
    const encoder = new TextEncoder();
    for (const entry of entries) {
      const payload = entry.content ?? entry.data;
      const byteLength =
        payload === undefined
          ? 0
          : typeof payload === 'string'
            ? encoder.encode(payload).byteLength
            : payload.byteLength;

      if (byteLength > maxFileBytes) {
        throw new Error(`[Security] 皮肤包单文件大小超限 (${entry.path}: ${byteLength} bytes)`);
      }
      totalBytes += byteLength;
      if (totalBytes > maxTotalBytes) {
        throw new Error(`[Security] 皮肤包解压总大小超限 (${totalBytes} bytes)`);
      }
    }
  }

  /**
   * Validates CSS tokens map against prototype pollution, invalid keys, and CSS rule-breakout values
   */
  static validateTokens(tokens: Record<string, string>): void {
    assertNoPrototypePollution(tokens, 'tokens');

    for (const key of Object.getOwnPropertyNames(tokens)) {
      if (!CSS_TOKEN_KEY_REGEX.test(key)) {
        throw new Error(`[Security] 非法 CSS Token 键名: ${key}`);
      }
      const value = tokens[key];
      if (typeof value !== 'string' || value.length > 512) {
        throw new Error(`[Security] CSS Token 值非法或超长: ${key}`);
      }
      if (hasControlChars(value) || /[;{}<>]/.test(value)) {
        throw new Error(`[Security] CSS Token 值包含危险控制或闭合字符: ${key}`);
      }
      const decoded = normalizeCssForScan(value);
      if (
        /<\s*\/?\s*style\b/i.test(value) ||
        /<\s*\/?\s*style\b/i.test(decoded) ||
        /\burl\s*\(/i.test(decoded) ||
        /(?:-webkit-)?image-set\s*\(/i.test(decoded) ||
        /\bexpression\s*\(/i.test(decoded) ||
        /(?:javascript|vbscript)\s*:/i.test(decoded) ||
        /@import\b/i.test(decoded) ||
        /-moz-binding\s*:/i.test(decoded) ||
        /\bbehavior\s*:/i.test(decoded)
      ) {
        throw new Error(`[Security] CSS Token 值包含禁止的注入向量: ${key}`);
      }
    }
  }

  /**
   * Validates skin CSS against injection, exfiltration, legacy execution vectors, and unscoped selector leakage
   */
  static validateCss(css: string, options?: CssValidationOptions): void {
    if (typeof css !== 'string') {
      throw new Error('[Security] CSS 内容必须为字符串');
    }
    if (css.length > 512 * 1024) {
      throw new Error('[Security] CSS 文件体积超出 512KB 安全上限');
    }
    if (css.includes('\0')) {
      throw new Error('[Security] CSS 包含空字节');
    }

    // Check raw string for HTML tag breakouts before normalization
    if (/<\s*\/\s*style\b|<\s*script\b|<!/i.test(css)) {
      throw new Error('[Security] CSS 包含禁止的 HTML 标签逃逸 (</style> 或 <script>)');
    }

    const normalized = normalizeCssForScan(css);

    if (/<\s*\/\s*style\b|<\s*script\b|<!/i.test(normalized)) {
      throw new Error('[Security] CSS 解码后包含禁止的 HTML 标签逃逸');
    }

    // Block dangerous at-rules, functions, and legacy script bindings
    if (/@import\b/i.test(normalized)) {
      throw new Error('[Security] CSS 禁止使用 @import');
    }
    if (/@font-face\b/i.test(normalized)) {
      throw new Error('[Security] CSS 禁止使用 @font-face');
    }
    if (/@namespace\b/i.test(normalized)) {
      throw new Error('[Security] CSS 禁止使用 @namespace');
    }
    if (/\bexpression\s*\(/i.test(normalized)) {
      throw new Error('[Security] CSS 禁止使用 expression()');
    }
    if (/\bbehavior\s*:/i.test(normalized)) {
      throw new Error('[Security] CSS 禁止使用 behavior 属性');
    }
    if (/-moz-binding\s*:/i.test(normalized)) {
      throw new Error('[Security] CSS 禁止使用 -moz-binding 属性');
    }
    if (/(?:-webkit-)?image-set\s*\(/i.test(normalized)) {
      throw new Error('[Security] CSS 禁止使用 image-set()');
    }
    if (/(?:javascript|vbscript|livescript)\s*:/i.test(normalized)) {
      throw new Error('[Security] CSS 禁止使用脚本协议');
    }

    // Inspect all url(...) calls strictly
    const urlRegex = /\burl\s*\(([^)]*)\)/gi;
    let urlMatch: RegExpExecArray | null;
    while ((urlMatch = urlRegex.exec(normalized)) !== null) {
      const rawArg = (urlMatch[1] ?? '').trim().replace(/^(['"])([\s\S]*)\1$/, '$2').trim();
      if (!rawArg) {
        throw new Error('[Security] CSS url() 不能为空');
      }
      // Allow local SVG fragment IDs like url(#clip-shape)
      if (/^#[a-zA-Z_][a-zA-Z0-9_-]*$/.test(rawArg)) {
        continue;
      }
      // Reject external schemes, protocol-relative URLs, data: URIs, or traversal
      if (/^(?:https?:|data:|javascript:|vbscript:|file:|\/\/)/i.test(rawArg) || rawArg.includes(':')) {
        throw new Error(`[Security] CSS url() 禁止引用外部链接或 Data URI: ${rawArg}`);
      }
      this.validatePath(rawArg);
      this.validateExtension(rawArg);
    }

    const allowedScopes = options?.allowedScopes ?? [':root', '.blocko-', '[data-skin'];
    const allowUnscoped = options?.allowUnscoped ?? false;
    validateCssBlocks(normalized, allowedScopes, allowUnscoped, false);
  }

  /**
   * Validates SVG XML content to prevent script execution, event handlers, foreignObject, external <use>, and SMIL XSS
   */
  static validateSvg(svgContent: string): void {
    if (typeof svgContent !== 'string' || svgContent.trim().length === 0) {
      throw new Error('[Security] SVG 内容不能为空');
    }
    if (svgContent.length > 2 * 1024 * 1024) {
      throw new Error('[Security] SVG 文件超出 2MB 安全上限');
    }
    if (svgContent.includes('\0')) {
      throw new Error('[Security] SVG 包含空字节');
    }

    if (/<!\s*(?:doctype|entity)\b/i.test(svgContent)) {
      throw new Error('[Security] SVG 禁止包含 DOCTYPE 或 ENTITY 声明');
    }

    const strippedSvg = svgContent.replace(/<!--[\s\S]*?-->/g, '');
    if (strippedSvg.includes('<!--')) {
      throw new Error('[Security] SVG 包含未闭合 XML 注释');
    }

    const forbiddenTagMatch =
      /<\s*(?:[a-z0-9_-]+:)?(script|foreignobject|iframe|object|embed|applet|meta|base|link|form|input|animate|animatemotion|animatetransform|animatecolor|set)\b/i.exec(
        strippedSvg
      );
    if (forbiddenTagMatch) {
      throw new Error(`[Security] SVG 包含禁止的危险标签: <${forbiddenTagMatch[1]}>`);
    }

    // Block inline event handlers like onload=, onclick=, onbegin=, onerror=
    if (/[\s/]on[a-z]+\s*=/i.test(strippedSvg)) {
      throw new Error('[Security] SVG 禁止包含内联事件处理器 (on*)');
    }

    // Block dangerous protocols in href / xlink:href / src / action / formaction / data attributes
    const attrUriRegex =
      /\b(?:[a-z0-9_-]+:)?(href|src|action|formaction|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrUriRegex.exec(strippedSvg)) !== null) {
      const val = (attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '').trim();
      if (!val) continue;
      // Only allow local fragment references (#id) inside SVG
      if (!/^#[a-zA-Z_][a-zA-Z0-9_.:-]*$/.test(val)) {
        throw new Error(`[Security] SVG ${attrMatch[1]} 仅允许本地片段引用 (#id)，已拦截外部或脚本链接: ${val}`);
      }
    }

    // Validate any inline <style> blocks inside SVG
    const styleBlockRegex = /<\s*style\b[^>]*>([\s\S]*?)<\s*\/\s*style\s*>/gi;
    let styleMatch: RegExpExecArray | null;
    while ((styleMatch = styleBlockRegex.exec(strippedSvg)) !== null) {
      const styleBody = styleMatch[1] ?? '';
      this.validateCss(styleBody, { allowUnscoped: true });
    }

    // Validate inline style="..." attributes
    const inlineStyleRegex = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
    let inlineMatch: RegExpExecArray | null;
    while ((inlineMatch = inlineStyleRegex.exec(strippedSvg)) !== null) {
      const styleText = inlineMatch[1] ?? inlineMatch[2] ?? '';
      const decoded = normalizeCssForScan(styleText);
      if (
        /\burl\s*\(/i.test(decoded) ||
        /(?:-webkit-)?image-set\s*\(/i.test(decoded) ||
        /\bexpression\s*\(/i.test(decoded) ||
        /(?:javascript|vbscript)\s*:/i.test(decoded) ||
        /-moz-binding\s*:/i.test(decoded) ||
        /\bbehavior\s*:/i.test(decoded)
      ) {
        throw new Error('[Security] SVG 内联 style 属性包含禁止的注入向量');
      }
    }
  }

  /**
   * Validates thumbnail or preview URLs before rendering into img/DOM attributes
   */
  static validateSafeUrl(url: string, options?: { allowExternalHttps?: boolean }): void {
    if (typeof url !== 'string' || url.trim().length === 0) {
      throw new Error('[Security] 资源 URL 不能为空');
    }
    const trimmed = url.trim();
    if (hasControlChars(trimmed)) {
      throw new Error('[Security] 资源 URL 包含控制字符');
    }
    const lower = trimmed.toLowerCase();

    if (lower.startsWith('data:')) {
      if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
        return;
      }
      if (lower.startsWith('data:image/svg+xml')) {
        const commaIdx = trimmed.indexOf(',');
        if (commaIdx === -1) {
          throw new Error('[Security] 非法 SVG Data URI');
        }
        const meta = lower.slice(0, commaIdx);
        const payload = trimmed.slice(commaIdx + 1);
        let decoded = '';
        try {
          decoded = meta.includes(';base64')
            ? Buffer.from(payload, 'base64').toString('utf8')
            : decodeURIComponent(payload);
        } catch {
          throw new Error('[Security] SVG Data URI 解码失败');
        }
        this.validateSvg(decoded);
        return;
      }
      throw new Error('[Security] 禁止非图像类型的 Data URI');
    }

    if (lower.startsWith('https://')) {
      if (options?.allowExternalHttps) return;
      throw new Error('[Security] 默认禁止加载外部 HTTPS 资源');
    }

    if (/^(?:http:|javascript:|vbscript:|file:|\/\/)/i.test(lower) || trimmed.includes(':')) {
      throw new Error(`[Security] 非法资源 URL 协议: ${trimmed}`);
    }

    this.validatePath(trimmed);
    this.validateExtension(trimmed);
  }

  /**
   * Validates skin manifest schema, prototype pollution, tokens, and optional css_override
   */
  static validateManifest(manifest: unknown): SkinManifest {
    assertNoPrototypePollution(manifest, 'manifest');
    const result = SkinManifestSchema.safeParse(manifest);
    if (!result.success) {
      const issues = result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new Error(`[Security] 皮肤清单 manifest.json 格式非法: ${issues}`);
    }

    this.validateTokens(result.data.tokens);

    if (result.data.css_override !== undefined && result.data.css_override.trim().length > 0) {
      this.validateCss(result.data.css_override);
    }

    if (result.data.meta?.preview) {
      this.validateSafeUrl(result.data.meta.preview);
    }
    if (result.data.views) {
      for (const viewDef of Object.values(result.data.views)) {
        if (viewDef.preview?.shapes) {
          this.validateSafeUrl(viewDef.preview.shapes);
        }
      }
    }

    return result.data;
  }
}

function canonicalizeValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(item => canonicalizeValue(item));
  }
  const obj = value as Record<string, unknown>;
  const sorted = Object.create(null) as Record<string, unknown>;
  const keys = Object.getOwnPropertyNames(obj).sort();
  for (const key of keys) {
    if (PROTO_POLLUTION_KEYS.has(key)) {
      throw new Error(`[Security] 签名载荷包含禁止的原型链键名: ${key}`);
    }
    const v = obj[key];
    if (v !== undefined) {
      sorted[key] = canonicalizeValue(v);
    }
  }
  return sorted;
}

function buildCanonicalPayloadString(
  manifest: Omit<SkinManifest, 'signature'>,
  entryHashes?: Record<string, string>
): string {
  const payload: Record<string, unknown> = Object.create(null);
  payload['id'] = manifest.id;
  if (manifest.bundle_id !== undefined) payload['bundle_id'] = manifest.bundle_id;
  payload['name'] = manifest.name;
  payload['version'] = manifest.version;
  payload['author'] = manifest.author;
  payload['minAppVersion'] = manifest.minAppVersion;
  if (manifest.min_engine_version !== undefined) payload['min_engine_version'] = manifest.min_engine_version;
  if (manifest.description !== undefined) payload['description'] = manifest.description;
  if (manifest.meta !== undefined) payload['meta'] = manifest.meta;
  if (manifest.navigation !== undefined) payload['navigation'] = manifest.navigation;
  if (manifest.views !== undefined) payload['views'] = manifest.views;
  payload['tokens'] = manifest.tokens;
  if (manifest.css_override !== undefined) payload['css_override'] = manifest.css_override;
  if (entryHashes !== undefined) payload['entryHashes'] = entryHashes;

  return JSON.stringify(canonicalizeValue(payload));
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const base64 = pem
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * ECC (ECDSA with P-256 / SHA-256) Signature Verifier
 */
export class SkinSignatureVerifier {
  /**
   * Computes deterministic SHA-256 payload digest of the full normalized manifest (and optional entry hashes)
   */
  static computeCanonicalHash(
    manifest: Omit<SkinManifest, 'signature'>,
    entryHashes?: Record<string, string>
  ): string {
    const canonical = buildCanonicalPayloadString(manifest, entryHashes);
    const crypto = getNodeCrypto();
    if (!crypto) {
      throw new Error('[Security] 同步 SHA-256 哈希需要 Node.js crypto，浏览器环境请使用 computeCanonicalHashAsync');
    }
    return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
  }

  /**
   * Computes deterministic SHA-256 payload digest asynchronously (works in both Node and Web Crypto browsers)
   */
  static async computeCanonicalHashAsync(
    manifest: Omit<SkinManifest, 'signature'>,
    entryHashes?: Record<string, string>
  ): Promise<string> {
    const crypto = getNodeCrypto();
    if (crypto) {
      return this.computeCanonicalHash(manifest, entryHashes);
    }
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) {
      throw new Error('[Security] 当前运行环境缺少 Web Crypto (crypto.subtle)');
    }
    const canonical = buildCanonicalPayloadString(manifest, entryHashes);
    const digest = await subtle.digest('SHA-256', new TextEncoder().encode(canonical));
    return Array.from(new Uint8Array(digest))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }

  /**
   * Computes sorted SHA-256 hashes of package asset entries (excluding manifest.json)
   */
  static computePackageEntryHashes(
    entries: readonly { path: string; content: string | Uint8Array }[]
  ): Record<string, string> {
    const crypto = getNodeCrypto();
    if (!crypto) {
      throw new Error('[Security] 同步文件哈希需要 Node.js crypto');
    }
    const hashes = Object.create(null) as Record<string, string>;
    const sorted = [...entries]
      .filter(e => e.path !== 'manifest.json')
      .sort((a, b) => a.path.localeCompare(b.path));
    for (const entry of sorted) {
      const data = typeof entry.content === 'string' ? Buffer.from(entry.content, 'utf8') : entry.content;
      hashes[entry.path] = crypto.createHash('sha256').update(data).digest('hex');
    }
    return hashes;
  }

  /**
   * Signs a skin payload using an ECDSA private key (PEM format)
   */
  static signManifest(
    manifest: Omit<SkinManifest, 'signature'>,
    privateKeyPem: string,
    entryHashes?: Record<string, string>
  ): string {
    const payload = this.computeCanonicalHash(manifest, entryHashes);
    const crypto = getNodeCrypto();
    if (!crypto) {
      throw new Error('[Security] ECDSA signing requires Node.js crypto module');
    }
    const sign = crypto.createSign('SHA256');
    sign.update(payload);
    sign.end();
    return sign.sign(privateKeyPem, 'base64');
  }

  /**
   * Verifies ECDSA signature against public key (PEM format) synchronously (Node.js)
   */
  static verifySignature(
    manifest: SkinManifest,
    publicKeyPem: string,
    entryHashes?: Record<string, string>
  ): boolean {
    if (!manifest.signature) {
      return false;
    }
    try {
      const crypto = getNodeCrypto();
      if (!crypto) return false;
      const { signature, ...manifestWithoutSig } = manifest;
      const payload = this.computeCanonicalHash(manifestWithoutSig, entryHashes);
      const verify = crypto.createVerify('SHA256');
      verify.update(payload);
      verify.end();
      return verify.verify(publicKeyPem, signature, 'base64');
    } catch {
      return false;
    }
  }

  /**
   * Verifies ECDSA P-256 signature asynchronously (supports both Node.js and Web Crypto browsers)
   */
  static async verifySignatureAsync(
    manifest: SkinManifest,
    publicKeyPem: string,
    entryHashes?: Record<string, string>
  ): Promise<boolean> {
    if (!manifest.signature) {
      return false;
    }
    const crypto = getNodeCrypto();
    if (crypto) {
      return this.verifySignature(manifest, publicKeyPem, entryHashes);
    }
    try {
      const subtle = globalThis.crypto?.subtle;
      if (!subtle) return false;
      const { signature, ...manifestWithoutSig } = manifest;
      const payload = await this.computeCanonicalHashAsync(manifestWithoutSig, entryHashes);
      const key = await subtle.importKey(
        'spki',
        pemToArrayBuffer(publicKeyPem),
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify']
      );
      const sigBytes = base64ToUint8Array(signature);
      return await subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        key,
        sigBytes,
        new TextEncoder().encode(payload)
      );
    } catch {
      return false;
    }
  }
}
