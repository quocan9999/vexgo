'use client';

import { useEffect, useState } from 'react';
import {
  ADMIN_ACCOUNT_STATUSES,
  type AdminAccountListQuery,
  type AdminAccountSortKey,
  type AdminAccountStatus,
  type AdminAccountSortDirection,
  type PaginatedAdminAccounts,
} from '../types/admin-account';
import { getAdminAccounts } from '../services/admin-account-service';
import {
  isSameDateRange,
  type DateRangeValue,
} from '@/components/data-filters/data-filters';
import { useDebouncedSearch } from '@/hooks/use-debounced-search';
import {
  TENANT_RBAC_ROLE_NAMES,
  type TenantRbacRoleName,
} from '@/features/tenant-rbac/types/tenant-rbac';

const PAGE_SIZE = 10;

export function useAdminAccounts() {
  const [accountPage, setAccountPage] = useState<PaginatedAdminAccounts | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const { searchInput, search, setSearchInput } = useDebouncedSearch(() => {
    setLoading(true);
    setError(null);
    setPage(1);
  });
  const [sortBy, setSortBy] = useState<AdminAccountSortKey>('createdAt');
  const [sortDirection, setSortDirection] =
    useState<AdminAccountSortDirection>('desc');
  const [status, setStatus] = useState<AdminAccountStatus | ''>('');
  const [busCompanyId, setBusCompanyId] = useState<number | undefined>();
  const [roleName, setRoleName] = useState<TenantRbacRoleName | ''>('');
  const [createdDateRange, setCreatedDateRange] =
    useState<DateRangeValue | null>(null);
  const [refreshCount, setRefreshCount] = useState(0);

  const createdFrom = createdDateRange?.from;
  const createdTo = createdDateRange?.to;

  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    const query: AdminAccountListQuery = {
      page,
      pageSize: PAGE_SIZE,
      search,
      sortBy,
      sortDirection,
      ...(status ? { status } : {}),
      ...(busCompanyId !== undefined ? { busCompanyId } : {}),
      ...(roleName ? { roleName } : {}),
      ...(createdFrom || createdTo
        ? {
            createdFrom,
            createdTo,
          }
        : {}),
    };

    getAdminAccounts(query, controller.signal)
      .then((data) => {
        if (current) setAccountPage(data);
      })
      .catch((requestError: unknown) => {
        if (current && !controller.signal.aborted) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Unable to load admin accounts.',
          );
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });

    return () => {
      current = false;
      controller.abort();
    };
  }, [
    busCompanyId,
    createdFrom,
    createdTo,
    page,
    refreshCount,
    roleName,
    search,
    sortBy,
    sortDirection,
    status,
  ]);

  function updateSearch(value: string) {
    setError(null);
    setSearchInput(value);
  }

  function changePage(nextPage: number) {
    if (!Number.isSafeInteger(nextPage) || nextPage < 1 || nextPage === page) {
      return;
    }
    setLoading(true);
    setError(null);
    setPage(nextPage);
  }

  function updateStatus(value: string) {
    const nextStatus = ADMIN_ACCOUNT_STATUSES.includes(
      value as AdminAccountStatus,
    )
      ? (value as AdminAccountStatus)
      : '';
    if (nextStatus === status && page === 1) return;
    setLoading(true);
    setError(null);
    setPage(1);
    setStatus(nextStatus);
  }

  function updateBusCompany(value: string) {
    const nextBusCompanyId = /^\d+$/.test(value) ? Number(value) : undefined;
    const resolvedBusCompanyId =
      nextBusCompanyId !== undefined &&
      Number.isSafeInteger(nextBusCompanyId) &&
      nextBusCompanyId > 0
        ? nextBusCompanyId
        : undefined;
    if (resolvedBusCompanyId === busCompanyId && page === 1) return;
    setLoading(true);
    setError(null);
    setPage(1);
    setBusCompanyId(resolvedBusCompanyId);
  }

  function updateRole(value: string) {
    const nextRole = TENANT_RBAC_ROLE_NAMES.includes(value as TenantRbacRoleName)
      ? (value as TenantRbacRoleName)
      : '';
    if (nextRole === roleName && page === 1) return;
    setLoading(true);
    setError(null);
    setPage(1);
    setRoleName(nextRole);
  }

  function updateCreatedDateRange(value: DateRangeValue | null) {
    if (isSameDateRange(value, createdDateRange) && page === 1) return;
    setLoading(true);
    setError(null);
    setPage(1);
    setCreatedDateRange(value);
  }

  function sortAccounts(key: AdminAccountSortKey) {
    setLoading(true);
    setError(null);
    setPage(1);
    if (sortBy === key) {
      setSortDirection((direction) => (direction === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDirection('asc');
    }
  }

  function refresh() {
    setLoading(true);
    setError(null);
    setRefreshCount((count) => count + 1);
  }

  return {
    accountPage,
    busCompanyId,
    createdDateRange,
    error,
    loading,
    page,
    roleName,
    searchInput,
    sortBy,
    sortDirection,
    status,
    changePage,
    refresh,
    sortAccounts,
    updateBusCompany,
    updateCreatedDateRange,
    updateRole,
    updateSearch,
    updateStatus,
  };
}
