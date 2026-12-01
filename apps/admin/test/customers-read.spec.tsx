// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CustomersManagement } from '@/features/customers/components/customers-management';
import { CustomerWorkspace } from '@/features/customers/components/customer-workspace';
import { setAdminTestSession, setEmployeeAdminTestSession } from './admin-auth-test-session';

const pushMock = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/customers',
  useRouter: () => ({ replace: vi.fn(), push: pushMock }),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

const mockCustomerSummary = {
  customerId: 101,
  customerCode: 'KH000101',
  fullName: 'Nguyễn Văn A',
  phoneNumber: '+84901234567',
  email: 'nguyenvana@example.com',
  dateOfBirth: '15-05-1995',
  gender: 'NAM',
  address: '123 Đường Lê Lợi, TP.HCM',
  citizenId: '079195000001',
  loyaltyPoints: 150,
  account: {
    accountId: 201,
    status: 'HOAT_DONG',
    phoneVerified: true,
  },
  createdAt: '2026-09-01T08:30:00.000Z',
  updatedAt: '2026-09-02T08:30:00.000Z',
};

const mockCustomerDetail = {
  customerId: 101,
  customerCode: 'KH000101',
  fullName: 'Nguyễn Văn A',
  phoneNumber: '+84901234567',
  email: 'nguyenvana@example.com',
  dateOfBirth: '15-05-1995',
  gender: 'NAM',
  address: '123 Đường Lê Lợi, TP.HCM',
  citizenId: '079195000001',
  loyaltyPoints: 150,
  account: {
    accountId: 201,
    status: 'HOAT_DONG',
    phoneVerified: true,
    createdAt: '2026-09-01T08:30:00.000Z',
    updatedAt: '2026-09-02T08:30:00.000Z',
  },
  createdAt: '2026-09-01T08:30:00.000Z',
  updatedAt: '2026-09-02T08:30:00.000Z',
};

function response(body: unknown, ok = true, status = ok ? 200 : 500): Response {
  return {
    ok,
    status,
    json: async () => body,
  } as Response;
}

function installApi(options: {
  customers?: typeof mockCustomerSummary[];
  totalItems?: number;
  totalPages?: number;
  detailCustomer?: typeof mockCustomerDetail;
  error?: boolean;
} = {}) {
  setEmployeeAdminTestSession(['customer:read', 'customer:update_status']);
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://localhost:4003');

  const requests: { url: string; method: string }[] = [];

  const mockFetch = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    requests.push({ url, method });

    if (options.error) {
      return response({ message: 'Lỗi tải dữ liệu khách hàng từ máy chủ.' }, false, 500);
    }

    if (url.includes('/api/v1/customers/101/status')) {
      const payload = init?.body ? JSON.parse(String(init.body)) : {};
      return response({
        data: {
          customerId: 101,
          accountStatus: payload.status,
          updatedAt: '2026-11-02T02:00:00.000Z',
          message: 'Cập nhật trạng thái tài khoản thành công.',
        },
      });
    }

    if (url.includes('/api/v1/customers/101/transactions')) {
      return response({
        data: [],
        meta: {
          page: 1,
          pageSize: 10,
          totalItems: 0,
          totalPages: 0,
        },
      });
    }

    if (url.includes('/api/v1/customers/101')) {
      return response({ data: options.detailCustomer ?? mockCustomerDetail });
    }

    if (url.includes('/api/v1/customers')) {
      const customers = options.customers ?? [mockCustomerSummary];
      return response({
        data: customers,
        meta: {
          page: 1,
          pageSize: 10,
          totalItems: options.totalItems ?? customers.length,
          totalPages:
            options.totalPages ??
            ((options.totalItems ?? customers.length) === 0 ? 0 : 1),
        },
      });
    }

    return response({}, false, 404);
  });

  vi.stubGlobal('fetch', mockFetch);
  return { requests };
}

describe('Customer Directory & Detail (/customers)', () => {
  beforeAll(() => {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      value(this: HTMLDialogElement) {
        (this as HTMLDialogElement & { returnFocusTo?: Element | null }).returnFocusTo = document.activeElement;
        this.setAttribute('open', '');
      },
    });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute('open');
        const returnFocusTo = (this as HTMLDialogElement & { returnFocusTo?: Element | null }).returnFocusTo;
        if (returnFocusTo instanceof HTMLElement) returnFocusTo.focus();
        this.dispatchEvent(new Event('close'));
      },
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    pushMock.mockClear();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('renders customer list and result summary without mutation actions', async () => {
    installApi();
    render(<CustomersManagement />);

    expect((await screen.findAllByText('KH000101')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Nguyễn Văn A').length).toBeGreaterThan(0);
    expect(screen.getAllByText('+84901234567').length).toBeGreaterThan(0);
    expect(screen.getAllByText('nguyenvana@example.com').length).toBeGreaterThan(0);
    expect(screen.getAllByText('150').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Đang hoạt động').length).toBeGreaterThan(0);

    // Verify result count summary
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toMatch(/1–1.*1/);

    // Verify Read-Management boundary: NO create button, NO edit button, NO status toggle
    expect(screen.queryByRole('button', { name: /thêm/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /tạo/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /chỉnh sửa/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /khóa/i })).toBeNull();
  });

  it('shows empty state when no customers are returned', async () => {
    installApi({ customers: [], totalItems: 0 });
    render(<CustomersManagement />);

    expect(
      await screen.findByText('Chưa có khách hàng nào trong hệ thống nhà xe.'),
    ).toBeTruthy();
  });

  it('shows filtered empty state and allows resetting filters', async () => {
    installApi({ customers: [], totalItems: 0 });
    render(<CustomersManagement />);

    const searchInput = screen.getByPlaceholderText('Tìm theo mã, tên, SĐT, email...');
    fireEvent.change(searchInput, { target: { value: 'KhôngTồnTại' } });

    expect(
      await screen.findByText('Không tìm thấy khách hàng phù hợp với bộ lọc.'),
    ).toBeTruthy();

    const resetButton = screen.getByRole('button', { name: 'Đặt lại bộ lọc' });
    fireEvent.click(resetButton);

    expect((searchInput as HTMLInputElement).value).toBe('');
  });

  it('shows error panel on API failure and allows retry', async () => {
    installApi({ error: true });
    render(<CustomersManagement />);

    expect(
      await screen.findByText('Lỗi tải dữ liệu khách hàng từ máy chủ.'),
    ).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();

    const retryButton = screen.getByRole('button', { name: 'Thử lại' });
    expect(retryButton).toBeTruthy();
  });

  it('navigates to customer detail page upon clicking detail action', async () => {
    installApi();
    render(<CustomersManagement />);

    const detailButtons = await screen.findAllByRole('button', { name: /xem chi tiết/i });
    expect(detailButtons.length).toBeGreaterThan(0);
    expect(detailButtons[0].getAttribute('href')).toBe('/customers/101');

    fireEvent.click(detailButtons[0]);
    expect(pushMock).toHaveBeenCalledWith('/customers/101');
  });

  it('supports sorting columns with accessible aria-sort direction', async () => {
    installApi();
    render(<CustomersManagement />);

    const codeHeader = await screen.findByRole('columnheader', { name: /mã kh/i });
    expect(codeHeader.getAttribute('aria-sort')).toBe('ascending');

    // Click to toggle sort
    const sortBtn = within(codeHeader).getByRole('button');
    fireEvent.click(sortBtn);

    await waitFor(() => {
      const updatedHeader = screen.getByRole('columnheader', { name: /mã kh/i });
      expect(updatedHeader.getAttribute('aria-sort')).toBe('descending');
    });
  });

  it('allows locking customer account with reason and date validation from detail workspace', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-01T00:00:00.000Z'));
    const { requests } = installApi();
    render(<CustomerWorkspace customerId={101} />);

    // Wait for customer to load
    expect(await screen.findByText('KH000101')).toBeTruthy();

    // Find and click 'Khóa tài khoản' button
    const lockBtn = screen.getByRole('button', { name: 'Khóa tài khoản' });
    fireEvent.click(lockBtn);

    // Dialog appears
    const confirmDialog = await screen.findByRole('alertdialog');
    expect(confirmDialog).toBeTruthy();
    expect(within(confirmDialog).getByText('Khóa tài khoản khách hàng?')).toBeTruthy();

    // Try submitting without date/reason when default is TAM_KHOA
    const submitBtn = within(confirmDialog).getByRole('button', { name: 'Xác nhận khóa tài khoản' });
    fireEvent.click(submitBtn);

    expect(await within(confirmDialog).findByText('Vui lòng chọn ngày hết hạn tạm khóa.')).toBeTruthy();

    // Select future date for temporary lock
    const dateInput = within(confirmDialog).getByLabelText(/Tạm khóa đến ngày/i);
    fireEvent.change(dateInput, { target: { value: '2026-11-20' } });

    // Enter optional reason and submit
    const reasonTextarea = within(confirmDialog).getByLabelText(/Lý do khóa/i);
    fireEvent.change(reasonTextarea, { target: { value: 'Gian lận mã giảm giá nhiều lần' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });

    // Verify PATCH request was made with correct payload
    const patchReq = requests.find((r) => r.method === 'PATCH');
    expect(patchReq).toBeTruthy();
    expect(patchReq?.url).toContain('/api/v1/customers/101/status');
  });

  it('does not offer a permanent global account lock to tenant staff', async () => {
    const { requests } = installApi();
    render(<CustomerWorkspace customerId={101} />);
    expect(await screen.findByText('KH000101')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Khóa tài khoản' }));
    const confirmDialog = await screen.findByRole('alertdialog');
    expect(within(confirmDialog).queryByRole('radio', { name: 'Khóa vĩnh viễn' })).toBeNull();
    expect(within(confirmDialog).getByLabelText(/Tạm khóa đến ngày/i)).toBeTruthy();
    expect(requests.some(request => request.method === 'PATCH')).toBe(false);
  });

  it('allows an authorized Super Admin to permanently lock without a date', async () => {
    const { requests } = installApi();
    setAdminTestSession({
      status: 'authenticated',
      session: {
        accountId: 1, fullName: 'Super Admin', phoneNumber: '+84900000001', email: 'admin@vexgo.test',
        roles: ['SUPER_ADMIN'], permissions: ['customer:read', 'customer:update_status'],
        employee: null, busCompanyId: null,
      },
    });
    render(<CustomerWorkspace customerId={101} />);

    expect(await screen.findByText('KH000101')).toBeTruthy();

    const lockBtn = screen.getByRole('button', { name: 'Khóa tài khoản' });
    fireEvent.click(lockBtn);

    const confirmDialog = await screen.findByRole('alertdialog');

    // Switch to permanent lock
    const permanentRadio = within(confirmDialog).getByRole('radio', { name: 'Khóa vĩnh viễn' });
    fireEvent.click(permanentRadio);

    // Date input should not be visible
    expect(within(confirmDialog).queryByLabelText(/Tạm khóa đến ngày/i)).toBeNull();

    // Enter reason and submit
    const reasonTextarea = within(confirmDialog).getByLabelText(/Lý do khóa/i);
    fireEvent.change(reasonTextarea, { target: { value: 'Vi phạm nghiêm trọng chính sách bảo mật' } });

    const submitBtn = within(confirmDialog).getByRole('button', { name: 'Xác nhận khóa tài khoản' });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });

    const patchReq = requests.find((r) => r.method === 'PATCH');
    expect(patchReq).toBeTruthy();
    const patchOptions = vi.mocked(globalThis.fetch).mock.calls.find(([, options]) => options?.method === 'PATCH')?.[1];
    expect(JSON.parse(String(patchOptions?.body))).toEqual({
      status: 'BI_KHOA', reason: 'Vi phạm nghiêm trọng chính sách bảo mật',
    });
  });
});
