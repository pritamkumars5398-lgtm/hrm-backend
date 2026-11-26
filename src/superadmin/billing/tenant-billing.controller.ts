import {
  Body,
  Controller,
  Get,
  Ip,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionsGuard } from '../../common/permissions.guard';
import { CurrentMembership } from '../../common/current-membership.decorator';
import { CurrentUser } from '../../common/current-user.decorator';
import type { Membership } from '../../users/user.entity';
import type { JwtPayload } from '../../common/jwt-payload';
import { TenantBillingService } from './tenant-billing.service';
import { RequestUpgradeDto, RequestRenewalDto } from './dto/tenant-billing.dto';

@Controller('api/billing')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class TenantBillingController {
  constructor(private readonly billingService: TenantBillingService) {}

  @Get()
  async getBillingSummary(@CurrentMembership() membership: Membership) {
    return this.billingService.getBillingSummary(membership.organizationId);
  }

  @Get('invoices/:id/pdf')
  async downloadInvoicePdf(
    @CurrentMembership() membership: Membership,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const pdfBuffer = await this.billingService.getInvoicePdf(
      membership.organizationId,
      id,
    );
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="invoice-${id}.pdf"`,
      'Content-Length': pdfBuffer.length.toString(),
    });
    res.end(pdfBuffer);
  }

  @Post('request-upgrade')
  async requestUpgrade(
    @CurrentMembership() membership: Membership,
    @CurrentUser() user: JwtPayload,
    @Body() dto: RequestUpgradeDto,
    @Ip() ip?: string,
  ) {
    return this.billingService.requestUpgrade(
      membership.organizationId,
      user,
      dto,
      ip,
    );
  }

  @Post('request-renewal')
  async requestRenewal(
    @CurrentMembership() membership: Membership,
    @CurrentUser() user: JwtPayload,
    @Body() dto: RequestRenewalDto,
    @Ip() ip?: string,
  ) {
    return this.billingService.requestRenewal(
      membership.organizationId,
      user,
      dto,
      ip,
    );
  }
}
