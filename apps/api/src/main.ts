import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApi } from './common/configure-api.js';
import { configureSwagger } from './common/configure-swagger.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });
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
