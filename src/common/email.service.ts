import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private transporter: nodemailer.Transporter | null = null;

  constructor(private readonly configService: ConfigService) {
    this.initializeTransporter();
  }

  private initializeTransporter() {
    const host =
      this.configService.get<string>('SMTP_HOST') || 'smtp.gmail.com';
    const port = parseInt(
      this.configService.get<string>('SMTP_PORT') || '587',
      10,
    );
    const user =
      this.configService.get<string>('SMTP_USER') ||
      this.configService.get<string>('EMAIL_USER');
    const pass =
      this.configService.get<string>('SMTP_PASS') ||
      this.configService.get<string>('EMAIL_PASS');

    if (!user || !pass) {
      this.logger.warn(
        'SMTP_USER/EMAIL_USER or SMTP_PASS/EMAIL_PASS not configured. Outbound emails will be disabled.',
      );
      return;
    }

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
  }

  async sendInvite(
    to: string,
    name: string,
    link: string,
    tempPassword?: string | null,
  ): Promise<boolean> {
    if (!this.transporter) {
      this.logger.warn(`Email not sent to ${to} — SMTP not configured.`);
      return false;
    }

    const displayName = name || to.split('@')[0];
    const fromAddress =
      this.configService.get<string>('SMTP_FROM') ||
      `Keystone HRM <${this.configService.get('SMTP_USER') || this.configService.get('EMAIL_USER')}>`;

    const htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>You're invited to Keystone</title>
</head>
<body style="margin:0;padding:0;background:#f5f4f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 16px;">
    <tr>
      <td align="center">
        <table width="520" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08);">
          <tr>
            <td style="background:#1e3a2f;padding:32px 40px;">
              <p style="margin:0;color:#d4e8d8;font-size:13px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;">Keystone HRM</p>
              <h1 style="margin:8px 0 0;color:#ffffff;font-size:24px;font-weight:600;letter-spacing:-0.01em;">
                You've been invited
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:36px 40px 0;">
              <p style="margin:0 0 16px;font-size:15px;color:#3d3d3d;line-height:1.6;">
                Hi <strong>${displayName}</strong>,
              </p>
              <p style="margin:0 0 24px;font-size:15px;color:#3d3d3d;line-height:1.6;">
                You've been added to a workspace on <strong>Keystone</strong>. Use the temporary credentials below to sign in and set a new password.
              </p>
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f7f2;border:1px solid #c8dece;border-radius:10px;margin-bottom:28px;">
                <tr>
                  <td style="padding:20px 24px;">
                    <p style="margin:0 0 6px;font-size:11px;font-weight:700;color:#5a8a6a;text-transform:uppercase;letter-spacing:0.08em;">Your login email</p>
                    <p style="margin:0 0 16px;font-size:15px;font-weight:600;color:#1e3a2f;">${to}</p>
                    ${
                      tempPassword
                        ? `
                    <p style="margin:0 0 6px;font-size:11px;font-weight:700;color:#5a8a6a;text-transform:uppercase;letter-spacing:0.08em;">Temporary password</p>
                    <p style="margin:0;font-size:22px;font-weight:700;color:#1e3a2f;letter-spacing:0.12em;font-family:monospace;">${tempPassword}</p>
                    `
                        : ''
                    }
                  </td>
                </tr>
              </table>
              <table cellpadding="0" cellspacing="0" style="margin-bottom:28px;">
                <tr>
                  <td style="background:#1e3a2f;border-radius:8px;">
                    <a href="${link}" style="display:inline-block;padding:13px 28px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;letter-spacing:-0.01em;">
                      Sign in to Keystone &rarr;
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 28px;font-size:13px;color:#888;line-height:1.6;">
                You will be prompted to set a new password immediately after signing in. This temporary password expires once it's used.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 40px 32px;border-top:1px solid #efefef;">
              <p style="margin:0;font-size:12px;color:#aaa;line-height:1.7;">
                If you weren't expecting this invite, you can safely ignore this email.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

    try {
      await this.transporter.sendMail({
        from: fromAddress,
        to,
        subject: `You've been invited to Keystone HRM`,
        html: htmlContent,
        text: `Hi ${displayName},\n\nYou've been invited to Keystone HRM.\n\nEmail: ${to}${tempPassword ? `\nTemporary Password: ${tempPassword}` : ''}\n\nSign in here: ${link}`,
      });
      this.logger.log(`Invite email successfully sent to ${to}`);
      return true;
    } catch (error) {
      this.logger.error(
        `Failed to send invite email to ${to}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  }

  /**
   * Sends a welcome email to a newly registered company owner.
   * Safe no-op (logs warning and returns false) when SMTP is not configured.
   */
  async sendWelcomeEmail(
    to: string,
    name: string,
    companyName: string,
    dashboardUrl: string,
  ): Promise<boolean> {
    if (!this.transporter) {
      this.logger.warn(
        `Welcome email not sent to ${to} — SMTP not configured. (TODO: set SMTP_USER/SMTP_PASS)`,
      );
      return false;
    }

    const fromAddress =
      this.configService.get<string>('SMTP_FROM') ||
      `Keystone HRM <${this.configService.get('SMTP_USER') || this.configService.get('EMAIL_USER')}>`;

    try {
      await this.transporter.sendMail({
        from: fromAddress,
        to,
        subject: `Welcome to Keystone HRM — ${companyName} is live`,
        html: `
          <div style="font-family:Inter,Arial,sans-serif;max-width:540px;margin:0 auto;padding:32px 24px;background:#fbfbfa;color:#1c1d1a;">
            <div style="background:#1f4d3f;color:#fff;padding:24px 28px;border-radius:12px 12px 0 0;">
              <p style="margin:0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.85;">Keystone HRM</p>
              <h1 style="margin:8px 0 0;font-size:22px;font-weight:600;">Welcome, ${name}</h1>
            </div>
            <div style="background:#ffffff;padding:28px;border:1px solid #e4e4e1;border-top:none;border-radius:0 0 12px 12px;">
              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">
                Your workspace for <strong>${companyName}</strong> is live on a 14-day free trial.
              </p>
              <p style="margin:0 0 22px;font-size:14px;color:#6b6d66;line-height:1.6;">
                Your leave policy, work week, and payroll defaults have been seeded so you can start inviting your HR team and employees right away.
              </p>
              <a href="${dashboardUrl}" style="display:inline-block;background:#1f4d3f;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600;font-size:14px;">
                Open your dashboard &rarr;
              </a>
            </div>
          </div>
        `,
        text: `Welcome ${name},\n\nYour workspace for ${companyName} is live on Keystone HRM.\nOpen your dashboard: ${dashboardUrl}`,
      });
      return true;
    } catch (error) {
      this.logger.error(
        `Failed to send welcome email to ${to}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  }

  /**
   * Sends a 6-digit email verification OTP during registration.
   */
  async sendOtpEmail(to: string, name: string, otp: string): Promise<boolean> {
    if (!this.transporter) {
      this.logger.warn(
        `OTP email not sent to ${to} — SMTP not configured.`,
      );
      return false;
    }

    const fromAddress =
      this.configService.get<string>('SMTP_FROM') ||
      `Keystone HRM <${this.configService.get('SMTP_USER') || this.configService.get('EMAIL_USER')}>`;

    try {
      await this.transporter.sendMail({
        from: fromAddress,
        to,
        subject: `${otp} is your Keystone verification code`,
        html: `
          <div style="font-family:Inter,Arial,sans-serif;max-width:500px;margin:0 auto;padding:28px 24px;background:#fbfbfa;color:#1c1d1a;">
            <div style="background:#ffffff;padding:28px;border:1px solid #e4e4e1;border-radius:12px;">
              <p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#1f4d3f;text-transform:uppercase;letter-spacing:0.08em;">Keystone Verification</p>
              <h2 style="margin:0 0 12px;font-size:20px;">Verify your work email</h2>
              <p style="margin:0 0 18px;font-size:14px;color:#6b6d66;">Hi ${name || 'there'}, enter this 6-digit code to verify your email address. It expires in 10 minutes.</p>
              <div style="background:#e8efeb;color:#163a2f;padding:16px;border-radius:8px;text-align:center;font-size:28px;font-weight:700;letter-spacing:0.25em;font-family:monospace;">
                ${otp}
              </div>
            </div>
          </div>
        `,
        text: `Your Keystone verification code is ${otp}. It expires in 10 minutes.`,
      });
      return true;
    } catch (error) {
      this.logger.error(
        `Failed to send OTP email to ${to}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  }

  /**
   * Sends a single-use, 30-minute password reset link.
   */
  async sendPasswordResetEmail(
    to: string,
    name: string,
    resetUrl: string,
  ): Promise<boolean> {
    if (!this.transporter) {
      this.logger.warn(
        `Password reset email not sent to ${to} — SMTP not configured.`,
      );
      return false;
    }

    const fromAddress =
      this.configService.get<string>('SMTP_FROM') ||
      `Keystone HRM <${this.configService.get('SMTP_USER') || this.configService.get('EMAIL_USER')}>`;

    try {
      await this.transporter.sendMail({
        from: fromAddress,
        to,
        subject: 'Reset your Keystone HRM password',
        html: `
          <div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:28px 24px;background:#fbfbfa;color:#1c1d1a;">
            <div style="background:#ffffff;padding:28px;border:1px solid #e4e4e1;border-radius:12px;">
              <p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#1f4d3f;text-transform:uppercase;letter-spacing:0.08em;">Keystone Security</p>
              <h2 style="margin:0 0 12px;font-size:20px;">Reset your password</h2>
              <p style="margin:0 0 20px;font-size:14px;color:#6b6d66;line-height:1.6;">
                Hi ${name || 'there'}, click the button below to choose a new password. This link is single-use and expires in 30 minutes.
              </p>
              <a href="${resetUrl}" style="display:inline-block;background:#1f4d3f;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600;font-size:14px;">
                Reset password &rarr;
              </a>
              <p style="margin:20px 0 0;font-size:12px;color:#6b6d66;">
                If you didn't request this, you can safely ignore this email.
              </p>
            </div>
          </div>
        `,
        text: `Hi ${name || 'there'},\n\nReset your Keystone password using this single-use link (expires in 30 minutes):\n${resetUrl}`,
      });
      return true;
    } catch (error) {
      this.logger.error(
        `Failed to send password reset email to ${to}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  }
}
