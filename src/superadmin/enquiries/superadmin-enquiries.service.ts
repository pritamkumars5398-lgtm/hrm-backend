import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PlatformEmailProvider } from '../communication/providers/email.provider';
import { PlatformAuditService } from '../services/platform-audit.service';
import {
  CreatePublicEnquiryDto,
  QueryEnquiriesDto,
  UpdateEnquiryDto,
} from './dto/superadmin-enquiries.dto';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

@Injectable()
export class SuperAdminEnquiriesService {
  private readonly ipRateLimitMap = new Map<string, RateLimitEntry>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailProvider: PlatformEmailProvider,
    private readonly auditService: PlatformAuditService,
  ) {}

  /**
   * Basic IP-based rate limiting (Max 5 submissions per 10 mins).
   */
  private checkRateLimit(ip: string) {
    const now = Date.now();
    const entry = this.ipRateLimitMap.get(ip);

    if (entry) {
      if (now < entry.resetAt) {
        if (entry.count >= 5) {
          throw new HttpException(
            'Too many requests. Please wait a few minutes before submitting another enquiry.',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
        entry.count++;
      } else {
        this.ipRateLimitMap.set(ip, {
          count: 1,
          resetAt: now + 10 * 60 * 1000,
        });
      }
    } else {
      this.ipRateLimitMap.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
    }
  }

  async createPublicEnquiry(
    dto: CreatePublicEnquiryDto,
    clientIp = '127.0.0.1',
  ) {
    // 1. Check honeypot fields
    if (dto.bot_check || dto.website) {
      // Honeypot caught spam bot: return silent success
      return { success: true, message: 'Enquiry received' };
    }

    // 2. Check rate limit
    this.checkRateLimit(clientIp);

    // 3. Basic spam check
    const cleanName = dto.name.trim();
    if (
      cleanName.length < 2 ||
      cleanName.includes('http://') ||
      cleanName.includes('https://')
    ) {
      throw new BadRequestException('Please provide a valid full name.');
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(dto.email.trim())) {
      throw new BadRequestException(
        'Please provide a valid work email address.',
      );
    }

    const initialTimeline = [
      {
        action: 'enquiry.created',
        actor: 'Website Visitor',
        timestamp: new Date().toISOString(),
        note: `Submitted via ${dto.source || 'website'}`,
      },
    ];

    const enquiry = await this.prisma.platformEnquiry.create({
      data: {
        id: randomUUID(),
        name: cleanName,
        email: dto.email.trim().toLowerCase(),
        phone: dto.phone?.trim() || null,
        company: dto.company?.trim() || null,
        employeeCount: dto.employeeCount || null,
        teamSize: dto.employeeCount || null,
        planInterest: dto.planInterest || null,
        message: dto.message?.trim() || null,
        source: dto.source || 'website',
        status: 'new',
        timeline: initialTimeline,
      },
    });

    // 4. Send email notification to platform staff (mock mode if not configured)
    const staffEmail =
      process.env.LEAD_NOTIFICATION_EMAIL ||
      process.env.OWNER_EMAIL ||
      'owner@keystonehrm.com';

    const emailHtml = `
      <div style="font-family: sans-serif; max-width: 600px; padding: 24px; color: #14201C;">
        <div style="background-color: #0F2D2A; padding: 20px; border-radius: 12px; margin-bottom: 20px;">
          <h2 style="color: #FFFFFF; margin: 0; font-size: 18px;">New Inbound Lead / Demo Request</h2>
          <p style="color: #52B183; margin: 4px 0 0 0; font-size: 12px;">Keystone HRM Sales Inbound</p>
        </div>
        <p>A new enquiry has been submitted on the Keystone HRM website:</p>
        <div style="background-color: #F8F9F7; border: 1px solid #E7EAE6; border-radius: 8px; padding: 16px; margin: 16px 0;">
          <p><strong>Name:</strong> ${enquiry.name}</p>
          <p><strong>Work Email:</strong> ${enquiry.email}</p>
          <p><strong>Phone:</strong> ${enquiry.phone || 'N/A'}</p>
          <p><strong>Company:</strong> ${enquiry.company || 'N/A'}</p>
          <p><strong>Employee Count:</strong> ${enquiry.employeeCount || 'N/A'}</p>
          <p><strong>Plan Interest:</strong> ${enquiry.planInterest || 'Standard'}</p>
          <p><strong>Source:</strong> ${enquiry.source}</p>
          ${enquiry.message ? `<p><strong>Message:</strong><br/>${enquiry.message}</p>` : ''}
        </div>
        <p style="font-size: 12px; color: #6B7770;">
          Manage this lead in the Super Admin console under /superadmin/enquiries.
        </p>
      </div>
    `;

    await this.emailProvider.sendEmail({
      to: staffEmail,
      subject: `[New Lead] ${enquiry.company || enquiry.name} (${enquiry.planInterest || 'General Enquiry'})`,
      html: emailHtml,
      text: `New lead from ${enquiry.name} (${enquiry.email}) for company ${enquiry.company || 'N/A'}`,
    });

    return {
      success: true,
      id: enquiry.id,
      message: 'Thank you! Your enquiry has been submitted successfully.',
    };
  }

  async getEnquiries(query: QueryEnquiriesDto) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(200, Math.max(1, query.limit || 50));
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.status && query.status !== 'all') {
      where.status = query.status.toLowerCase();
    }
    if (query.assignedToId) {
      where.assignedToId = query.assignedToId;
    }
    if (query.search) {
      const q = query.search.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { company: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [total, items] = await Promise.all([
      this.prisma.platformEnquiry.count({ where }),
      this.prisma.platformEnquiry.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getEnquiryById(id: string) {
    const enquiry = await this.prisma.platformEnquiry.findUnique({
      where: { id },
    });
    if (!enquiry) throw new NotFoundException(`Enquiry ${id} not found`);
    return enquiry;
  }

  async updateEnquiry(id: string, dto: UpdateEnquiryDto, actor: any) {
    const enquiry = await this.prisma.platformEnquiry.findUnique({
      where: { id },
    });
    if (!enquiry) throw new NotFoundException(`Enquiry ${id} not found`);

    if (dto.status === 'lost' && !dto.lostReason && !enquiry.lostReason) {
      throw new BadRequestException(
        'A reason is mandatory when marking a lead as Lost.',
      );
    }

    const timeline = Array.isArray(enquiry.timeline)
      ? (enquiry.timeline as any[])
      : [];
    const changeLogs: string[] = [];

    if (dto.status && dto.status !== enquiry.status) {
      changeLogs.push(`Stage moved from ${enquiry.status} to ${dto.status}`);
    }
    if (dto.assignedToName && dto.assignedToName !== enquiry.assignedToName) {
      changeLogs.push(`Assigned to ${dto.assignedToName}`);
    }
    if (dto.followUpDate) {
      changeLogs.push(`Follow-up scheduled for ${dto.followUpDate}`);
    }
    if (dto.notes && dto.notes !== enquiry.notes) {
      changeLogs.push('Notes updated');
    }

    const updatedTimeline = [
      ...timeline,
      ...changeLogs.map((log) => ({
        action: 'enquiry.updated',
        actor: actor.name || actor.email || 'Platform Staff',
        timestamp: new Date().toISOString(),
        note: log,
      })),
    ];

    const data: any = {
      updatedAt: new Date(),
      timeline: updatedTimeline as unknown as Prisma.InputJsonValue,
    };
    if (dto.status) data.status = dto.status;
    if (dto.lostReason !== undefined) data.lostReason = dto.lostReason;
    if (dto.assignedToId !== undefined) data.assignedToId = dto.assignedToId;
    if (dto.assignedToName !== undefined)
      data.assignedToName = dto.assignedToName;
    if (dto.followUpDate !== undefined) {
      data.followUpDate = dto.followUpDate ? new Date(dto.followUpDate) : null;
    }
    if (dto.notes !== undefined) data.notes = dto.notes;

    const updated = await this.prisma.platformEnquiry.update({
      where: { id },
      data,
    });

    await this.auditService.log({
      actor,
      action: 'enquiry.update',
      before: { status: enquiry.status, assignedTo: enquiry.assignedToName },
      after: { status: updated.status, assignedTo: updated.assignedToName },
    });

    return updated;
  }

  async getEnquiryStats() {
    const [total, newCount, contacted, demoScheduled, converted, lost] =
      await Promise.all([
        this.prisma.platformEnquiry.count(),
        this.prisma.platformEnquiry.count({ where: { status: 'new' } }),
        this.prisma.platformEnquiry.count({ where: { status: 'contacted' } }),
        this.prisma.platformEnquiry.count({
          where: { status: 'demo_scheduled' },
        }),
        this.prisma.platformEnquiry.count({ where: { status: 'converted' } }),
        this.prisma.platformEnquiry.count({ where: { status: 'lost' } }),
      ]);

    return {
      total,
      new: newCount,
      contacted,
      demoScheduled,
      converted,
      lost,
    };
  }

  async exportCsv(): Promise<string> {
    const enquiries = await this.prisma.platformEnquiry.findMany({
      orderBy: { createdAt: 'desc' },
      take: 1000,
    });

    const headers = [
      'ID',
      'Name',
      'Email',
      'Phone',
      'Company',
      'Employee Count',
      'Plan Interest',
      'Status',
      'Lost Reason',
      'Assigned To',
      'Follow-Up Date',
      'Source',
      'Created At',
    ];

    const escapeCsv = (val: any) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const rows = enquiries.map((e) => [
      escapeCsv(e.id),
      escapeCsv(e.name),
      escapeCsv(e.email),
      escapeCsv(e.phone),
      escapeCsv(e.company),
      escapeCsv(e.employeeCount || e.teamSize),
      escapeCsv(e.planInterest),
      escapeCsv(e.status),
      escapeCsv(e.lostReason),
      escapeCsv(e.assignedToName),
      escapeCsv(e.followUpDate?.toISOString() || ''),
      escapeCsv(e.source),
      escapeCsv(e.createdAt.toISOString()),
    ]);

    return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  }
}
