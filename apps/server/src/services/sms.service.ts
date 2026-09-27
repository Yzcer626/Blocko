import OpenApi from '@alicloud/openapi-client';
import Dypnsapi from '@alicloud/dypnsapi20170525';

export interface SendSmsResult {
  success: boolean;
  message?: string;
  bizId?: string;
  requestId?: string;
}

export interface ISmsService {
  sendVerificationCode(phone: string, code: string): Promise<SendSmsResult>;
}

/**
 * 阿里云号码认证（短信认证服务）集成实现
 * API: dypnsapi.aliyuncs.com - SendSmsVerifyCode
 */
export class AliyunDypnsSmsService implements ISmsService {
  private client: any;
  private signName: string;
  private templateCode: string;

  constructor(options?: {
    accessKeyId?: string;
    accessKeySecret?: string;
    signName?: string;
    templateCode?: string;
  }) {
    const accessKeyId =
      options?.accessKeyId ||
      process.env.ALIYUN_ACCESS_KEY_ID ||
      process.env.ALIBABA_CLOUD_ACCESS_KEY_ID ||
      '';
    const accessKeySecret =
      options?.accessKeySecret ||
      process.env.ALIYUN_ACCESS_KEY_SECRET ||
      process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET ||
      '';

    this.signName =
      options?.signName ||
      process.env.ALIYUN_SMS_SIGN_NAME ||
      '恒创联众';

    this.templateCode =
      options?.templateCode ||
      process.env.ALIYUN_SMS_TEMPLATE_CODE ||
      '100001';

    console.log(`[AliyunSMS] Initializing service with SignName: "${this.signName}", TemplateCode: "${this.templateCode}", AK: ${accessKeyId ? accessKeyId.slice(0, 6) + '...' : '(empty)'}`);

    const ConfigConstructor =
      (OpenApi as any).Config ||
      (OpenApi as any).default?.Config ||
      (OpenApi as any).default ||
      (OpenApi as any);

    const config = new ConfigConstructor({
      accessKeyId,
      accessKeySecret,
      endpoint: 'dypnsapi.aliyuncs.com',
    });

    const ClientConstructor =
      (Dypnsapi as any).default ||
      (Dypnsapi as any);
    this.client = new ClientConstructor(config);
  }

  async sendVerificationCode(phone: string, code: string): Promise<SendSmsResult> {
    try {
      const RequestConstructor =
        (Dypnsapi as any).SendSmsVerifyCodeRequest ||
        (Dypnsapi as any).default?.SendSmsVerifyCodeRequest;

      const request = new RequestConstructor({
        phoneNumber: phone,
        signName: this.signName,
        templateCode: this.templateCode,
        templateParam: JSON.stringify({ code, min: '5' }),
      });

      console.log(`[AliyunSMS] Calling SendSmsVerifyCode for phone: ${phone}, code: ${code}...`);
      const response = await this.client.sendSmsVerifyCode(request);
      const body = response?.body;

      if (body?.code === 'OK' || body?.success === true) {
        console.log(`[AliyunSMS] 短信验证码成功下发至手机: ${phone} (BizId: ${body?.model?.bizId || 'N/A'})`);
        return {
          success: true,
          bizId: body?.model?.bizId,
          requestId: body?.requestId,
        };
      }

      // 处理阿里云常见业务错误码
      let friendlyMsg = body?.message || '短信验证码下发失败';
      if (body?.code === 'biz.FREQUENCY' || body?.code === 'isv.BUSINESS_LIMIT_CONTROL') {
        friendlyMsg = '短信发送过于频繁，请稍后再试';
      } else if (body?.code === 'isv.MOBILE_NUMBER_ILLEGAL') {
        friendlyMsg = '手机号码格式不合法';
      } else if (body?.code === 'isv.SMS_TEMPLATE_ILLEGAL') {
        friendlyMsg = '短信模板不存在或审核未通过';
      } else if (body?.code === 'isv.SMS_SIGNATURE_ILLEGAL') {
        friendlyMsg = '短信签名不存在或审核未通过';
      }

      console.warn(`[AliyunSMS] 发送失败 [${body?.code || 'UNKNOWN'}]: ${body?.message || ''}`);
      return {
        success: false,
        message: friendlyMsg,
      };
    } catch (err: any) {
      console.error(`[AliyunSMS] 接口调用异常:`, err.message || err);
      return {
        success: false,
        message: err.message || '短信服务暂时不可用，请稍后重试',
      };
    }
  }
}

/**
 * 单元测试及开发环境备用 Mock 服务
 */
export class MockSmsService implements ISmsService {
  constructor() {
    console.log('[MockSmsService] Initialized (no Aliyun credentials found or in test mode)');
  }
  async sendVerificationCode(phone: string, code: string): Promise<SendSmsResult> {
    console.log(`[Mock SMS Gateway] Phone: ${phone}, Verification Code: ${code}`);
    return {
      success: true,
      bizId: `mock-${Date.now()}`
    };
  }
}

let activeSmsService: ISmsService | null = null;

export function getSmsService(): ISmsService {
  if (activeSmsService) return activeSmsService;

  // 单元测试环境下强制走 Mock，保证测试秒级运行且不消耗短信额度
  if (process.env.NODE_ENV === 'test') {
    activeSmsService = new MockSmsService();
    return activeSmsService;
  }

  const hasCredentials = Boolean(
    (process.env.ALIYUN_ACCESS_KEY_ID || process.env.ALIBABA_CLOUD_ACCESS_KEY_ID) &&
    (process.env.ALIYUN_ACCESS_KEY_SECRET || process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET)
  );

  if (hasCredentials) {
    activeSmsService = new AliyunDypnsSmsService();
  } else {
    activeSmsService = new MockSmsService();
  }

  return activeSmsService;
}

export function setSmsService(service: ISmsService | null): void {
  activeSmsService = service;
}
