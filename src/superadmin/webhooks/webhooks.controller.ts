import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';

@Controller('api/webhooks')
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * WhatsApp Webhook Verification Challenge (Meta Cloud API)
   */
  @Get('whatsapp')
  verifyWhatsAppWebhook(
    @Query('hub.mode') mode?: string,
    @Query('hub.verify_token') token?: string,
    @Query('hub.challenge') challenge?: string,
    @Res() res?: Response,
  ) {
    const expectedToken = this.config.get<string>(
      'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
    );
    if (!expectedToken) {
      this.logger.warn('WhatsApp webhook verify token not configured');
      return res
        ?.status(HttpStatus.NOT_IMPLEMENTED)
        .send('Webhook not configured');
    }

    if (mode === 'subscribe' && token === expectedToken) {
      this.logger.log('WhatsApp webhook verified successfully');
      return res?.status(HttpStatus.OK).send(challenge);
    }

    return res?.status(HttpStatus.FORBIDDEN).send('Verification failed');
  }

  /**
   * WhatsApp Status Updates Webhook (Meta Cloud API)
   */
  @Post('whatsapp')
  @HttpCode(HttpStatus.OK)
  async handleWhatsAppStatusWebhook(@Body() body: any) {
    try {
      const entries = body?.entry || [];
      for (const entry of entries) {
        for (const change of entry.changes || []) {
          const statuses = change.value?.statuses || [];
          for (const statusObj of statuses) {
            const wamid = statusObj.id;
            const newStatus = statusObj.status; // 'sent' | 'delivered' | 'read' | 'failed'

            let mappedStatus: string | null = null;
            if (newStatus === 'delivered' || newStatus === 'read') {
              mappedStatus = 'delivered';
            } else if (newStatus === 'failed') {
              mappedStatus = 'failed';
            }

            if (mappedStatus && wamid) {
              // Find matching message log by wamid in uniqueKey or providerResponse
              const existingLogs = await this.prisma.messageLog.findMany({
                where: {
                  channel: 'whatsapp',
                },
                take: 50,
                orderBy: { createdAt: 'desc' },
              });

              for (const log of existingLogs) {
                const resp: any = log.providerResponse;
                if (
                  resp?.messageId === wamid ||
                  resp?.messages?.[0]?.id === wamid
                ) {
                  await this.prisma.messageLog.update({
                    where: { id: log.id },
                    data: {
                      status: mappedStatus,
                      error:
                        statusObj.errors?.[0]?.message ||
                        statusObj.errors?.[0]?.title ||
                        log.error,
                    },
                  });
                  break;
                }
              }
            }
          }
        }
      }
      return { received: true };
    } catch (err: any) {
      this.logger.error(`Error processing WhatsApp webhook: ${err.message}`);
      return { received: true, error: err.message };
    }
  }

  /**
   * Email Delivery Status Webhook (Resend / SendGrid)
   */
  @Post('email')
  @HttpCode(HttpStatus.OK)
  async handleEmailWebhook(@Body() body: any) {
    try {
      // 1. Resend format: { type: 'email.delivered' | 'email.bounced', data: { email_id: '...' } }
      if (body?.type && body?.data?.email_id) {
        const emailId = body.data.email_id;
        const eventType = body.type;
        const newStatus =
          eventType === 'email.delivered'
            ? 'delivered'
            : eventType.includes('bounce') || eventType.includes('fail')
              ? 'failed'
              : 'sent';

        const logs = await this.prisma.messageLog.findMany({
          where: { channel: 'email' },
          take: 50,
          orderBy: { createdAt: 'desc' },
        });

        for (const log of logs) {
          const resp: any = log.providerResponse;
          if (resp?.messageId === emailId || resp?.id === emailId) {
            await this.prisma.messageLog.update({
              where: { id: log.id },
              data: { status: newStatus },
            });
            break;
          }
        }
      }

      // 2. SendGrid format: array of [{ event: 'delivered' | 'bounce', sg_message_id: '...' }]
      if (Array.isArray(body)) {
        for (const ev of body) {
          const sgId = ev.sg_message_id?.split('.')[0];
          const eventType = ev.event;
          const newStatus =
            eventType === 'delivered'
              ? 'delivered'
              : eventType === 'bounce' || eventType === 'dropped'
                ? 'failed'
                : 'sent';

          if (sgId) {
            const logs = await this.prisma.messageLog.findMany({
              where: { channel: 'email' },
              take: 50,
              orderBy: { createdAt: 'desc' },
            });

            for (const log of logs) {
              const resp: any = log.providerResponse;
              if (resp?.messageId?.includes(sgId)) {
                await this.prisma.messageLog.update({
                  where: { id: log.id },
                  data: { status: newStatus },
                });
                break;
              }
            }
          }
        }
      }

      return { received: true };
    } catch (err: any) {
      this.logger.error(`Error processing email webhook: ${err.message}`);
      return { received: true, error: err.message };
    }
  }

  /**
   * Razorpay Payment Webhook Stub
   * Verifies signature when RAZORPAY_WEBHOOK_SECRET is set, else returns 501.
   */
  @Post('razorpay')
  async handleRazorpayWebhook(@Req() req: Request, @Res() res: Response) {
    const webhookSecret = this.config.get<string>('RAZORPAY_WEBHOOK_SECRET');

    if (!webhookSecret) {
      this.logger.warn(
        'RAZORPAY_WEBHOOK_SECRET is not configured. Returning 501.',
      );
      return res.status(HttpStatus.NOT_IMPLEMENTED).json({
        message:
          'Razorpay webhook handling not configured. Manual payments are fully enabled.',
      });
    }

    const signature = req.headers['x-razorpay-signature'] as string;
    if (!signature) {
      return res
        .status(HttpStatus.BAD_REQUEST)
        .json({ message: 'Missing x-razorpay-signature header' });
    }

    try {
      const crypto = await import('node:crypto');
      const payload = JSON.stringify(req.body);
      const expectedSignature = crypto
        .createHmac('sha256', webhookSecret)
        .update(payload)
        .digest('hex');

      if (signature !== expectedSignature) {
        return res
          .status(HttpStatus.FORBIDDEN)
          .json({ message: 'Invalid webhook signature' });
      }

      this.logger.log(
        `Razorpay webhook verified successfully. Event: ${req.body?.event}`,
      );
      return res.status(HttpStatus.OK).json({ status: 'ok', received: true });
    } catch (err: any) {
      this.logger.error(`Error verifying Razorpay webhook: ${err.message}`);
      return res
        .status(HttpStatus.INTERNAL_SERVER_ERROR)
        .json({ message: 'Webhook verification error' });
    }
  }
}
