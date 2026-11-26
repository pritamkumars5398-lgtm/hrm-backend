import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { CurrentMembership } from '../common/current-membership.decorator';
import { CurrentUser } from '../common/current-user.decorator';
import type { Membership } from '../users/user.entity';
import type { JwtPayload } from '../common/jwt-payload';
import { TicketsService } from './tickets.service';
import { TenantCreateTicketDto, TenantReplyTicketDto } from './dto/tickets.dto';

@Controller('api/tickets')
@UseGuards(JwtAuthGuard)
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  @Post()
  async createTicket(
    @CurrentMembership() membership: Membership,
    @CurrentUser() user: JwtPayload,
    @Body() dto: TenantCreateTicketDto,
  ) {
    return this.ticketsService.createTicket(
      membership.organizationId,
      user,
      dto,
    );
  }

  @Get()
  async getMyTickets(@CurrentMembership() membership: Membership) {
    return this.ticketsService.getMyTickets(membership.organizationId);
  }

  @Get(':id')
  async getTicketById(
    @CurrentMembership() membership: Membership,
    @Param('id') id: string,
  ) {
    return this.ticketsService.getTicketById(membership.organizationId, id);
  }

  @Post(':id/reply')
  async replyTicket(
    @CurrentMembership() membership: Membership,
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: TenantReplyTicketDto,
  ) {
    return this.ticketsService.replyTicket(
      membership.organizationId,
      id,
      user,
      dto,
    );
  }
}
