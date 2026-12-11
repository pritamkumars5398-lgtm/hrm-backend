import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { PlatformAuditService } from '../services/platform-audit.service';
import { SuperAdminSubscriptionsService } from '../subscriptions/superadmin-subscriptions.service';
import { PlatformEmailProvider } from './providers/email.provider';
import { PlatformWhatsAppProvider } from './providers/whatsapp.provider';
import { formatToE164, isValidEmail } from './utils/phone-utils';
import { maskRecipient } from './utils/masking-utils';
import {
  getSampleVariables,
  interpolateTemplate,
} from './utils/template-interpolator';
import {
  DEFAULT_MESSAGE_TEMPLATES,
  DEFAULT_REMINDER_RULES,
} from '../constants/default-communication';
import {
  BulkSendReminderDto,
  MessageLogsQueryDto,
  SendManualReminderDto,
  SendTestMessageDto,
  UpdateReminderRuleDto,
  UpdateTemplateDto,
} from './dto/superadmin-communication.dto';
import type { SuperAdminJwtPayload } from '../auth/superadmin-jwt.payload';

function getDaysUntilDateIST(targetDate: Date): number {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const todayStr = formatter.format(new Date());
  const targetStr = formatter.format(targetDate);
  const todayMs = new Date(todayStr).getTime();
  const targetMs = new Date(targetStr).getTime();
  return Math.round((targetMs - todayMs) / (1000 * 60 * 60 * 24));
}

function formatDateIST(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

@Injectable()
export class SuperAdminCommunicationService implements OnModuleInit {
  private readonly logger = new Logger(SuperAdminCommunicationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: PlatformAuditService,
    private readonly subscriptionsService: SuperAdminSubscriptionsService,
    private readonly emailProvider: PlatformEmailProvider,
    private readonly whatsappProvider: PlatformWhatsAppProvider,
  ) {}

  async onModuleInit() {
    if (process.env.VERCEL) return;
    await this.ensureDefaults();
  }

  /**
   * Initializes default rules and templates in the database if they do not exist.
   */
  async ensureDefaults() {
    try {
      // 1. Ensure Reminder Rules
      const existingRulesCount = await this.prisma.reminderRule.count();
      if (existingRulesCount === 0) {
        this.logger.log('Seeding default subscription reminder rules...');
        for (const def of DEFAULT_REMINDER_RULES) {
          await this.prisma.reminderRule.create({
            data: {
              id: `rule_${randomUUID().slice(0, 12)}`,
              name: def.name,
              channel: 'both',
              channels: def.channels,
              daysBefore: def.daysBefore,
              templateId: def.event,
              isActive: def.isActive,
            },
          });
        }
      }

      // 2. Ensure Message Templates
      const existingTemplatesCount = await this.prisma.messageTemplate.count();
      if (existingTemplatesCount === 0) {
        this.logger.log('Seeding default message templates...');
        for (const def of DEFAULT_MESSAGE_TEMPLATES) {
          await this.prisma.messageTemplate.create({
            data: {
              id: `tpl_${def.name}_${def.channel}`,
              name: def.name,
              channel: def.channel,
              subject: def.subject || null,
              body: def.body,
              variables: def.variables,
              whatsappTemplateName: def.whatsappTemplateName || null,
              language: def.language || 'en',
              variableMapping: (def.variableMapping as any) || null,
              approvalStatus: def.approvalStatus || 'APPROVED',
            },
          });
        }
      }
    } catch (err: any) {
      this.logger.warn(
        `Failed to seed default communication data: ${err.message}`,
      );
    }
  }

  // ─── REMINDER RULES ────────────────────────────────────────────────────────

  async getReminderRules() {
    const rules = await this.prisma.reminderRule.findMany({
      orderBy: { daysBefore: 'desc' },
    });
    return rules;
  }

  async updateReminderRule(
    id: string,
    dto: UpdateReminderRuleDto,
    actor?: SuperAdminJwtPayload,
    ip?: string,
  ) {
    const existing = await this.prisma.reminderRule.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException(`Reminder rule ${id} not found`);
    }

    const updated = await this.prisma.reminderRule.update({
      where: { id },
      data: {
        isActive: dto.isActive !== undefined ? dto.isActive : existing.isActive,
        daysBefore:
          dto.daysBefore !== undefined ? dto.daysBefore : existing.daysBefore,
        channels: dto.channels !== undefined ? dto.channels : existing.channels,
        templateId:
          dto.templateId !== undefined ? dto.templateId : existing.templateId,
      },
    });

    if (actor) {
      await this.auditService.logAudit({
        actor: {
          id: actor.sub,
          name: actor.name,
          email: actor.email,
          role: actor.role,
        },
        action: 'UPDATE_REMINDER_RULE',
        ip: ip || null,
        before: existing,
        after: updated,
      });
    }

    return updated;
  }

  // ─── MESSAGE TEMPLATES ─────────────────────────────────────────────────────

  async getTemplates() {
    const templates = await this.prisma.messageTemplate.findMany({
      orderBy: [{ name: 'asc' }, { channel: 'asc' }],
    });
    return templates;
  }

  async getTemplate(name: string, channel: 'email' | 'whatsapp') {
    const tpl = await this.prisma.messageTemplate.findFirst({
      where: { name, channel },
    });
    if (!tpl) {
      throw new NotFoundException(
        `Template '${name}' for channel '${channel}' not found`,
      );
    }
    return tpl;
  }

  async updateTemplate(
    id: string,
    dto: UpdateTemplateDto,
    actor?: SuperAdminJwtPayload,
    ip?: string,
  ) {
    const existing = await this.prisma.messageTemplate.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException(`Template ${id} not found`);
    }

    const updated = await this.prisma.messageTemplate.update({
      where: { id },
      data: {
        subject: dto.subject !== undefined ? dto.subject : existing.subject,
        body: dto.body !== undefined ? dto.body : existing.body,
        whatsappTemplateName:
          dto.whatsappTemplateName !== undefined
            ? dto.whatsappTemplateName
            : existing.whatsappTemplateName,
        language: dto.language !== undefined ? dto.language : existing.language,
        variableMapping:
          dto.variableMapping !== undefined
            ? (dto.variableMapping as any)
            : (existing.variableMapping as any),
        approvalStatus:
          dto.approvalStatus !== undefined
            ? dto.approvalStatus
            : existing.approvalStatus,
      },
    });

    if (actor) {
      await this.auditService.logAudit({
        actor: {
          id: actor.sub,
          name: actor.name,
          email: actor.email,
          role: actor.role,
        },
        action: 'UPDATE_MESSAGE_TEMPLATE',
        ip: ip || null,
        before: existing,
        after: updated,
      });
    }

    return updated;
  }

  // ─── TEST SENDING ──────────────────────────────────────────────────────────

  async sendTestMessage(
    dto: SendTestMessageDto,
    actor: SuperAdminJwtPayload,
    ip?: string,
  ) {
    const tpl = await this.prisma.messageTemplate.findFirst({
      where: { name: dto.templateName, channel: dto.channel },
    });
    if (!tpl) {
      throw new NotFoundException(
        `Template '${dto.templateName}' for channel '${dto.channel}' not found`,
      );
    }

    const sampleVars = getSampleVariables(dto.customVariables);
    const renderedSubject = tpl.subject
      ? interpolateTemplate(tpl.subject, sampleVars)
      : undefined;
    const renderedBody = interpolateTemplate(tpl.body, sampleVars);

    let result: any;
    if (dto.channel === 'email') {
      if (!isValidEmail(dto.to)) {
        throw new BadRequestException(`Invalid email address: ${dto.to}`);
      }
      result = await this.emailProvider.sendEmail({
        to: dto.to.trim(),
        subject: renderedSubject || 'Test Notification - Keystone HRM',
        html: renderedBody,
        text: renderedBody.replace(/<[^>]+>/g, ''),
      });
    } else {
      const phoneValidation = formatToE164(dto.to);
      if (!phoneValidation.valid) {
        throw new BadRequestException(
          `Invalid recipient phone number: ${phoneValidation.reason}`,
        );
      }

      // Map variables according to template variableMapping or default order
      const varOrder =
        (tpl.variableMapping as string[]) ||
        tpl.variables ||
        Object.keys(sampleVars);
      const mappedVars = varOrder.map((key) => sampleVars[key] || '');

      result = await this.whatsappProvider.sendWhatsAppTemplate({
        to: phoneValidation.formatted,
        templateName: tpl.whatsappTemplateName || tpl.name,
        language: tpl.language || 'en',
        variables: mappedVars,
        body: renderedBody,
      });
    }

    await this.auditService.logAudit({
      actor: {
        id: actor.sub,
        name: actor.name,
        email: actor.email,
        role: actor.role,
      },
      action: 'SEND_TEST_MESSAGE',
      ip: ip || null,
      after: {
        channel: dto.channel,
        templateName: dto.templateName,
        recipient: maskRecipient(dto.to, dto.channel),
        result,
      },
    });

    return {
      success: result.success,
      channel: dto.channel,
      recipient: dto.to,
      renderedSubject,
      renderedBody,
      providerResult: result,
    };
  }

  // ─── MANUAL REMINDER SENDING ───────────────────────────────────────────────

  async sendManualReminder(
    dto: SendManualReminderDto,
    actor: SuperAdminJwtPayload,
    ip?: string,
  ) {
    const company = await this.prisma.organization.findUnique({
      where: { id: dto.companyId },
    });
    if (!company) {
      throw new NotFoundException(`Company ${dto.companyId} not found`);
    }

    const subscription = await this.prisma.subscription.findFirst({
      where: { companyId: company.id },
      orderBy: { createdAt: 'desc' },
    });

    const channelsToSend: Array<'email' | 'whatsapp'> = [];
    if (dto.channel === 'both') {
      channelsToSend.push('email', 'whatsapp');
    } else {
      channelsToSend.push(dto.channel);
    }

    const results: any[] = [];
    const expiryDateFormatted = subscription
      ? formatDateIST(subscription.endDate)
      : 'N/A';
    const daysLeft = subscription
      ? getDaysUntilDateIST(subscription.endDate)
      : 0;

    const baseVars = {
      company_name: company.name,
      admin_name: company.adminName || 'Admin',
      plan: company.plan ? company.plan.toUpperCase() : 'SILVER',
      expiry_date: expiryDateFormatted,
      days_left: String(daysLeft),
      renew_link: 'https://hrm-smoky.vercel.app/billing',
      amount:
        company.plan === 'platinum'
          ? '₹89,990'
          : company.plan === 'gold'
            ? '₹34,990'
            : '₹14,990',
    };

    for (const channel of channelsToSend) {
      // Check opt-out
      if (channel === 'email' && company.optOutEmail) {
        results.push({
          channel: 'email',
          status: 'skipped',
          reason: 'Company opted out of email notifications',
        });
        continue;
      }
      if (channel === 'whatsapp' && company.optOutWhatsApp) {
        results.push({
          channel: 'whatsapp',
          status: 'skipped',
          reason: 'Company opted out of WhatsApp notifications',
        });
        continue;
      }

      const tpl = await this.prisma.messageTemplate.findFirst({
        where: { name: dto.templateName, channel },
      });
      if (!tpl) {
        results.push({
          channel,
          status: 'failed',
          reason: `Template '${dto.templateName}' for '${channel}' not found`,
        });
        continue;
      }

      const renderedSubject = tpl.subject
        ? interpolateTemplate(tpl.subject, baseVars)
        : undefined;
      const renderedBody = interpolateTemplate(tpl.body, baseVars);

      const uniqueKey = `manual_${company.id}_${dto.templateName}_${channel}_${Date.now()}`;
      let recipient = '';
      let sendRes: any = null;
      let errorMsg: string | null = null;

      if (channel === 'email') {
        recipient = company.adminEmail || '';
        if (!isValidEmail(recipient)) {
          errorMsg = 'No valid admin email configured for company';
          await this.createMessageLog({
            companyId: company.id,
            channel: 'email',
            template: dto.templateName,
            recipient: recipient || 'empty',
            status: 'failed',
            error: errorMsg,
            uniqueKey,
          });
          results.push({ channel, status: 'failed', reason: errorMsg });
          continue;
        }

        sendRes = await this.emailProvider.sendEmail({
          to: recipient,
          subject: renderedSubject || 'Subscription Notice - Keystone HRM',
          html: renderedBody,
          text: renderedBody.replace(/<[^>]+>/g, ''),
        });
      } else {
        recipient = company.adminPhone || '';
        const phoneCheck = formatToE164(recipient);
        if (!phoneCheck.valid) {
          errorMsg = `Invalid admin phone number: ${phoneCheck.reason}`;
          await this.createMessageLog({
            companyId: company.id,
            channel: 'whatsapp',
            template: dto.templateName,
            recipient: recipient || 'empty',
            status: 'failed',
            error: errorMsg,
            uniqueKey,
          });
          results.push({ channel, status: 'failed', reason: errorMsg });
          continue;
        }

        recipient = phoneCheck.formatted;
        const varOrder =
          (tpl.variableMapping as string[]) ||
          tpl.variables ||
          Object.keys(baseVars);
        const mappedVars = varOrder.map((key) => (baseVars as any)[key] || '');

        sendRes = await this.whatsappProvider.sendWhatsAppTemplate({
          to: recipient,
          templateName: tpl.whatsappTemplateName || tpl.name,
          language: tpl.language || 'en',
          variables: mappedVars,
          body: renderedBody,
        });
      }

      const status = sendRes.success ? 'sent' : 'failed';
      await this.createMessageLog({
        companyId: company.id,
        channel,
        template: dto.templateName,
        recipient,
        status,
        providerResponse: sendRes,
        error: sendRes.error || null,
        uniqueKey,
        metadata: {
          manual: true,
          sentBy: actor.email,
          reason: dto.reason || 'Manual reminder dispatch',
        },
      });

      results.push({
        channel,
        status,
        recipient: maskRecipient(recipient, channel),
        providerResponse: sendRes,
        error: sendRes.error,
      });
    }

    await this.auditService.logAudit({
      actor: {
        id: actor.sub,
        name: actor.name,
        email: actor.email,
        role: actor.role,
      },
      action: 'SEND_MANUAL_REMINDER',
      companyId: company.id,
      ip: ip || null,
      after: {
        templateName: dto.templateName,
        channel: dto.channel,
        reason: dto.reason,
        results,
      },
    });

    return {
      companyId: company.id,
      companyName: company.name,
      results,
    };
  }

  async bulkSendReminders(
    dto: BulkSendReminderDto,
    actor: SuperAdminJwtPayload,
    ip?: string,
  ) {
    const summary = {
      total: dto.companyIds.length,
      sent: 0,
      skipped: 0,
      failed: 0,
      details: [] as any[],
    };

    for (const companyId of dto.companyIds) {
      try {
        const res = await this.sendManualReminder(
          {
            companyId,
            channel: dto.channel,
            templateName: dto.templateName,
            reason: dto.reason || 'Bulk reminder dispatch',
          },
          actor,
          ip,
        );

        let companySent = false;
        let companyFailed = false;

        for (const r of res.results) {
          if (r.status === 'sent') companySent = true;
          if (r.status === 'failed') companyFailed = true;
        }

        if (companySent) summary.sent += 1;
        else if (companyFailed) summary.failed += 1;
        else summary.skipped += 1;

        summary.details.push(res);
      } catch (err: any) {
        summary.failed += 1;
        summary.details.push({
          companyId,
          error: err.message,
        });
      }
    }

    await this.auditService.logAudit({
      actor: {
        id: actor.sub,
        name: actor.name,
        email: actor.email,
        role: actor.role,
      },
      action: 'BULK_SEND_REMINDERS',
      ip: ip || null,
      after: {
        templateName: dto.templateName,
        channel: dto.channel,
        count: dto.companyIds.length,
        summary,
      },
    });

    return summary;
  }

  // ─── EVENT HOOKS ───────────────────────────────────────────────────────────

  async sendEventMessage(
    event:
      | 'renewal_success'
      | 'payment_failed'
      | 'welcome'
      | 'plan_changed'
      | 'account_suspended',
    companyId: string,
    extraVars?: Record<string, any>,
  ) {
    try {
      const company = await this.prisma.organization.findUnique({
        where: { id: companyId },
      });
      if (!company) return;

      const sub = await this.prisma.subscription.findFirst({
        where: { companyId },
        orderBy: { createdAt: 'desc' },
      });

      const expiryDateFormatted = sub ? formatDateIST(sub.endDate) : 'N/A';
      const daysLeft = sub ? getDaysUntilDateIST(sub.endDate) : 0;

      const vars = {
        company_name: company.name,
        admin_name: company.adminName || 'Admin',
        plan: company.plan ? company.plan.toUpperCase() : 'SILVER',
        expiry_date: expiryDateFormatted,
        days_left: String(daysLeft),
        renew_link: 'https://hrm-smoky.vercel.app/billing',
        amount: extraVars?.amount || '₹34,990',
        ...extraVars,
      };

      for (const channel of ['email', 'whatsapp'] as const) {
        if (channel === 'email' && company.optOutEmail) continue;
        if (channel === 'whatsapp' && company.optOutWhatsApp) continue;

        const tpl = await this.prisma.messageTemplate.findFirst({
          where: { name: event, channel },
        });
        if (!tpl) continue;

        const renderedSubject = tpl.subject
          ? interpolateTemplate(tpl.subject, vars)
          : undefined;
        const renderedBody = interpolateTemplate(tpl.body, vars);
        const uniqueKey = `event_${company.id}_${event}_${channel}_${Date.now()}`;

        if (channel === 'email' && isValidEmail(company.adminEmail)) {
          const res = await this.emailProvider.sendEmail({
            to: company.adminEmail!,
            subject: renderedSubject || `Notification - ${company.name}`,
            html: renderedBody,
            text: renderedBody.replace(/<[^>]+>/g, ''),
          });
          await this.createMessageLog({
            companyId: company.id,
            channel: 'email',
            template: event,
            recipient: company.adminEmail!,
            status: res.success ? 'sent' : 'failed',
            providerResponse: res,
            error: res.error || null,
            uniqueKey,
            metadata: { event, automated: true },
          });
        } else if (channel === 'whatsapp' && company.adminPhone) {
          const phoneCheck = formatToE164(company.adminPhone);
          if (phoneCheck.valid) {
            const varOrder =
              (tpl.variableMapping as string[]) ||
              tpl.variables ||
              Object.keys(vars);
            const mappedVars = varOrder.map((key) => (vars as any)[key] || '');

            const res = await this.whatsappProvider.sendWhatsAppTemplate({
              to: phoneCheck.formatted,
              templateName: tpl.whatsappTemplateName || tpl.name,
              language: tpl.language || 'en',
              variables: mappedVars,
              body: renderedBody,
            });
            await this.createMessageLog({
              companyId: company.id,
              channel: 'whatsapp',
              template: event,
              recipient: phoneCheck.formatted,
              status: res.success ? 'sent' : 'failed',
              providerResponse: res,
              error: res.error || null,
              uniqueKey,
              metadata: { event, automated: true },
            });
          }
        }
      }
    } catch (err: any) {
      this.logger.warn(
        `Failed to dispatch event message '${event}' for ${companyId}: ${err.message}`,
      );
    }
  }

  // ─── DAILY CRON JOB ────────────────────────────────────────────────────────

  async runDailyRemindersCron() {
    this.logger.log('Starting daily subscription reminders cron execution...');

    // 1. Refresh subscription statuses across fleet (IST boundaries)
    const statusRefresh =
      await this.subscriptionsService.refreshSubscriptionStatuses();
    this.logger.log(
      `Status refresh complete: ${JSON.stringify(statusRefresh)}`,
    );

    // 2. Fetch enabled reminder rules
    const rules = await this.prisma.reminderRule.findMany({
      where: { isActive: true },
      orderBy: { daysBefore: 'desc' },
    });

    if (rules.length === 0) {
      return {
        processedSubscriptions: 0,
        messagesCreated: 0,
        duplicatesPrevented: 0,
        errors: 0,
        rulesActive: 0,
      };
    }

    // 3. Fetch all active, trialing, grace, expiring, expired subscriptions with organization
    const subscriptions = await this.prisma.subscription.findMany({
      where: {
        status: { in: ['active', 'trialing', 'grace', 'expired', 'expiring'] },
      },
    });

    let messagesCreated = 0;
    let duplicatesPrevented = 0;
    let errorsCount = 0;
    const details: any[] = [];

    for (const sub of subscriptions) {
      try {
        const company = await this.prisma.organization.findUnique({
          where: { id: sub.companyId },
        });
        if (!company || company.status === 'deleted') continue;

        const daysLeft = getDaysUntilDateIST(sub.endDate);
        const matchingRules = rules.filter((r) => r.daysBefore === daysLeft);

        if (matchingRules.length === 0) continue;

        const expiryDateFormatted = formatDateIST(sub.endDate);
        const targetDateKey = sub.endDate.toISOString().slice(0, 10);

        const vars = {
          company_name: company.name,
          admin_name: company.adminName || 'Admin',
          plan: company.plan ? company.plan.toUpperCase() : 'SILVER',
          expiry_date: expiryDateFormatted,
          days_left: String(daysLeft),
          renew_link: 'https://hrm-smoky.vercel.app/billing',
          amount:
            company.plan === 'platinum'
              ? '₹89,990'
              : company.plan === 'gold'
                ? '₹34,990'
                : '₹14,990',
        };

        for (const rule of matchingRules) {
          const channelsToSend =
            rule.channels && rule.channels.length > 0
              ? rule.channels
              : rule.channel === 'both'
                ? ['email', 'whatsapp']
                : [rule.channel];

          for (const channel of channelsToSend) {
            // Idempotency: companyId + ruleId + endDate + channel
            const uniqueKey = `cron_${company.id}_${rule.id}_${targetDateKey}_${channel}`;

            const existingLog = await this.prisma.messageLog.findUnique({
              where: { uniqueKey },
            });
            if (existingLog) {
              duplicatesPrevented += 1;
              continue;
            }

            // Check Opt-outs
            if (channel === 'email' && company.optOutEmail) {
              await this.createMessageLog({
                companyId: company.id,
                channel: 'email',
                template: rule.templateId || 'expiring_soon',
                recipient: company.adminEmail || 'opted_out',
                status: 'skipped',
                error: 'Company opted out of email',
                uniqueKey,
              });
              continue;
            }
            if (channel === 'whatsapp' && company.optOutWhatsApp) {
              await this.createMessageLog({
                companyId: company.id,
                channel: 'whatsapp',
                template: rule.templateId || 'expiring_soon',
                recipient: company.adminPhone || 'opted_out',
                status: 'skipped',
                error: 'Company opted out of WhatsApp',
                uniqueKey,
              });
              continue;
            }

            const templateName =
              rule.templateId ||
              (daysLeft > 0
                ? 'expiring_soon'
                : daysLeft === 0
                  ? 'expiry_day'
                  : 'expired');
            const tpl = await this.prisma.messageTemplate.findFirst({
              where: { name: templateName, channel },
            });
            if (!tpl) {
              errorsCount += 1;
              continue;
            }

            const renderedSubject = tpl.subject
              ? interpolateTemplate(tpl.subject, vars)
              : undefined;
            const renderedBody = interpolateTemplate(tpl.body, vars);

            let recipient = '';
            let sendRes: any = null;

            if (channel === 'email') {
              recipient = company.adminEmail || '';
              if (!isValidEmail(recipient)) {
                await this.createMessageLog({
                  companyId: company.id,
                  channel: 'email',
                  template: templateName,
                  recipient: recipient || 'missing',
                  status: 'failed',
                  error: 'No valid admin email configured',
                  uniqueKey,
                });
                errorsCount += 1;
                continue;
              }

              sendRes = await this.sendWithRetry(async () =>
                this.emailProvider.sendEmail({
                  to: recipient,
                  subject: renderedSubject || 'Subscription Reminder',
                  html: renderedBody,
                  text: renderedBody.replace(/<[^>]+>/g, ''),
                }),
              );
            } else {
              recipient = company.adminPhone || '';
              const phoneCheck = formatToE164(recipient);
              if (!phoneCheck.valid) {
                await this.createMessageLog({
                  companyId: company.id,
                  channel: 'whatsapp',
                  template: templateName,
                  recipient: recipient || 'missing',
                  status: 'failed',
                  error: `Invalid admin phone number: ${phoneCheck.reason}`,
                  uniqueKey,
                });
                errorsCount += 1;
                continue;
              }

              recipient = phoneCheck.formatted;
              const varOrder =
                (tpl.variableMapping as string[]) ||
                tpl.variables ||
                Object.keys(vars);
              const mappedVars = varOrder.map(
                (key) => (vars as any)[key] || '',
              );

              sendRes = await this.sendWithRetry(async () =>
                this.whatsappProvider.sendWhatsAppTemplate({
                  to: recipient,
                  templateName: tpl.whatsappTemplateName || tpl.name,
                  language: tpl.language || 'en',
                  variables: mappedVars,
                  body: renderedBody,
                }),
              );
            }

            const status = sendRes.success ? 'sent' : 'failed';
            await this.createMessageLog({
              companyId: company.id,
              channel,
              template: templateName,
              recipient,
              status,
              providerResponse: sendRes,
              error: sendRes.error || null,
              uniqueKey,
              metadata: { ruleId: rule.id, daysLeft, automated: true },
            });

            messagesCreated += 1;
            details.push({
              companyId: company.id,
              channel,
              status,
              daysLeft,
            });
          }
        }
      } catch (err: any) {
        errorsCount += 1;
        this.logger.error(
          `Error processing reminder for subscription ${sub.id}: ${err.message}`,
        );
      }
    }

    return {
      processedSubscriptions: subscriptions.length,
      messagesCreated,
      duplicatesPrevented,
      errors: errorsCount,
      rulesActive: rules.length,
      details,
    };
  }

  // ─── RETRY HELPER ──────────────────────────────────────────────────────────

  private async sendWithRetry<T extends { success: boolean; error?: string }>(
    fn: () => Promise<T>,
    maxRetries = 3,
  ): Promise<T> {
    let lastResult: any = null;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        lastResult = await fn();
        if (lastResult.success) return lastResult;
      } catch (err: any) {
        lastResult = { success: false, error: err.message };
      }
      if (attempt < maxRetries) {
        await new Promise((resolve) =>
          setTimeout(resolve, 300 * Math.pow(2, attempt)),
        );
      }
    }
    return lastResult;
  }

  // ─── MESSAGE LOGS ──────────────────────────────────────────────────────────

  private async createMessageLog(params: {
    companyId: string;
    channel: string;
    template: string;
    recipient: string;
    status: string;
    providerResponse?: any;
    error?: string | null;
    uniqueKey: string;
    metadata?: any;
  }) {
    return this.prisma.messageLog.create({
      data: {
        id: `msg_${randomUUID().slice(0, 16)}`,
        companyId: params.companyId,
        channel: params.channel,
        template: params.template,
        recipient: params.recipient,
        status: params.status,
        providerResponse: params.providerResponse || null,
        error: params.error || null,
        uniqueKey: params.uniqueKey,
        metadata: params.metadata || null,
        retryCount: 0,
      },
    });
  }

  async getMessageLogs(query: MessageLogsQueryDto) {
    const page = Math.max(1, parseInt(String(query.page || '1'), 10));
    const limit = Math.min(
      100,
      Math.max(1, parseInt(String(query.limit || '20'), 10)),
    );
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.channel) where.channel = query.channel;
    if (query.status) where.status = query.status;
    if (query.companyId) where.companyId = query.companyId;

    if (query.search) {
      where.OR = [
        { recipient: { contains: query.search, mode: 'insensitive' } },
        { template: { contains: query.search, mode: 'insensitive' } },
        { uniqueKey: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) where.createdAt.gte = new Date(query.startDate);
      if (query.endDate) where.createdAt.lte = new Date(query.endDate);
    }

    const [total, rawItems] = await Promise.all([
      this.prisma.messageLog.count({ where }),
      this.prisma.messageLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    // Populate company name and mask recipient
    const companyIds = Array.from(new Set(rawItems.map((i) => i.companyId)));
    const companies = await this.prisma.organization.findMany({
      where: { id: { in: companyIds } },
      select: { id: true, name: true, slug: true },
    });
    const companyMap = new Map(companies.map((c) => [c.id, c]));

    const items = rawItems.map((item) => {
      const company = companyMap.get(item.companyId);
      return {
        ...item,
        companyName: company?.name || 'Unknown Company',
        companySlug: company?.slug || null,
        maskedRecipient: maskRecipient(
          item.recipient,
          item.channel as 'email' | 'whatsapp',
        ),
      };
    });

    // Compute Stat Cards
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [sentToday, delivered, failed, pending] = await Promise.all([
      this.prisma.messageLog.count({
        where: {
          createdAt: { gte: startOfToday },
          status: { in: ['sent', 'delivered'] },
        },
      }),
      this.prisma.messageLog.count({ where: { status: 'delivered' } }),
      this.prisma.messageLog.count({ where: { status: 'failed' } }),
      this.prisma.messageLog.count({
        where: { status: { in: ['queued', 'pending'] } },
      }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      stats: {
        sentToday,
        delivered,
        failed,
        pending,
      },
    };
  }

  async retryMessage(id: string, actor: SuperAdminJwtPayload, ip?: string) {
    const msg = await this.prisma.messageLog.findUnique({ where: { id } });
    if (!msg) {
      throw new NotFoundException(`Message log ${id} not found`);
    }

    if (msg.status === 'sent' || msg.status === 'delivered') {
      throw new BadRequestException(
        'Message has already been delivered successfully',
      );
    }

    const company = await this.prisma.organization.findUnique({
      where: { id: msg.companyId },
    });
    if (!company) {
      throw new NotFoundException(`Company ${msg.companyId} not found`);
    }

    const sub = await this.prisma.subscription.findFirst({
      where: { companyId: company.id },
      orderBy: { createdAt: 'desc' },
    });

    const vars = {
      company_name: company.name,
      admin_name: company.adminName || 'Admin',
      plan: company.plan ? company.plan.toUpperCase() : 'SILVER',
      expiry_date: sub ? formatDateIST(sub.endDate) : 'N/A',
      days_left: sub ? String(getDaysUntilDateIST(sub.endDate)) : '0',
      renew_link: 'https://hrm-smoky.vercel.app/billing',
      amount: '₹34,990',
    };

    const tpl = await this.prisma.messageTemplate.findFirst({
      where: { name: msg.template, channel: msg.channel },
    });
    if (!tpl) {
      throw new NotFoundException(`Template '${msg.template}' not found`);
    }

    const renderedSubject = tpl.subject
      ? interpolateTemplate(tpl.subject, vars)
      : undefined;
    const renderedBody = interpolateTemplate(tpl.body, vars);

    let sendRes: any = null;
    if (msg.channel === 'email') {
      sendRes = await this.emailProvider.sendEmail({
        to: msg.recipient,
        subject: renderedSubject || 'Notification',
        html: renderedBody,
        text: renderedBody.replace(/<[^>]+>/g, ''),
      });
    } else {
      const varOrder =
        (tpl.variableMapping as string[]) || tpl.variables || Object.keys(vars);
      const mappedVars = varOrder.map((key) => (vars as any)[key] || '');

      sendRes = await this.whatsappProvider.sendWhatsAppTemplate({
        to: msg.recipient,
        templateName: tpl.whatsappTemplateName || tpl.name,
        language: tpl.language || 'en',
        variables: mappedVars,
        body: renderedBody,
      });
    }

    const newStatus = sendRes.success ? 'sent' : 'failed';
    const updated = await this.prisma.messageLog.update({
      where: { id },
      data: {
        status: newStatus,
        retryCount: msg.retryCount + 1,
        providerResponse: sendRes,
        error: sendRes.error || null,
      },
    });

    await this.auditService.logAudit({
      actor: {
        id: actor.sub,
        name: actor.name,
        email: actor.email,
        role: actor.role,
      },
      action: 'RETRY_MESSAGE_DISPATCH',
      companyId: company.id,
      ip: ip || null,
      after: {
        messageId: id,
        newStatus,
        retryCount: updated.retryCount,
        result: sendRes,
      },
    });

    return updated;
  }
}
