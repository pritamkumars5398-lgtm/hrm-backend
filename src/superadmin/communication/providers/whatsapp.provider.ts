import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface SendWhatsAppOptions {
  to: string; // E.164 phone number
  templateName: string;
  language?: string;
  variables?: string[];
  body?: string; // Fallback plain text message
}

export interface SendWhatsAppResult {
  success: boolean;
  messageId?: string;
  provider: 'cloud_api' | 'twilio' | 'mock';
  rawResponse?: any;
  error?: string;
  isMock?: boolean;
}

@Injectable()
export class PlatformWhatsAppProvider {
  private readonly logger = new Logger(PlatformWhatsAppProvider.name);

  constructor(private readonly config: ConfigService) {}

  async sendWhatsAppTemplate(
    opts: SendWhatsAppOptions,
  ): Promise<SendWhatsAppResult> {
    const configuredProvider = (
      this.config.get<string>('WHATSAPP_PROVIDER') || 'mock'
    ).toLowerCase();

    // 1. WhatsApp Business Cloud API (Meta Graph API)
    if (configuredProvider === 'cloud_api') {
      const token = this.config.get<string>('WHATSAPP_API_TOKEN');
      const phoneId = this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID');

      if (token && phoneId) {
        try {
          // Meta expects digits only for recipient (no leading '+')
          const recipientDigits = opts.to.replace(/\+/g, '').trim();

          const components: any[] = [];
          if (opts.variables && opts.variables.length > 0) {
            components.push({
              type: 'body',
              parameters: opts.variables.map((val) => ({
                type: 'text',
                text: String(val),
              })),
            });
          }

          const payload = {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: recipientDigits,
            type: 'template',
            template: {
              name: opts.templateName,
              language: {
                code: opts.language || 'en',
              },
              components,
            },
          };

          const res = await fetch(
            `https://graph.facebook.com/v19.0/${phoneId}/messages`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(payload),
            },
          );

          const data = await res.json();
          if (!res.ok) {
            return {
              success: false,
              provider: 'cloud_api',
              error:
                data.error?.message || `WhatsApp Cloud API error ${res.status}`,
              rawResponse: data,
            };
          }

          const messageId = data.messages?.[0]?.id || `wamid_${Date.now()}`;
          return {
            success: true,
            provider: 'cloud_api',
            messageId,
            rawResponse: data,
          };
        } catch (err: any) {
          return {
            success: false,
            provider: 'cloud_api',
            error: err.message,
          };
        }
      }
    }

    // 2. Twilio WhatsApp Adapter
    if (configuredProvider === 'twilio') {
      const sid = this.config.get<string>('TWILIO_ACCOUNT_SID');
      const authToken = this.config.get<string>('TWILIO_AUTH_TOKEN');
      const twilioFrom =
        this.config.get<string>('TWILIO_WHATSAPP_FROM') ||
        'whatsapp:+14155238886';

      if (sid && authToken) {
        try {
          const authHeader = `Basic ${Buffer.from(`${sid}:${authToken}`).toString('base64')}`;
          const formattedTo = opts.to.startsWith('whatsapp:')
            ? opts.to
            : `whatsapp:${opts.to}`;

          const messageBody =
            opts.body ||
            `[${opts.templateName}] ${opts.variables?.join(' | ') || ''}`;

          const formBody = new URLSearchParams();
          formBody.append('From', twilioFrom);
          formBody.append('To', formattedTo);
          formBody.append('Body', messageBody);

          const res = await fetch(
            `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
            {
              method: 'POST',
              headers: {
                Authorization: authHeader,
                'Content-Type': 'application/x-www-form-urlencoded',
              },
              body: formBody.toString(),
            },
          );

          const data = await res.json();
          if (!res.ok) {
            return {
              success: false,
              provider: 'twilio',
              error: data.message || `Twilio error ${res.status}`,
              rawResponse: data,
            };
          }

          return {
            success: true,
            provider: 'twilio',
            messageId: data.sid,
            rawResponse: data,
          };
        } catch (err: any) {
          return {
            success: false,
            provider: 'twilio',
            error: err.message,
          };
        }
      }
    }

    // 3. Default Mock Mode
    const mockId = `mock_wa_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    this.logger.log(
      `[MOCK WHATSAPP DISPATCH] [${mockId}] To: ${opts.to} | Template: ${opts.templateName} (${opts.language || 'en'}) | Vars: [${opts.variables?.join(', ') || ''}]`,
    );

    return {
      success: true,
      provider: 'mock',
      messageId: mockId,
      isMock: true,
      rawResponse: {
        note: 'Mock WhatsApp message logged to console — configure WHATSAPP_API_TOKEN or TWILIO_* for live sending.',
        to: opts.to,
        template: opts.templateName,
        variables: opts.variables,
        timestamp: new Date().toISOString(),
      },
    };
  }
}
