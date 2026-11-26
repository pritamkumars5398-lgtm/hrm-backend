import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PlatformAuthGuard } from '../guards/platform-auth.guard';
import { PlatformRoleGuard } from '../guards/platform-role.guard';
import {
  CurrentPlatformUser,
  RequirePlatformRole,
} from '../guards/platform-roles.decorator';
import { SuperAdminTeamService } from './superadmin-team.service';
import {
  InviteStaffDto,
  UpdateStaffDto,
  Verify2FADto,
} from './dto/superadmin-team.dto';

@Controller('api/superadmin/team')
@UseGuards(PlatformAuthGuard, PlatformRoleGuard)
export class SuperAdminTeamController {
  constructor(private readonly teamService: SuperAdminTeamService) {}

  @Get()
  @RequirePlatformRole('platform_owner')
  async list() {
    return this.teamService.listStaff();
  }

  @Post('invite')
  @RequirePlatformRole('platform_owner')
  async invite(
    @Body() dto: InviteStaffDto,
    @CurrentPlatformUser() actor: any,
    @Req() req: any,
  ) {
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    return this.teamService.inviteStaff(dto, actor, ip);
  }

  @Patch(':id')
  @RequirePlatformRole('platform_owner')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateStaffDto,
    @CurrentPlatformUser() actor: any,
    @Req() req: any,
  ) {
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    return this.teamService.updateStaff(id, dto, actor, ip);
  }

  @Delete(':id')
  @RequirePlatformRole('platform_owner')
  async remove(
    @Param('id') id: string,
    @CurrentPlatformUser() actor: any,
    @Req() req: any,
  ) {
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    return this.teamService.removeStaff(id, actor, ip);
  }

  @Post('2fa/setup')
  @RequirePlatformRole('platform_owner', 'billing', 'support')
  async setup2FA(@CurrentPlatformUser() actor: any) {
    return this.teamService.setup2FA(actor.id || actor.sub);
  }

  @Post('2fa/verify')
  @RequirePlatformRole('platform_owner', 'billing', 'support')
  async verify2FA(
    @Body() dto: Verify2FADto,
    @CurrentPlatformUser() actor: any,
    @Req() req: any,
  ) {
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    return this.teamService.verifyAndEnable2FA(
      actor.id || actor.sub,
      dto,
      actor,
      ip,
    );
  }

  @Post('2fa/disable')
  @RequirePlatformRole('platform_owner', 'billing', 'support')
  async disable2FA(
    @Body() dto: Verify2FADto,
    @CurrentPlatformUser() actor: any,
    @Req() req: any,
  ) {
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    return this.teamService.disable2FA(actor.id || actor.sub, dto, actor, ip);
  }
}
