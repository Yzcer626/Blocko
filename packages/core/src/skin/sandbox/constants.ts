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

export const PROTO_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export const ALLOWED_CSS_AT_RULES = new Set(['keyframes', '-webkit-keyframes', 'media', 'supports']);
export const DEFAULT_MAX_ARCHIVE_ENTRIES = 200;
export const DEFAULT_MAX_FILE_BYTES = 5 * 1024 * 1024;
export const DEFAULT_MAX_TOTAL_BYTES = 20 * 1024 * 1024;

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
