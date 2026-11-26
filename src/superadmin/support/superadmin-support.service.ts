import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { SequenceService } from '../services/sequence.service';
import { PlatformEmailProvider } from '../communication/providers/email.provider';
import { PlatformAuditService } from '../services/platform-audit.service';
import {
  QueryTicketsDto,
  ReplyTicketDto,
  UpdateTicketDto,
} from './dto/superadmin-support.dto';

@Injectable()
export class SuperAdminSupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequenceService: SequenceService,
    private readonly emailProvider: PlatformEmailProvider,
    private readonly auditService: PlatformAuditService,
  ) {}

  async getTickets(query: QueryTicketsDto) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 30));
    const skip = (page - 1) * limit;

    const where: any = {};

    if (query.status && query.status !== 'all') {
      where.status = query.status.toLowerCase();
    }
    if (query.priority && query.priority !== 'all') {
      where.priority = query.priority.toLowerCase();
    }
    if (query.category && query.category !== 'all') {
      where.category = query.category;
    }
    if (query.companyId) {
      where.companyId = query.companyId;
    }
    if (query.assigneeId) {
      where.assigneeId = query.assigneeId;
    }
    if (query.search) {
      const q = query.search.trim();
      where.OR = [
        { ticketNo: { contains: q, mode: 'insensitive' } },
        { subject: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [total, items] = await Promise.all([
      this.prisma.platformSupportTicket.count({ where }),
      this.prisma.platformSupportTicket.findMany({
        where,
        orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
        skip,
        take: limit,
      }),
    ]);

    // Enrich company information
    const companyIds = Array.from(new Set(items.map((t) => t.companyId)));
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

    const enriched = items.map((ticket) => {
      const messages = Array.isArray(ticket.messages)
        ? (ticket.messages as any[])
        : [];
      const lastMessage = messages[messages.length - 1] || null;
      const unread = lastMessage && !lastMessage.isStaff;

      return {
        ...ticket,
        company: orgMap.get(ticket.companyId) || {
          id: ticket.companyId,
          name: 'Unknown Company',
          slug: ticket.companyId,
          adminEmail: null,
          adminName: null,
        },
        messageCount: messages.length,
        lastMessage,
        unread,
      };
    });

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

  async getTicketById(id: string) {
    const ticket = await this.prisma.platformSupportTicket.findUnique({
      where: { id },
    });
    if (!ticket) throw new NotFoundException(`Ticket ${id} not found`);

    const org = await this.prisma.organization.findUnique({
      where: { id: ticket.companyId },
    });

    return {
      ...ticket,
      company: org || {
        id: ticket.companyId,
        name: 'Unknown Company',
        slug: ticket.companyId,
        adminEmail: null,
        adminName: null,
        adminPhone: null,
      },
    };
  }

  async replyTicket(id: string, dto: ReplyTicketDto, actor: any) {
    const ticket = await this.prisma.platformSupportTicket.findUnique({
      where: { id },
    });
    if (!ticket) throw new NotFoundException(`Ticket ${id} not found`);

    const existingMessages = Array.isArray(ticket.messages)
      ? (ticket.messages as any[])
      : [];

    const newMessage = {
      id: randomUUID(),
      senderId: actor.sub,
      senderName: actor.name || actor.email || 'Keystone Support Staff',
      isStaff: true,
      isInternalNote: !!dto.isInternalNote,
      text: dto.text,
      attachments: dto.attachments || [],
      createdAt: new Date().toISOString(),
    };

    const updatedMessages = [...existingMessages, newMessage];

    // Status logic
    let nextStatus = ticket.status;
    if (dto.status) {
      nextStatus = dto.status;
    } else if (
      !dto.isInternalNote &&
      (ticket.status === 'open' || ticket.status === 'in_progress')
    ) {
      nextStatus = 'waiting';
    }

    const updated = await this.prisma.platformSupportTicket.update({
      where: { id },
      data: {
        messages: updatedMessages,
        status: nextStatus,
        updatedAt: new Date(),
      },
    });

    // Notify company admin if this is a customer-visible reply
    if (!dto.isInternalNote) {
      const org = await this.prisma.organization.findUnique({
        where: { id: ticket.companyId },
      });

      if (org?.adminEmail) {
        const emailHtml = `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #14201C;">
            <div style="background-color: #0F2D2A; padding: 20px; border-radius: 12px; margin-bottom: 20px;">
              <h2 style="color: #FFFFFF; margin: 0; font-size: 18px;">Keystone Support Update</h2>
              <p style="color: #52B183; margin: 4px 0 0 0; font-size: 12px;">Ticket #${ticket.ticketNo}: ${ticket.subject}</p>
            </div>
            <p>Dear ${org.adminName || 'Customer'},</p>
            <p>Support staff <strong>${actor.name || 'Keystone Support'}</strong> has replied to your ticket:</p>
            <div style="background-color: #F8F9F7; border-left: 4px solid #52B183; padding: 14px 18px; border-radius: 8px; margin: 18px 0; font-size: 14px; line-height: 1.6;">
              ${dto.text.replace(/\n/g, '<br/>')}
            </div>
            <p style="font-size: 12px; color: #6B7770;">
              You can view and reply to this ticket directly from your Keystone HRM Help & Support portal.
            </p>
          </div>
        `;

        await this.emailProvider.sendEmail({
          to: org.adminEmail,
          subject: `[Ticket #${ticket.ticketNo}] Update: ${ticket.subject}`,
          html: emailHtml,
          text: `Support staff replied to ticket #${ticket.ticketNo}: ${dto.text}`,
        });
      }
    }

    await this.auditService.log({
      actor,
      action: dto.isInternalNote ? 'ticket.internal_note' : 'ticket.reply',
      companyId: ticket.companyId,
      after: {
        ticketNo: ticket.ticketNo,
        isInternalNote: dto.isInternalNote,
        status: nextStatus,
      },
    });

    return updated;
  }

  async updateTicket(id: string, dto: UpdateTicketDto, actor: any) {
    const ticket = await this.prisma.platformSupportTicket.findUnique({
      where: { id },
    });
    if (!ticket) throw new NotFoundException(`Ticket ${id} not found`);

    const data: any = {
      updatedAt: new Date(),
    };
    if (dto.status) data.status = dto.status;
    if (dto.priority) data.priority = dto.priority;
    if (dto.category) data.category = dto.category;
    if (dto.assigneeId !== undefined) data.assigneeId = dto.assigneeId;
    if (dto.assigneeName !== undefined) data.assigneeName = dto.assigneeName;
    if (dto.slaDue !== undefined)
      data.slaDue = dto.slaDue ? new Date(dto.slaDue) : null;

    const updated = await this.prisma.platformSupportTicket.update({
      where: { id },
      data,
    });

    await this.auditService.log({
      actor,
      action: 'ticket.update',
      companyId: ticket.companyId,
      before: {
        status: ticket.status,
        priority: ticket.priority,
        assignee: ticket.assigneeName,
      },
      after: {
        status: updated.status,
        priority: updated.priority,
        assignee: updated.assigneeName,
      },
    });

    return updated;
  }

  async getTicketStats() {
    const [total, open, inProgress, waiting, resolved, closed, urgent] =
      await Promise.all([
        this.prisma.platformSupportTicket.count(),
        this.prisma.platformSupportTicket.count({ where: { status: 'open' } }),
        this.prisma.platformSupportTicket.count({
          where: { status: 'in_progress' },
        }),
        this.prisma.platformSupportTicket.count({
          where: { status: 'waiting' },
        }),
        this.prisma.platformSupportTicket.count({
          where: { status: 'resolved' },
        }),
        this.prisma.platformSupportTicket.count({
          where: { status: 'closed' },
        }),
        this.prisma.platformSupportTicket.count({
          where: {
            priority: 'urgent',
            status: { in: ['open', 'in_progress', 'waiting'] },
          },
        }),
      ]);

    return {
      total,
      open,
      inProgress,
      waiting,
      resolved,
      closed,
      urgent,
      activeOpenTotal: open + inProgress + waiting,
    };
  }
}
