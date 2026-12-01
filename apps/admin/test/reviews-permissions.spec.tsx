// @vitest-environment jsdom
import { render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ReviewsManagement } from '@/features/reviews/components/reviews-management';
import { setAdminTestSession } from './admin-auth-test-session';
import { useReviews } from '@/features/reviews/hooks/use-reviews';

vi.mock('@/features/super-admin-layout/components/super-admin-layout', () => ({
  SuperAdminLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/features/routes/services/route-service', () => ({ getRoutes: vi.fn(async () => ({ data: [] })) }));
vi.mock('@/features/bus-companies/services/bus-company-service', () => ({ getBusCompanies: vi.fn(async () => ({ data: [] })) }));
vi.mock('@/features/reviews/services/reviews-service', async importOriginal => ({
  ...await importOriginal<typeof import('@/features/reviews/services/reviews-service')>(),
  getAdminReviews: vi.fn(async () => ({
    data: [{
      id: 101, rating: 5, comment: 'Chuyến đi đúng giờ', createdAt: '2026-12-01T10:00:00.000Z',
      status: 'HIEN_THI', reply: null, trip: null,
      customer: { id: 11, fullName: 'Khách kiểm thử', phoneNumber: '+84900000111', email: null },
    }],
    meta: { page: 1, pageSize: 10, totalItems: 1, totalPages: 1 },
  })),
  getAdminReviewStats: vi.fn(async () => ({ data: {
    averageRating: 5, totalReviews: 1, satisfactionRate: 100, negativeCount: 0,
    hiddenCount: 0, visibleCount: 1, ratingDistribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 },
  } })),
}));

describe('Review action permissions', () => {
  it.each(['checking', 'anonymous'] as const)('does not expose moderation without an authenticated session: %s', status => {
    setAdminTestSession({ status });
    const { result } = renderHook(() => useReviews());
    expect(result.current.canModerate).toBe(false);
  });
  it.each([
    { role: 'SUPER_ADMIN', moderate: true },
    { role: 'NHA_XE_ADMIN', moderate: true },
    { role: 'NHAN_VIEN_CSKH', moderate: false },
    { role: 'SUPER_ADMIN', moderate: false },
  ])('gates reply and moderation on permission: $role moderate=$moderate', async ({ role, moderate }) => {
    const platform = role === 'SUPER_ADMIN';
    setAdminTestSession({ status: 'authenticated', session: {
      accountId: 1, fullName: 'Người kiểm thử', phoneNumber: '+84900000001', email: 'qa@example.test',
      roles: [role], permissions: ['review:read', ...(moderate ? ['review:moderate'] : [])],
      busCompanyId: platform ? null : 10,
      employee: platform ? null : { employeeId: 1, busCompanyId: 10, busCompanyCode: 'QA', busCompanyName: 'Nhà xe kiểm thử' },
    } });
    render(<ReviewsManagement />);
    expect(await screen.findByText('Khách kiểm thử')).toBeTruthy();
    const reply = screen.queryByRole('button', { name: 'Phản hồi đánh giá của Khách kiểm thử' });
    const hide = screen.queryByRole('button', { name: 'Ẩn đánh giá của Khách kiểm thử' });
    expect(Boolean(reply)).toBe(moderate);
    expect(Boolean(hide)).toBe(moderate);
  });
});
