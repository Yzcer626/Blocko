import { PROTO_POLLUTION_KEYS } from './constants';

/**
 * Returns true if the input contains ASCII control characters (0x00-0x1f or 0x7f).
 */
export function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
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
