import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SequenceService } from '../services/sequence.service';
import { InvoicePdfService } from './services/invoice-pdf.service';
import { PlatformEmailProvider } from '../communication/providers/email.provider';
import { PlatformAuditService } from '../services/platform-audit.service';
import { SuperAdminSubscriptionsService } from '../subscriptions/superadmin-subscriptions.service';
import {
  CreateInvoiceDto,
  MarkInvoicePaidDto,
  QueryInvoicesDto,
  RefundInvoiceDto,
} from './dto/superadmin-invoices.dto';

@Injectable()
export class SuperAdminInvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequenceService: SequenceService,
    private readonly pdfService: InvoicePdfService,
    private readonly emailProvider: PlatformEmailProvider,
    private readonly auditService: PlatformAuditService,
    private readonly subscriptionsService: SuperAdminSubscriptionsService,
  ) {}

  async createInvoice(dto: CreateInvoiceDto, actor: any) {
    const org = await this.prisma.organization.findUnique({
      where: { id: dto.companyId },
    });
    if (!org) {
      throw new NotFoundException(`Company not found with ID ${dto.companyId}`);
    }

    const invoiceNo = await this.sequenceService.nextInvoiceNumber();

    const setting = await this.prisma.platformSetting.findUnique({
      where: { id: 'platform_settings' },
      select: { gstRate: true },
    });
    const gstRate = setting?.gstRate ?? 18.0;

    const subtotal = Math.round(dto.subtotal);
    const tax =
      dto.tax !== undefined
        ? Math.round(dto.tax)
        : Math.round(subtotal * (gstRate / 100));
    const cgst = Math.round(tax / 2);
    const sgst = tax - cgst;
    const amount = subtotal + tax;

    const invoice = await this.prisma.platformInvoice.create({
      data: {
        id: randomUUID(),
        companyId: dto.companyId,
        subscriptionId: dto.subscriptionId || null,
        invoiceNo,
        subtotal,
        tax,
        cgst,
        sgst,
        igst: 0,
        amount,
        itemsJson: dto.items as unknown as Prisma.InputJsonValue,
        status: 'pending',
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        notes: dto.notes || null,
      },
    });

    await this.auditService.log({
      actor,
      action: 'invoice.create',
      companyId: dto.companyId,
      after: { invoiceNo, amount, company: org.name },
    });

    return invoice;
  }

  async getInvoices(query: QueryInvoicesDto) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const where: any = {};

    if (query.status && query.status !== 'all') {
      where.status = query.status.toLowerCase();
    }
    if (query.companyId) {
      where.companyId = query.companyId;
    }
    if (query.method && query.method !== 'all') {
      where.method = query.method.toUpperCase();
    }
    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) where.createdAt.gte = new Date(query.startDate);
      if (query.endDate) where.createdAt.lte = new Date(query.endDate);
    }
    if (query.search) {
      const q = query.search.trim();
      where.OR = [
        { invoiceNo: { contains: q, mode: 'insensitive' } },
        { reference: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [total, items] = await Promise.all([
      this.prisma.platformInvoice.count({ where }),
      this.prisma.platformInvoice.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    // Populate company information
    const companyIds = Array.from(new Set(items.map((i) => i.companyId)));
    const orgs = await this.prisma.organization.findMany({
      where: { id: { in: companyIds } },
      select: {
        id: true,
        name: true,
        slug: true,
        adminEmail: true,
        adminName: true,
      },
    });
    const orgMap = new Map(orgs.map((o) => [o.id, o]));

    const enriched = items.map((inv) => ({
      ...inv,
      company: orgMap.get(inv.companyId) || {
        id: inv.companyId,
        name: 'Unknown Company',
        slug: inv.companyId,
        adminEmail: null,
        adminName: null,
      },
    }));

    return {
      items: enriched,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getInvoiceById(id: string) {
    const invoice = await this.prisma.platformInvoice.findUnique({
      where: { id },
    });
    if (!invoice)
      throw new NotFoundException(`Invoice with ID ${id} not found`);

    const org = await this.prisma.organization.findUnique({
      where: { id: invoice.companyId },
    });

    return {
      ...invoice,
      company: org || {
        id: invoice.companyId,
        name: 'Unknown Company',
        slug: invoice.companyId,
        adminEmail: null,
        adminName: null,
        adminPhone: null,
      },
    };
  }

  async getInvoiceStats() {
    const now = new Date();
    const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [collectedThisMonthDocs, pendingDocs, failedCount, refundedDocs] =
      await Promise.all([
        this.prisma.platformInvoice.findMany({
          where: {
            status: 'paid',
            paidAt: { gte: firstDayOfMonth },
          },
          select: { amount: true },
        }),
        this.prisma.platformInvoice.findMany({
          where: { status: 'pending' },
          select: { amount: true },
        }),
        this.prisma.platformInvoice.count({
          where: { status: 'failed' },
        }),
        this.prisma.platformInvoice.findMany({
          where: { status: 'refunded' },
          select: { refundAmount: true, amount: true },
        }),
      ]);

    const collectedThisMonth = collectedThisMonthDocs.reduce(
      (acc, cur) => acc + (cur.amount || 0),
      0,
    );
    const pendingAmount = pendingDocs.reduce(
      (acc, cur) => acc + (cur.amount || 0),
      0,
    );
    const refundedAmount = refundedDocs.reduce(
      (acc, cur) => acc + (cur.refundAmount || cur.amount || 0),
      0,
    );

    return {
      collectedThisMonth,
      pendingAmount,
      pendingCount: pendingDocs.length,
      failedCount,
      refundedAmount,
      refundedCount: refundedDocs.length,
    };
  }

  async markPaid(id: string, dto: MarkInvoicePaidDto, actor: any) {
    const invoice = await this.prisma.platformInvoice.findUnique({
      where: { id },
    });
    if (!invoice) throw new NotFoundException(`Invoice ${id} not found`);

    if (invoice.status === 'paid') {
      throw new BadRequestException('Invoice is already marked as paid');
    }

    const paidAt = dto.paidAt ? new Date(dto.paidAt) : new Date();

    const updated = await this.prisma.platformInvoice.update({
      where: { id },
      data: {
        status: 'paid',
        method: dto.method,
        reference: dto.reference || null,
        paidAt,
      },
    });

    // Optional subscription renewal
    let subscriptionRenewed = false;
    if (dto.renewSubscription) {
      const sub = await this.prisma.subscription.findFirst({
        where: { companyId: invoice.companyId },
        orderBy: { createdAt: 'desc' },
      });
      if (sub) {
        await this.subscriptionsService.renewSubscription(sub.id, actor);
        subscriptionRenewed = true;
      }
    }

    await this.auditService.log({
      actor,
      action: 'invoice.mark_paid',
      companyId: invoice.companyId,
      before: { status: invoice.status },
      after: {
        status: 'paid',
        method: dto.method,
        reference: dto.reference,
        subscriptionRenewed,
      },
    });

    return {
      ...updated,
      subscriptionRenewed,
    };
  }

  async refundInvoice(id: string, dto: RefundInvoiceDto, actor: any) {
    const invoice = await this.prisma.platformInvoice.findUnique({
      where: { id },
    });
    if (!invoice) throw new NotFoundException(`Invoice ${id} not found`);

    if (invoice.status === 'refunded') {
      throw new BadRequestException('Invoice has already been refunded');
    }

    const updated = await this.prisma.platformInvoice.update({
      where: { id },
      data: {
        status: 'refunded',
        refundAmount: Math.round(dto.amount),
        refundReason: dto.reason,
        refundedAt: new Date(),
      },
    });

    await this.auditService.log({
      actor,
      action: 'invoice.refund',
      companyId: invoice.companyId,
      before: { status: invoice.status },
      after: {
        status: 'refunded',
        refundAmount: dto.amount,
        refundReason: dto.reason,
      },
    });

    return updated;
  }

  async sendInvoiceEmail(id: string, actor: any) {
    const inv = await this.getInvoiceById(id);
    const org = inv.company;

    if (!org.adminEmail) {
      throw new BadRequestException(
        'Company workspace administrator has no registered email address',
      );
    }

    const formatINR = (val: number) =>
      new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
      }).format(val);

    const emailHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #14201C;">
        <div style="background-color: #0F2D2A; padding: 24px; border-radius: 12px; margin-bottom: 24px;">
          <h1 style="color: #FFFFFF; margin: 0; font-size: 20px; font-weight: bold;">KEYSTONE HRM</h1>
          <p style="color: #52B183; margin: 4px 0 0 0; font-size: 12px;">Tax Invoice — ${inv.invoiceNo}</p>
        </div>
        <p>Dear ${org.adminName || 'Customer'},</p>
        <p>Please find attached the official GST Tax Invoice for <strong>${org.name}</strong>.</p>
        <div style="background-color: #F8F9F7; border: 1px solid #E7EAE6; border-radius: 10px; padding: 16px; margin: 20px 0;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
            <span style="color: #6B7770;">Invoice No:</span>
            <strong>${inv.invoiceNo}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
            <span style="color: #6B7770;">Status:</span>
            <strong style="color: ${inv.status === 'paid' ? '#3A8A55' : '#D97706'}; text-transform: uppercase;">${inv.status}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
            <span style="color: #6B7770;">Subtotal:</span>
            <span>${formatINR(inv.subtotal)}</span>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
            <span style="color: #6B7770;">GST (18%):</span>
            <span>${formatINR(inv.tax)}</span>
          </div>
          <div style="border-top: 1px solid #E7EAE6; padding-top: 8px; display: flex; justify-content: space-between; font-size: 15px;">
            <strong>Total Amount:</strong>
            <strong style="color: #3A8A55;">${formatINR(inv.amount)}</strong>
          </div>
        </div>
        <p style="font-size: 12px; color: #6B7770;">
          If you have questions regarding this invoice, please contact our billing department at billing@keystonehrm.com.
        </p>
      </div>
    `;

    const res = await this.emailProvider.sendEmail({
      to: org.adminEmail,
      subject: `Keystone HRM Tax Invoice ${inv.invoiceNo} for ${org.name}`,
      html: emailHtml,
      text: `Keystone HRM Invoice ${inv.invoiceNo} for ${org.name}. Total: ${formatINR(inv.amount)}. Status: ${inv.status}.`,
    });

    await this.auditService.log({
      actor,
      action: 'invoice.send_email',
      companyId: inv.companyId,
      after: {
        invoiceNo: inv.invoiceNo,
        recipient: org.adminEmail,
        mock: res.isMock,
      },
    });

    return {
      success: res.success,
      isMock: res.isMock,
      recipient: org.adminEmail,
    };
  }

  async downloadPdf(id: string): Promise<Buffer> {
    const inv = await this.getInvoiceById(id);
    const org = inv.company;

    const items =
      Array.isArray(inv.itemsJson) && inv.itemsJson.length > 0
        ? (inv.itemsJson as any[])
        : [
            {
              description: 'Keystone HRM SaaS Platform Subscription',
              quantity: 1,
              unitPrice: inv.subtotal,
              amount: inv.subtotal,
            },
          ];

    return this.pdfService.generateInvoicePdf({
      invoiceNo: inv.invoiceNo,
      createdAt: inv.createdAt,
      dueDate: inv.dueDate,
      status: inv.status,
      method: inv.method,
      reference: inv.reference,
      paidAt: inv.paidAt,
      subtotal: inv.subtotal,
      tax: inv.tax,
      cgst: inv.cgst,
      sgst: inv.sgst,
      igst: inv.igst,
      amount: inv.amount,
      items,
      company: {
        name: org.name,
        adminName: org.adminName,
        adminEmail: org.adminEmail,
        adminPhone: org.adminPhone,
      },
    });
  }
}
