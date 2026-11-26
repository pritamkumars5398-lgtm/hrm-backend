import { Body, Controller, Ip, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { SuperAdminEnquiriesService } from './superadmin-enquiries.service';
import { CreatePublicEnquiryDto } from './dto/superadmin-enquiries.dto';

@Controller('api/enquiries')
export class PublicEnquiriesController {
  constructor(private readonly enquiriesService: SuperAdminEnquiriesService) {}

  @Post()
  async submitEnquiry(
    @Body() dto: CreatePublicEnquiryDto,
    @Ip() ip: string,
    @Req() req: Request,
  ) {
    const forwarded = req.headers['x-forwarded-for'];
    const clientIp =
      typeof forwarded === 'string'
        ? forwarded.split(',')[0].trim()
        : ip || '127.0.0.1';

    return this.enquiriesService.createPublicEnquiry(dto, clientIp);
  }
}
