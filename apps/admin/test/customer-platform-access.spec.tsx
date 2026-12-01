// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AdminSessionGuard } from '@/features/admin-auth/components/admin-session-guard';
import { setAdminTestSession } from './admin-auth-test-session';

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/customers/101', useRouter: () => ({ replace }),
}));
vi.mock('@/features/admin-auth/services/admin-auth', async importOriginal => ({
  ...await importOriginal<typeof import('@/features/admin-auth/services/admin-auth')>(),
  initializeAdminSession: vi.fn(async () => null),
}));

describe('Platform customer route authorization', () => {
  it.each([false, true])('requires customer:read for platform detail access, granted=%s', async granted => {
    replace.mockReset();
    setAdminTestSession({ status: 'authenticated', session: {
      accountId: 1, fullName: 'Super Admin', phoneNumber: '+84900000001', email: 'admin@vexgo.test',
      roles: ['SUPER_ADMIN'], permissions: granted ? ['customer:read'] : [], employee: null, busCompanyId: null,
    } });
    render(<AdminSessionGuard><p>Chi tiết khách hàng kiểm thử</p></AdminSessionGuard>);
    if (granted) {
      expect(screen.getByText('Chi tiết khách hàng kiểm thử')).toBeTruthy();
      expect(replace).not.toHaveBeenCalled();
    } else {
      expect(screen.queryByText('Chi tiết khách hàng kiểm thử')).toBeNull();
      await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    }
  });
});
