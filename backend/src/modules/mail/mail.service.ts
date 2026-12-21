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
      '추가로 궁금한 점이 있으면 앱 오른쪽 아래 채팅으로 물어봐 주세요.',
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
      '궁금한 점은 이 메일에 답장하거나 앱 오른쪽 아래 채팅으로 물어봐 주세요.',
    ].join('\n'),
  };
}

const wonText = (n: number) => `${n.toLocaleString('ko-KR')}원`;
// KST 날짜 표기 (서버는 UTC)
const kstDateText = (d: Date) => {
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return `${kst.getUTCFullYear()}년 ${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일`;
};
const cycleText = (cycle: 'monthly' | 'yearly') =>
  cycle === 'yearly' ? '연간' : '월간';

// 운영자에게: 새 입금 신청 알림. 통장 입금과 맞춰 보고 /admin에서 확인하면 된다.
export function buildTransferRequestedNotice(params: {
  code: string;
  groupName: string;
  billingCycle: 'monthly' | 'yearly';
  amount: number;
}): { subject: string; body: string } {
  return {
    subject: `[dn.gg 운영] 입금 신청 ${params.code} · ${params.groupName} · ${wonText(params.amount)}`,
    body: [
      '새 계좌이체 구독 신청이 들어왔습니다.',
      '',
      `- 신청번호(입금자명): ${params.code}`,
      `- 그룹: ${params.groupName}`,
      `- 플랜: ${cycleText(params.billingCycle)} ${wonText(params.amount)}`,
      '',
      '통장에 입금이 들어오면 관리자 화면(/admin)의 입금 대기 목록에서 [입금 확인]을 눌러 주세요.',
    ].join('\n'),
  };
}

// 그룹 사용자에게: 입금 확인 = 영수증. 언제 얼마를 냈고 언제까지 쓰는지 메일만 보고 알 수 있게.
export function buildTransferConfirmedMail(params: {
  code: string;
  billingCycle: 'monthly' | 'yearly';
  amount: number;
  confirmedAt: Date;
  periodEnd: Date;
}): { subject: string; body: string } {
  return {
    subject: `[dn.gg] 입금이 확인되어 프로가 적용됐어요 (${params.code})`,
    body: [
      '안녕하세요, dn.gg입니다.',
      '보내주신 입금을 확인했고, 팀에 프로가 적용됐습니다.',
      '',
      '■ 이용 내역',
      `- 신청번호: ${params.code}`,
      `- 플랜: ${cycleText(params.billingCycle)}`,
      `- 금액: ${wonText(params.amount)}`,
      `- 확인일: ${kstDateText(params.confirmedAt)}`,
      `- 이용 기간: ${kstDateText(params.periodEnd)}까지`,
      '',
      '자동 결제는 되지 않습니다. 기간이 끝나기 2주 전에 연장 안내를 보내드릴게요.',
      '입금일로부터 7일 안에는 전액 환불, 이후에는 남은 기간만큼 환불해 드립니다.',
      '',
      '궁금한 점은 이 메일에 답장하거나 앱 오른쪽 아래 채팅으로 물어봐 주세요.',
    ].join('\n'),
  };
}

// 운영자 알림(입금 신청·채팅 문의)을 받을 메일. 전용 값이 없으면 회신 주소로.
export function getOperatorNotifyEmail(): string | null {
  const read = (key: string) => (process.env[key] ?? '').trim();
  return read('TRANSFER_NOTIFY_EMAIL') || read('MAIL_REPLY_TO') || null;
}

const clip = (text: string, max = 500) =>
  text.length > max ? `${text.slice(0, max)}…` : text;

// 운영자에게: 새 채팅 문의. 메일만 보고도 내용을 알 수 있게 본문을 싣는다.
// from: 그룹 이름, 또는 로그인 전 방문자의 이메일
export function buildChatNotice(params: {
  from: string;
  guest?: boolean;
  body: string;
}): { subject: string; body: string } {
  return {
    subject: `[dn.gg 운영] 채팅 문의 · ${params.guest ? '비회원 ' : ''}${params.from}`,
    body: [
      params.guest
        ? `로그인 전 방문자(${params.from})의 채팅 문의가 왔습니다.`
        : `${params.from}에서 채팅 문의가 왔습니다.`,
      '',
      clip(params.body),
      '',
      '답장: https://dngg.one/admin (채팅 문의 카드)',
      '같은 대화의 다음 메시지는 10분 동안 따로 알리지 않습니다.',
    ].join('\n'),
  };
}

// 사용자에게: 채팅 답변 도착 (채팅창을 떠난 뒤 답장했을 때만).
export function buildChatReplyMail(
  reply: string,
  opts: { guest?: boolean } = {},
): {
  subject: string;
  body: string;
} {
  return {
    subject: '[dn.gg] 문의하신 내용에 답변이 도착했어요',
    body: [
      '안녕하세요, dn.gg입니다.',
      '채팅으로 문의하신 내용에 답변드렸어요.',
      '',
      clip(reply, 1000),
      '',
      opts.guest
        ? '이 메일에 바로 답장하시거나, 문의하셨던 브라우저에서 dn.gg 오른쪽 아래 채팅 버튼을 누르면 이어서 대화할 수 있어요.'
        : '이어서 대화하려면 dn.gg에 로그인한 뒤 화면 오른쪽 아래 채팅 버튼을 눌러 주세요.',
    ].join('\n'),
  };
}

// 그룹 사용자에게: 입금 신청 반려. 왜 안 됐는지와 다음에 할 일을 알린다.
export function buildTransferRejectedMail(params: {
  code: string;
  reason: string | null;
}): { subject: string; body: string } {
  return {
    subject: `[dn.gg] 입금 신청 ${params.code}이 취소됐어요`,
    body: [
      '안녕하세요, dn.gg입니다.',
      `입금 신청 ${params.code}을 처리하지 못해 취소했습니다.`,
      params.reason ? `- 사유: ${params.reason}` : '',
      '',
      '이미 입금하셨다면 이 메일에 답장하거나 앱 오른쪽 아래 채팅으로 알려 주세요. 바로 확인해 드리겠습니다.',
      '다시 신청하려면 앱의 [설정 → 구독 관리]에서 신청해 주세요.',
    ]
      .filter((line, i, arr) => !(line === '' && arr[i - 1] === ''))
      .join('\n'),
  };
}

// 그룹 사용자에게: 환불 처리 안내 (송금은 운영자가 이미 했다는 전제).
export function buildTransferRefundedMail(params: {
  code: string;
  refundAmount: number;
  proEnd: Date | null;
}): { subject: string; body: string } {
  return {
    subject: `[dn.gg] ${wonText(params.refundAmount)} 환불을 처리했어요 (${params.code})`,
    body: [
      '안녕하세요, dn.gg입니다.',
      `신청번호 ${params.code}에 대해 ${wonText(params.refundAmount)}을 입금하신 계좌로 돌려드렸습니다.`,
      '은행에 따라 입금 내역에 표시되기까지 시간이 조금 걸릴 수 있어요.',
      '',
      params.proEnd
        ? `- 프로 이용 기간: ${kstDateText(params.proEnd)}까지`
        : '- 프로 이용은 종료됐고, 경기 기록은 계속 무료로 쓰실 수 있습니다.',
      '',
      '그동안 이용해 주셔서 감사합니다. 궁금한 점은 이 메일에 답장해 주세요.',
    ].join('\n'),
  };
}

// 계좌이체 이용 기간 만료 2주 전. 자동 결제가 없으니 연장 방법을 분명히 알린다.
export function buildTransferReminderMail(
  periodEnd: Date,
  prices: { monthly: number; yearly: number },
  windowDays: number,
): { subject: string; body: string } {
  const kst = new Date(periodEnd.getTime() + 9 * 60 * 60 * 1000);
  const endText = `${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일`;
  return {
    subject: `[dn.gg] 프로 이용 기간이 ${endText}에 끝나요`,
    body: [
      '안녕하세요, dn.gg입니다.',
      `팀의 프로 이용 기간이 ${endText}에 끝납니다. 계좌이체는 자동 결제가 되지 않습니다.`,
      '',
      '■ 연장하시려면',
      `- 앱의 [설정 → 구독 관리]에서 입금 신청 후 안내된 계좌로 입금해 주세요.`,
      `- 연간 ${wonText(prices.yearly)} 또는 월 ${wonText(prices.monthly)}`,
      '- 지금 연장해도 남은 기간 뒤에 이어 붙으니 손해가 없습니다.',
      '',
      '■ 연장하지 않으면',
      `- 경기 기록은 계속 무료이고, 통계는 최근 ${windowDays}일만 볼 수 있습니다.`,
      '',
      '궁금한 점은 이 메일에 답장해 주세요.',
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

  // 위 build* 함수로 만든 메일을 그대로 보낸다.
  async sendMail(
    to: string,
    mail: { subject: string; body: string },
  ): Promise<void> {
    await this.send(to, mail.subject, mail.body);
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
