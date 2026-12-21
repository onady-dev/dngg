// 계좌이체 구독 설정. 계좌 정보는 서버 .env에서만 읽는다(레포에 남기지 않는다).
// 프론트는 /subscription/transfer 응답으로 받으므로 계좌를 바꿔도 재빌드가 필요 없다.

export interface TransferAccount {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

const read = (key: string): string => (process.env[key] ?? '').trim();

// 세 값이 모두 있어야 계좌이체를 켠다 — 하나라도 비면 잘못된 계좌로 입금받는 일을 막기 위해 끈다.
export function getTransferAccount(): TransferAccount | null {
  const bankName = read('TRANSFER_BANK_NAME');
  const accountNumber = read('TRANSFER_ACCOUNT_NUMBER');
  const accountHolder = read('TRANSFER_ACCOUNT_HOLDER');
  if (!bankName || !accountNumber || !accountHolder) return null;
  return { bankName, accountNumber, accountHolder };
}

// 카카오톡 오픈채팅 등 문의 링크. 없으면 프론트가 문의 버튼을 숨긴다.
export function getSupportUrl(): string | null {
  return read('SUPPORT_KAKAO_URL') || null;
}

// 새 입금 신청 알림을 받을 운영자 메일. 전용 값이 없으면 회신 주소(MAIL_REPLY_TO)로.
export function getTransferNotifyEmail(): string | null {
  return read('TRANSFER_NOTIFY_EMAIL') || read('MAIL_REPLY_TO') || null;
}

// 입금자명 겸 신청번호. 통장 입금 내역과 신청을 맞추는 유일한 키다.
export function transferCode(id: number): string {
  return `DN${String(id).padStart(4, '0')}`;
}
