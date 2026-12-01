// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { StopListEditor } from '../src/features/stops/components/stop-list-editor';
import * as stationService from '../src/features/stations/services/station-service';
import * as stopService from '../src/features/stops/services/stop-service';

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('StopListEditor label & combobox regression', () => {
  it('loads all station pages, shows station names without maDiem/numeric ID, and resolves Vietnamese role labels', async () => {
    const getStationsSpy = vi
      .spyOn(stationService, 'getStations')
      .mockResolvedValueOnce({
        data: [
          {
            diemDonTraId: 10,
            maDiem: '461088e5181c42d3abe2fbd3ee3575e1',
            tenDiem: 'Trạm dừng Madagui - Đạ Huoai',
            loaiDiem: 'TRAM_NGHI',
            diaChi: 'QL20, Đạ Huoai, Lâm Đồng',
            diaDiemCuId: 68,
            diaDiemMoiId: 68,
            viDo: null,
            kinhDo: null,
            soDienThoai: null,
            trangThai: 'HOAT_DONG',
            nhaXeId: 1,
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
        ],
        meta: { page: 1, pageSize: 100, totalItems: 2, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        data: [
          {
            diemDonTraId: 274,
            maDiem: 'd31761482e26481da970fd9e0841323c',
            tenDiem: 'Ngã 3 Dầu Giây (Quốc lộ 20)',
            loaiDiem: 'DIEM_DON_TRA',
            diaChi: 'Thống Nhất, Đồng Nai',
            diaDiemCuId: 75,
            diaDiemMoiId: 75,
            viDo: null,
            kinhDo: null,
            soDienThoai: null,
            trangThai: 'HOAT_DONG',
            nhaXeId: 1,
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
        ],
        meta: { page: 2, pageSize: 100, totalItems: 2, totalPages: 2 },
      });

    vi.spyOn(stopService, 'getRouteStops').mockResolvedValueOnce([
      {
        tuyenXeDiemDungId: 1,
        diemDonTraId: 10,
        loaiDiem: 'DON',
        phutLech: 0,
        thuTu: 1,
        phuPhi: 0,
        phutCoMatTruoc: 15,
        nhanKhach: true,
        ghiChu: '',
        diemDonTra: {
          diemDonTraId: 10,
          maDiem: '461088e5181c42d3abe2fbd3ee3575e1',
          tenDiem: 'Trạm dừng Madagui - Đạ Huoai',
          loaiDiem: 'TRAM_NGHI',
          diaChi: 'QL20, Đạ Huoai, Lâm Đồng',
          diaDiemCuId: 68,
          diaDiemMoiId: 68,
          viDo: null,
          kinhDo: null,
          soDienThoai: null,
          trangThai: 'HOAT_DONG',
          nhaXeId: 1,
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      },
    ]);

    render(
      <StopListEditor
        mode="route"
        targetId={1}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    const dialog = await screen.findByRole('dialog');

    // Loaded all 2 pages of stations
    await waitFor(() => {
      expect(getStationsSpy).toHaveBeenCalledTimes(2);
    });

    // Existing row card header shows clean station name without maDiem
    expect(within(dialog).getByText('Trạm dừng Madagui - Đạ Huoai')).toBeTruthy();
    expect(dialog.textContent).not.toContain('461088e5181c42d3abe2fbd3ee3575e1');

    // Role select trigger shows Vietnamese label ('Đón khách'), not raw enum ('DON')
    const roleTrigger = within(dialog)
      .getAllByRole('combobox')
      .find((el) => el.tagName === 'BUTTON');
    expect(roleTrigger).toBeTruthy();
    expect(roleTrigger?.textContent).toContain('Đón khách');
    expect(roleTrigger?.textContent).not.toContain('DON');

    // Open station combobox and verify dropdown options contain name without maDiem
    const openListBtn = within(dialog).getByRole('button', {
      name: /Mở danh sách/i,
    });
    fireEvent.click(openListBtn);

    const option274 = await screen.findByRole('option', {
      name: /Ngã 3 Dầu Giây \(Quốc lộ 20\)/i,
    });
    expect(option274.textContent).not.toContain('d31761482e26481da970fd9e0841323c');

    fireEvent.click(option274);

    // Input displays selected station name, NOT raw ID '274'
    const stationInput = document.getElementById('stop-list-add-station') as HTMLInputElement;
    expect(stationInput.value).toBe('Ngã 3 Dầu Giây (Quốc lộ 20)');
    expect(stationInput.value).not.toBe('274');

    // Clicking Add Stop renders the new row card with clean name and Vietnamese drop-off label
    const addBtn = within(dialog).getByRole('button', { name: 'Thêm điểm dừng' });
    fireEvent.click(addBtn);
    await waitFor(() => {
      expect(within(dialog).getByText('Ngã 3 Dầu Giây (Quốc lộ 20)')).toBeTruthy();
      expect(dialog.textContent).not.toContain('d31761482e26481da970fd9e0841323c');
      expect(dialog.textContent).not.toContain('TRA');
    });
  });
});
