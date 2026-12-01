import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApi } from './common/configure-api.js';
import { configureSwagger } from './common/configure-swagger.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });
  // Nâng giới hạn JSON payload lên 5MB để hỗ trợ tải nội dung quy chế/PDF dài mà vẫn giữ nguyên rawBody cho webhook
  app.useBodyParser('json', { limit: '5mb' });
  configureApi(app);

  const config = app.get(ConfigService);
  if (
    config.get<string>('NODE_ENV') !== 'production' &&
    process.env.NODE_ENV !== 'production'
  ) {
    configureSwagger(app);
  }

  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 4000);
}
await bootstrap();
