import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { PlatformAuthGuard } from '../guards/platform-auth.guard';
import { PlatformRoleGuard } from '../guards/platform-role.guard';
import {
  CurrentPlatformUser,
  RequirePlatformRole,
} from '../guards/platform-roles.decorator';
import { SuperAdminSupportService } from './superadmin-support.service';
import {
  QueryTicketsDto,
  ReplyTicketDto,
  UpdateTicketDto,
} from './dto/superadmin-support.dto';

@Controller('api/superadmin/support')
@UseGuards(PlatformAuthGuard, PlatformRoleGuard)
export class SuperAdminSupportController {
  constructor(private readonly supportService: SuperAdminSupportService) {}

  @Get('stats')
  @RequirePlatformRole('platform_owner', 'support')
  async getStats() {
    return this.supportService.getTicketStats();
  }

  @Get()
  @RequirePlatformRole('platform_owner', 'support')
  async getTickets(@Query() query: QueryTicketsDto) {
    return this.supportService.getTickets(query);
  }

  @Get(':id')
  @RequirePlatformRole('platform_owner', 'support')
  async getTicketById(@Param('id') id: string) {
    return this.supportService.getTicketById(id);
  }

  @Post(':id/reply')
  @RequirePlatformRole('platform_owner', 'support')
  async replyTicket(
    @Param('id') id: string,
    @Body() dto: ReplyTicketDto,
    @CurrentPlatformUser() actor: any,
  ) {
    return this.supportService.replyTicket(id, dto, actor);
  }

  @Put(':id')
  @RequirePlatformRole('platform_owner', 'support')
  async updateTicket(
    @Param('id') id: string,
    @Body() dto: UpdateTicketDto,
    @CurrentPlatformUser() actor: any,
  ) {
    return this.supportService.updateTicket(id, dto, actor);
  }

  @Post(':id/resolve')
  @RequirePlatformRole('platform_owner', 'support')
  async resolveTicket(
    @Param('id') id: string,
    @CurrentPlatformUser() actor: any,
  ) {
    return this.supportService.updateTicket(id, { status: 'resolved' }, actor);
  }

  @Post(':id/close')
  @RequirePlatformRole('platform_owner', 'support')
  async closeTicket(
    @Param('id') id: string,
    @CurrentPlatformUser() actor: any,
  ) {
    return this.supportService.updateTicket(id, { status: 'closed' }, actor);
  }

  @Post(':id/reopen')
  @RequirePlatformRole('platform_owner', 'support')
  async reopenTicket(
    @Param('id') id: string,
    @CurrentPlatformUser() actor: any,
  ) {
    return this.supportService.updateTicket(id, { status: 'open' }, actor);
  }
}
