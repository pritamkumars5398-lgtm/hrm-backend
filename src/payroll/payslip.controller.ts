import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { PayslipService } from './payslip.service';
import { PayslipPdfService } from './payslip-pdf.service';
import { SavePayslipDraftDto } from './dto/save-payslip-draft.dto';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { PermissionsGuard } from '../common/permissions.guard';
import { CurrentMembership } from '../common/current-membership.decorator';
import type { Membership } from '../users/user.entity';
import type { PublicPayslip } from './payslip.entity';

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'employee'
  );
}

function requireMembership(membership: Membership | undefined): Membership {
  if (!membership) {
    throw new BadRequestException('X-Workspace-Id header is required.');
  }
  return membership;
}

/**
 * No `@RequirePermission` — `list` is a baseline every member gets, same as
 * Attendance/Leave: `payroll.view`/`payroll.manage` decide server-side whether
 * it returns the whole company or just the caller's own finalized payslip.
 */
@Controller('payroll/payslips')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PayslipController {
  constructor(
    private readonly payslipService: PayslipService,
    private readonly payslipPdfService: PayslipPdfService,
  ) {}

  /**
   * Dedicated self-service endpoint for employee to download their own
   * official salary invoice and payslip in PDF format.
   */
  @Get('my/pdf')
  async getMyPdf(
    @CurrentMembership() m: Membership | undefined,
    @Query('month') month: string,
    @Res() res: Response,
  ) {
    const membership = requireMembership(m);
    const targetMonth = month || new Date().toISOString().slice(0, 7);
    const { payslip, companyName } = await this.payslipService.getPayslipForPdf(
      membership.organizationId,
      membership.userId,
      membership.permissions,
      targetMonth,
    );
    const pdfBuffer = await this.payslipPdfService.generatePayslipPdf(
      payslip,
      companyName,
    );
    const filename = `payslip-invoice-${targetMonth}-${slugify(payslip.employeeName)}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.end(pdfBuffer);
  }

  /**
   * Download official salary invoice & payslip PDF for a specific employee.
   */
  @Get(':employeeId/pdf')
  async getEmployeePdf(
    @CurrentMembership() m: Membership | undefined,
    @Param('employeeId') employeeId: string,
    @Query('month') month: string,
    @Res() res: Response,
  ) {
    const membership = requireMembership(m);
    const targetMonth = month || new Date().toISOString().slice(0, 7);
    const { payslip, companyName } = await this.payslipService.getPayslipForPdf(
      membership.organizationId,
      membership.userId,
      membership.permissions,
      targetMonth,
      employeeId,
    );
    const pdfBuffer = await this.payslipPdfService.generatePayslipPdf(
      payslip,
      companyName,
    );
    const filename = `payslip-invoice-${targetMonth}-${slugify(payslip.employeeName)}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.end(pdfBuffer);
  }

  @Get()
  async list(
    @CurrentMembership() m: Membership | undefined,
    @Query('month') month: string,
    // Forces the caller's own finalized payslip even if they hold payroll.view/
    // manage — an Owner is also an employee, and "my payslip" (Payslip nav item)
    // should behave the same for them as for anyone without payroll access,
    // distinct from the company-wide Payroll management table.
    @Query('scope') scope?: string,
  ): Promise<PublicPayslip[]> {
    const membership = requireMembership(m);
    return this.payslipService.list(
      membership.organizationId,
      membership.userId,
      membership.permissions,
      month,
      scope === 'me',
    );
  }

  @Post(':employeeId')
  async saveDraft(
    @CurrentMembership() m: Membership | undefined,
    @Param('employeeId') employeeId: string,
    @Query('month') month: string,
    @Body() dto: SavePayslipDraftDto,
  ): Promise<PublicPayslip> {
    const membership = requireMembership(m);
    return this.payslipService.saveDraft(
      employeeId,
      membership.organizationId,
      membership.permissions,
      month,
      dto,
    );
  }

  @Post(':employeeId/submit-approval')
  @HttpCode(200)
  async submitApproval(
    @CurrentMembership() m: Membership | undefined,
    @Param('employeeId') employeeId: string,
    @Query('month') month: string,
  ): Promise<PublicPayslip> {
    const membership = requireMembership(m);
    return this.payslipService.submitApproval(
      employeeId,
      membership.organizationId,
      membership.userId,
      membership.permissions,
      month,
    );
  }
}
