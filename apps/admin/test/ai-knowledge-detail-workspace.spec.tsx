// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiKnowledgeDetailWorkspace } from '@/features/ai-knowledge/components/ai-knowledge-detail-workspace';
import viMessages from '@/messages/vi.json';
import enMessages from '@/messages/en.json';
import {
  resetAdminTestSession,
  setAdminTestSession,
} from './admin-auth-test-session';

const { pushMock, serviceMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  serviceMock: {
    getKnowledgeDocumentDetail: vi.fn(),
    toggleKnowledgeDocumentStatus: vi.fn(),
    deleteKnowledgeDocument: vi.fn(),
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/features/super-admin-layout/components/super-admin-layout', () => ({
  SuperAdminLayout: ({
    children,
    breadcrumbs,
  }: {
    children: ReactNode;
    breadcrumbs?: unknown[];
  }) => (
    <div data-testid="mock-layout" data-breadcrumbs={JSON.stringify(breadcrumbs ?? [])}>
      {children}
    </div>
  ),
}));

vi.mock('@/features/ai-knowledge/components/ai-knowledge-test-dialog', () => ({
  AiKnowledgeTestDialog: () => null,
}));

vi.mock('@/features/ai-knowledge/services/ai-knowledge-service', () => ({
  getKnowledgeDocumentDetail: serviceMock.getKnowledgeDocumentDetail,
  toggleKnowledgeDocumentStatus: serviceMock.toggleKnowledgeDocumentStatus,
  deleteKnowledgeDocument: serviceMock.deleteKnowledgeDocument,
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const sampleDoc = {
  id: 7,
  documentCode: 'DOC-BAGGAGE-7',
  title: 'Quy định Hành lý VexGo',
  category: 'QUY_DINH_HANH_LY',
  scope: 'GLOBAL' as const,
  nhaXeId: null,
  hierarchyPath: '[Quy chế VexGo] > [Hành lý]',
  rawContent: '## Hành lý ký gửi\nMiễn cước tối đa `20 kg` mỗi hành khách.',
  isActive: true,
  createdAt: '2026-11-17T08:00:00Z',
  updatedAt: '2026-11-17T08:00:00Z',
  chunks: [
    {
      id: 101,
      documentId: 7,
      chunkIndex: 0,
      headerPrefix: '[Quy chế VexGo] > [Hành lý]',
      rawContent: 'Hành lý xách tay tối đa 7 kg.',
      groundedContent: '...',
      embeddingModel: 'jina-embeddings-v3',
      createdAt: '2026-11-17T08:00:00Z',
      updatedAt: '2026-11-17T08:00:00Z',
    },
    {
      id: 102,
      documentId: 7,
      chunkIndex: 1,
      headerPrefix: '[Quy chế VexGo] > [Hành lý]',
      rawContent: 'Hành lý ký gửi tối đa 20 kg miễn cước.',
      groundedContent: '...',
      embeddingModel: 'jina-embeddings-v3',
      createdAt: '2026-11-17T08:00:00Z',
      updatedAt: '2026-11-17T08:00:00Z',
    },
  ],
};

function renderWithIntl(locale: 'vi' | 'en', ui: ReactNode) {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={locale === 'en' ? enMessages : viMessages}
    >
      {ui}
    </NextIntlClientProvider>,
  );
}

describe('AiKnowledgeDetailWorkspace (/ai-knowledge/[id])', () => {
  beforeEach(() => {
    resetAdminTestSession();
    setAdminTestSession({
      status: 'authenticated',
      session: {
        accountId: 1,
        fullName: 'Super Admin',
        phoneNumber: '+84900000001',
        email: 'admin@vexgo.test',
        roles: ['SUPER_ADMIN'],
        permissions: ['chat:manage'],
        employee: null,
        busCompanyId: null,
      },
    });
    pushMock.mockReset();
    serviceMock.getKnowledgeDocumentDetail.mockReset();
    serviceMock.toggleKnowledgeDocumentStatus.mockReset();
    serviceMock.deleteKnowledgeDocument.mockReset();
    serviceMock.getKnowledgeDocumentDetail.mockResolvedValue(sampleDoc);
  });

  afterEach(cleanup);

  it('1. renders Hero Card, Markdown content, and filters chunks interactively', async () => {
    renderWithIntl('vi', <AiKnowledgeDetailWorkspace documentId={7} />);

    await waitFor(() => {
      expect(screen.getByText('Quy định Hành lý VexGo')).toBeTruthy();
    });

    expect(screen.getByText('DOC-BAGGAGE-7')).toBeTruthy();
    expect(screen.getByText('Hành lý ký gửi')).toBeTruthy();
    expect(screen.getByText('2 / 2 đoạn')).toBeTruthy();

    // Filter chunks by keyword '20 kg'
    const filterInput = screen.getByPlaceholderText(
      /Lọc nhanh nội dung chunk/i,
    );
    fireEvent.change(filterInput, { target: { value: '20 kg' } });

    expect(screen.getByText('1 / 2 đoạn')).toBeTruthy();
    expect(screen.getByText('Hành lý ký gửi tối đa 20 kg miễn cước.')).toBeTruthy();
    expect(screen.queryByText('Hành lý xách tay tối đa 7 kg.')).toBeNull();
  });

  it('2. hides edit/delete for tenant viewing GLOBAL doc and supports English locale', async () => {
    setAdminTestSession({
      status: 'authenticated',
      session: {
        accountId: 5,
        fullName: 'Tenant Admin',
        phoneNumber: '+84900000005',
        email: 'tenant@vexgo.test',
        roles: ['NHA_XE_ADMIN'],
        permissions: ['chat:read'],
        employee: {
          employeeId: 5,
          busCompanyId: 9,
          busCompanyCode: 'FUTA',
          busCompanyName: 'Phương Trang',
        },
        busCompanyId: 9,
      },
    });

    renderWithIntl('en', <AiKnowledgeDetailWorkspace documentId={7} />);

    await waitFor(() => {
      expect(screen.getByText('Quy định Hành lý VexGo')).toBeTruthy();
    });

    expect(screen.getByText('View only')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Edit policy/i })).toBeNull();
  });

  it('3. deletes document after confirmation and navigates back to /ai-knowledge', async () => {
    serviceMock.deleteKnowledgeDocument.mockResolvedValueOnce(undefined);

    renderWithIntl('vi', <AiKnowledgeDetailWorkspace documentId={7} />);

    await waitFor(() => {
      expect(screen.getByText('Quy định Hành lý VexGo')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Xóa$/i }));

    await waitFor(() => {
      expect(screen.getByText('Xác nhận xóa tài liệu tri thức?')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Xác nhận xóa/i }));

    await waitFor(() => {
      expect(serviceMock.deleteKnowledgeDocument).toHaveBeenCalledWith(7);
      expect(pushMock).toHaveBeenCalledWith('/ai-knowledge');
    });
  });
});
