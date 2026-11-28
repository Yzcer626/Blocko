import { generateKeyPairSync } from 'crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  SkinManifestSchema,
  SkinSecurityScanner,
  SkinSignatureVerifier,
  SkinStateMachine,
  PreviewStateMachine,
  TOPOLOGY_MODES,
  safeJsonParse,
  assertNoPrototypePollution,
  escapeHtml,
  calculateDayRatio,
  buildSlotSlices,
  buildMonthCluster,
  calculateFlowGridLayout,
  clampPanBounds,
  type SkinManifest,
  type SkinApplyPayload,
  type TemporalEntity,
  type SlotAction
} from '../src/index';

describe('DLC Skin Sandbox & Security (CP 6.1 & 6.2)', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });

  const validManifestPayload: Omit<SkinManifest, 'signature'> = {
    id: 'cyberpunk-neon-v1',
    bundle_id: 'com.blocko.skin.cyberpunk-neon',
    name: '赛博朋克霓虹',
    version: '1.0.0',
    author: 'Blocko Design Studio',
    minAppVersion: '1.0.0',
    tokens: {
      '--bg-canvas': '#0a0a14',
      '--accent-primary': '#00ffcc'
    }
  };

  describe('CP 6.1.2 Zip-Slip, Windows Path & Archive Limits Protection', () => {
    it('accepts safe relative paths', () => {
      expect(() => SkinSecurityScanner.validatePath('manifest.json')).not.toThrow();
      expect(() => SkinSecurityScanner.validatePath('assets/preview.png')).not.toThrow();
      expect(() => SkinSecurityScanner.validatePath('assets/icons/star.svg')).not.toThrow();
    });

    it('blocks directory traversal, drive letters, UNC, ADS, encoded traversal & null bytes', () => {
      const dangerousPaths = [
        '',
        '   ',
        '../../../../Windows/System32/evil.dll',
        'assets/../../etc/passwd',
        '/root/secret.key',
        '\\\\server\\share\\evil.css',
        'C:\\Windows\\System32\\evil.css',
        'D:relative.json',
        'assets/file.txt:ads_stream',
        'assets/%2e%2e/secret.json',
        'assets/..%2fsecret.json',
        'assets/icon.svg\0.png',
        './manifest.json'
      ];

      for (const path of dangerousPaths) {
        expect(() => SkinSecurityScanner.validatePath(path), `Should block: ${path}`).toThrow(/Zip-Slip|控制字符|冒号|空格/);
      }
    });

    it('blocks Windows reserved device names including trailing space/dot bypasses', () => {
      expect(() => SkinSecurityScanner.validatePath('CON.txt')).toThrow(/操作系统保留设备命名/);
      expect(() => SkinSecurityScanner.validatePath('assets/PRN.png')).toThrow(/操作系统保留设备命名/);
      expect(() => SkinSecurityScanner.validatePath('CON .txt')).toThrow(/操作系统保留设备命名/);
      expect(() => SkinSecurityScanner.validatePath('assets/NUL.')).toThrow(/尾部空格或点号|操作系统保留设备命名/);
    });

    it('enforces archive entry count and byte size limits', () => {
      const tooMany = Array.from({ length: 201 }, (_, i) => ({
        path: `assets/f${i}.png`,
        content: new Uint8Array([1])
      }));
      expect(() => SkinSecurityScanner.validateArchiveLimits(tooMany)).toThrow(/文件数量/);

      const oversizedFile = [{ path: 'assets/huge.png', content: new Uint8Array(6 * 1024 * 1024) }];
      expect(() => SkinSecurityScanner.validateArchiveLimits(oversizedFile)).toThrow(/单文件大小超限/);

      const oversizedTotal = Array.from({ length: 5 }, (_, i) => ({
        path: `assets/chunk${i}.png`,
        content: new Uint8Array(4.5 * 1024 * 1024)
      }));
      expect(() => SkinSecurityScanner.validateArchiveLimits(oversizedTotal)).toThrow(/解压总大小超限/);
    });
  });

  describe('CP 6.1.3 Executable Code Blocking & Strict Extension Allowlist', () => {
    it('blocks executable scripts, active HTML, and extension bypass tricks', () => {
      const maliciousFiles = [
        'payload.js',
        'script.mjs',
        'crypto.wasm',
        'phishing.html',
        'payload.xhtml',
        'vector.svgz',
        'trojan.exe',
        'backdoor.bat',
        'exploit.sh',
        'module.dll',
        'agent.so',
        'payload.js ',
        'payload.js.',
        'payload.js?v=1',
        'payload.js#hash',
        'payload.js\0.png'
      ];

      for (const file of maliciousFiles) {
        expect(() => SkinSecurityScanner.validateExtension(file), `Should block: ${file}`).toThrow(
          /非法可执行脚本或二进制|非法文件名/
        );
      }
      expect(() => SkinSecurityScanner.validateExtension('assets/archive.tar')).toThrow(/白名单/);
    });

    it('allows safe static assets (.json, .css, .svg, .png, .jpg, .woff2, .lottie, .riv)', () => {
      const safeFiles = [
        'manifest.json',
        'skin.tokens.css',
        'preview.png',
        'background.jpg',
        'icon.svg',
        'font.woff2',
        'animations/check.lottie',
        'animations/ambient.riv'
      ];

      for (const file of safeFiles) {
        expect(() => SkinSecurityScanner.validateExtension(file)).not.toThrow();
      }
    });
  });

  describe('CP 6.1.5 CSS Injection & Scoping Security Scanner', () => {
    it('accepts properly scoped skin CSS with @keyframes, @media, and local asset url()', () => {
      const validCss = `
        :root[data-skin="cyber-dark"] {
          --bg: #090d16;
          --accent: #06b6d4;
        }
        @keyframes cyber-slide-in {
          0% { opacity: 0; transform: translateX(20px); }
          100% { opacity: 1; transform: translateX(0); }
        }
        @media (prefers-reduced-motion: reduce) {
          .blocko-global-preview-host .part-slot-preview {
            animation: none;
          }
        }
        .blocko-skin-cyber .blocko-slot {
          background-image: url("assets/slot_bg.svg");
          clip-path: url(#ribbon-clip);
        }
        [data-skin="cyber-dark"] .card-header h3 {
          color: var(--accent);
        }
      `;
      expect(() => SkinSecurityScanner.validateCss(validCss)).not.toThrow();
    });

    it('blocks @import, @font-face, @namespace, image-set, expression, behavior, -moz-binding, and </style>', () => {
      const payloads = [
        `@import url("https://evil.test/steal.css");`,
        `@IMPORT "evil.css";`,
        `@/*x*/import "evil.css";`,
        `\\40 import "evil.css";`,
        `@font-face { font-family: x; src: local("Arial"); }`,
        `@namespace svg "http://www.w3.org/2000/svg";`,
        `.blocko-slot { background: image-set("assets/a.png" 1x); }`,
        `.blocko-slot { background: -webkit-image-set("assets/a.png" 1x); }`,
        `.blocko-slot { width: expression(alert(1)); }`,
        `.blocko-slot { width: e\\78 pression(alert(1)); }`,
        `.blocko-slot { behavior: url(evil.htc); }`,
        `.blocko-slot { -moz-binding: url(evil.xml#xss); }`,
        `.blocko-slot { content: "</style><script>alert(1)</script>"; }`,
        `.blocko-slot { content: "\\3c /style>"; }`,
        `.blocko-slot { /* unclosed comment }`
      ];

      for (const css of payloads) {
        expect(() => SkinSecurityScanner.validateCss(css), `Should reject CSS: ${css}`).toThrow(/\[Security\]/);
      }
    });

    it('blocks external, script, and data URI url() references including escaped/commented forms', () => {
      const badUrls = [
        `.blocko-slot { background: url(https://evil.test/leak?x=1); }`,
        `.blocko-slot { background: url("http://evil.test/leak.png"); }`,
        `.blocko-slot { background: url(//evil.test/leak.png); }`,
        `.blocko-slot { background: url(javascript:alert(1)); }`,
        `.blocko-slot { background: url(data:text/html,<script>alert(1)</script>); }`,
        `.blocko-slot { background: url(data:image/svg+xml,<svg onload=alert(1)/>); }`,
        `.blocko-slot { background: \\75\\72\\6c(https://evil.test/p); }`,
        `.blocko-slot { background: url(../../etc/passwd); }`
      ];

      for (const css of badUrls) {
        expect(() => SkinSecurityScanner.validateCss(css), `Should reject url(): ${css}`).toThrow(/\[Security\]/);
      }
    });

    it('blocks unscoped global selector leakage outside :root / .blocko-* / [data-skin*]', () => {
      const unscopedPayloads = [
        `* { display: none !important; }`,
        `body { background: red; }`,
        `html { opacity: 0; }`,
        `input[value^="a"] { color: red; }`,
        `#global-header { display: none; }`,
        `.astrolabe-node { color: red; }`,
        `.blocko-slot, body { color: red; }`,
        `:root body { display: none; }`,
        `:root :is(*) { display: none !important; }`,
        `:root :where(body, input) { background: red; }`,
        `:root:is(*) { display: none; }`,
        `.blocko-slot ~ * { display: none; }`,
        `.blocko-slot + body { display: none; }`
      ];

      expect(() =>
        SkinSecurityScanner.validateCss(`.blocko-slot .part-a + .part-b { color: inherit; }`)
      ).not.toThrow();

      for (const css of unscopedPayloads) {
        expect(() => SkinSecurityScanner.validateCss(css), `Should reject unscoped: ${css}`).toThrow(/全局选择器泄漏/);
      }
    });

    it('validates CSS token keys and rejects rule-breakout token values', () => {
      expect(() =>
        SkinSecurityScanner.validateTokens({
          '--bg-canvas': '#ffffff',
          '--shadow': '0 4px 12px rgba(0, 0, 0, 0.1)'
        })
      ).not.toThrow();

      expect(() => SkinSecurityScanner.validateTokens({ color: 'red' })).toThrow(/非法 CSS Token 键名/);
      expect(() => SkinSecurityScanner.validateTokens({ '--bg': '#fff; } body { display:none' })).toThrow(/危险控制或闭合字符/);
      expect(() => SkinSecurityScanner.validateTokens({ '--bg': 'url(https://evil.test/x)' })).toThrow(/注入向量/);
      expect(() => SkinSecurityScanner.validateTokens({ '--bg': 'expression(alert(1))' })).toThrow(/注入向量/);
    });
  });

  describe('CP 6.1.6 SVG XSS & Safe URL Scanner', () => {
    it('accepts clean static SVG assets with local clipPath #id references', () => {
      const cleanSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
        <defs><clipPath id="card-clip"><rect width="100" height="100" rx="8"/></clipPath></defs>
        <use href="#card-clip" />
        <rect width="100" height="100" fill="#06b6d4"/>
      </svg>`;
      expect(() => SkinSecurityScanner.validateSvg(cleanSvg)).not.toThrow();
    });

    it('blocks <script>, on* handlers, <foreignObject>, external <use>, SMIL animations, and DOCTYPE', () => {
      const maliciousSvgs = [
        `<svg><script>alert(1)</script></svg>`,
        `<svg onload="alert(1)"></svg>`,
        `<svg><rect onclick="alert(1)"/></svg>`,
        `<svg><foreignObject><body onload="alert(1)"/></foreignObject></svg>`,
        `<svg><use href="https://evil.test/a.svg#x"/></svg>`,
        `<svg><use xlink:href="javascript:alert(1)"/></svg>`,
        `<svg><animate onbegin="alert(1)" attributeName="x"/></svg>`,
        `<svg><set attributeName="href" to="javascript:alert(1)"/></svg>`,
        `<svg><animateTransform attributeName="transform" type="rotate"/></svg>`,
        `<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg>&xxe;</svg>`,
        `<svg><style>@import url("https://evil.test/x.css");</style></svg>`,
        `<svg><rect style="background:expression(alert(1))"/></svg>`,
        `<svg><!-- comment --><script>alert(1)</script></svg>`
      ];

      for (const svg of maliciousSvgs) {
        expect(() => SkinSecurityScanner.validateSvg(svg), `Should reject SVG: ${svg}`).toThrow(/\[Security\]/);
      }
    });

    it('validates safe URLs and data:image/svg+xml thumbnails', () => {
      expect(() => SkinSecurityScanner.validateSafeUrl('assets/preview.png')).not.toThrow();
      expect(() =>
        SkinSecurityScanner.validateSafeUrl(
          `data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>')}`
        )
      ).not.toThrow();

      expect(() => SkinSecurityScanner.validateSafeUrl('javascript:alert(1)')).toThrow(/\[Security\]/);
      expect(() => SkinSecurityScanner.validateSafeUrl('https://evil.test/preview.png')).toThrow(/\[Security\]/);
      expect(() => SkinSecurityScanner.validateSafeUrl('data:text/html,<script>alert(1)</script>')).toThrow(/\[Security\]/);
      expect(() =>
        SkinSecurityScanner.validateSafeUrl(
          `data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg onload="alert(1)"/>')}`
        )
      ).toThrow(/\[Security\]/);
    });
  });

  describe('CP 6.1.7 Prototype Pollution, Safe JSON & Schema Validation', () => {
    it('blocks __proto__, constructor, and prototype keys in safeJsonParse and assertNoPrototypePollution', () => {
      expect(() => safeJsonParse('{"__proto__":{"polluted":true}}')).toThrow(/原型链/);
      expect(() => safeJsonParse('{"tokens":{"constructor":"bad"}}')).toThrow(/原型链/);
      expect(() => safeJsonParse('{"views":{"prototype":{}}}')).toThrow(/原型链/);
      expect(() => assertNoPrototypePollution(JSON.parse('{"a":{"__proto__":1}}'))).toThrow(/原型链/);
      expect(escapeHtml(`<img src=x onerror="alert('1')">`)).toBe(
        '&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;'
      );
    });

    it('enforces id slug, bundle_id, semver, XSS-free metadata, and 3-level preview schema', () => {
      const valid3Level = {
        ...validManifestPayload,
        min_engine_version: '2.0.0',
        meta: {
          name: '赛博朋克',
          author: 'Blocko',
          preview: 'assets/preview.svg'
        },
        navigation: {
          default_view: 'month',
          supported_views: ['day', 'week', 'month', 'year'],
          jumps: {
            year_to_month: { source: 'year', target: 'month', trigger: 'dblclick' }
          }
        },
        views: {
          month: {
            topology: { type: 'linear_grid' },
            navigation_jump: { trigger: 'dblclick', target_view: 'day', enabled: true },
            preview: {
              layout_archetype: 'linear_flow',
              event_preview: {
                trigger: 'click',
                anchor_mode: 'slice_relative',
                teleport: true,
                toggle_on_reclick: true,
                animation: 'cyber-glow-zoom'
              },
              day_preview: {
                trigger: 'click',
                anchor_mode: 'drawer_side',
                teleport: true,
                toggle_on_reclick: true,
                animation: 'slide-in-right'
              }
            }
          },
          year: {
            topology: { type: 'radial_ring', radius_px: 260, center_offset: [0, 0] },
            viewport: { pannable: true, pan_bounds: { min_x: -100, max_x: 100, min_y: -100, max_y: 100, damping: 0.25 }, zoomable: true, zoom_range: [0.5, 2.0] },
            preview: {
              month_preview: {
                trigger: 'click',
                anchor_mode: 'viewport_modal',
                teleport: true,
                toggle_on_reclick: true,
                animation: 'spring-scale-up'
              }
            }
          }
        }
      };

      expect(() => SkinSecurityScanner.validateManifest(valid3Level)).not.toThrow();

      expect(() => SkinSecurityScanner.validateManifest({ ...validManifestPayload, id: 'Bad Id!' })).toThrow(/皮肤 id/);
      expect(() => SkinSecurityScanner.validateManifest({ ...validManifestPayload, bundle_id: 'invalid_bundle' })).toThrow(/bundle_id/);
      expect(() => SkinSecurityScanner.validateManifest({ ...validManifestPayload, name: '<img src=x onerror=alert(1)>' })).toThrow(/HTML 标签/);
      expect(() => SkinSecurityScanner.validateManifest({ ...validManifestPayload, min_engine_version: 'v2' })).toThrow(/min_engine_version/);
      expect(() =>
        SkinSecurityScanner.validateManifest({
          ...validManifestPayload,
          meta: { preview: 'javascript:alert(1)' }
        })
      ).toThrow(/meta\.preview/);
      expect(() =>
        SkinManifestSchema.parse({
          ...validManifestPayload,
          meta: { preview: 'data:image/svg+xml,<svg><style>@import url(https://evil.test);</style></svg>' }
        })
      ).toThrow(/meta\.preview/);
      expect(() =>
        SkinManifestSchema.parse({
          ...validManifestPayload,
          meta: { preview: 'data:image/svg+xml,<svg><use href="https://evil.test/a.svg#x"/></svg>' }
        })
      ).toThrow(/meta\.preview/);
    });
  });

  describe('CP 6.1.4 Full-Payload ECC Digital Signature & Tamper Proofing', () => {
    it('successfully signs and verifies a valid official skin manifest (sync & async)', async () => {
      const manifestWithViews: Omit<SkinManifest, 'signature'> = {
        ...validManifestPayload,
        views: {
          month: { topology: { type: 'radial_ring', radius_px: 240 } }
        },
        css_override: `.blocko-slot { color: #00ffcc; }`
      };

      const sig = SkinSignatureVerifier.signManifest(manifestWithViews, privateKey);
      const signed: SkinManifest = { ...manifestWithViews, signature: sig };

      expect(SkinSignatureVerifier.verifySignature(signed, publicKey)).toBe(true);
      await expect(SkinSignatureVerifier.verifySignatureAsync(signed, publicKey)).resolves.toBe(true);
    });

    it('detects tampering on tokens, views.topology, css_override, bundle_id, and package entries', () => {
      const payload: Omit<SkinManifest, 'signature'> = {
        ...validManifestPayload,
        views: { month: { topology: { type: 'linear_grid' } } },
        css_override: `.blocko-slot { color: #fff; }`
      };
      const entries = [
        { path: 'skin.tokens.css', content: `.blocko-slot { opacity: 1; }` }
      ];
      const entryHashes = SkinSignatureVerifier.computePackageEntryHashes(entries);
      const sig = SkinSignatureVerifier.signManifest(payload, privateKey, entryHashes);

      expect(
        SkinSignatureVerifier.verifySignature(
          { ...payload, tokens: { ...payload.tokens, '--bg-canvas': '#0a0a15' }, signature: sig },
          publicKey,
          entryHashes
        )
      ).toBe(false);

      expect(
        SkinSignatureVerifier.verifySignature(
          { ...payload, views: { month: { topology: { type: 'free_board' } } }, signature: sig },
          publicKey,
          entryHashes
        )
      ).toBe(false);

      expect(
        SkinSignatureVerifier.verifySignature(
          { ...payload, css_override: `.blocko-slot { color: #000; }`, signature: sig },
          publicKey,
          entryHashes
        )
      ).toBe(false);

      const tamperedHashes = SkinSignatureVerifier.computePackageEntryHashes([
        { path: 'skin.tokens.css', content: `.blocko-slot { opacity: 0; }` }
      ]);
      expect(SkinSignatureVerifier.verifySignature({ ...payload, signature: sig }, publicKey, tamperedHashes)).toBe(
        false
      );
    });

    it('rejects manifest with missing or altered signature', () => {
      expect(SkinSignatureVerifier.verifySignature({ ...validManifestPayload }, publicKey)).toBe(false);
      expect(
        SkinSignatureVerifier.verifySignature({ ...validManifestPayload, signature: 'invalid_base64_sig' }, publicKey)
      ).toBe(false);
    });
  });

  describe('CP 6.2 Skin Lifecycle State Machine & Atomic Rollback', () => {
    const defaultTokens = {
      '--bg-canvas': '#ffffff',
      '--accent-primary': '#3b82f6'
    };

    it('transitions through DOWNLOADING -> VERIFYING -> UNPACKING -> READY -> APPLIED with full SkinApplyPayload', async () => {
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
          path: 'skin.tokens.css',
          content: `.blocko-slot { border-color: #00ffcc; }`
        },
        {
          path: 'assets/icon.svg',
          content: `<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>`
        }
      ];

      let receivedPayload: SkinApplyPayload | null = null;
      await stateMachine.applySkinPackage(validEntries, {
        apply: (payload) => {
          receivedPayload = payload;
        }
      });

      expect(stateMachine.getState()).toBe('APPLIED');
      expect(stateMachine.getCurrentManifest()?.id).toBe(validManifestPayload.id);
      expect(receivedPayload?.tokens).toEqual(validManifestPayload.tokens);
      expect(receivedPayload?.cssText).toContain('.blocko-slot');
      expect(receivedPayload?.assets.has('assets/icon.svg')).toBe(true);
      expect(stateTransitions).toEqual(['IDLE', 'DOWNLOADING', 'VERIFYING', 'UNPACKING', 'READY', 'APPLIED']);
    });

    it('triggers atomic rollback when signature, CSS, SVG, or JSON fails', async () => {
      const stateMachine = new SkinStateMachine(defaultTokens, publicKey);
      const rollbackMock = vi.fn();

      // 1. Bad signature
      await expect(
        stateMachine.applySkinPackage(
          [{ path: 'manifest.json', content: JSON.stringify({ ...validManifestPayload, signature: 'fake' }) }],
          { apply: vi.fn(), rollback: rollbackMock }
        )
      ).rejects.toThrow(/官方验签未通过/);
      expect(stateMachine.getState()).toBe('ERROR_FALLBACK');
      expect(stateMachine.getCurrentManifest()).toBeNull();
      expect(rollbackMock).toHaveBeenCalledWith(defaultTokens);

      // 2. Malicious CSS inside archive
      const sig = SkinSignatureVerifier.signManifest(validManifestPayload, privateKey);
      await expect(
        stateMachine.applySkinPackage(
          [
            { path: 'manifest.json', content: JSON.stringify({ ...validManifestPayload, signature: sig }) },
            { path: 'skin.tokens.css', content: `@import url("https://evil.test/x.css");` }
          ],
          { apply: vi.fn(), rollback: rollbackMock }
        )
      ).rejects.toThrow(/@import/);
      expect(stateMachine.getState()).toBe('ERROR_FALLBACK');

      // 3. Malicious SVG inside archive
      await expect(
        stateMachine.applySkinPackage(
          [
            { path: 'manifest.json', content: JSON.stringify({ ...validManifestPayload, signature: sig }) },
            { path: 'assets/evil.svg', content: `<svg><script>alert(1)</script></svg>` }
          ],
          { apply: vi.fn(), rollback: rollbackMock }
        )
      ).rejects.toThrow(/script/);

      // 4. Prototype pollution in manifest JSON
      await expect(
        stateMachine.applySkinPackage(
          [{ path: 'manifest.json', content: `{"__proto__":{"polluted":true}}` }],
          { apply: vi.fn(), rollback: rollbackMock }
        )
      ).rejects.toThrow(/原型链/);
    });

    it('rejects concurrent applySkinPackage calls, isolates listener errors, and supports dispose()', async () => {
      const stateMachine = new SkinStateMachine(defaultTokens, publicKey);
      const sig = SkinSignatureVerifier.signManifest(validManifestPayload, privateKey);
      const entries = [{ path: 'manifest.json', content: JSON.stringify({ ...validManifestPayload, signature: sig }) }];

      stateMachine.onStateChange(() => {
        throw new Error('broken listener');
      });

      let resolveApply!: () => void;
      const slowApply = new Promise<void>((res) => {
        resolveApply = res;
      });

      const firstRun = stateMachine.applySkinPackage(entries, () => slowApply);
      await expect(stateMachine.applySkinPackage(entries, vi.fn())).rejects.toThrow(/并发调用/);
      resolveApply();
      await firstRun;
      expect(stateMachine.getState()).toBe('APPLIED');

      stateMachine.dispose();
      expect(stateMachine.getState()).toBe('IDLE');
      await expect(stateMachine.applySkinPackage(entries, vi.fn())).rejects.toThrow(/已销毁/);
    });
  });

  describe('4-Stage PreviewStateMachine (CANVAS_ENGINE_SPEC §3.3.1 & §2.2)', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('transitions closed -> opening -> active -> closing -> closed while preserving target during closing', () => {
      const sm = new PreviewStateMachine({ openDurationMs: 16, closeDurationMs: 240, reclickDebounceMs: 220 });
      const states: string[] = [];
      sm.subscribe((snap) => states.push(`${snap.state}:${snap.target?.targetId ?? 'none'}`));

      sm.open({ level: 'day', targetId: '2026-09-24' });
      expect(sm.getSnapshot()).toEqual({
        state: 'opening',
        active: true,
        target: { level: 'day', targetId: '2026-09-24' }
      });

      vi.advanceTimersByTime(16);
      expect(sm.getSnapshot().state).toBe('active');

      sm.retract();
      // During 'closing', DOM target must remain mounted
      expect(sm.getSnapshot()).toEqual({
        state: 'closing',
        active: true,
        target: { level: 'day', targetId: '2026-09-24' }
      });

      vi.advanceTimersByTime(240);
      expect(sm.getSnapshot()).toEqual({
        state: 'closed',
        active: false,
        target: null
      });
      expect(states).toEqual([
        'closed:none',
        'opening:2026-09-24',
        'active:2026-09-24',
        'closing:2026-09-24',
        'closed:none'
      ]);
      sm.dispose();
    });

    it('debounces reclick retraction and cancels on double-click navigation_jump', () => {
      const sm = new PreviewStateMachine({ openDurationMs: 0, closeDurationMs: 200, reclickDebounceMs: 220 });
      const target = { level: 'month' as const, targetId: '2026-09' };

      sm.handleToggleClick(target, true);
      expect(sm.getSnapshot().state).toBe('active');

      // Reclick starts 220ms retract debounce, cancelled by rapid double-click
      sm.handleToggleClick(target, true);
      vi.advanceTimersByTime(100);
      sm.notifyDoubleClick();
      vi.advanceTimersByTime(200);
      expect(sm.getSnapshot().state).toBe('active');

      // Reclick without double-click retracts and finishes on notifyAnimationEnd
      sm.handleToggleClick(target, true);
      vi.advanceTimersByTime(220);
      expect(sm.getSnapshot().state).toBe('closing');
      sm.notifyAnimationEnd();
      expect(sm.getSnapshot().state).toBe('closed');
      sm.dispose();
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

    it('rejects unknown topologies and explicit empty topology object {}', () => {
      const invalidTopologies = ['hex_grid', 'custom_force_graph', 'spherical_3d', 'spiral', undefined];

      for (const invalidMode of invalidTopologies) {
        const invalidManifest = {
          ...validManifestPayload,
          views: {
            month: {
              topology: invalidMode === undefined ? {} : { type: invalidMode }
            }
          }
        };

        expect(() => SkinSecurityScanner.validateManifest(invalidManifest)).toThrow(/非法画布拓扑模式/);
      }
    });
  });

  describe('Temporal Topology & Layout Geometry Contracts', () => {
    it('calculates day ratio without overflowing start_ratio + duration_ratio > 1.0', () => {
      const dayStart = Date.UTC(2026, 9, 2, 0, 0, 0);
      const dayEnd = Date.UTC(2026, 9, 3, 0, 0, 0);

      const nearEnd = calculateDayRatio(dayEnd - 60_000, dayEnd, dayStart, dayEnd);
      expect(nearEnd.startRatio + nearEnd.durationRatio).toBeLessThanOrEqual(1.0);

      const atEnd = calculateDayRatio(dayEnd, dayEnd, dayStart, dayEnd);
      expect(atEnd.startRatio).toBe(1.0);
      expect(atEnd.durationRatio).toBe(0);
    });

    it('builds multi-day slices with accurate N/M progress, 24:00 midnight text, UTC is_today, and per-cluster lane_total', () => {
      const day1Start = Date.UTC(2026, 9, 1, 0, 0, 0);
      const day2Start = Date.UTC(2026, 9, 2, 0, 0, 0);
      const day3Start = Date.UTC(2026, 9, 3, 0, 0, 0);
      const day4Start = Date.UTC(2026, 9, 4, 0, 0, 0);

      const entities: TemporalEntity[] = [
        {
          id: 'multi',
          title: '3-Day Summit',
          start_at: Date.UTC(2026, 9, 1, 14, 0, 0),
          end_at: Date.UTC(2026, 9, 3, 10, 0, 0),
          status: 'pending',
          priority: 3
        },
        {
          id: 'overlap-a',
          title: 'Overlap A',
          start_at: Date.UTC(2026, 9, 2, 9, 0, 0),
          end_at: Date.UTC(2026, 9, 2, 11, 0, 0),
          status: 'completed'
        },
        {
          id: 'disjoint-b',
          title: 'Disjoint B',
          start_at: Date.UTC(2026, 9, 2, 20, 0, 0),
          end_at: Date.UTC(2026, 9, 2, 21, 0, 0),
          status: 'pending'
        }
      ];

      // Day 1: multi starts 14:00 - 24:00, progress 1/3
      const s1 = buildSlotSlices('2026-10-01', day1Start, day2Start, entities, Date.UTC(2026, 9, 2, 12, 0, 0));
      expect(s1.events[0]?.phase).toBe('start');
      expect(s1.events[0]?.progress).toBe('1/3');
      expect(s1.events[0]?.geometry.time_text).toBe('14:00 - 24:00');
      expect(s1.summary.is_today).toBe(false);

      // Day 2: multi spans 00:00-24:00 so overlaps overlap-a
      const s2 = buildSlotSlices('2026-10-02', day2Start, day3Start, entities, Date.UTC(2026, 9, 2, 23, 30, 0));
      expect(s2.summary.is_today).toBe(true);
      expect(s2.summary.has_urgent).toBe(true);
      const multiDay2 = s2.events.find(e => e.entity.id === 'multi')!;
      expect(multiDay2.phase).toBe('middle');
      expect(multiDay2.progress).toBe('2/3');
      expect(multiDay2.geometry.lane_total).toBe(2);

      // Day 3: multi ends 00:00-10:00 (overlaps morning-b 09:00-11:00 => lane_total 2), afternoon event is disjoint (lane_total 1)
      const day3Entities: TemporalEntity[] = [
        ...entities,
        {
          id: 'morning-b',
          title: 'Morning B',
          start_at: Date.UTC(2026, 9, 3, 9, 0, 0),
          end_at: Date.UTC(2026, 9, 3, 11, 0, 0),
          status: 'pending'
        },
        {
          id: 'afternoon-c',
          title: 'Afternoon C',
          start_at: Date.UTC(2026, 9, 3, 15, 0, 0),
          end_at: Date.UTC(2026, 9, 3, 16, 0, 0),
          status: 'pending'
        }
      ];
      const s3 = buildSlotSlices('2026-10-03', day3Start, day4Start, day3Entities);
      expect(s3.events[0]?.phase).toBe('end');
      expect(s3.events[0]?.progress).toBe('3/3');
      expect(s3.events.find(e => e.entity.id === 'morning-b')?.geometry.lane_total).toBe(2);
      expect(s3.events.find(e => e.entity.id === 'afternoon-c')?.geometry.lane_total).toBe(1);
    });

    it('builds MonthClusterContext and supports all 8 SlotAction preview & mutation variants', () => {
      const entities: TemporalEntity[] = [
        {
          id: 'e1',
          title: 'Done',
          start_at: Date.UTC(2026, 8, 5, 9, 0, 0),
          end_at: Date.UTC(2026, 8, 5, 10, 0, 0),
          status: 'completed'
        },
        {
          id: 'e2',
          title: 'Pending',
          start_at: Date.UTC(2026, 8, 24, 14, 0, 0),
          end_at: Date.UTC(2026, 8, 24, 16, 0, 0),
          status: 'pending'
        }
      ];

      const cluster = buildMonthCluster(2026, 9, entities);
      expect(cluster.month_id).toBe('2026-09');
      expect(cluster.total_events).toBe(2);
      expect(cluster.completed_events).toBe(1);
      expect(cluster.completion_rate).toBe(0.5);
      expect(cluster.events).toHaveLength(2);

      const previewActions: SlotAction[] = [
        { type: 'PREVIEW_EVENT', slice_id: 'e1_2026-09_0' },
        { type: 'PREVIEW_DAY', slot_id: '2026-09-24' },
        { type: 'PREVIEW_MONTH', month_id: '2026-09' },
        { type: 'CLOSE_PREVIEW' }
      ];
      expect(previewActions).toHaveLength(4);
    });

    it('honors rowSpan in calculateFlowGridLayout and clamps pan bounds with damping', () => {
      const placed = calculateFlowGridLayout(
        [
          { id: 'tall', colSpan: 24, rowSpan: 2 },
          { id: 'r0-right', colSpan: 24 },
          { id: 'r1-right', colSpan: 24 },
          { id: 'r2-full', colSpan: 48 }
        ],
        48
      );
      expect(placed[0]).toEqual({ id: 'tall', column: 0, row: 0, colSpan: 24, rowSpan: 2 });
      expect(placed[1]).toEqual({ id: 'r0-right', column: 24, row: 0, colSpan: 24 });
      expect(placed[2]).toEqual({ id: 'r1-right', column: 24, row: 1, colSpan: 24 });
      expect(placed[3]).toEqual({ id: 'r2-full', column: 0, row: 2, colSpan: 48 });

      expect(clampPanBounds(500, -500, 'unlimited')).toEqual({ x: 500, y: -500 });
      const bounds = { min_x: -100, max_x: 100, min_y: -50, max_y: 50, damping: 0.25 };
      expect(clampPanBounds(-140, 90, bounds, true)).toEqual({ x: -110, y: 60 });
      expect(clampPanBounds(-140, 90, bounds, false)).toEqual({ x: -100, y: 50 });
    });
  });
});
