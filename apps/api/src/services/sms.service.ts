import { envConfig } from '../config/env';

export interface SmsSendResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

export interface ISmsProvider {
  sendOtp(mobile: string, otp: string): Promise<SmsSendResult>;
}

export class MockSmsProvider implements ISmsProvider {
  async sendOtp(mobile: string, otp: string): Promise<SmsSendResult> {
    if (envConfig.nodeEnv !== 'production') {
      console.log(`[Mock SMS Provider] OTP for ${mobile} is: ${otp}`);
    }
    return { success: true, messageId: `mock-${Date.now()}` };
  }
}

export class Fast2SmsProvider implements ISmsProvider {
  private apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async sendOtp(mobile: string, otp: string): Promise<SmsSendResult> {
    // Strips +91 for Fast2SMS Indian recipient parameter
    const phone = mobile.replace('+91', '');
    try {
      const response = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: this.apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          variables_values: otp,
          route: 'otp',
          numbers: phone,
        }),
      });
      const data: any = await response.json();
      if (data.return) {
        return { success: true, messageId: data.request_id };
      }
      return { success: false, error: 'Provider rejected dispatch' };
    } catch {
      return { success: false, error: 'SMS gateway network error' };
    }
  }
}

export function getSmsProvider(): ISmsProvider {
  if (envConfig.smsProvider === 'fast2sms' && envConfig.smsApiKey) {
    return new Fast2SmsProvider(envConfig.smsApiKey);
  }
  return new MockSmsProvider();
}
