import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { assertMailConfigured } from './modules/mail/mail.service';
import { reportBootstrapFailure } from './common/bootstrap-failure';

async function bootstrap() {
  assertMailConfigured(process.env.NODE_ENV, process.env.MAIL_FROM);

  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
  });

  // Winston 로거 설정
  app.useLogger(app.get(WINSTON_MODULE_NEST_PROVIDER));

  app.enableCors({
    origin: [
      'https://dngg.one',
      'https://www.dngg.one',
      'http://dngg.one',
      'http://localhost:3011',
      'http://192.168.0.16:3011',
    ],
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
    ],
    exposedHeaders: ['Authorization'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // 엔티티 데코레이터에 없는 프로퍼티 값은 무조건 거름
      forbidNonWhitelisted: true, // 엔티티 데코레이터에 없는 값 삽입시 그 값에 대한 에러메세지 알려줌
      transform: true, // 컨트롤러가 값을 받을때 컨트롤러에 정의한 타입으로 형변환
    }),
  );

  await app.listen(process.env.PORT || 3010);
}
bootstrap().catch(reportBootstrapFailure);
