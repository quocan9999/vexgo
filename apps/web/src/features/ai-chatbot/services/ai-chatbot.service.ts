import type {
  ChatbotMessageResponse,
  AiSuggestionItem,
} from '../types/ai-chatbot.types.js';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

type ChatRequestOptions = { accessToken?: string | null; signal?: AbortSignal };
class ChatbotHttpError extends Error {
  constructor(readonly status: number) { super(`Yêu cầu AI thất bại (HTTP ${status})`); }
}
export function canRecoverAiRequest(error: unknown): boolean {
  return !(error instanceof ChatbotHttpError && [400, 401, 403, 404, 422, 429].includes(error.status));
}
async function requestJson(path: string, init: RequestInit, options: ChatRequestOptions, timeoutMs: number) {
  const signal = options.signal
    ? AbortSignal.any([options.signal, AbortSignal.timeout(timeoutMs)])
    : AbortSignal.timeout(timeoutMs);
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init, signal,
    headers: { ...init.headers, ...(options.accessToken ? { Authorization: `Bearer ${options.accessToken}` } : {}) },
  });
  if (!response.ok) throw new ChatbotHttpError(response.status);
  const json = await response.json();
  return json.data || json;
}

function recoveryDelay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => { clearTimeout(timer); signal?.removeEventListener('abort', finish); resolve(); };
    const timer = setTimeout(finish, ms);
    signal?.addEventListener('abort', finish, { once: true });
    if (signal?.aborted) finish();
  });
}

export const aiChatbotService = {
  /**
   * Gửi tin nhắn tới API Trợ lý ảo AI
   */
  async sendMessage(payload: {
    message: string;
    sessionToken?: string;
    nhaXeId?: number;
    requestId?: string;
    recoveryKey?: string;
  }, options: ChatRequestOptions = {}): Promise<ChatbotMessageResponse> {
    return await requestJson('/ai-chatbot/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }, options, 15_000) as ChatbotMessageResponse;
  },

  async recoverMessage(requestId: string, recoveryKey: string, options: ChatRequestOptions = {}): Promise<ChatbotMessageResponse | null> {
    const deadline = Date.now() + 30_000;
    while (!options.signal?.aborted && Date.now() < deadline) {
      try {
        const payload = await requestJson(`/ai-chatbot/requests/${encodeURIComponent(requestId)}`, {
          headers: { 'x-recovery-key': recoveryKey },
        }, options, Math.min(5_000, Math.max(1, deadline - Date.now())));
        if (payload?.status === 'COMPLETED' && payload.result) return payload.result as ChatbotMessageResponse;
        if (payload?.status !== 'PROCESSING') return null;
      } catch (error) {
        if (options.signal?.aborted || !canRecoverAiRequest(error)) return null;
      }
      await recoveryDelay(Math.min(1_500, Math.max(0, deadline - Date.now())), options.signal);
    }
    return null;
  },

  /**
   * Lấy danh sách câu hỏi gợi ý nhanh mặc định
   */
  async getSuggestions(): Promise<AiSuggestionItem[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/ai-chatbot/suggestions`);
      if (res.ok) {
        const json = await res.json();
        return (json.data || json) as AiSuggestionItem[];
      }
    } catch {
      // Fallback nếu mạng lỗi
    }
    return [
      {
        id: '1',
        category: 'CHINH_SACH',
        question: 'Chính sách hoàn hủy vé thế nào?',
        description: 'Biểu phí hủy vé theo thời gian',
      },
      {
        id: '2',
        category: 'QUY_DINH',
        question: 'Quy định hành lý mang theo ra sao?',
        description: 'Hành lý xách tay và ký gửi',
      },
      {
        id: '3',
        category: 'TIM_CHUYEN',
        question: 'Tìm chuyến xe từ TP.HCM đi Đà Lạt',
        description: 'Tra cứu chuyến xe hôm nay',
      },
      {
        id: '4',
        category: 'UU_DAI',
        question: 'Các mã khuyến mãi đang áp dụng?',
        description: 'Mã giảm giá đặt vé hiện hành',
      },
    ];
  },

  /**
   * Khôi phục lịch sử tin nhắn của phiên
   */
  async getSessionHistory(sessionToken: string, options: ChatRequestOptions = {}) {
    return await requestJson(`/ai-chatbot/sessions/${encodeURIComponent(sessionToken)}/messages`, {}, options, 10_000);
  },

  /**
   * Chuyển giao phiên hội thoại AI sang nhân viên CSKH nhà xe
   */
  async handoffToSupport(
    sessionToken: string,
    payload: {
      nhaXeId: number;
      requestId: string;
      clientNote?: string;
    },
    token?: string,
  ): Promise<{ conversationId: number; status: string; created: boolean }> {
    const res = await fetch(
      `${API_BASE_URL}/ai-chatbot/sessions/${encodeURIComponent(sessionToken)}/handoff`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      },
    );

    if (!res.ok) {
      const errJson = await res.json().catch(() => null);
      throw new Error(
        errJson?.message || `Chuyển giao thất bại (HTTP ${res.status})`,
      );
    }

    const json = await res.json();
    return (json.data || json) as {
      conversationId: number;
      status: string;
      created: boolean;
    };
  },
};
