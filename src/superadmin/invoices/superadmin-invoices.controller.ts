import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { PlatformAuthGuard } from '../guards/platform-auth.guard';
import { PlatformRoleGuard } from '../guards/platform-role.guard';
import {
  CurrentPlatformUser,
  RequirePlatformRole,
} from '../guards/platform-roles.decorator';
import { SuperAdminInvoicesService } from './superadmin-invoices.service';
import {
  CreateInvoiceDto,
  MarkInvoicePaidDto,
  QueryInvoicesDto,
  RefundInvoiceDto,
} from './dto/superadmin-invoices.dto';

@Controller('api/superadmin/invoices')
@UseGuards(PlatformAuthGuard, PlatformRoleGuard)
export class SuperAdminInvoicesController {
  constructor(private readonly invoicesService: SuperAdminInvoicesService) {}

  @Post()
  @RequirePlatformRole('platform_owner', 'billing')
  async createInvoice(
    @Body() dto: CreateInvoiceDto,
    @CurrentPlatformUser() actor: any,
  ) {
    return this.invoicesService.createInvoice(dto, actor);
  }

  @Get('stats')
  @RequirePlatformRole('platform_owner', 'billing')
  async getInvoiceStats() {
    return this.invoicesService.getInvoiceStats();
  }

  @Get()
  @RequirePlatformRole('platform_owner', 'billing')
  async getInvoices(@Query() query: QueryInvoicesDto) {
    return this.invoicesService.getInvoices(query);
  }

  @Get(':id')
  @RequirePlatformRole('platform_owner', 'billing')
  async getInvoiceById(@Param('id') id: string) {
    return this.invoicesService.getInvoiceById(id);
  }

  @Post(':id/mark-paid')
  @RequirePlatformRole('platform_owner', 'billing')
  async markPaid(
    @Param('id') id: string,
    @Body() dto: MarkInvoicePaidDto,
    @CurrentPlatformUser() actor: any,
  ) {
    return this.invoicesService.markPaid(id, dto, actor);
  }

  @Post(':id/refund')
  @RequirePlatformRole('platform_owner', 'billing')
  async refund(
    @Param('id') id: string,
    @Body() dto: RefundInvoiceDto,
    @CurrentPlatformUser() actor: any,
  ) {
    return this.invoicesService.refundInvoice(id, dto, actor);
  }

  @Post(':id/send-email')
  @RequirePlatformRole('platform_owner', 'billing')
  async sendEmail(@Param('id') id: string, @CurrentPlatformUser() actor: any) {
    return this.invoicesService.sendInvoiceEmail(id, actor);
  }

  @Get(':id/pdf')
  @RequirePlatformRole('platform_owner', 'billing')
  async downloadPdf(@Param('id') id: string, @Res() res: Response) {
    const pdfBuffer = await this.invoicesService.downloadPdf(id);
    const invoice = await this.invoicesService.getInvoiceById(id);

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${invoice.invoiceNo}.pdf"`,
      'Content-Length': pdfBuffer.length,
    });
    res.end(pdfBuffer);
  }
}
