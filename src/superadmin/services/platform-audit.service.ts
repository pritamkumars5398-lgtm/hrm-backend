import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';

export interface AuditActor {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface LogAuditParams {
  actor: AuditActor;
  action: string;
  companyId?: string | null;
  ip?: string | null;
  before?: unknown;
  after?: unknown;
}

@Injectable()
export class PlatformAuditService {
  private readonly logger = new Logger(PlatformAuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Records an immutable entry in the platform owner audit log collection.
   */
  async logAudit(params: LogAuditParams): Promise<void> {
    try {
      const id = `audit-${randomUUID()}`;
      await this.prisma.platformAuditLog.create({
        data: {
          id,
          actor: params.actor as unknown as Prisma.InputJsonValue,
          action: params.action,
          companyId: params.companyId ?? null,
          ip: params.ip ?? null,
          before:
            params.before !== undefined
              ? (params.before as Prisma.InputJsonValue)
              : null,
          after:
            params.after !== undefined
              ? (params.after as Prisma.InputJsonValue)
              : null,
        },
      });
      this.logger.log(
        `[Audit] ${params.actor.email} -> ${params.action} (ip: ${params.ip || 'unknown'})`,
      );
    } catch (err) {
      this.logger.error(
        `Failed to record platform audit log: ${(err as Error).message}`,
      );
    }
  }

  async log(params: {
    actor: any;
    action: string;
    companyId?: string | null;
    ip?: string | null;
    before?: any;
    after?: any;
  }): Promise<void> {
    const actor: AuditActor = {
      id: params.actor?.sub || params.actor?.id || 'system',
      name: params.actor?.name || 'Platform Staff',
      email: params.actor?.email || 'staff@keystonehrm.com',
      role: params.actor?.role || 'platform_owner',
    };
    return this.logAudit({
      ...params,
      actor,
    });
  }
}
