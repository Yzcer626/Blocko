import { generateKeyPairSync } from 'crypto';
import { describe, it, expect, vi } from 'vitest';
import {
  SkinSecurityScanner,
  SkinSignatureVerifier,
  SkinStateMachine,
  TOPOLOGY_MODES,
  TopologyConfigSchema,
  type SkinManifest
} from '../src/index';

describe('DLC Skin Sandbox & Security (CP 6.1 & 6.2)', () => {
  // Generate real ECDSA P-256 key pair for deterministic testing
  const { publicKey, privateKey } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });

  const validManifestPayload: Omit<SkinManifest, 'signature'> = {
    id: 'cyberpunk-neon-v1',
    name: '赛博朋克霓虹',
    version: '1.0.0',
    author: 'Blocko Design Studio',
    minAppVersion: '1.0.0',
    tokens: {
      '--bg-canvas': '#0a0a14',
      '--accent-primary': '#00ffcc'
    }
  };

  describe('CP 6.1.2 Zip-Slip & Path Traversal Protection', () => {
    it('accepts safe relative paths', () => {
      expect(() => SkinSecurityScanner.validatePath('manifest.json')).not.toThrow();
      expect(() => SkinSecurityScanner.validatePath('assets/preview.png')).not.toThrow();
      expect(() => SkinSecurityScanner.validatePath('assets/icons/star.svg')).not.toThrow();
    });

    it('blocks directory traversal with ../ prefix', () => {
      expect(() => SkinSecurityScanner.validatePath('../../../../Windows/System32/evil.dll')).toThrow(
        /Zip-Slip/
      );
    });

    it('blocks directory traversal with internal /../', () => {
      expect(() => SkinSecurityScanner.validatePath('assets/../../etc/passwd')).toThrow(
        /Zip-Slip/
      );
    });

    it('blocks root absolute paths', () => {
      expect(() => SkinSecurityScanner.validatePath('/root/secret.key')).toThrow(
        /Zip-Slip/
      );
    });

    it('blocks Windows reserved device names (CON, PRN, AUX, NUL, COM1)', () => {
      expect(() => SkinSecurityScanner.validatePath('CON.txt')).toThrow(
        /操作系统保留设备命名/
      );
      expect(() => SkinSecurityScanner.validatePath('assets/PRN.png')).toThrow(
        /操作系统保留设备命名/
      );
    });
  });

  describe('CP 6.1.3 Executable Code Blocking', () => {
    it('blocks executable scripts and binaries (.js, .mjs, .wasm, .html, .exe, .sh)', () => {
      const maliciousFiles = [
        'payload.js',
        'script.mjs',
        'crypto.wasm',
        'phishing.html',
        'trojan.exe',
        'backdoor.bat',
        'exploit.sh',
        'module.dll',
        'agent.so'
      ];

      for (const file of maliciousFiles) {
        expect(() => SkinSecurityScanner.validateExtension(file)).toThrow(
          /非法可执行脚本或二进制/
        );
      }
    });

    it('allows safe static assets (.json, .png, .jpg, .svg, .woff2, .css)', () => {
      const safeFiles = [
        'manifest.json',
        'tokens.json',
        'preview.png',
        'background.jpg',
        'icon.svg',
        'font.woff2'
      ];

      for (const file of safeFiles) {
        expect(() => SkinSecurityScanner.validateExtension(file)).not.toThrow();
      }
    });
  });

  describe('CP 6.1.4 ECC Digital Signature & Tamper Proofing', () => {
    it('successfully signs and verifies a valid official skin manifest', () => {
      const sig = SkinSignatureVerifier.signManifest(validManifestPayload, privateKey);
      const manifestWithSig: SkinManifest = {
        ...validManifestPayload,
        signature: sig
      };

      const isValid = SkinSignatureVerifier.verifySignature(manifestWithSig, publicKey);
      expect(isValid).toBe(true);
    });

    it('detects tampering when tokens.json color values are modified by 1 byte', () => {
      const sig = SkinSignatureVerifier.signManifest(validManifestPayload, privateKey);
      const tamperedManifest: SkinManifest = {
        ...validManifestPayload,
        tokens: {
          ...validManifestPayload.tokens,
          '--bg-canvas': '#0a0a15' // Tampered 1 character
        },
        signature: sig
      };

      const isValid = SkinSignatureVerifier.verifySignature(tamperedManifest, publicKey);
      expect(isValid).toBe(false);
    });

    it('rejects manifest with missing or altered signature', () => {
      const manifestWithoutSig: SkinManifest = {
        ...validManifestPayload
      };
      expect(SkinSignatureVerifier.verifySignature(manifestWithoutSig, publicKey)).toBe(false);

      const invalidSigManifest: SkinManifest = {
        ...validManifestPayload,
        signature: 'invalid_base64_sig'
      };
      expect(SkinSignatureVerifier.verifySignature(invalidSigManifest, publicKey)).toBe(false);
    });
  });

  describe('CP 6.2 Skin Lifecycle State Machine & Atomic Rollback', () => {
    const defaultTokens = {
      '--bg-canvas': '#ffffff',
      '--accent-primary': '#3b82f6'
    };

    it('transitions through DOWNLOADING -> VERIFYING -> UNPACKING -> READY -> APPLIED', async () => {
      const stateMachine = new SkinStateMachine(defaultTokens, publicKey);
      const stateTransitions: string[] = [];

      stateMachine.onStateChange((state) => {
        stateTransitions.push(state);
      });

      const sig = SkinSignatureVerifier.signManifest(validManifestPayload, privateKey);
      const validEntries = [
        {
          path: 'manifest.json',
          content: JSON.stringify({ ...validManifestPayload, signature: sig })
        },
        {
          path: 'assets/preview.png',
          content: new Uint8Array([1, 2, 3])
        }
      ];

      const applyTokensMock = vi.fn();
      await stateMachine.applySkinPackage(validEntries, applyTokensMock);

      expect(stateMachine.getState()).toBe('APPLIED');
      expect(applyTokensMock).toHaveBeenCalledWith(validManifestPayload.tokens);
      expect(stateTransitions).toEqual([
        'IDLE',
        'DOWNLOADING',
        'VERIFYING',
        'UNPACKING',
        'READY',
        'APPLIED'
      ]);
    });

    it('triggers atomic rollback to default tokens when signature verification fails', async () => {
      const stateMachine = new SkinStateMachine(defaultTokens, publicKey);
      const applyTokensMock = vi.fn();

      const invalidEntries = [
        {
          path: 'manifest.json',
          content: JSON.stringify({
            ...validManifestPayload,
            signature: 'fake_signature'
          })
        }
      ];

      await expect(
        stateMachine.applySkinPackage(invalidEntries, applyTokensMock)
      ).rejects.toThrow(/官方验签未通过/);

      expect(stateMachine.getState()).toBe('ERROR_FALLBACK');
      expect(stateMachine.getCurrentManifest()).toBeNull();
      // Verified atomic rollback was triggered with default tokens
      expect(applyTokensMock).toHaveBeenCalledWith(defaultTokens);
    });

    it('triggers atomic rollback when malicious executable file is detected', async () => {
      const stateMachine = new SkinStateMachine(defaultTokens, publicKey);
      const applyTokensMock = vi.fn();

      const maliciousEntries = [
        {
          path: 'manifest.json',
          content: JSON.stringify(validManifestPayload)
        },
        {
          path: 'script.wasm',
          content: new Uint8Array([0, 97, 115, 109])
        }
      ];

      await expect(
        stateMachine.applySkinPackage(maliciousEntries, applyTokensMock)
      ).rejects.toThrow(/非法可执行脚本或二进制/);

      expect(stateMachine.getState()).toBe('ERROR_FALLBACK');
      expect(applyTokensMock).toHaveBeenCalledWith(defaultTokens);
    });
  });

  describe('Canvas Topology Modes & Skin Whitelist Contract (CANVAS_ENGINE_SPEC §2.1 & SKIN_PROTOCOL_SPEC §1.4)', () => {
    it('defines exactly the 3 pre-hardcoded topology modes', () => {
      expect(TOPOLOGY_MODES).toEqual(['linear_grid', 'radial_ring', 'free_board']);
    });

    it('accepts manifests configuring linear_grid, radial_ring, and free_board', () => {
      for (const mode of TOPOLOGY_MODES) {
        const manifest = {
          ...validManifestPayload,
          id: `skin-test-${mode}`,
          views: {
            month: {
              topology: { type: mode }
            }
          }
        };
        const validated = SkinSecurityScanner.validateManifest(manifest);
        expect(validated.views?.month?.topology.type).toBe(mode);
      }
    });

    it('rejects manifests declaring unknown or arbitrary layout topologies', () => {
      const invalidTopologies = ['hex_grid', 'custom_force_graph', 'spherical_3d', 'spiral'];

      for (const invalidMode of invalidTopologies) {
        const invalidManifest = {
          ...validManifestPayload,
          views: {
            month: {
              topology: { type: invalidMode }
            }
          }
        };

        expect(() => SkinSecurityScanner.validateManifest(invalidManifest)).toThrow(
          /非法画布拓扑模式/
        );
      }
    });
  });
});

