import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';
import {
  GrantCompRequestDto,
  ManualTransferRequestDto,
  RefundTransferRequestDto,
  RejectTransferRequestDto,
  SetProPeriodRequestDto,
} from './admin.request.dto';
import { TransferService } from '../subscription/transfer.service';
import { SubscriptionService } from '../subscription/subscription.service';

@Controller('admin')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly transferService: TransferService,
    private readonly subscriptionService: SubscriptionService,
  ) {}

  // 계좌이체 입금 신청: 대기 목록 + 최근 처리 내역
  // scope=all이면 전체(CSV 내보내기용)
  @Get('transfers')
  getTransfers(@Query('scope') scope?: string) {
    return this.transferService.adminList(scope === 'all' ? 'all' : 'recent');
  }

  // 신청 없이 들어온 입금을 직접 등록하고 곧바로 확인 처리
  @Post('transfers/manual')
  registerManualTransfer(
    @Req() req: any,
    @Body() dto: ManualTransferRequestDto,
  ) {
    return this.transferService.adminRegisterManual(
      dto.groupId,
      dto.billingCycle,
      dto.amount ?? null,
      dto.note ?? null,
      req.user.userId,
    );
  }

  // 환불 기록 + 프로 기간 조정 + 안내 메일 (송금은 운영자가 먼저 한다)
  @Post('transfers/:id/refund')
  refundTransfer(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RefundTransferRequestDto,
  ) {
    return this.transferService.adminRefund(
      id,
      dto.amount,
      dto.mode,
      dto.note ?? null,
    );
  }

  // 매출 요약 (최근 12개월·누적·프로 그룹 수)
  @Get('revenue')
  getRevenue() {
    return this.adminService.getRevenue();
  }

  // N일 안에 끝나는 무료 프로·계좌이체 — 연장 연락 대상
  @Get('expiring')
  getExpiring(@Query('days') days?: string) {
    const n = Number(days);
    return this.adminService.getExpiringSoon(
      Number.isFinite(n) && n > 0 && n <= 365 ? n : 30,
    );
  }

  // 그룹 결제 상세 (연락처·구독 이력·결제·입금 신청)
  @Get('groups/:groupId/billing')
  getGroupBilling(@Param('groupId', ParseIntPipe) groupId: number) {
    return this.adminService.getGroupBilling(groupId);
  }

  // 프로 끄기 — 종류와 무관하게 유효 구독을 지금 종료
  @Post('groups/:groupId/pro/end')
  endPro(@Param('groupId', ParseIntPipe) groupId: number) {
    return this.subscriptionService.adminEndSubscription(groupId);
  }

  // 프로 만료일 직접 지정 (무료 프로·계좌이체만)
  @Post('groups/:groupId/pro/period')
  setProPeriod(
    @Param('groupId', ParseIntPipe) groupId: number,
    @Body() dto: SetProPeriodRequestDto,
  ) {
    return this.subscriptionService.adminSetPeriodEnd(
      groupId,
      new Date(dto.periodEnd),
    );
  }

  @Post('transfers/:id/confirm')
  confirmTransfer(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.transferService.adminConfirm(id, req.user.userId);
  }

  @Post('transfers/:id/reject')
  rejectTransfer(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RejectTransferRequestDto,
  ) {
    return this.transferService.adminReject(id, dto.note ?? null);
  }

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
