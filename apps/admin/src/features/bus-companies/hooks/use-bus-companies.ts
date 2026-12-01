'use client';

import { useEffect, useState } from 'react';
import {
  isSameDateRange,
  type DateRangeValue,
} from '@/components/data-filters/data-filters';
import { useDebouncedSearch } from '@/hooks/use-debounced-search';
import { getBusCompanies } from '../services/bus-company-service';
import type {
  BusCompanySortKey,
  BusCompanyStatus,
  PaginatedBusCompanies,
  SortDirection,
} from '../types/bus-company';

const PAGE_SIZE = 10;

export function useBusCompanies() {
  const [companyPage, setCompanyPage] = useState<PaginatedBusCompanies | null>(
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
  const [sortBy, setSortBy] = useState<BusCompanySortKey>('name');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [status, setStatus] = useState<BusCompanyStatus | ''>('');
  const [createdDateRange, setCreatedDateRange] =
    useState<DateRangeValue | null>(null);
  const [refreshCount, setRefreshCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    const createdFrom = createdDateRange?.from;
    const createdTo = createdDateRange?.to;

    getBusCompanies(
      {
        search,
        page,
        pageSize: PAGE_SIZE,
        sortBy,
        sortDirection,
        status: status || undefined,
        createdFrom,
        createdTo,
      },
      controller.signal,
    )
      .then((data) => {
        if (current) setCompanyPage(data);
      })
      .catch((requestError: unknown) => {
        if (current && !controller.signal.aborted) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Không thể tải danh sách nhà xe.',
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
    createdDateRange?.from,
    createdDateRange?.to,
    page,
    refreshCount,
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

  function updateFilters(nextStatus: string) {
    const normalizedStatus: BusCompanyStatus | '' =
      nextStatus === 'HOAT_DONG' || nextStatus === 'TAM_NGUNG'
        ? nextStatus
        : '';
    if (normalizedStatus === status && page === 1) return;
    setLoading(true);
    setError(null);
    setPage(1);
    setStatus(normalizedStatus);
  }

  function updateCreatedDateRange(value: DateRangeValue | null) {
    if (isSameDateRange(value, createdDateRange) && page === 1) return;
    setLoading(true);
    setError(null);
    setPage(1);
    setCreatedDateRange(value);
  }

  function sortCompanies(key: BusCompanySortKey) {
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
    companyPage,
    error,
    loading,
    page,
    searchInput,
    status,
    createdDateRange,
    sortBy,
    sortDirection,
    changePage,
    refresh,
    sortCompanies,
    updateSearch,
    updateFilters,
    updateCreatedDateRange,
  };
}
