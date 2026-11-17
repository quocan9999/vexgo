// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiKnowledgeEditorWorkspace } from '@/features/ai-knowledge/components/ai-knowledge-editor-workspace';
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
    createKnowledgeDocument: vi.fn(),
    updateKnowledgeDocument: vi.fn(),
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

vi.mock('@/features/ai-knowledge/services/ai-knowledge-service', () => ({
  getKnowledgeDocumentDetail: serviceMock.getKnowledgeDocumentDetail,
  createKnowledgeDocument: serviceMock.createKnowledgeDocument,
  updateKnowledgeDocument: serviceMock.updateKnowledgeDocument,
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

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

describe('AiKnowledgeEditorWorkspace (/ai-knowledge/create & /ai-knowledge/[id]/edit)', () => {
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
    serviceMock.createKnowledgeDocument.mockReset();
    serviceMock.updateKnowledgeDocument.mockReset();
  });

  afterEach(cleanup);

  it('1. renders split view editor & live preview in create mode and validates required fields', async () => {
    renderWithIntl('vi', <AiKnowledgeEditorWorkspace mode="create" />);

    expect(screen.getByText('Thêm mới tài liệu tri thức AI')).toBeTruthy();
    expect(screen.getByText('Markdown nguồn (Soạn thảo)')).toBeTruthy();
    expect(screen.getByText('Xem trước hiển thị thực tế')).toBeTruthy();

    // Submit empty -> shows inline field errors and does not call API
    fireEvent.click(screen.getByRole('button', { name: /Lưu & Đánh chỉ mục AI/i }));
    await waitFor(() => {
      expect(
        screen.getByText('Vui lòng nhập tiêu đề tài liệu quy chế.'),
      ).toBeTruthy();
      expect(
        screen.getByText('Vui lòng nhập nội dung chi tiết của quy chế.'),
      ).toBeTruthy();
    });
    expect(serviceMock.createKnowledgeDocument).not.toHaveBeenCalled();

    // Fill title and content -> live preview renders heading without raw '#'
    fireEvent.change(screen.getByLabelText(/Tiêu đề quy chế \/ câu hỏi/i), {
      target: { value: 'Quy định hành lý VexGo' },
    });
    fireEvent.change(screen.getByLabelText(/Nội dung quy chế \(Markdown\)/i), {
      target: { value: '## Hành lý xách tay\nTối đa `7 kg` mỗi khách.' },
    });

    expect(screen.getByText('Hành lý xách tay')).toBeTruthy();

    serviceMock.createKnowledgeDocument.mockResolvedValueOnce({
      id: 42,
      documentCode: 'DOC-BAG-42',
    });

    fireEvent.click(screen.getByRole('button', { name: /Lưu & Đánh chỉ mục AI/i }));

    await waitFor(() => {
      expect(serviceMock.createKnowledgeDocument).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Quy định hành lý VexGo',
          rawContent: '## Hành lý xách tay\nTối đa `7 kg` mỗi khách.',
          scope: 'GLOBAL',
        }),
      );
      expect(pushMock).toHaveBeenCalledWith('/ai-knowledge/42');
    });
  });

  it('2. loads document in edit mode, locks documentCode, and submits update', async () => {
    serviceMock.getKnowledgeDocumentDetail.mockResolvedValueOnce({
      id: 12,
      documentCode: 'DOC-CANCEL-12',
      title: 'Chính sách hoàn vé',
      category: 'CHINH_SACH_HOAN_HUY',
      scope: 'GLOBAL',
      nhaXeId: null,
      hierarchyPath: '[Quy chế] > [Hoàn vé]',
      rawContent: 'Hoàn vé trước 24h miễn phí.',
      isActive: true,
      createdAt: '2026-11-17T00:00:00Z',
      updatedAt: '2026-11-17T00:00:00Z',
    });
    serviceMock.updateKnowledgeDocument.mockResolvedValueOnce({
      id: 12,
      documentCode: 'DOC-CANCEL-12',
    });

    renderWithIntl('vi', <AiKnowledgeEditorWorkspace mode="edit" documentId={12} />);

    await waitFor(() => {
      expect(
        (screen.getByLabelText(/Tiêu đề quy chế \/ câu hỏi/i) as HTMLInputElement)
          .value,
      ).toBe('Chính sách hoàn vé');
    });

    const codeInput = screen.getByLabelText(/Mã tài liệu/i) as HTMLInputElement;
    expect(codeInput.disabled).toBe(true);
    expect(codeInput.value).toBe('DOC-CANCEL-12');

    fireEvent.change(screen.getByLabelText(/Tiêu đề quy chế \/ câu hỏi/i), {
      target: { value: 'Chính sách hoàn vé cập nhật' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Lưu & Đánh chỉ mục AI/i }));

    await waitFor(() => {
      expect(serviceMock.updateKnowledgeDocument).toHaveBeenCalledWith(
        12,
        expect.objectContaining({
          title: 'Chính sách hoàn vé cập nhật',
        }),
      );
      expect(pushMock).toHaveBeenCalledWith('/ai-knowledge/12');
    });
  });

  it('3. blocks tenant admin from editing GLOBAL policy document', async () => {
    setAdminTestSession({
      status: 'authenticated',
      session: {
        accountId: 5,
        fullName: 'Tenant Admin',
        phoneNumber: '+84900000005',
        email: 'tenant@vexgo.test',
        roles: ['NHA_XE_ADMIN'],
        permissions: ['chat:manage'],
        employee: {
          employeeId: 5,
          busCompanyId: 9,
          busCompanyCode: 'FUTA',
          busCompanyName: 'Phương Trang',
        },
        busCompanyId: 9,
      },
    });

    serviceMock.getKnowledgeDocumentDetail.mockResolvedValueOnce({
      id: 10,
      documentCode: 'DOC-GLOBAL-10',
      title: 'Quy chế chung toàn sàn',
      category: 'CHINH_SACH_HOAN_HUY',
      scope: 'GLOBAL',
      nhaXeId: null,
      hierarchyPath: '[Quy chế] > [Chung]',
      rawContent: 'Nội dung.',
      isActive: true,
      createdAt: '2026-11-17T00:00:00Z',
      updatedAt: '2026-11-17T00:00:00Z',
    });

    renderWithIntl('en', <AiKnowledgeEditorWorkspace mode="edit" documentId={10} />);

    await waitFor(() => {
      expect(
        screen.getByText('Global policy cannot be edited by operator accounts'),
      ).toBeTruthy();
    });
  });
});
