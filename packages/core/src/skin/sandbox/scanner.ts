import type { SkinManifest } from '../../models/skin';
import { CSS_TOKEN_KEY_REGEX, SkinManifestSchema } from '../../models/skin';
import {
  ALLOWED_SKIN_EXTENSIONS,
  ArchiveLimitsOptions,
  CssValidationOptions,
  DEFAULT_MAX_ARCHIVE_ENTRIES,
  DEFAULT_MAX_FILE_BYTES,
  DEFAULT_MAX_TOTAL_BYTES,
  FORBIDDEN_EXTENSIONS,
  WINDOWS_RESERVED_NAMES
} from './constants';
import { hasDangerousInlineCssVectors, normalizeCssForScan, validateCssBlocks } from './cssValidator';
import { assertNoPrototypePollution, hasControlChars } from './utils';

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
        /@import\b/i.test(decoded) ||
        hasDangerousInlineCssVectors(decoded)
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
      if (hasDangerousInlineCssVectors(decoded)) {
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
