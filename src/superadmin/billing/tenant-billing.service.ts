import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { DEFAULT_PLANS } from '../constants/plans.constant';
import { InvoicePdfService } from '../invoices/services/invoice-pdf.service';
import { SequenceService } from '../services/sequence.service';
import { PlatformAuditService } from '../services/platform-audit.service';
import { RequestUpgradeDto, RequestRenewalDto } from './dto/tenant-billing.dto';

@Injectable()
export class TenantBillingService {
  private readonly logger = new Logger(TenantBillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly invoicePdfService: InvoicePdfService,
    private readonly sequenceService: SequenceService,
    private readonly auditService: PlatformAuditService,
  ) {}

  async getBillingSummary(organizationId: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        id: true,
        name: true,
        plan: true,
        status: true,
        adminEmail: true,
        adminName: true,
        createdAt: true,
      },
    });

    if (!org) {
      throw new NotFoundException('Company not found.');
    }

    const planKey = (org.plan || 'silver').toLowerCase();
    const planDef =
      DEFAULT_PLANS.find((p) => p.key === planKey) || DEFAULT_PLANS[0];

    // Fetch primary active/expiring subscription
    const sub = await this.prisma.subscription.findFirst({
      where: { companyId: organizationId },
      orderBy: { createdAt: 'desc' },
    });

    const now = new Date();
    let daysLeft = 14;
    let graceDays = 7;
    let isExpiring = false;
    let isGrace = false;
    let isExpired = org.status === 'expired';

    if (sub) {
      graceDays = sub.graceDays ?? 7;
      const endMs = new Date(sub.endDate).getTime();
      daysLeft = Math.ceil((endMs - now.getTime()) / (1000 * 60 * 60 * 24));

      if (daysLeft > 0 && daysLeft <= 15) {
        isExpiring = true;
      } else if (daysLeft <= 0 && daysLeft >= -graceDays) {
        isGrace = true;
      } else if (daysLeft < -graceDays || org.status === 'expired') {
        isExpired = true;
      }
    }

    // Counts for meters
    const [employeeCount, memberships, invoices] = await Promise.all([
      this.prisma.employee.count({
        where: { organizationId, deletedAt: null },
      }),
      this.prisma.membership.findMany({
        where: { organizationId },
        select: { permissions: true },
      }),
      this.prisma.platformInvoice.findMany({
        where: { companyId: organizationId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const adminCount =
      memberships.filter((m) =>
        m.permissions.some(
          (p) => p === '*' || p.includes('.manage') || p.includes('settings.'),
        ),
      ).length || 1;

    const storageEstimateGb = 1.2;

    return {
      company: {
        id: org.id,
        name: org.name,
        plan: planKey,
        status: org.status,
      },
      subscription: sub
        ? {
            id: sub.id,
            planKey: sub.planKey,
            billingCycle: sub.billingCycle,
            amount: sub.amount,
            startDate: sub.startDate,
            endDate: sub.endDate,
            daysLeft,
            graceDays,
            isExpiring,
            isGrace,
            isExpired,
            autoRenew: sub.autoRenew,
            status: sub.status,
          }
        : {
            id: 'trial_default',
            planKey,
            billingCycle: 'monthly',
            amount: planDef.monthlyPrice,
            startDate: org.createdAt,
            endDate: new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000),
            daysLeft: 14,
            graceDays: 7,
            isExpiring: false,
            isGrace: false,
            isExpired: false,
            autoRenew: true,
            status: 'trialing',
          },
      plan: {
        key: planKey,
        name: planDef.name,
        priceMonthly: planDef.monthlyPrice,
        priceYearly: planDef.yearlyPrice,
        employeeLimit: planDef.employeeLimit,
        adminLimit: planDef.adminSeatLimit,
        storageGb: planDef.storageGB,
        features: planDef.features,
      },
      usage: {
        employees: {
          current: employeeCount,
          limit: planDef.employeeLimit,
          percent: Math.min(
            100,
            Math.round((employeeCount / planDef.employeeLimit) * 100),
          ),
        },
        adminSeats: {
          current: adminCount,
          limit: planDef.adminSeatLimit,
          percent: Math.min(
            100,
            Math.round((adminCount / planDef.adminSeatLimit) * 100),
          ),
        },
        storage: {
          currentGb: storageEstimateGb,
          limitGb: planDef.storageGB,
          percent: Math.min(
            100,
            Math.round((storageEstimateGb / planDef.storageGB) * 100),
          ),
        },
      },
      invoices: invoices.map((inv) => ({
        id: inv.id,
        invoiceNo: inv.invoiceNo,
        amount: inv.amount,
        subtotal: inv.subtotal,
        tax: inv.tax,
        status: inv.status,
        method: inv.method,
        createdAt: inv.createdAt,
        dueDate: inv.dueDate,
        paidAt: inv.paidAt,
      })),
    };
  }

  async getInvoicePdf(
    organizationId: string,
    invoiceId: string,
  ): Promise<Buffer> {
    const invoice = await this.prisma.platformInvoice.findFirst({
      where: { id: invoiceId, companyId: organizationId },
    });

    if (!invoice) {
      throw new NotFoundException(
        `Invoice ${invoiceId} not found for this organization.`,
      );
    }

    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });

    const items =
      Array.isArray(invoice.itemsJson) &&
      (invoice.itemsJson as any[]).length > 0
        ? (invoice.itemsJson as any[])
        : [
            {
              description: 'Keystone HRM Subscription',
              quantity: 1,
              unitPrice: invoice.subtotal,
              amount: invoice.subtotal,
            },
          ];

    return this.invoicePdfService.generateInvoicePdf({
      invoiceNo: invoice.invoiceNo,
      createdAt: invoice.createdAt,
      dueDate: invoice.dueDate,
      status: invoice.status,
      method: invoice.method,
      reference: invoice.reference,
      paidAt: invoice.paidAt,
      subtotal: invoice.subtotal,
      tax: invoice.tax,
      cgst: invoice.cgst,
      sgst: invoice.sgst,
      igst: invoice.igst,
      amount: invoice.amount,
      items,
      company: {
        name: org?.name || 'Customer Organization',
        adminName: org?.adminName,
        adminEmail: org?.adminEmail,
        adminPhone: org?.adminPhone,
      },
    });
  }

  async requestUpgrade(
    organizationId: string,
    user: any,
    dto: RequestUpgradeDto,
    ip?: string,
  ) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { name: true, plan: true },
    });

    const targetPlanName = dto.targetPlan.toUpperCase();
    const description = `Company "${org?.name || organizationId}" (current plan: ${
      org?.plan || 'silver'
    }) requested an upgrade to ${targetPlanName}.\n\nAdditional Notes: ${
      dto.notes || 'None'
    }\nRequested by: ${user.name || user.email || 'Workspace Owner'}`;

    const ticketNo = await this.sequenceService.nextTicketNumber();
    const initialMessage = {
      id: randomUUID(),
      senderId: user.id || user.sub,
      senderName: user.name || user.email || 'Workspace Owner',
      isStaff: false,
      isInternalNote: false,
      text: description,
      attachments: [],
      createdAt: new Date().toISOString(),
    };

    const ticket = await this.prisma.platformSupportTicket.create({
      data: {
        id: randomUUID(),
        ticketNo,
        companyId: organizationId,
        raisedById: user.id || user.sub,
        raisedByName: user.name || user.email || 'Workspace Owner',
        raisedByEmail: user.email,
        subject: `Plan Upgrade Request: ${targetPlanName}`,
        description,
        category: 'Billing',
        priority: 'high',
        status: 'open',
        messages: [initialMessage],
      },
    });

    await this.auditService.logAudit({
      actor: {
        id: user.id || user.sub,
        name: user.name || user.email || 'Customer Admin',
        email: user.email || 'tenant@keystonehrm.com',
        role: 'customer_admin',
      },
      action: 'billing.request_upgrade',
      companyId: organizationId,
      ip,
      after: { targetPlan: dto.targetPlan, ticketId: ticket.id },
    });

    return {
      success: true,
      message: `Your request to upgrade to ${targetPlanName} has been submitted to the platform team. Ticket #${ticket.ticketNo} created.`,
      ticket,
    };
  }

  async requestRenewal(
    organizationId: string,
    user: any,
    dto: RequestRenewalDto,
    ip?: string,
  ) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { name: true, plan: true },
    });

    const description = `Company "${org?.name || organizationId}" requested subscription renewal.\n\nAdditional Notes: ${
      dto.notes || 'None'
    }\nRequested by: ${user.name || user.email || 'Workspace Owner'}`;

    const ticketNo = await this.sequenceService.nextTicketNumber();
    const initialMessage = {
      id: randomUUID(),
      senderId: user.id || user.sub,
      senderName: user.name || user.email || 'Workspace Owner',
      isStaff: false,
      isInternalNote: false,
      text: description,
      attachments: [],
      createdAt: new Date().toISOString(),
    };

    const ticket = await this.prisma.platformSupportTicket.create({
      data: {
        id: randomUUID(),
        ticketNo,
        companyId: organizationId,
        raisedById: user.id || user.sub,
        raisedByName: user.name || user.email || 'Workspace Owner',
        raisedByEmail: user.email,
        subject: 'Subscription Renewal Request',
        description,
        category: 'Billing',
        priority: 'high',
        status: 'open',
        messages: [initialMessage],
      },
    });

    await this.auditService.logAudit({
      actor: {
        id: user.id || user.sub,
        name: user.name || user.email || 'Customer Admin',
        email: user.email || 'tenant@keystonehrm.com',
        role: 'customer_admin',
      },
      action: 'billing.request_renewal',
      companyId: organizationId,
      ip,
      after: { ticketId: ticket.id },
    });

    return {
      success: true,
      message: `Your renewal request has been submitted to the Keystone platform team. Ticket #${ticket.ticketNo} created.`,
      ticket,
    };
  }
}
