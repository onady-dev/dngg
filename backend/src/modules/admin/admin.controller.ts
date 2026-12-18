import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';
import { GrantCompRequestDto } from './admin.request.dto';

@Controller('admin')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('monetization')
  getMonetization() {
    return this.adminService.getMonetization();
  }

  @Post('monetization/start')
  startMonetization() {
    return this.adminService.startMonetization(new Date());
  }

  @Get('groups')
  getGroups() {
    return this.adminService.getGroups();
  }

  // 특정 그룹을 무료 프로로 (자체 팀·레퍼럴 보상·장애 보상 등)
  @Post('groups/:groupId/comp')
  grantComp(
    @Req() req: any,
    @Param('groupId', ParseIntPipe) groupId: number,
    @Body() dto: GrantCompRequestDto,
  ) {
    return this.adminService.grantComp(
      groupId,
      dto.days ?? null,
      req.user.userId,
      dto.note ?? null,
    );
  }

  @Delete('groups/:groupId/comp')
  revokeComp(@Param('groupId', ParseIntPipe) groupId: number) {
    return this.adminService.revokeComp(groupId);
  }

  @Get('subscriptions')
  getSubscriptionOverview() {
    return this.adminService.getSubscriptionOverview();
  }

  @Post('switch-group/:groupId')
  switchGroup(
    @Req() req: any,
    @Param('groupId', ParseIntPipe) groupId: number,
  ) {
    return this.adminService.switchGroup(
      { userId: req.user.userId, email: req.user.email },
      groupId,
    );
  }
}
