import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SequenceService } from '../superadmin/services/sequence.service';
import { PlatformEmailProvider } from '../superadmin/communication/providers/email.provider';
import { TenantCreateTicketDto, TenantReplyTicketDto } from './dto/tickets.dto';

@Injectable()
export class TicketsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequenceService: SequenceService,
    private readonly emailProvider: PlatformEmailProvider,
  ) {}

  /**
   * Cleans internal notes from messages before returning to tenant.
   */
  private sanitizeForTenant(ticket: any) {
    const rawMessages = Array.isArray(ticket.messages)
      ? (ticket.messages as any[])
      : [];

    const publicMessages = rawMessages
      .filter((m) => !m.isInternalNote)
      .map((m) => ({
        id: m.id,
        senderId: m.senderId,
        senderName: m.senderName,
        isStaff: !!m.isStaff,
        text: m.text,
        attachments: m.attachments || [],
        createdAt: m.createdAt,
      }));

    return {
      id: ticket.id,
      ticketNo: ticket.ticketNo,
      companyId: ticket.companyId,
      subject: ticket.subject,
      description: ticket.description,
      category: ticket.category,
      priority: ticket.priority,
      status: ticket.status,
      slaDue: ticket.slaDue,
      createdAt: ticket.createdAt,
      updatedAt: ticket.updatedAt,
      messages: publicMessages,
    };
  }

  async createTicket(
    organizationId: string,
    user: any,
    dto: TenantCreateTicketDto,
  ) {
    const ticketNo = await this.sequenceService.nextTicketNumber();

    const initialMessage = {
      id: randomUUID(),
      senderId: user.id || user.sub,
      senderName: user.name || user.email || 'Customer Admin',
      isStaff: false,
      isInternalNote: false,
      text: dto.description,
      attachments: dto.attachments || [],
      createdAt: new Date().toISOString(),
    };

    const ticket = await this.prisma.platformSupportTicket.create({
      data: {
        id: randomUUID(),
        ticketNo,
        companyId: organizationId,
        raisedById: user.id || user.sub,
        raisedByName: user.name || user.email,
        raisedByEmail: user.email,
        subject: dto.subject,
        description: dto.description,
        category: dto.category || 'Technical',
        priority: dto.priority || 'medium',
        status: 'open',
        messages: [initialMessage] as unknown as Prisma.InputJsonValue,
      },
    });

    // Notify platform owner / staff
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { name: true },
    });

    const staffEmail =
      process.env.SUPPORT_NOTIFICATION_EMAIL ||
      process.env.OWNER_EMAIL ||
      'owner@keystonehrm.com';
    const emailHtml = `
      <div style="font-family: sans-serif; max-width: 600px; padding: 20px;">
        <h3 style="color: #0F2D2A;">New Support Ticket: ${ticketNo}</h3>
        <p>A new customer support ticket has been submitted by <strong>${org?.name || 'Company'}</strong>:</p>
        <div style="background: #F8F9F7; border: 1px solid #E7EAE6; padding: 16px; border-radius: 8px;">
          <p><strong>Subject:</strong> ${dto.subject}</p>
          <p><strong>Category:</strong> ${dto.category || 'Technical'} | <strong>Priority:</strong> ${dto.priority || 'medium'}</p>
          <p><strong>Raised By:</strong> ${user.name || user.email}</p>
          <p style="margin-top: 12px; line-height: 1.5;">${dto.description.replace(/\n/g, '<br/>')}</p>
        </div>
        <p style="font-size: 12px; color: #6B7770;">View in Super Admin Console under /superadmin/support.</p>
      </div>
    `;

    await this.emailProvider.sendEmail({
      to: staffEmail,
      subject: `[New Ticket ${ticketNo}] ${dto.subject} (${org?.name || 'Customer'})`,
      html: emailHtml,
      text: `New support ticket ${ticketNo} from ${org?.name}: ${dto.subject}`,
    });

    return this.sanitizeForTenant(ticket);
  }

  async getMyTickets(organizationId: string) {
    const tickets = await this.prisma.platformSupportTicket.findMany({
      where: { companyId: organizationId },
      orderBy: { updatedAt: 'desc' },
    });

    return tickets.map((t) => this.sanitizeForTenant(t));
  }

  async getTicketById(organizationId: string, id: string) {
    const ticket = await this.prisma.platformSupportTicket.findUnique({
      where: { id },
    });

    if (!ticket) {
      throw new NotFoundException(`Ticket with ID ${id} not found`);
    }

    if (ticket.companyId !== organizationId) {
      throw new ForbiddenException(
        'Access to tickets belonging to other companies is strictly prohibited',
      );
    }

    return this.sanitizeForTenant(ticket);
  }

  async replyTicket(
    organizationId: string,
    id: string,
    user: any,
    dto: TenantReplyTicketDto,
  ) {
    const ticket = await this.prisma.platformSupportTicket.findUnique({
      where: { id },
    });

    if (!ticket) {
      throw new NotFoundException(`Ticket with ID ${id} not found`);
    }

    if (ticket.companyId !== organizationId) {
      throw new ForbiddenException(
        'Access to tickets belonging to other companies is strictly prohibited',
      );
    }

    const existingMessages = Array.isArray(ticket.messages)
      ? (ticket.messages as any[])
      : [];

    const replyMessage = {
      id: randomUUID(),
      senderId: user.id || user.sub,
      senderName: user.name || user.email || 'Customer',
      isStaff: false,
      isInternalNote: false,
      text: dto.text,
      attachments: dto.attachments || [],
      createdAt: new Date().toISOString(),
    };

    const updated = await this.prisma.platformSupportTicket.update({
      where: { id },
      data: {
        messages: [...existingMessages, replyMessage],
        status:
          ticket.status === 'resolved' || ticket.status === 'closed'
            ? 'open'
            : 'open',
        updatedAt: new Date(),
      },
    });

    return this.sanitizeForTenant(updated);
  }
}
