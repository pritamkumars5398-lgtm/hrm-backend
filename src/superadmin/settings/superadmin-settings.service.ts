import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { PlatformAuditService } from '../services/platform-audit.service';
import { PlatformEmailProvider } from '../communication/providers/email.provider';
import { PlatformWhatsAppProvider } from '../communication/providers/whatsapp.provider';
import {
  SendTestEmailDto,
  SendTestWhatsAppDto,
  UpdateSettingsDto,
} from './dto/superadmin-settings.dto';

const SETTINGS_RECORD_ID = 'platform_settings';

function maskSecret(val?: string | null): string | null {
  if (!val) return null;
  if (val.length <= 4) return '••••';
  const last4 = val.slice(-4);
  return `••••••••••••${last4}`;
}

@Injectable()
export class SuperAdminSettingsService {
  private readonly logger = new Logger(SuperAdminSettingsService.name);
  private cachedSettings: any = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: PlatformAuditService,
    private readonly emailService: PlatformEmailProvider,
    private readonly whatsAppService: PlatformWhatsAppProvider,
  ) {}

  /**
   * Retrieves raw settings from database (internal use by other services).
   */
  async getRawSettings() {
    let settings = await this.prisma.platformSetting.findUnique({
      where: { id: SETTINGS_RECORD_ID },
    });

    if (!settings) {
      settings = await this.prisma.platformSetting.create({
        data: {
          id: SETTINGS_RECORD_ID,
          platformName: 'Keystone HRM',
          supportEmail: 'support@keystonehrm.com',
          websiteUrl: 'https://hrm-smoky.vercel.app',
          defaultTrialDays: 14,
          graceDays: 7,
          gstRate: 18.0,
          invoicePrefix: 'INV',
          emailProvider: 'smtp',
          whatsAppProvider: 'meta',
          require2FAForAllStaff: false,
          sessionTimeoutMinutes: 120,
          allowedLoginAttempts: 5,
          restoreWindowDays: 30,
        },
      });
    }

    this.cachedSettings = settings;
    return settings;
  }

  /**
   * Returns settings with secrets securely masked for browser response.
   */
  async getMaskedSettings() {
    const raw = await this.getRawSettings();

    return {
      ...raw,
      emailApiKey: maskSecret(raw.emailApiKey),
      smtpPass: maskSecret(raw.smtpPass),
      whatsAppApiKey: maskSecret(raw.whatsAppApiKey),
    };
  }

  async updateSettings(dto: UpdateSettingsDto, actor: any, ip?: string) {
    const existing = await this.getRawSettings();

    // Preserve secrets if client passed masked string or empty string
    const resolveSecret = (incoming?: string, current?: string | null) => {
      if (!incoming || incoming.trim() === '') return current;
      if (incoming.startsWith('•••') || incoming.includes('••••'))
        return current;
      return incoming.trim();
    };

    const emailApiKey = resolveSecret(dto.emailApiKey, existing.emailApiKey);
    const smtpPass = resolveSecret(dto.smtpPass, existing.smtpPass);
    const whatsAppApiKey = resolveSecret(
      dto.whatsAppApiKey,
      existing.whatsAppApiKey,
    );

    const updated = await this.prisma.platformSetting.update({
      where: { id: SETTINGS_RECORD_ID },
      data: {
        platformName: dto.platformName
          ? dto.platformName.trim()
          : existing.platformName,
        logoUrl: dto.logoUrl !== undefined ? dto.logoUrl : existing.logoUrl,
        supportEmail: dto.supportEmail
          ? dto.supportEmail.trim()
          : existing.supportEmail,
        supportPhone:
          dto.supportPhone !== undefined
            ? dto.supportPhone
            : existing.supportPhone,
        websiteUrl: dto.websiteUrl
          ? dto.websiteUrl.trim()
          : existing.websiteUrl,
        defaultTrialDays:
          dto.defaultTrialDays !== undefined
            ? dto.defaultTrialDays
            : existing.defaultTrialDays,
        graceDays:
          dto.graceDays !== undefined ? dto.graceDays : existing.graceDays,
        gstRate: dto.gstRate !== undefined ? dto.gstRate : existing.gstRate,
        invoicePrefix: dto.invoicePrefix
          ? dto.invoicePrefix.trim()
          : existing.invoicePrefix,
        companyGst:
          dto.companyGst !== undefined ? dto.companyGst : existing.companyGst,
        companyAddress:
          dto.companyAddress !== undefined
            ? dto.companyAddress
            : existing.companyAddress,
        emailProvider: dto.emailProvider || existing.emailProvider,
        emailApiKey,
        smtpHost: dto.smtpHost !== undefined ? dto.smtpHost : existing.smtpHost,
        smtpPort: dto.smtpPort !== undefined ? dto.smtpPort : existing.smtpPort,
        smtpUser: dto.smtpUser !== undefined ? dto.smtpUser : existing.smtpUser,
        smtpPass,
        emailFrom:
          dto.emailFrom !== undefined ? dto.emailFrom : existing.emailFrom,
        whatsAppProvider: dto.whatsAppProvider || existing.whatsAppProvider,
        whatsAppApiKey,
        whatsAppPhoneId:
          dto.whatsAppPhoneId !== undefined
            ? dto.whatsAppPhoneId
            : existing.whatsAppPhoneId,
        whatsAppAccountSid:
          dto.whatsAppAccountSid !== undefined
            ? dto.whatsAppAccountSid
            : existing.whatsAppAccountSid,
        require2FAForAllStaff:
          dto.require2FAForAllStaff !== undefined
            ? dto.require2FAForAllStaff
            : existing.require2FAForAllStaff,
        sessionTimeoutMinutes:
          dto.sessionTimeoutMinutes !== undefined
            ? dto.sessionTimeoutMinutes
            : existing.sessionTimeoutMinutes,
        allowedLoginAttempts:
          dto.allowedLoginAttempts !== undefined
            ? dto.allowedLoginAttempts
            : existing.allowedLoginAttempts,
        restoreWindowDays:
          dto.restoreWindowDays !== undefined
            ? dto.restoreWindowDays
            : existing.restoreWindowDays,
      },
    });

    this.cachedSettings = updated;

    // Record audit log with masked fields so secrets never appear in logs
    await this.auditService.logAudit({
      actor: {
        id: actor?.id || actor?.sub || 'system',
        name: actor?.name || 'Platform Owner',
        email: actor?.email || 'owner@keystonehrm.com',
        role: actor?.role || 'platform_owner',
      },
      action: 'settings.update',
      ip,
      before: {
        ...existing,
        emailApiKey: maskSecret(existing.emailApiKey),
        smtpPass: maskSecret(existing.smtpPass),
        whatsAppApiKey: maskSecret(existing.whatsAppApiKey),
      },
      after: {
        ...updated,
        emailApiKey: maskSecret(updated.emailApiKey),
        smtpPass: maskSecret(updated.smtpPass),
        whatsAppApiKey: maskSecret(updated.whatsAppApiKey),
      },
    });

    return this.getMaskedSettings();
  }

  async sendTestEmail(dto: SendTestEmailDto, actor: any, ip?: string) {
    const res = await this.emailService.sendEmail({
      to: dto.to,
      subject: 'Keystone HRM — Test Email Verification',
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 24px;">
          <h2 style="color: #16403A;">Keystone HRM Email System Active</h2>
          <p>This is a test email dispatched from your Keystone HRM Super Admin Console.</p>
          <p style="color: #52B183; font-weight: bold;">Provider configuration is operating normally.</p>
          <p style="font-size: 12px; color: #6B7770;">Triggered by ${actor?.email || 'Platform Owner'} at ${new Date().toISOString()}</p>
        </div>
      `,
    });

    await this.auditService.logAudit({
      actor: {
        id: actor?.id || actor?.sub || 'system',
        name: actor?.name || 'Platform Owner',
        email: actor?.email || 'owner@keystonehrm.com',
        role: actor?.role || 'platform_owner',
      },
      action: 'settings.test_email',
      ip,
      after: { to: dto.to, success: res.success },
    });

    return {
      success: true,
      message: `Test email sent to ${dto.to} (isMock: ${res.isMock})`,
      isMock: res.isMock,
    };
  }

  async sendTestWhatsApp(dto: SendTestWhatsAppDto, actor: any, ip?: string) {
    const res = await this.whatsAppService.sendWhatsAppTemplate({
      to: dto.phone,
      templateName: 'keystone_test_ping',
      variables: [actor?.name || 'Platform Owner'],
    });

    await this.auditService.logAudit({
      actor: {
        id: actor?.id || actor?.sub || 'system',
        name: actor?.name || 'Platform Owner',
        email: actor?.email || 'owner@keystonehrm.com',
        role: actor?.role || 'platform_owner',
      },
      action: 'settings.test_whatsapp',
      ip,
      after: { phone: dto.phone, success: res.success },
    });

    return {
      success: true,
      message: `Test WhatsApp message sent to ${dto.phone} (isMock: ${res.isMock})`,
      isMock: res.isMock,
    };
  }

  async exportAllCompaniesCsv(): Promise<string> {
    const [companies, employees] = await Promise.all([
      this.prisma.organization.findMany({
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.employee.findMany({
        select: { organizationId: true },
      }),
    ]);

    const employeeCountMap = new Map<string, number>();
    for (const emp of employees) {
      employeeCountMap.set(
        emp.organizationId,
        (employeeCountMap.get(emp.organizationId) || 0) + 1,
      );
    }

    const header = [
      'Company ID',
      'Name',
      'Slug',
      'Industry',
      'Status',
      'Plan',
      'Admin Name',
      'Admin Email',
      'Admin Phone',
      'Workforce Count',
      'Created Date',
    ].join(',');

    const rows = companies.map((c) =>
      [
        `"${c.id}"`,
        `"${c.name}"`,
        `"${c.slug}"`,
        `"${c.industry || 'Technology'}"`,
        `"${c.status}"`,
        `"${c.plan || 'silver'}"`,
        `"${c.adminName || ''}"`,
        `"${c.adminEmail || ''}"`,
        `"${c.adminPhone || ''}"`,
        employeeCountMap.get(c.id) || 0,
        `"${new Date(c.createdAt).toISOString()}"`,
      ].join(','),
    );

    return [header, ...rows].join('\n');
  }

  // Live getter helpers used by other services
  async getGstRate(): Promise<number> {
    const s = await this.getRawSettings();
    return s.gstRate ?? 18.0;
  }

  async getGraceDays(): Promise<number> {
    const s = await this.getRawSettings();
    return s.graceDays ?? 7;
  }

  async getDefaultTrialDays(): Promise<number> {
    const s = await this.getRawSettings();
    return s.defaultTrialDays ?? 14;
  }

  async getInvoicePrefix(): Promise<string> {
    const s = await this.getRawSettings();
    return s.invoicePrefix || 'INV';
  }
}
