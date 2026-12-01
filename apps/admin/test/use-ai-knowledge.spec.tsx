// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAiKnowledge } from '@/features/ai-knowledge/hooks/use-ai-knowledge';

const mockService = vi.hoisted(() => ({
  getKnowledgeDocuments: vi.fn(),
  createKnowledgeDocument: vi.fn(),
  updateKnowledgeDocument: vi.fn(),
  deleteKnowledgeDocument: vi.fn(),
  toggleKnowledgeDocumentStatus: vi.fn(),
}));

vi.mock('@/features/ai-knowledge/services/ai-knowledge-service', () => ({
  getKnowledgeDocuments: mockService.getKnowledgeDocuments,
  createKnowledgeDocument: mockService.createKnowledgeDocument,
  updateKnowledgeDocument: mockService.updateKnowledgeDocument,
  deleteKnowledgeDocument: mockService.deleteKnowledgeDocument,
  toggleKnowledgeDocumentStatus: mockService.toggleKnowledgeDocumentStatus,
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('useAiKnowledge filter state transitions', () => {
  beforeEach(() => {
    mockService.getKnowledgeDocuments.mockReset();
    mockService.getKnowledgeDocuments.mockResolvedValue({
      data: [
        {
          id: 1,
          documentCode: 'DOC-1',
          title: 'Quy định hành lý',
          category: 'QUY_DINH_HANH_LY',
          scope: 'GLOBAL',
          nhaXeId: null,
          hierarchyPath: '[Quy chế] > [Hành lý]',
          rawContent: 'Nội dung',
          isActive: true,
          createdAt: '2026-11-17T00:00:00Z',
          updatedAt: '2026-11-17T00:00:00Z',
          _count: { chunks: 1 },
        },
      ],
      meta: {
        page: 1,
        pageSize: 10,
        totalItems: 1,
        totalPages: 1,
      },
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('does not hang in loading=true when re-selecting the already-active "All" filter or same page', async () => {
    const { result } = renderHook(() => useAiKnowledge({ isTenantScope: false }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(mockService.getKnowledgeDocuments).toHaveBeenCalledTimes(1);

    // Re-selecting category='' / isActive='' / scope='GLOBAL' / page=1 must not set loading=true without refetching
    act(() => {
      result.current.setCategory('');
      result.current.setIsActive('');
      result.current.setScope('GLOBAL');
      result.current.setPage(1);
    });

    expect(result.current.loading).toBe(false);
    expect(mockService.getKnowledgeDocuments).toHaveBeenCalledTimes(1);

    // Selecting a new category and then switching back to '' refetches and resolves cleanly
    act(() => {
      result.current.setCategory('VAN_CHUYEN_HANG_HOA');
    });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(mockService.getKnowledgeDocuments).toHaveBeenCalledTimes(2);

    act(() => {
      result.current.setCategory('');
    });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(mockService.getKnowledgeDocuments).toHaveBeenCalledTimes(3);
  });
});
