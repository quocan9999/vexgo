// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAdminAccounts } from '@/features/admin-accounts/hooks/use-admin-accounts';
import { useBusCompanies } from '@/features/bus-companies/hooks/use-bus-companies';
import { useCustomerShipments } from '@/features/customers/hooks/use-customer-shipments';
import { useCustomerTickets } from '@/features/customers/hooks/use-customer-tickets';
import { useCustomerTransactions } from '@/features/customers/hooks/use-customer-transactions';
import { useCustomers } from '@/features/customers/hooks/use-customers';
import { useFarePrices } from '@/features/fare-prices/hooks/use-fare-prices';
import { usePromotions } from '@/features/promotions/hooks/use-promotions';
import { useRoutes } from '@/features/routes/hooks/use-routes';
import { useShipments } from '@/features/shipments/hooks/use-shipments';
import { useTrips } from '@/features/trips/hooks/use-trips';
import { useVehicleTypes } from '@/features/vehicle-types/hooks/use-vehicle-types';
import { useVehicles } from '@/features/vehicles/hooks/use-vehicles';

const mocks = vi.hoisted(() => ({
  getAdminAccounts: vi.fn(),
  getBusCompanies: vi.fn(),
  getCustomers: vi.fn(),
  getCustomerShipments: vi.fn(),
  getCustomerTickets: vi.fn(),
  getCustomerTransactions: vi.fn(),
  getFarePrices: vi.fn(),
  getPromotions: vi.fn(),
  getRoutes: vi.fn(),
  getShipments: vi.fn(),
  getTrips: vi.fn(),
  getVehicleTypes: vi.fn(),
  getVehicles: vi.fn(),
}));

vi.mock('@/features/admin-accounts/services/admin-account-service', () => ({
  getAdminAccounts: mocks.getAdminAccounts,
}));
vi.mock('@/features/bus-companies/services/bus-company-service', () => ({
  getBusCompanies: mocks.getBusCompanies,
}));
vi.mock('@/features/customers/services/customer-service', () => ({
  getCustomers: mocks.getCustomers,
  getCustomerShipments: mocks.getCustomerShipments,
  getCustomerTickets: mocks.getCustomerTickets,
  getCustomerTransactions: mocks.getCustomerTransactions,
}));
vi.mock('@/features/fare-prices/services/fare-price-service', () => ({
  getFarePrices: mocks.getFarePrices,
}));
vi.mock('@/features/promotions/services/promotion-service', () => ({
  getPromotions: mocks.getPromotions,
}));
vi.mock('@/features/routes/services/route-service', () => ({
  getRoutes: mocks.getRoutes,
}));
vi.mock('@/features/shipments/services/shipment-service', () => ({
  getShipments: mocks.getShipments,
}));
vi.mock('@/features/trips/services/trip-service', () => ({
  getTrips: mocks.getTrips,
}));
vi.mock('@/features/vehicle-types/services/vehicle-type-service', () => ({
  getVehicleTypes: mocks.getVehicleTypes,
}));
vi.mock('@/features/vehicles/services/vehicle-service', () => ({
  getVehicles: mocks.getVehicles,
}));

const emptyPage = {
  data: [],
  meta: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
};

beforeEach(() => {
  for (const fn of Object.values(mocks)) {
    fn.mockReset();
    fn.mockResolvedValue(emptyPage);
  }
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('Admin data-fetching hooks guard against stale loading state (Lớp 2)', () => {
  it('useAdminAccounts guards unchanged filters, page, date range objects, and whitespace search', async () => {
    const { result } = renderHook(() => useAdminAccounts());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mocks.getAdminAccounts).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.updateStatus('');
      result.current.updateStatus('UNKNOWN_INVALID');
      result.current.updateBusCompany('');
      result.current.updateRole('');
      result.current.updateCreatedDateRange(null);
      result.current.changePage(1);
      result.current.updateSearch('   ');
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 350));
    });

    expect(result.current.loading).toBe(false);
    expect(mocks.getAdminAccounts).toHaveBeenCalledTimes(1);

    // Date range new object with identical from/to after setting a range must not stick loading
    act(() =>
      result.current.updateCreatedDateRange({
        from: '2026-01-01',
        to: '2026-01-31',
      }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mocks.getAdminAccounts).toHaveBeenCalledTimes(2);

    act(() =>
      result.current.updateCreatedDateRange({
        from: '2026-01-01',
        to: '2026-01-31',
      }),
    );
    expect(result.current.loading).toBe(false);
    expect(mocks.getAdminAccounts).toHaveBeenCalledTimes(2);
  });

  it('useBusCompanies, useRoutes, useFarePrices, usePromotions ignore idempotent filters & whitespace search', async () => {
    const bus = renderHook(() => useBusCompanies());
    const routes = renderHook(() => useRoutes());
    const fares = renderHook(() => useFarePrices());
    const promos = renderHook(() => usePromotions());

    await waitFor(() => {
      expect(bus.result.current.loading).toBe(false);
      expect(routes.result.current.loading).toBe(false);
      expect(fares.result.current.loading).toBe(false);
      expect(promos.result.current.loading).toBe(false);
    });

    act(() => {
      bus.result.current.updateFilters('');
      bus.result.current.updateCreatedDateRange(null);
      bus.result.current.changePage(1);
      bus.result.current.updateSearch('   ');

      routes.result.current.updateStatus('');
      routes.result.current.updateStatus('INVALID');
      routes.result.current.changePage(1);
      routes.result.current.updateSearch('   ');

      fares.result.current.updateRoute('');
      fares.result.current.updateVehicleType('');
      fares.result.current.updateStatus('');
      fares.result.current.updateEffectiveState('');
      fares.result.current.changePage(1);
      fares.result.current.updateSearch('   ');
      fares.result.current.resetFilters();

      promos.result.current.updateStatus('');
      promos.result.current.updateDateRange(null);
      promos.result.current.changePage(1);
      promos.result.current.updateSearch('   ');
      promos.result.current.resetFilters();
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 350));
    });

    expect(bus.result.current.loading).toBe(false);
    expect(routes.result.current.loading).toBe(false);
    expect(fares.result.current.loading).toBe(false);
    expect(promos.result.current.loading).toBe(false);
    expect(mocks.getBusCompanies).toHaveBeenCalledTimes(1);
    expect(mocks.getRoutes).toHaveBeenCalledTimes(1);
    expect(mocks.getFarePrices).toHaveBeenCalledTimes(1);
    expect(mocks.getPromotions).toHaveBeenCalledTimes(1);
  });

  it('useTrips, useVehicles, useVehicleTypes ignore unchanged filters and aborted search keystrokes', async () => {
    const trips = renderHook(() => useTrips());
    const vehicles = renderHook(() => useVehicles());
    const vehicleTypes = renderHook(() => useVehicleTypes());

    await waitFor(() => {
      expect(trips.result.current.loading).toBe(false);
      expect(vehicles.result.current.loading).toBe(false);
      expect(vehicleTypes.result.current.loading).toBe(false);
    });

    // Simulate typing quickly then backspacing before 300ms debounce commits
    act(() => {
      vehicles.result.current.updateSearch('a');
      vehicleTypes.result.current.updateSearch('a');
      trips.result.current.updateSearch('a');
    });
    act(() => {
      vehicles.result.current.updateSearch('');
      vehicleTypes.result.current.updateSearch('');
      trips.result.current.updateSearch('');
      trips.result.current.updateStatus('');
      trips.result.current.updateRouteId('');
      trips.result.current.updateVehicleId('');
      trips.result.current.updateDepartureDate('');
      trips.result.current.updateDepartureDateRange(null);
      trips.result.current.updateOrigin('');
      trips.result.current.updateDestination('');
      trips.result.current.updateTimeRange('');
      trips.result.current.changePage(1);
      vehicles.result.current.updateFilters({ status: '', vehicleTypeId: '' });
      vehicles.result.current.changePage(1);
      vehicleTypes.result.current.changePage(1);
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 350));
    });

    expect(trips.result.current.loading).toBe(false);
    expect(vehicles.result.current.loading).toBe(false);
    expect(vehicleTypes.result.current.loading).toBe(false);
    expect(mocks.getTrips).toHaveBeenCalledTimes(1);
    expect(mocks.getVehicles).toHaveBeenCalledTimes(1);
    expect(mocks.getVehicleTypes).toHaveBeenCalledTimes(1);
  });

  it('useCustomers, useShipments, and customer detail hooks guard status, sortDirection, resetFilters, and trailing-space search', async () => {
    const customers = renderHook(() => useCustomers());
    const shipments = renderHook(() => useShipments());
    const custShipments = renderHook(() => useCustomerShipments(5));
    const custTickets = renderHook(() => useCustomerTickets(5));
    const custTransactions = renderHook(() => useCustomerTransactions(5));

    await waitFor(() => {
      expect(customers.result.current.loading).toBe(false);
      expect(shipments.result.current.loading).toBe(false);
      expect(custShipments.result.current.loading).toBe(false);
      expect(custTickets.result.current.loading).toBe(false);
      expect(custTransactions.result.current.loading).toBe(false);
    });

    act(() => {
      customers.result.current.setAccountStatus('');
      customers.result.current.setPage(1);
      customers.result.current.setSearchInput('   ');
      customers.result.current.resetFilters();

      shipments.result.current.setStatus('');
      shipments.result.current.setSortDirection('desc');
      shipments.result.current.setPage(1);
      shipments.result.current.setSearchInput('   ');
      shipments.result.current.resetFilters();

      custShipments.result.current.setSortDirection('desc');
      custShipments.result.current.setPage(1);
      custShipments.result.current.setSearchInput('   ');

      custTickets.result.current.setSortDirection('desc');
      custTickets.result.current.setPage(1);
      custTickets.result.current.setSearchInput('   ');

      custTransactions.result.current.setPage(1);
      custTransactions.result.current.setSearchInput('   ');
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 350));
    });

    expect(customers.result.current.loading).toBe(false);
    expect(shipments.result.current.loading).toBe(false);
    expect(custShipments.result.current.loading).toBe(false);
    expect(custTickets.result.current.loading).toBe(false);
    expect(custTransactions.result.current.loading).toBe(false);

    // Search "abc" then edit to "abc " (trailing space) -> must not trigger extra fetch or stick loading
    act(() => customers.result.current.setSearchInput('abc'));
    await waitFor(() => expect(mocks.getCustomers).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(customers.result.current.loading).toBe(false));

    act(() => customers.result.current.setSearchInput('abc '));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 350));
    });
    expect(customers.result.current.loading).toBe(false);
    expect(mocks.getCustomers).toHaveBeenCalledTimes(2);
  });
});
