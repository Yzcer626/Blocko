import { describe, it, expect, vi } from 'vitest';
import {
  AliyunDypnsSmsService,
  MockSmsService,
  getSmsService,
  setSmsService
} from '../src/services/sms.service';
import { app } from '../src/index';

describe('SMS Service & Aliyun Number Auth Suite', () => {
  it('instantiates MockSmsService and returns success', async () => {
    const mock = new MockSmsService();
    const res = await mock.sendVerificationCode('13800138000', '123456');
    expect(res.success).toBe(true);
    expect(res.bizId).toBeDefined();
  });

  it('instantiates AliyunDypnsSmsService with provided parameters', () => {
    const aliyun = new AliyunDypnsSmsService({
      accessKeyId: 'test-key-id-placeholder',
      accessKeySecret: 'test-key-secret-placeholder',
      signName: '恒创联众',
      templateCode: '100001'
    });
    expect(aliyun).toBeInstanceOf(AliyunDypnsSmsService);
  });

  it('getSmsService defaults to Mock in test environment', () => {
    const service = getSmsService();
    expect(service).toBeInstanceOf(MockSmsService);
  });

  it('handles simulated SMS dispatch failure gracefully', async () => {
    // Inject a failing mock
    setSmsService({
      sendVerificationCode: async () => ({
        success: false,
        message: '触发运营商限流'
      })
    });

    const res = await app.request('/api/auth/send-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '13899990000' })
    });

    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toBe('触发运营商限流');

    // Reset back
    setSmsService(null);
  });
});
