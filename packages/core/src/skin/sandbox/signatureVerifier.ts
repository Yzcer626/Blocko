import type { SkinManifest } from '../../models/skin';
import { PROTO_POLLUTION_KEYS } from './constants';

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

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const base64 = pem
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '');
  return base64ToUint8Array(base64).buffer as ArrayBuffer;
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
