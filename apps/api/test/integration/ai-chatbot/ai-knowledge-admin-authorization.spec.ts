import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiKnowledgeAdminController } from '../../../src/ai-chatbot/admin/ai-knowledge-admin.controller.js';
import { AiKnowledgeAdminService } from '../../../src/ai-chatbot/admin/ai-knowledge-admin.service.js';
import { AuthorizationGuard } from '../../../src/auth/guards/authorization.guard.js';
import type { AuthPrincipal } from '../../../src/auth/tokens/auth-principal.js';
import { configureApi } from '../../../src/common/configure-api.js';

describe('Knowledge administration HTTP authorization', () => {
  let app: INestApplication;
  let principal: AuthPrincipal | undefined;
  const service = {
    getDocuments: vi.fn(async () => ({ data: [], meta: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 } })),
    updateDocument: vi.fn(),
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AiKnowledgeAdminController],
      providers: [
        { provide: AiKnowledgeAdminService, useValue: service },
        { provide: ConfigService, useValue: new ConfigService({ NODE_ENV: 'test' }) },
        { provide: APP_GUARD, useClass: AuthorizationGuard },
      ],
    }).compile();
    app = module.createNestApplication();
    app.use((req: { user?: AuthPrincipal }, _res: unknown, next: () => void) => { req.user = principal; next(); });
    configureApi(app);
    await app.init();
  });
  afterAll(async () => { await app?.close(); });
  beforeEach(() => { principal = undefined; vi.clearAllMocks(); });

  it.each(['SUPER_ADMIN', 'NHA_XE_ADMIN'])('allows %s without requiring unrelated chat permissions', async role => {
    principal = {
      taiKhoanId: 1, sessionId: 'qa-session', roles: [role], permissions: [],
      nhanVienId: role === 'SUPER_ADMIN' ? null : 7, nhaXeId: role === 'SUPER_ADMIN' ? null : 10,
    };
    const response = await request(app.getHttpServer()).get('/api/v1/ai-chatbot/admin/documents').expect(200);
    expect(response.body).toMatchObject({ data: [], meta: { totalItems: 0 } });
    expect(service.getDocuments).toHaveBeenCalledWith(expect.anything(), principal);
  });

  it.each(['NHAN_VIEN_CSKH', 'CUSTOMER'])('denies %s even with chat permissions and never calls the service', async role => {
    principal = {
      taiKhoanId: 1, sessionId: 'qa-session', roles: [role], permissions: ['chat:read', 'chat:manage'],
      nhanVienId: role === 'CUSTOMER' ? null : 7, nhaXeId: role === 'CUSTOMER' ? null : 10,
    };
    const response = await request(app.getHttpServer()).get('/api/v1/ai-chatbot/admin/documents').expect(403);
    expect(response.body.error).toBe('ROLE_FORBIDDEN');
    await request(app.getHttpServer()).put('/api/v1/ai-chatbot/admin/documents/1').send({}).expect(403);
    expect(service.getDocuments).not.toHaveBeenCalled();
    expect(service.updateDocument).not.toHaveBeenCalled();
  });
});
