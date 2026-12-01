'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Quản lý state tìm kiếm có debounce và chặn bật loading/reset trang giả
 * khi giá trị sau `.trim()` không thay đổi (ví dụ gõ khoảng trắng thừa hoặc xóa vội trước khi hết delay).
 */
export function useDebouncedSearch(
  onCommit: (nextSearch: string) => void,
  delayMs = 300,
) {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const lastCommittedRef = useRef('');
  const onCommitRef = useRef(onCommit);

  useEffect(() => {
    onCommitRef.current = onCommit;
  });

  useEffect(() => {
    const nextSearch = searchInput.trim();
    if (nextSearch === lastCommittedRef.current) {
      return;
    }

    const timer = window.setTimeout(
      () => {
        if (nextSearch === lastCommittedRef.current) {
          return;
        }
        lastCommittedRef.current = nextSearch;
        setSearch(nextSearch);
        onCommitRef.current(nextSearch);
      },
      nextSearch ? delayMs : 0,
    );

    return () => window.clearTimeout(timer);
  }, [searchInput, delayMs]);

  const resetSearch = useCallback(() => {
    lastCommittedRef.current = '';
    setSearchInput('');
    setSearch('');
  }, []);

  return {
    searchInput,
    search,
    setSearchInput,
    resetSearch,
  };
}
