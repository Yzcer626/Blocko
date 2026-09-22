import type { SkinManifest } from '../models/skin';
import { SkinManifestSchema } from '../models/skin';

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
 * Forbidden file extensions that could lead to remote code execution (RCE)
 */
export const FORBIDDEN_EXTENSIONS = [
  '.js',
  '.mjs',
  '.cjs',
  '.wasm',
  '.html',
  '.htm',
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.so',
  '.dll',
  '.dylib',
  '.com',
  '.vbs',
  '.ps1'
];

/**
 * Windows reserved device names (case-insensitive)
 */
export const WINDOWS_RESERVED_NAMES = [
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9'
];

export interface SkinPackageFile {
  path: string;
  data: Uint8Array;
}

export class SkinSecurityScanner {
  /**
   * Scans a file path for directory traversal (Zip-Slip) and reserved OS keywords
   */
  static validatePath(filePath: string): void {
    // 1. Normalize path separators to forward slashes
    const normalized = filePath.replace(/\\/g, '/');

    // 2. Check for Zip-Slip directory traversal
    if (
      normalized.startsWith('/') ||
      normalized.startsWith('../') ||
      normalized.includes('/../') ||
      normalized.endsWith('/..') ||
      normalized === '..'
    ) {
      throw new Error(`[Security] 目录穿透 (Zip-Slip) 威胁已拦截: ${filePath}`);
    }

    // 3. Check for Windows reserved device names
    const segments = normalized.split('/');
    for (const segment of segments) {
      const baseName = segment.split('.')[0]?.toUpperCase() || '';
      if (WINDOWS_RESERVED_NAMES.includes(baseName)) {
        throw new Error(`[Security] 包含操作系统保留设备命名: ${segment}`);
      }
    }
  }

  /**
   * Inspects extension to block all executable scripts or binaries
   */
  static validateExtension(filePath: string): void {
    const lower = filePath.toLowerCase();
    for (const ext of FORBIDDEN_EXTENSIONS) {
      if (lower.endsWith(ext)) {
        throw new Error(`[Security] 皮肤包包含非法可执行脚本或二进制 (${ext})，已被系统拒绝: ${filePath}`);
      }
    }
  }

  /**
   * Validates skin manifest schema and structure
   */
  static validateManifest(manifest: unknown): SkinManifest {
    const result = SkinManifestSchema.safeParse(manifest);
    if (!result.success) {
      const issues = result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new Error(`[Security] 皮肤清单 manifest.json 格式非法: ${issues}`);
    }
    return result.data;
  }
}

/**
 * ECC (ECDSA with P-256 / SHA-256) Signature Verifier
 */
export class SkinSignatureVerifier {
  /**
   * Computes deterministic SHA-256 payload digest of tokens and manifest content
   */
  static computeCanonicalHash(manifest: Omit<SkinManifest, 'signature'>): string {
    const sortedTokens = Object.keys(manifest.tokens)
      .sort()
      .reduce((acc, key) => {
        acc[key] = manifest.tokens[key]!;
        return acc;
      }, {} as Record<string, string>);

    const canonical = JSON.stringify({
      id: manifest.id,
      name: manifest.name,
      version: manifest.version,
      author: manifest.author,
      minAppVersion: manifest.minAppVersion,
      tokens: sortedTokens
    });

    const crypto = getNodeCrypto();
    if (!crypto) {
      // Fallback simple hash for non-node environments if crypto is not available
      return Array.from(canonical).reduce((hash, char) => ((hash << 5) - hash + char.charCodeAt(0)) | 0, 0).toString(16);
    }
    return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
  }

  /**
   * Signs a skin payload using an ECDSA private key (PEM format)
   */
  static signManifest(manifest: Omit<SkinManifest, 'signature'>, privateKeyPem: string): string {
    const payload = this.computeCanonicalHash(manifest);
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
   * Verifies ECDSA signature against public key (PEM format)
   */
  static verifySignature(manifest: SkinManifest, publicKeyPem: string): boolean {
    if (!manifest.signature) {
      return false;
    }
    try {
      const crypto = getNodeCrypto();
      if (!crypto) return false;
      const { signature, ...manifestWithoutSig } = manifest;
      const payload = this.computeCanonicalHash(manifestWithoutSig);
      const verify = crypto.createVerify('SHA256');
      verify.update(payload);
      verify.end();
      return verify.verify(publicKeyPem, signature, 'base64');
    } catch {
      return false;
    }
  }
}
