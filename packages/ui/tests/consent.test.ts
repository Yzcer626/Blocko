import { describe, it, expect } from 'vitest';
import { ConsentManager } from '../src/index';

describe('CP 8.1.1 User Agreement & Privacy Policy Consent Gate', () => {
  it('requires consent on initial launch and accepts consent', () => {
    const memoryStore: Record<string, string> = {};
    const mockStorage = {
      getItem: (k: string) => memoryStore[k] || null,
      setItem: (k: string, v: string) => {
        memoryStore[k] = v;
      }
    };

    const consent = new ConsentManager('1.0.0', mockStorage);
    expect(consent.isConsentRequired()).toBe(true);

    consent.agree();
    expect(consent.isConsentRequired()).toBe(false);
    expect(consent.getState().hasAgreed).toBe(true);
    expect(consent.getState().policyVersion).toBe('1.0.0');
    expect(typeof consent.getState().agreedTimestamp).toBe('number');
  });

  it('re-triggers consent requirement when policy version bumps', () => {
    const memoryStore: Record<string, string> = {};
    const mockStorage = {
      getItem: (k: string) => memoryStore[k] || null,
      setItem: (k: string, v: string) => {
        memoryStore[k] = v;
      }
    };

    const consentV1 = new ConsentManager('1.0.0', mockStorage);
    consentV1.agree();
    expect(consentV1.isConsentRequired()).toBe(false);

    // App updates to version 2.0.0
    const consentV2 = new ConsentManager('2.0.0', mockStorage);
    expect(consentV2.isConsentRequired()).toBe(true);
  });

  it('rejects malformed stored JSON and handles QuotaExceededError safely', () => {
    const mockStorage = {
      getItem: () => JSON.stringify({ hasAgreed: 'yes', policyVersion: 123 }),
      setItem: () => {
        throw new Error('QuotaExceededError');
      }
    };

    const consent = new ConsentManager('1.0.0', mockStorage);
    expect(consent.isConsentRequired()).toBe(true);
    expect(() => consent.agree()).not.toThrow();
    expect(consent.isConsentRequired()).toBe(false);
  });
});
