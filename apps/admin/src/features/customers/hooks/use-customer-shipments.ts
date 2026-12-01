'use client';

import { useEffect, useState } from 'react';
import { useDebouncedSearch } from '@/hooks/use-debounced-search';
import { getCustomerShipments } from '../services/customer-service';
import type { CustomerShipmentsResponse } from '../types/customer';

const PAGE_SIZE = 10;

export function useCustomerShipments(customerId: number) {
  const [result, setResult] = useState<{
    key: string;
    page: CustomerShipmentsResponse;
  } | null>(null);
  const isValidId = Number.isSafeInteger(customerId) && customerId > 0;
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(isValidId);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const { searchInput, search, setSearchInput } = useDebouncedSearch(() => {
    setLoading(true);
    setError(null);
    setPage(1);
  });
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [refreshCount, setRefreshCount] = useState(0);

  const requestKey = JSON.stringify([
    customerId,
    page,
    search,
    sortDirection,
  ]);
  const shipmentsPage = result?.key === requestKey ? result.page : null;

  useEffect(() => {
    if (!isValidId) {
      return;
    }

    const controller = new AbortController();
    let current = true;
    const key = JSON.stringify([
      customerId,
      page,
      search,
      sortDirection,
    ]);

    getCustomerShipments(
      customerId,
      {
        page,
        pageSize: PAGE_SIZE,
        search: search || undefined,
        sortDirection,
      },
      controller.signal,
    )
      .then((data) => {
        if (!current) return;
        setResult({ key, page: data });
        setError(null);
      })
      .catch((err: unknown) => {
        if (!current || controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to load shipment history.',
        );
      })
      .finally(() => {
        if (current) {
          setLoading(false);
          setRefreshing(false);
        }
      });

    return () => {
      current = false;
      controller.abort();
    };
  }, [customerId, isValidId, page, search, sortDirection, refreshCount]);

  function refresh() {
    setRefreshing(true);
    setError(null);
    setRefreshCount((c) => c + 1);
  }

  return {
    shipments: shipmentsPage?.data ?? result?.page.data ?? [],
    meta: shipmentsPage?.meta ??
      result?.page.meta ?? {
        page: 1,
        pageSize: PAGE_SIZE,
        totalItems: 0,
        totalPages: 0,
      },
    loading,
    refreshing,
    error,
    searchInput,
    setSearchInput: (value: string) => {
      setError(null);
      setSearchInput(value);
    },
    page,
    setPage: (value: number) => {
      if (!Number.isSafeInteger(value) || value < 1 || value === page) return;
      setLoading(true);
      setError(null);
      setPage(value);
    },
    sortDirection,
    setSortDirection: (dir: 'asc' | 'desc') => {
      if (dir === sortDirection && page === 1) return;
      setLoading(true);
      setError(null);
      setSortDirection(dir);
      setPage(1);
    },
    refresh,
  };
}
