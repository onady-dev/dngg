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

// 채팅 문의 메시지. 로그인 계정을 그룹이 공유하므로 대화방은 그룹당 하나다
// (그룹의 모든 메시지 = 한 대화). readAt은 "상대편이 읽은 시각" —
// user 메시지는 운영자가, admin 메시지는 사용자가 읽으면 채워진다.
@Entity()
@Index('idx_chat_message_group_id', ['group', 'id'])
export class ChatMessage {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Group)
  group: Group;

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
