// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DateRangeFilter,
  LabeledSelectFilter,
  SingleDateFilter,
} from '@/components/data-filters/data-filters';
import { SelectFilter } from '@/components/data-filters/resource-filters';
import viMessages from '@/messages/vi.json';
import { selectCanonicalOption } from './canonical-test-helpers';

afterEach(() => {
  cleanup();
});

const STATUS_OPTIONS = [
  { value: 'HOAT_DONG', label: 'Đang hoạt động' },
  { value: 'TAM_NGUNG', label: 'Tạm ngưng' },
];

describe('Shared data filter controls guard (Lớp 1)', () => {
  it('SelectFilter ignores re-selecting active value (both empty "Tất cả" and active option)', async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <SelectFilter
        label="Trạng thái"
        allLabel="Tất cả trạng thái"
        value=""
        options={STATUS_OPTIONS}
        onChange={onChange}
      />,
    );

    // 1. Re-select active "Tất cả trạng thái" when value is ''
    await selectCanonicalOption(
      screen.getByRole('combobox', { name: 'Trạng thái' }),
      'Tất cả trạng thái',
    );
    expect(onChange).not.toHaveBeenCalled();

    // 2. Select a different value -> calls onChange
    await selectCanonicalOption(
      screen.getByRole('combobox', { name: 'Trạng thái' }),
      'Đang hoạt động',
    );
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith('HOAT_DONG');

    // Simulate parent updating controlled value -> 'HOAT_DONG'
    rerender(
      <SelectFilter
        label="Trạng thái"
        allLabel="Tất cả trạng thái"
        value="HOAT_DONG"
        options={STATUS_OPTIONS}
        onChange={onChange}
      />,
    );

    // 3. Re-select active 'HOAT_DONG' -> must NOT call onChange
    await selectCanonicalOption(
      screen.getByRole('combobox', { name: 'Trạng thái' }),
      'Đang hoạt động',
    );
    expect(onChange).toHaveBeenCalledTimes(1);

    // 4. Switch back to "Tất cả trạng thái" -> calls onChange('')
    await selectCanonicalOption(
      screen.getByRole('combobox', { name: 'Trạng thái' }),
      'Tất cả trạng thái',
    );
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith('');
  });

  it('LabeledSelectFilter blocks idempotent select changes but preserves sortDirection toggle button', async () => {
    const onChange = vi.fn();
    render(
      <LabeledSelectFilter
        label="Sắp xếp"
        value="createdAt"
        sortDirection="desc"
        options={[
          { value: 'createdAt', label: 'Ngày tạo' },
          { value: 'totalAmount', label: 'Tổng tiền' },
        ]}
        onChange={onChange}
      />,
    );

    // 1. Re-selecting active 'createdAt' inside Select -> ignored
    await selectCanonicalOption(
      screen.getByRole('combobox', { name: 'Sắp xếp' }),
      'Ngày tạo',
    );
    expect(onChange).not.toHaveBeenCalled();

    // 2. Selecting a different option -> calls onChange('totalAmount')
    await selectCanonicalOption(
      screen.getByRole('combobox', { name: 'Sắp xếp' }),
      'Tổng tiền',
    );
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith('totalAmount');

    // 3. Clicking sortDirection toggle button intentionally calls onChange(value)
    fireEvent.click(
      screen.getByRole('button', { name: /Đổi chiều sắp xếp/i }),
    );
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith('createdAt');
  });

  it('DateRangeFilter and SingleDateFilter ignore unchanged apply/clear callbacks', () => {
    const onApplyRange = vi.fn();
    const onChangeDate = vi.fn();

    render(
      <NextIntlClientProvider locale="vi" messages={viMessages}>
        <DateRangeFilter
          label="Khoảng ngày"
          value={{ from: '2026-10-01', to: '2026-10-31' }}
          onApply={onApplyRange}
        />
        <SingleDateFilter
          label="Ngày khởi hành"
          value="2026-10-15"
          onChange={onChangeDate}
        />
      </NextIntlClientProvider>,
    );

    // Open DateRangeFilter and click Apply without modifying dates -> must not fire onApply
    fireEvent.click(screen.getByRole('button', { name: /Khoảng ngày/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }));
    expect(onApplyRange).not.toHaveBeenCalled();

    // Re-open DateRangeFilter, change "to" date, and click Apply -> fires onApply
    fireEvent.click(screen.getByRole('button', { name: /Khoảng ngày/i }));
    fireEvent.change(screen.getByLabelText('Đến ngày'), {
      target: { value: '2026-11-01' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }));
    expect(onApplyRange).toHaveBeenCalledTimes(1);
    expect(onApplyRange).toHaveBeenLastCalledWith({
      from: '2026-10-01',
      to: '2026-11-01',
    });

    // SingleDateFilter selecting same date -> ignored; selecting new date -> fires onChange
    fireEvent.click(screen.getByRole('button', { name: /Ngày khởi hành/i }));
    const singleInput = screen.getByLabelText('Ngày khởi hành', {
      selector: 'input',
    });
    fireEvent.change(singleInput, { target: { value: '2026-10-15' } });
    expect(onChangeDate).not.toHaveBeenCalled();

    fireEvent.change(singleInput, { target: { value: '2026-10-20' } });
    expect(onChangeDate).toHaveBeenCalledTimes(1);
    expect(onChangeDate).toHaveBeenLastCalledWith('2026-10-20');
  });
});
