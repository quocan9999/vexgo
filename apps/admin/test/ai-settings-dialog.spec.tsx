// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiSettingsDialog } from '@/features/ai-knowledge/components/ai-settings-dialog';
import type * as serviceModule from '@/features/ai-knowledge/services/ai-knowledge-service';
import viMessages from '@/messages/vi.json';
import enMessages from '@/messages/en.json';

const mockService = vi.hoisted(() => ({
  getAiSettings: vi.fn(),
  updateAiSettings: vi.fn(),
  reindexAllKnowledgeDocuments: vi.fn(),
}));

vi.mock('@/features/ai-knowledge/services/ai-knowledge-service', () => ({
  getAiSettings: mockService.getAiSettings,
  updateAiSettings: mockService.updateAiSettings,
  reindexAllKnowledgeDocuments: mockService.reindexAllKnowledgeDocuments,
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

function renderWithIntl(
  locale: 'vi' | 'en',
  ui: React.ReactNode,
) {
  const messages = locale === 'en' ? enMessages : viMessages;
  return render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );
}

describe('AiSettingsDialog & Settings Service (Super Admin UI)', () => {
  const mockSettings: serviceModule.AiChatbotSettings = {
    id: 1,
    idempotencyTtlDays: 7,
    leaseDurationSeconds: 60,
    contextHistoryLimit: 10,
    temperature: 0.15,
    chunkSize: 900,
    chunkOverlap: 150,
    similarityThreshold: 0.45,
    highTierThreshold: 0.7,
    topK: 5,
    denseWeight: 0.7,
    updatedAt: '2026-11-13T00:00:00Z',
  };

  beforeEach(() => {
    mockService.getAiSettings.mockReset();
    mockService.updateAiSettings.mockReset();
    mockService.reindexAllKnowledgeDocuments.mockReset();
    mockService.getAiSettings.mockResolvedValue(mockSettings);
    mockService.updateAiSettings.mockResolvedValue(mockSettings);
    mockService.reindexAllKnowledgeDocuments.mockResolvedValue({
      totalDocuments: 4,
      reindexedDocuments: 4,
      totalChunks: 15,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('1. should fetch and display operational settings and switch to RAG tab cleanly', async () => {
    renderWithIntl('vi', <AiSettingsDialog open={true} onOpenChange={vi.fn()} />);

    expect(screen.getByText('Cấu hình Hệ thống Chatbot AI & RAG')).toBeDefined();

    await waitFor(() => {
      const ttlInput = document.querySelector('#idempotencyTtlDays') as HTMLInputElement;
      expect(ttlInput).not.toBeNull();
      expect(ttlInput.value).toBe('7');
    });

    expect((document.querySelector('#leaseDurationSeconds') as HTMLInputElement).value).toBe('60');
    expect((document.querySelector('#contextHistoryLimit') as HTMLInputElement).value).toBe('10');
    expect((document.querySelector('#temperature') as HTMLInputElement).value).toBe('0.15');

    // Switch to RAG tab
    fireEvent.click(screen.getByRole('tab', { name: /Phân đoạn & Truy xuất RAG/i }));

    await waitFor(() => {
      const chunkInput = document.querySelector('#chunkSize') as HTMLInputElement;
      expect(chunkInput).not.toBeNull();
      expect(chunkInput.value).toBe('900');
    });

    expect((document.querySelector('#chunkOverlap') as HTMLInputElement).value).toBe('150');
    expect((document.querySelector('#similarityThreshold') as HTMLInputElement).value).toBe('0.45');
    expect((document.querySelector('#highTierThreshold') as HTMLInputElement).value).toBe('0.7');
    expect((document.querySelector('#topK') as HTMLInputElement).value).toBe('5');
    expect((document.querySelector('#denseWeight') as HTMLInputElement).value).toBe('0.7');
  });

  it('2. should open info explainer dialog for settings and for Re-index All action', async () => {
    renderWithIntl('vi', <AiSettingsDialog open={true} onOpenChange={vi.fn()} />);

    await waitFor(() => {
      expect(document.querySelector('#idempotencyTtlDays')).not.toBeNull();
    });

    fireEvent.click(screen.getByRole('tab', { name: /Phân đoạn & Truy xuất RAG/i }));

    await waitFor(() => {
      expect(
        screen.getByLabelText('Xem giải thích về đánh chỉ mục lại toàn bộ'),
      ).toBeDefined();
    });

    fireEvent.click(screen.getByLabelText('Xem giải thích về đánh chỉ mục lại toàn bộ'));

    await waitFor(() => {
      expect(screen.getByText('Thông số này là gì?')).toBeDefined();
      expect(screen.getByText(/Khi nào cần điều chỉnh\?/i)).toBeDefined();
      expect(screen.getByText(/Đã hiểu/i)).toBeDefined();
    });

    fireEvent.click(screen.getByText('Đã hiểu'));
    await waitFor(() => {
      expect(screen.queryByText('Thông số này là gì?')).toBeNull();
    });
  });

  it('3. should show reminder banner on chunk edits and trigger reindexAllKnowledgeDocuments', async () => {
    renderWithIntl('vi', <AiSettingsDialog open={true} onOpenChange={vi.fn()} />);

    await waitFor(() => {
      expect(document.querySelector('#idempotencyTtlDays')).not.toBeNull();
    });

    fireEvent.click(screen.getByRole('tab', { name: /Phân đoạn & Truy xuất RAG/i }));

    await waitFor(() => {
      expect(document.querySelector('#chunkSize')).not.toBeNull();
    });

    const chunkInput = document.querySelector('#chunkSize') as HTMLInputElement;
    fireEvent.change(chunkInput, { target: { value: '1100' } });

    expect(
      screen.getByText(/Bạn vừa thay đổi kích thước đoạn/i),
    ).toBeDefined();

    const reindexBtn = screen.getByRole('button', { name: /^Đánh chỉ mục lại toàn bộ$/i });
    fireEvent.click(reindexBtn);

    await waitFor(() => {
      expect(mockService.reindexAllKnowledgeDocuments).toHaveBeenCalledTimes(1);
    });
  });

  it('4. should reject invalid chunkOverlap >= chunkSize and submit valid 10-field payload', async () => {
    const onOpenChange = vi.fn();
    renderWithIntl('vi', <AiSettingsDialog open={true} onOpenChange={onOpenChange} />);

    await waitFor(() => {
      expect(document.querySelector('#idempotencyTtlDays')).not.toBeNull();
    });

    fireEvent.click(screen.getByRole('tab', { name: /Phân đoạn & Truy xuất RAG/i }));

    await waitFor(() => {
      expect(document.querySelector('#chunkOverlap')).not.toBeNull();
    });

    fireEvent.change(document.querySelector('#chunkSize') as HTMLInputElement, {
      target: { value: '400' },
    });
    fireEvent.change(document.querySelector('#chunkOverlap') as HTMLInputElement, {
      target: { value: '450' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Lưu cấu hình/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Độ gối đầu \(Chunk Overlap\) phải nhỏ hơn kích thước mỗi đoạn/i),
      ).toBeDefined();
    });
    expect(mockService.updateAiSettings).not.toHaveBeenCalled();

    // Fix chunkSize and chunkOverlap back to valid values and save
    fireEvent.change(document.querySelector('#chunkSize') as HTMLInputElement, {
      target: { value: '900' },
    });
    fireEvent.change(document.querySelector('#chunkOverlap') as HTMLInputElement, {
      target: { value: '200' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Lưu cấu hình/i }));

    await waitFor(() => {
      expect(mockService.updateAiSettings).toHaveBeenCalledWith({
        idempotencyTtlDays: 7,
        leaseDurationSeconds: 60,
        contextHistoryLimit: 10,
        temperature: 0.15,
        chunkSize: 900,
        chunkOverlap: 200,
        similarityThreshold: 0.45,
        highTierThreshold: 0.7,
        topK: 5,
        denseWeight: 0.7,
      });
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  it('5. should render translated English copy when locale is en', async () => {
    renderWithIntl('en', <AiSettingsDialog open={true} onOpenChange={vi.fn()} />);

    expect(screen.getByText('AI Chatbot & RAG Configuration')).toBeDefined();

    await waitFor(() => {
      expect(document.querySelector('#idempotencyTtlDays')).not.toBeNull();
    });

    fireEvent.click(screen.getByRole('tab', { name: /Chunking & RAG Retrieval/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Re-index All Documents$/i })).toBeDefined();
    });
  });
});
