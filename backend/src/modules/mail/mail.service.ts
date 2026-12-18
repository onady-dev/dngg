import { Injectable, Logger } from '@nestjs/common';
import { SendEmailCommand, SESClient } from '@aws-sdk/client-ses';
import { VerificationPurpose } from '../user/email-verification.constants';
import { INQUIRY_TYPE_LABELS, InquiryType } from '../inquiry/inquiry.constants';

export function buildVerificationMail(
  purpose: VerificationPurpose,
  code: string,
): { subject: string; body: string } {
  if (purpose === 'signup') {
    return {
      subject: '[dn.gg] 회원가입 인증 코드',
      body: `dn.gg 회원가입 인증 코드는 ${code} 입니다.\n10분 안에 입력해주세요.`,
    };
  }
  return {
    subject: '[dn.gg] 비밀번호 재설정 인증 코드',
    body: `dn.gg 비밀번호 재설정 인증 코드는 ${code} 입니다.\n10분 안에 입력해주세요.\n본인이 요청하지 않았다면 이 메일을 무시하세요.`,
  };
}

// 운영(NODE_ENV=prod)에서 MAIL_FROM이 비어있으면 MailService.send가 조용히
// 발송을 생략한다 — answer()의 트랜잭션 불변식(status==='answered'이면 메일이
// 실제로 발송됨)이 지켜지지 않는다. 부팅 시점에 막아 그 상태로 뜨는 것을 방지한다.
// dev 폴백은 그대로 두기 위해 dev/undefined에서는 아무 것도 하지 않는다.
// 'prod'와 'production' 둘 다 운영으로 취급한다 — 코드베이스 자체가 표기를
// 통일하지 못했다: docker-compose.yaml은 NODE_ENV=prod를 쓰지만
// app.module.ts의 로그 레벨 분기는 'production'을 검사한다. 부팅 가드가
// 유일한 방어선이므로 어느 쪽으로 떠도 걸리게 한다.
export function assertMailConfigured(
  nodeEnv: string | undefined,
  mailFrom: string | undefined,
): void {
  if (nodeEnv !== 'prod' && nodeEnv !== 'production') {
    return;
  }
  if (!mailFrom) {
    throw new Error(
      'MAIL_FROM이 설정되지 않았습니다. 운영에서는 회신·인증 메일이 조용히 발송되지 않으므로 부팅을 중단합니다.',
    );
  }
}

// 작성자가 메일만 보고 무엇에 대한 답변인지 알 수 있도록 원문을 함께 싣는다.
export function buildInquiryAnswerMail(
  type: InquiryType,
  content: string,
  answer: string,
): { subject: string; body: string } {
  return {
    subject: '[dn.gg] 문의하신 내용에 답변드립니다',
    body: [
      '안녕하세요, dn.gg입니다.',
      '보내주신 문의에 답변드립니다.',
      '',
      `■ 문의 유형: ${INQUIRY_TYPE_LABELS[type]}`,
      '',
      '■ 문의하신 내용',
      content,
      '',
      '■ 답변',
      answer,
      '',
      '추가로 궁금한 점이 있으면 앱의 [설정 → 문의·피드백]으로 다시 보내주세요.',
    ].join('\n'),
  };
}

// 무료 프로(comp) 만료 2주 전 리마인드. 결제자인 총무가 만료 후 무엇이 달라지는지와
// 지금 할 수 있는 일(연간 결제)을 메일만 보고 알 수 있게 한다.
export function buildCompReminderMail(
  periodEnd: Date,
  prices: { monthly: number; yearly: number },
  windowDays: number,
): { subject: string; body: string } {
  const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
  // KST 날짜로 표기 (서버는 UTC)
  const kst = new Date(periodEnd.getTime() + 9 * 60 * 60 * 1000);
  const endText = `${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일`;
  const yearlyPerMonth = Math.round(prices.yearly / 12 / 10) * 10;
  return {
    subject: `[dn.gg] 무료 프로가 ${endText}에 끝나요`,
    body: [
      '안녕하세요, dn.gg입니다.',
      `팀의 무료 프로 기간이 ${endText}에 끝납니다. 자동 결제는 되지 않습니다.`,
      '',
      '■ 기간이 끝나면',
      `- 경기 기록은 지금처럼 무제한 무료입니다.`,
      `- 랭킹 전체 순위표, 시즌 성적표, 케미 랭킹, 최근 ${windowDays}일 이전 기록은 프로 전용이 됩니다.`,
      '',
      '■ 계속 쓰시려면',
      `- 연간 ${won(prices.yearly)} (월 ${won(yearlyPerMonth)} 꼴) 또는 월 ${won(prices.monthly)}`,
      '- 앱의 [설정 → 구독 관리]에서 바로 구독할 수 있습니다.',
      '',
      '궁금한 점은 이 메일에 답장하거나 앱의 [설정 → 문의·피드백]으로 보내주세요.',
    ].join('\n'),
  };
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private client: SESClient | null = null;

  // SES 클라이언트 생성과 MAIL_FROM 폴백을 여기 한 곳에 모은다.
  // MAIL_FROM 미설정(dev)은 발송 실패가 아니라 정상 반환이다 — 기존 동작 유지.
  private async send(to: string, subject: string, body: string): Promise<void> {
    const from = process.env.MAIL_FROM;
    if (!from) {
      this.logger.warn(`[dev] ${to} 메일 발송 생략 — ${subject}\n${body}`);
      return;
    }
    if (!this.client) {
      this.client = new SESClient({ region: process.env.AWS_REGION });
    }
    // MAIL_FROM(no-reply@dngg.one)은 발송 전용이라 수신함이 없다 — Reply-To가
    // 없으면 사용자의 답장이 아무 데도 도착하지 않고 사라진다. SES는 Source만
    // 인증을 요구하므로 Reply-To는 아무 주소나 쓸 수 있다.
    // 미설정이면 헤더를 아예 넣지 않는다(기존 동작 유지).
    const replyTo = process.env.MAIL_REPLY_TO;
    await this.client.send(
      new SendEmailCommand({
        Source: from,
        Destination: { ToAddresses: [to] },
        ...(replyTo ? { ReplyToAddresses: [replyTo] } : {}),
        Message: {
          Subject: { Data: subject, Charset: 'UTF-8' },
          Body: { Text: { Data: body, Charset: 'UTF-8' } },
        },
      }),
    );
  }

  async sendVerificationCode(
    email: string,
    code: string,
    purpose: VerificationPurpose,
  ): Promise<void> {
    const { subject, body } = buildVerificationMail(purpose, code);
    await this.send(email, subject, body);
  }

  async sendInquiryAnswer(
    to: string,
    type: InquiryType,
    content: string,
    answer: string,
  ): Promise<void> {
    const { subject, body } = buildInquiryAnswerMail(type, content, answer);
    await this.send(to, subject, body);
  }

  async sendCompReminder(
    to: string,
    periodEnd: Date,
    prices: { monthly: number; yearly: number },
    windowDays: number,
  ): Promise<void> {
    const { subject, body } = buildCompReminderMail(
      periodEnd,
      prices,
      windowDays,
    );
    await this.send(to, subject, body);
  }
}
