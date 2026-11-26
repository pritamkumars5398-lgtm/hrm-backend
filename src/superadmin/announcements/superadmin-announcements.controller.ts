import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PlatformAuthGuard } from '../guards/platform-auth.guard';
import { PlatformRoleGuard } from '../guards/platform-role.guard';
import {
  CurrentPlatformUser,
  RequirePlatformRole,
} from '../guards/platform-roles.decorator';
import { SuperAdminAnnouncementsService } from './superadmin-announcements.service';
import {
  AnnouncementQueryDto,
  CreateAnnouncementDto,
  UpdateAnnouncementDto,
} from './dto/superadmin-announcements.dto';

@Controller('api/superadmin/announcements')
@UseGuards(PlatformAuthGuard, PlatformRoleGuard)
export class SuperAdminAnnouncementsController {
  constructor(
    private readonly announcementsService: SuperAdminAnnouncementsService,
  ) {}

  @Get()
  @RequirePlatformRole('platform_owner', 'support')
  async list(@Query() query: AnnouncementQueryDto) {
    return this.announcementsService.listAnnouncements(query);
  }

  @Get(':id')
  @RequirePlatformRole('platform_owner', 'support')
  async get(@Param('id') id: string) {
    return this.announcementsService.getAnnouncementById(id);
  }

  @Post()
  @RequirePlatformRole('platform_owner')
  async create(
    @Body() dto: CreateAnnouncementDto,
    @CurrentPlatformUser() actor: any,
    @Req() req: any,
  ) {
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    return this.announcementsService.createAnnouncement(dto, actor, ip);
  }

  @Patch(':id')
  @RequirePlatformRole('platform_owner')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateAnnouncementDto,
    @CurrentPlatformUser() actor: any,
    @Req() req: any,
  ) {
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    return this.announcementsService.updateAnnouncement(id, dto, actor, ip);
  }

  @Post(':id/duplicate')
  @RequirePlatformRole('platform_owner')
  async duplicate(
    @Param('id') id: string,
    @CurrentPlatformUser() actor: any,
    @Req() req: any,
  ) {
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    return this.announcementsService.duplicateAnnouncement(id, actor, ip);
  }

  @Post(':id/end')
  @RequirePlatformRole('platform_owner')
  async end(
    @Param('id') id: string,
    @CurrentPlatformUser() actor: any,
    @Req() req: any,
  ) {
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    return this.announcementsService.endAnnouncement(id, actor, ip);
  }

  @Delete(':id')
  @RequirePlatformRole('platform_owner')
  async delete(
    @Param('id') id: string,
    @CurrentPlatformUser() actor: any,
    @Req() req: any,
  ) {
    const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
    return this.announcementsService.deleteAnnouncement(id, actor, ip);
  }
}
