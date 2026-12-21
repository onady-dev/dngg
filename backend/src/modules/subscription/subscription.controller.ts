import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Request,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { SubscriptionService } from './subscription.service';
import {
  BillingKeyRequestDto,
  TransferRequestDto,
} from './subscription.request.dto';
import { TransferService } from './transfer.service';

@Controller('subscription')
@UseGuards(AuthGuard('jwt'))
export class SubscriptionController {
  constructor(
    private readonly subscriptionService: SubscriptionService,
    private readonly transferService: TransferService,
  ) {}

  // 계좌이체: 입금 계좌·문의 링크·확인 대기 중인 신청
  @Get('transfer')
  async getTransfer(@Request() req) {
    return this.transferService.getInfo(req.user.groupId);
  }

  @Post('transfer')
  async requestTransfer(
    @Request() req,
    @Body(ValidationPipe) dto: TransferRequestDto,
  ) {
    return this.transferService.request(
      req.user.groupId,
      req.user.userId ?? null,
      dto.billingCycle,
    );
  }

  @Post('transfer/:id/cancel')
  async cancelTransfer(@Request() req, @Param('id', ParseIntPipe) id: number) {
    return this.transferService.cancel(req.user.groupId, id);
  }

  @Get('status')
  async getStatus(@Request() req) {
    return this.subscriptionService.getStatus(req.user.groupId);
  }

  @Post('billing-key')
  async createBillingKey(
    @Request() req,
    @Body(ValidationPipe) dto: BillingKeyRequestDto,
  ) {
    return this.subscriptionService.subscribe(
      req.user.groupId,
      req.user.userId,
      dto,
    );
  }

  @Post('cancel')
  async cancel(@Request() req) {
    return this.subscriptionService.cancel(req.user.groupId);
  }

  @Post('resume')
  async resume(@Request() req) {
    return this.subscriptionService.resume(req.user.groupId);
  }

  @Get('payments')
  async getPayments(@Request() req, @Query('page') page?: string) {
    return this.subscriptionService.getPayments(
      req.user.groupId,
      page ? Number(page) : 1,
    );
  }
}
