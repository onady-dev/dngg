import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Group } from './Group.entity';

export type ChatSender = 'user' | 'admin';

// 채팅 문의 메시지. 대화방은 두 종류다:
//  - 로그인 사용자: 계정을 그룹이 공유하므로 그룹당 하나(group).
//  - 로그인 전 방문자: 브라우저에 준 비밀 토큰의 SHA-256(guestKey)당 하나. 답장은 guestEmail로도 보낸다.
// 둘 중 정확히 하나만 채워진다. readAt은 "상대편이 읽은 시각" —
// user 메시지는 운영자가, admin 메시지는 사용자가 읽으면 채워진다.
@Entity()
@Index('idx_chat_message_group_id', ['group', 'id'])
@Index('idx_chat_message_guest_id', ['guestKey', 'id'])
export class ChatMessage {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Group, { nullable: true })
  group: Group | null;

  // 방문자 대화 키 = SHA-256(토큰) hex. 토큰 원문은 저장하지 않는다.
  @Column('varchar', { length: 64, nullable: true })
  guestKey: string | null;

  // 방문자가 답변 받을 이메일 (대화의 모든 메시지에 복사)
  @Column('varchar', { length: 254, nullable: true })
  guestEmail: string | null;

  @Column('varchar', { length: 10 })
  sender: ChatSender;

  // 보낸 사용자(user) 또는 답한 관리자(admin)의 user id
  @Column('int', { nullable: true })
  userId: number | null;

  @Column('text')
  body: string;

  @Column('timestamp', { nullable: true })
  readAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
