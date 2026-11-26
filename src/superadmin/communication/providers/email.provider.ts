import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

export interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  from?: string;
}

export interface SendEmailResult {
  success: boolean;
  messageId?: string;
  provider: 'resend' | 'sendgrid' | 'smtp' | 'mock';
  rawResponse?: any;
  error?: string;
  isMock?: boolean;
}

@Injectable()
export class PlatformEmailProvider {
  private readonly logger = new Logger(PlatformEmailProvider.name);
  private smtpTransporter: nodemailer.Transporter | null = null;

  constructor(private readonly config: ConfigService) {
    this.setupSmtp();
  }

  private setupSmtp() {
    const user = this.config.get<string>('SMTP_USER');
    const pass = this.config.get<string>('SMTP_PASS');
    if (user && pass) {
      const host = this.config.get<string>('SMTP_HOST') || 'smtp.gmail.com';
      const port = parseInt(this.config.get<string>('SMTP_PORT') || '587', 10);
      const secure =
        this.config.get<string>('SMTP_SECURE') === 'true' || port === 465;
      this.smtpTransporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
      });
    }
  }

  async sendEmail(opts: SendEmailOptions): Promise<SendEmailResult> {
    const configuredProvider = (
      this.config.get<string>('EMAIL_PROVIDER') || 'mock'
    ).toLowerCase();
    const fromAddress =
      opts.from ||
      this.config.get<string>('EMAIL_FROM') ||
      'Keystone HRM <billing@keystonehrm.com>';

    // 1. Resend Adapter
    if (configuredProvider === 'resend') {
      const apiKey = this.config.get<string>('RESEND_API_KEY');
      if (apiKey) {
        try {
          const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: fromAddress,
              to: [opts.to],
              subject: opts.subject,
              html: opts.html,
              text: opts.text,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            return {
              success: false,
              provider: 'resend',
              error: data.message || `Resend HTTP ${res.status}`,
              rawResponse: data,
            };
          }
          return {
            success: true,
            provider: 'resend',
            messageId: data.id,
            rawResponse: data,
          };
        } catch (err: any) {
          return {
            success: false,
            provider: 'resend',
            error: err.message,
          };
        }
      }
    }

    // 2. SendGrid Adapter
    if (configuredProvider === 'sendgrid') {
      const apiKey = this.config.get<string>('SENDGRID_API_KEY');
      if (apiKey) {
        try {
          const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              personalizations: [{ to: [{ email: opts.to }] }],
              from: { email: fromAddress },
              subject: opts.subject,
              content: [
                { type: 'text/html', value: opts.html },
                ...(opts.text
                  ? [{ type: 'text/plain', value: opts.text }]
                  : []),
              ],
            }),
          });
          if (!res.ok) {
            const errData = await res.text();
            return {
              success: false,
              provider: 'sendgrid',
              error: `SendGrid error: ${errData}`,
            };
          }
          const messageId =
            res.headers.get('x-message-id') || `sg_${Date.now()}`;
          return {
            success: true,
            provider: 'sendgrid',
            messageId,
          };
        } catch (err: any) {
          return {
            success: false,
            provider: 'sendgrid',
            error: err.message,
          };
        }
      }
    }

    // 3. SMTP Adapter
    if (configuredProvider === 'smtp' && this.smtpTransporter) {
      try {
        const info = await this.smtpTransporter.sendMail({
          from: fromAddress,
          to: opts.to,
          subject: opts.subject,
          html: opts.html,
          text: opts.text,
        });
        return {
          success: true,
          provider: 'smtp',
          messageId: info.messageId,
          rawResponse: info,
        };
      } catch (err: any) {
        return {
          success: false,
          provider: 'smtp',
          error: err.message,
        };
      }
    }

    // 4. Default Mock Mode
    const mockId = `mock_mail_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    this.logger.log(
      `[MOCK EMAIL DISPATCH] [${mockId}] To: ${opts.to} | Subject: "${opts.subject}"`,
    );
    return {
      success: true,
      provider: 'mock',
      messageId: mockId,
      isMock: true,
      rawResponse: {
        note: 'Mock email logged to console — configure RESEND_API_KEY, SENDGRID_API_KEY or SMTP_* for live sending.',
        to: opts.to,
        subject: opts.subject,
        timestamp: new Date().toISOString(),
      },
    };
  }
}
