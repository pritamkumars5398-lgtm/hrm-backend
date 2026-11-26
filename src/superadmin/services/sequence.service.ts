import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class SequenceService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Generates a concurrency-safe sequential invoice number.
   * Format: INV-YYYY-XXXX (e.g. INV-2026-0001)
   */
  async nextInvoiceNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const seqKey = `invoice_${year}`;

    const [seqDoc, settings] = await Promise.all([
      this.prisma.platformSequence.upsert({
        where: { id: seqKey },
        update: { seq: { increment: 1 } },
        create: { id: seqKey, seq: 1 },
      }),
      this.prisma.platformSetting.findUnique({
        where: { id: 'platform_settings' },
        select: { invoicePrefix: true },
      }),
    ]);

    const prefix = settings?.invoicePrefix || 'INV';
    const padded = String(seqDoc.seq).padStart(4, '0');
    return `${prefix}-${year}-${padded}`;
  }

  /**
   * Generates a concurrency-safe sequential support ticket number.
   * Format: TKT-XXXX (e.g. TKT-0001)
   */
  async nextTicketNumber(): Promise<string> {
    const seqKey = 'ticket';

    const seqDoc = await this.prisma.platformSequence.upsert({
      where: { id: seqKey },
      update: { seq: { increment: 1 } },
      create: { id: seqKey, seq: 1 },
    });

    const padded = String(seqDoc.seq).padStart(4, '0');
    return `TKT-${padded}`;
  }
}
