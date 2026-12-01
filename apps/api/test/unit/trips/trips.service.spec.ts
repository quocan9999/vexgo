import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../src/prisma/prisma.service.js';
import { TripsService } from '../../../src/trips/trips.service.js';
import { CargoCapacityService } from '../../../src/cargo-capacity/cargo-capacity.service.js';

const firstTrip = {
  chuyenXeId: 21,
  maChuyenXe: 'CX-21',
  ngayKhoiHanh: new Date('2026-10-15T00:00:00.000Z'),
  gioKhoiHanh: new Date('1970-01-01T22:00:00.000Z'),
  gioDen: null,
  trangThai: 'CHUA_KHOI_HANH',
  nhanGuiHang: false,
  sucChuaXeMay: 1,
  sucChuaHangCongKenh: 2,
  sucChuaHangNhe: 3,
  nhaXeId: 3,
  tuyenXeId: 8,
  xeId: 4,
  tuyenXe: {
    tuyenXeId: 8,
    maTuyenXe: 'SG-DL',
    diemDi: 'TP.HCM',
    diemDen: 'Đà Lạt',
    thoiGianChayPhut: null,
    nhaXe: { nhaXeId: 3, tenNhaXe: 'Nhà xe A' },
  },
  xe: {
    xeId: 4,
    bienSoXe: '51B-12345',
    trangThai: 'HOAT_DONG',
    loaiXeId: 2,
    loaiXe: {
      loaiXeId: 2,
      tenLoai: 'Giường nằm',
      sucChuaXeMayMacDinh: 9,
      sucChuaHangCongKenhMacDinh: 9,
      sucChuaHangNheMacDinh: 9,
    },
  },
  createdAt: new Date('2026-10-01T10:00:00.000Z'),
  updatedAt: new Date('2026-10-01T10:00:00.000Z'),
  gheChuyenXes: [{ trangThai: 'TRONG' }, { trangThai: 'DA_DAT' }],
};

const secondTrip = {
  ...firstTrip,
  chuyenXeId: 22,
  maChuyenXe: 'CX-22',
  gioKhoiHanh: new Date('1970-01-01T20:00:00.000Z'),
  gheChuyenXes: [{ trangThai: 'TRONG' }],
};

function createService() {
  const prisma = {
    chuyenXe: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      findFirstOrThrow: vi.fn(),
    },
    bangGia: { findMany: vi.fn(), findFirst: vi.fn() },
    gheChuyenXe: { findMany: vi.fn(), findFirst: vi.fn() },
    ghe: { findMany: vi.fn() },
    phieuGuiHang: { findFirst: vi.fn() },
    hangHoa: { findMany: vi.fn() },
    tuyenXe: { findFirst: vi.fn() },
    xe: { findFirst: vi.fn() },
    $queryRaw: vi.fn(async (parts: TemplateStringsArray) => {
      const sql = parts.join('?');
      if (sql.includes('FROM NhaXe')) return [{ maNhaXe: 'FUTA' }];
      if (sql.includes('FROM ChuyenXe'))
        return [{ code: 'FUTA-CX-20102026-0098' }];
      return [{ xeId: 1 }];
    }),
    $executeRaw: vi.fn().mockResolvedValue(1),
    $transaction: vi.fn(),
  };
  prisma.$transaction.mockImplementation(
    async (callback: (tx: typeof prisma) => Promise<unknown>) =>
      callback(prisma),
  );
  prisma.ghe.findMany.mockResolvedValue([
    { gheId: 1, tang: 1, toaDoX: 100, toaDoY: 100 },
    { gheId: 2, tang: 1, toaDoX: 200, toaDoY: 100 },
  ]);
  return {
    prisma,
    service: new TripsService(
      prisma as unknown as PrismaService,
      {
        get: vi.fn().mockReturnValue('Asia/Ho_Chi_Minh'),
      } as never,
      new CargoCapacityService(),
    ),
  };
}

function freezeClockBeforeFixtureDeparture() {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-14T12:00:00.000Z'));
}

afterEach(() => {
  vi.useRealTimers();
});

describe('TripsService search', () => {
  it('matches HCM spelling aliases in the correct endpoint without broadening a former province', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findMany.mockResolvedValue([]);
    await service.search({
      from: 'Thành phố Hồ Chí Minh',
      to: 'Bình Dương',
      page: 1,
      pageSize: 10,
      sortBy: 'departureTime',
      sortDirection: 'asc',
    });
    expect(prisma.chuyenXe.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tuyenXe: {
            AND: [
              {
                OR: [
                  { diemDi: { contains: 'TP.HCM' } },
                  { diemDi: { contains: 'Hồ Chí Minh' } },
                  { diemDi: { contains: 'TP HCM' } },
                ],
              },
              { OR: [{ diemDen: { contains: 'Bình Dương' } }] },
            ],
          },
        }),
      }),
    );
  });

  it('applies keyword and vehicle filters before pagination', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findMany.mockResolvedValue([]);

    await service.search({
      search: 'Nhà xe A',
      vehicleType: 'Giường',
      page: 1,
      pageSize: 10,
      sortBy: 'departureTime',
      sortDirection: 'asc',
    } as never);

    expect(prisma.chuyenXe.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            {
              OR: expect.arrayContaining([
                { tuyenXe: { nhaXe: { tenNhaXe: { contains: 'Nhà xe A' } } } },
                { xe: { loaiXe: { tenLoai: { contains: 'Nhà xe A' } } } },
              ]),
            },
            { xe: { loaiXe: { tenLoai: { contains: 'Giường' } } } },
          ]),
        }),
      }),
    );
  });

  it('returns real database fields, applicable fares and pagination without fabricated display data', async () => {
    freezeClockBeforeFixtureDeparture();
    const { prisma, service } = createService();
    prisma.chuyenXe.findMany.mockResolvedValue([firstTrip, secondTrip]);
    prisma.bangGia.findMany.mockResolvedValue([
      {
        bangGiaId: 10,
        nhaXeId: 3,
        tuyenXeId: 8,
        loaiXeId: 2,
        giaNiemYet: 300000,
        tuNgay: new Date('2026-10-01T00:00:00.000Z'),
        denNgay: null,
      },
    ]);

    const result = await service.search({
      from: 'TP.HCM',
      to: 'Đà Lạt',
      departureDate: '2026-10-15',
      page: 1,
      pageSize: 1,
      sortBy: 'departureTime',
      sortDirection: 'asc',
    });

    expect(result).toEqual({
      data: [
        {
          id: 22,
          code: 'CX-22',
          status: 'CHUA_KHOI_HANH',
          busCompany: {
            id: 3,
            name: 'Nhà xe A',
            logo: null,
            rating: null,
            reviewsCount: null,
          },
          route: {
            id: 8,
            code: 'SG-DL',
            origin: 'TP.HCM',
            destination: 'Đà Lạt',
            distance: null,
            durationMinutes: null,
          },
          departureTime: '2026-10-15T13:00:00.000Z',
          arrivalTime: null,
          availableSeats: 1,
          vehicle: {
            id: 4,
            typeId: 2,
            type: 'Giường nằm',
            licensePlate: '51B-12345',
            capacity: 1,
            amenities: [],
          },
          price: 300000,
          pickupPoints: [
            {
              id: 'PU_STATION_22',
              name: 'Bến xe Miền Đông mới',
              time: '20:00',
              address: 'Đường Hoàng Hữu Nam, TP. Thủ Đức, TP.HCM',
              type: 'station',
              isDefault: true,
            },
            {
              id: 'PU_22_2',
              name: 'Bến xe Miền Tây',
              time: '20:00',
              address: '395 Kinh Dương Vương, An Lạc, Bình Tân, TP.HCM',
              type: 'station',
              isDefault: false,
            },
            {
              id: 'PU_22_3',
              name: 'Bến xe An Sương',
              time: '20:00',
              address: 'Quốc lộ 22, Bà Điểm, Hóc Môn, TP.HCM',
              type: 'station',
              isDefault: false,
            },
          ],
          dropoffPoints: [
            {
              id: 'DO_STATION_22',
              name: 'Bến xe Liên tỉnh Đà Lạt',
              time: '20:00',
              address: '01 Tô Hiến Thành, Phường 3, Đà Lạt',
              type: 'station',
              isDefault: true,
            },
            {
              id: 'DO_22_2',
              name: 'Bến xe Trung tâm Đà Lạt',
              time: '20:00',
              address: 'Đường Mai Anh Đào, Phường 8, Đà Lạt',
              type: 'station',
              isDefault: false,
            },
          ],
          pickupPoint: 'Bến xe Miền Đông mới',
          pickupAddress: 'Đường Hoàng Hữu Nam, TP. Thủ Đức, TP.HCM',
          dropoffPoint: 'Bến xe Liên tỉnh Đà Lạt',
          dropoffAddress: '01 Tô Hiến Thành, Phường 3, Đà Lạt',
        },
      ],
      meta: { page: 1, pageSize: 1, totalItems: 2, totalPages: 2 },
    });
  });

  it('filters by the backend fare and does not invent a fallback price', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findMany.mockResolvedValue([firstTrip]);
    prisma.bangGia.findMany.mockResolvedValue([]);

    const result = await service.search({
      minPrice: 1,
      page: 1,
      pageSize: 10,
      sortBy: 'departureTime',
      sortDirection: 'asc',
    });

    expect(result).toEqual({
      data: [],
      meta: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
    });
  });

  it('excludes an already departed trip even when its status is still CHUA_KHOI_HANH', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-15T14:00:00.000Z'));
    const { prisma, service } = createService();
    prisma.chuyenXe.findMany.mockResolvedValue([
      secondTrip,
      {
        ...firstTrip,
        chuyenXeId: 23,
        maChuyenXe: 'CX-23',
        gioKhoiHanh: new Date('1970-01-01T22:30:00.000Z'),
      },
    ]);
    prisma.bangGia.findMany.mockResolvedValue([]);

    const result = await service.search({
      page: 1,
      pageSize: 10,
      sortBy: 'departureTime',
      sortDirection: 'asc',
    });

    expect(result.data.map((trip) => trip.id)).toEqual([23]);
    expect(result.meta.totalItems).toBe(1);
  });

  it('resolves each trip fare from the price period covering that trip date', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-01T00:00:00.000Z'));
    const { prisma, service } = createService();
    const novemberTrip = {
      ...secondTrip,
      chuyenXeId: 24,
      maChuyenXe: 'CX-24',
      ngayKhoiHanh: new Date('2026-11-15T00:00:00.000Z'),
    };
    prisma.chuyenXe.findMany.mockResolvedValue([firstTrip, novemberTrip]);
    prisma.bangGia.findMany.mockResolvedValue([
      {
        bangGiaId: 10,
        nhaXeId: 3,
        tuyenXeId: 8,
        loaiXeId: 2,
        giaNiemYet: 300000,
        tuNgay: new Date('2026-10-01T00:00:00.000Z'),
        denNgay: new Date('2026-10-31T00:00:00.000Z'),
      },
      {
        bangGiaId: 11,
        nhaXeId: 3,
        tuyenXeId: 8,
        loaiXeId: 2,
        giaNiemYet: 350000,
        tuNgay: new Date('2026-11-01T00:00:00.000Z'),
        denNgay: null,
      },
    ]);

    const result = await service.search({
      page: 1,
      pageSize: 10,
      sortBy: 'departureTime',
      sortDirection: 'asc',
    });

    expect(result.data.map(({ id, price }) => ({ id, price }))).toEqual([
      { id: 21, price: 300000 },
      { id: 24, price: 350000 },
    ]);
  });

  it('excludes trips whose departure time has passed (e.g. departs at 04:00 AM, searching at 05:15 AM)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-07T22:15:00.000Z'));

    const { prisma, service } = createService();
    const pastTrip = {
      ...firstTrip,
      chuyenXeId: 101,
      ngayKhoiHanh: new Date('2026-11-08T00:00:00.000Z'),
      gioKhoiHanh: new Date('1970-01-01T04:00:00.000Z'),
      diemDonTraChuyenXes: [],
    };
    const upcomingTrip = {
      ...firstTrip,
      chuyenXeId: 102,
      ngayKhoiHanh: new Date('2026-11-08T00:00:00.000Z'),
      gioKhoiHanh: new Date('1970-01-01T06:00:00.000Z'),
      diemDonTraChuyenXes: [],
    };
    prisma.chuyenXe.findMany.mockResolvedValue([pastTrip, upcomingTrip]);
    prisma.bangGia.findMany.mockResolvedValue([]);

    const result = await service.search({
      page: 1,
      pageSize: 10,
      departureDate: '2026-11-08',
      sortBy: 'departureTime',
      sortDirection: 'asc',
    });

    expect(result.data.map((t) => t.id)).toEqual([102]);
    expect(result.meta.totalItems).toBe(1);
  });

  it('excludes trips whose earliest pickup point has passed even if main departure is in the future', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-07T22:15:00.000Z'));

    const { prisma, service } = createService();
    const tripWithEarlyPickup = {
      ...firstTrip,
      chuyenXeId: 201,
      ngayKhoiHanh: new Date('2026-11-08T00:00:00.000Z'),
      gioKhoiHanh: new Date('1970-01-01T06:00:00.000Z'),
      diemDonTraChuyenXes: [
        {
          diemDonTraChuyenXeId: 1,
          loaiDiem: 'DON',
          phutLech: -120,
          diemDonTra: {
            tenDiem: 'Bến xe Miền Tây',
            trangThai: 'HOAT_DONG',
            diaChi: '',
          },
        },
      ],
    };
    prisma.chuyenXe.findMany.mockResolvedValue([tripWithEarlyPickup]);
    prisma.bangGia.findMany.mockResolvedValue([]);

    const result = await service.search({
      page: 1,
      pageSize: 10,
      departureDate: '2026-11-08',
      sortBy: 'departureTime',
      sortDirection: 'asc',
    });

    expect(result.data).toEqual([]);
    expect(result.meta.totalItems).toBe(0);
  });

  it('excludes trips when boarding at fromStationId whose departure time has passed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-07T22:15:00.000Z'));

    const { prisma, service } = createService();
    const trip = {
      ...firstTrip,
      chuyenXeId: 301,
      ngayKhoiHanh: new Date('2026-11-08T00:00:00.000Z'),
      gioKhoiHanh: new Date('1970-01-01T06:00:00.000Z'),
      diemDonTraChuyenXes: [
        {
          diemDonTraChuyenXeId: 1,
          diemDonTraId: 55,
          loaiDiem: 'DON',
          phutLech: -60,
          diemDonTra: {
            diemDonTraId: 55,
            tenDiem: 'Trạm 55',
            trangThai: 'HOAT_DONG',
            diaChi: '',
          },
        },
      ],
    };
    prisma.chuyenXe.findMany.mockResolvedValue([trip]);
    prisma.bangGia.findMany.mockResolvedValue([]);
    (prisma as any).diemDonTra = {
      findUnique: vi
        .fn()
        .mockResolvedValue({ diemDonTraId: 55, tenDiem: 'Trạm 55' }),
    };

    const result = await service.search({
      page: 1,
      pageSize: 10,
      departureDate: '2026-11-08',
      fromStationId: 55,
      sortBy: 'departureTime',
      sortDirection: 'asc',
    });

    expect(result.data).toEqual([]);
    expect(result.meta.totalItems).toBe(0);
  });

  it('rejects getCustomerSeats when trip departure time has passed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-07T22:15:00.000Z'));

    const { prisma, service } = createService();
    prisma.chuyenXe.findUnique.mockResolvedValue({
      ...firstTrip,
      chuyenXeId: 401,
      ngayKhoiHanh: new Date('2026-11-08T00:00:00.000Z'),
      gioKhoiHanh: new Date('1970-01-01T04:00:00.000Z'),
      diemDonTraChuyenXes: [],
    });

    await expect(service.getCustomerSeats(401)).rejects.toMatchObject({
      response: {
        error: 'TRIP_ALREADY_DEPARTED',
        message: 'Chuyến xe này đã khởi hành.',
      },
    });
  });
});

describe('TripsService detail', () => {
  it('maps one trip without random ratings, guessed duration or fallback fare', async () => {
    freezeClockBeforeFixtureDeparture();
    const { prisma, service } = createService();
    prisma.chuyenXe.findUnique.mockResolvedValue(firstTrip);
    prisma.bangGia.findFirst.mockResolvedValue(null);

    await expect(service.getDetails(21)).resolves.toMatchObject({
      id: 21,
      busCompany: { logo: null, rating: null, reviewsCount: null },
      route: { distance: null, durationMinutes: null },
      arrivalTime: null,
      vehicle: { capacity: 2, amenities: [] },
      price: null,
      availableSeats: 1,
    });
  });

  it('derives arrivalTime accurately from route durationMinutes', async () => {
    freezeClockBeforeFixtureDeparture();
    const { prisma, service } = createService();
    const tripWithDuration = {
      ...firstTrip,
      tuyenXe: {
        ...firstTrip.tuyenXe,
        thoiGianChayPhut: 480, // 8 hours
      },
    };
    prisma.chuyenXe.findUnique.mockResolvedValue(tripWithDuration);
    prisma.bangGia.findFirst.mockResolvedValue(null);

    const details = await service.getDetails(21);
    expect(details.route.durationMinutes).toBe(480);
    // departure: 2026-10-15T15:00:00.000Z (VN 22:00)
    // arrival: +8h = 2026-10-15T23:00:00.000Z (VN 06:00 next day)
    expect(details.departureTime).toBe('2026-10-15T15:00:00.000Z');
    expect(details.arrivalTime).toBe('2026-10-15T23:00:00.000Z');
  });

  it('preserves multi-day journeys for 24h and 36h duration without modulo loss', async () => {
    freezeClockBeforeFixtureDeparture();
    const { prisma, service } = createService();
    // 24h duration
    prisma.chuyenXe.findUnique.mockResolvedValue({
      ...firstTrip,
      tuyenXe: { ...firstTrip.tuyenXe, thoiGianChayPhut: 1440 },
    });
    prisma.bangGia.findFirst.mockResolvedValue(null);

    const details24h = await service.getDetails(21);
    expect(details24h.departureTime).toBe('2026-10-15T15:00:00.000Z');
    expect(details24h.arrivalTime).toBe('2026-10-16T15:00:00.000Z'); // Exact next day!

    // 36h duration
    prisma.chuyenXe.findUnique.mockResolvedValue({
      ...firstTrip,
      tuyenXe: { ...firstTrip.tuyenXe, thoiGianChayPhut: 2160 },
    });
    const details36h = await service.getDetails(21);
    expect(details36h.departureTime).toBe('2026-10-15T15:00:00.000Z');
    expect(details36h.arrivalTime).toBe('2026-10-17T03:00:00.000Z'); // Next day + 12h!
  });

  it('calculates cargo capacity accurately excluding cancelled and delivered shipments', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findUnique.mockResolvedValue({
      chuyenXeId: 21,
      nhanGuiHang: true,
      sucChuaXeMay: 3,
      sucChuaHangCongKenh: 10,
      sucChuaHangNhe: 10,
      trangThai: 'CHUA_KHOI_HANH',
    });
    prisma.hangHoa.findMany.mockResolvedValue([
      { soLuong: 1, loaiHangHoa: { nhomSucChua: 'XE_MAY' } },
      { soLuong: 4, loaiHangHoa: { nhomSucChua: 'HANG_CONG_KENH' } },
      { soLuong: 2, loaiHangHoa: { nhomSucChua: 'HANG_NHE' } },
    ]);

    const result = await service.getCargoCapacity(21);
    expect(result.data.acceptsShipments).toBe(true);
    expect(result.data.capacities.motorcycles).toEqual({
      total: 3,
      used: 1,
      remaining: 2,
    });
    expect(result.data.capacities.bulkyGoods).toEqual({
      total: 10,
      used: 4,
      remaining: 6,
    });
    expect(result.data.capacities.parcels).toEqual({
      total: 10,
      used: 2,
      remaining: 8,
    });
  });

  it('returns acceptsShipments: false when trip does not accept cargo', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findUnique.mockResolvedValue({
      chuyenXeId: 21,
      nhanGuiHang: false,
      sucChuaXeMay: 0,
      sucChuaHangCongKenh: 0,
      sucChuaHangNhe: 0,
      trangThai: 'CHUA_KHOI_HANH',
    });

    const result = await service.getCargoCapacity(21);
    expect(result.data.acceptsShipments).toBe(false);
    expect(result.data.capacities.motorcycles.remaining).toBe(0);
  });
});

const tenantPrincipal = {
  accountId: 2,
  nhanVienId: 10,
  nhaXeId: 3,
  khachHangId: null,
  roles: ['NHA_XE_ADMIN'],
  permissions: ['trip:read'],
  hoTen: 'Admin FUTA',
  soDienThoai: '0901234567',
  email: 'admin@futa.vn',
  trangThai: 'HOAT_DONG',
};

describe('TripsService findAll (Feature 05)', () => {
  it('scopes trips to authenticated tenant and maps them to canonical format', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findMany.mockResolvedValue([firstTrip]);
    prisma.chuyenXe.count = vi.fn().mockResolvedValue(1);

    const result = await service.findAll(
      { page: 1, pageSize: 10, sortBy: 'departureDate', sortDirection: 'asc' },
      tenantPrincipal as never,
    );

    expect(prisma.chuyenXe.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ nhaXeId: 3 }),
        skip: 0,
        take: 10,
      }),
    );
    expect(result).toEqual({
      data: [
        {
          tripId: 21,
          code: 'CX-21',
          departureDate: '2026-10-15',
          departureTime: '22:00:00',
          status: 'CHUA_KHOI_HANH',
          acceptsShipments: false,
          cargoCapacity: { motorbikes: 1, bulkyCargo: 2, lightCargo: 3 },
          route: {
            routeId: 8,
            code: 'SG-DL',
            origin: 'TP.HCM',
            destination: 'Đà Lạt',
          },
          vehicle: {
            vehicleId: 4,
            licensePlate: '51B-12345',
            status: 'HOAT_DONG',
            vehicleType: {
              vehicleTypeId: 2,
              name: 'Giường nằm',
            },
          },
          createdAt: expect.any(String),
          updatedAt: expect.any(String),
        },
      ],
      meta: {
        page: 1,
        pageSize: 10,
        totalItems: 1,
        totalPages: 1,
      },
    });
  });

  it('filters by status, route, vehicle and departure date', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findMany.mockResolvedValue([]);
    prisma.chuyenXe.count = vi.fn().mockResolvedValue(0);

    await service.findAll(
      {
        page: 1,
        pageSize: 10,
        sortBy: 'departureDate',
        sortDirection: 'asc',
        status: 'CHUA_KHOI_HANH',
        routeId: 8,
        vehicleId: 4,
        departureDate: '2026-10-15',
        search: 'CX-21',
      },
      tenantPrincipal as never,
    );

    expect(prisma.chuyenXe.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          nhaXeId: 3,
          trangThai: 'CHUA_KHOI_HANH',
          tuyenXeId: 8,
          xeId: 4,
          ngayKhoiHanh: new Date('2026-10-15T00:00:00.000Z'),
          OR: expect.arrayContaining([
            { maChuyenXe: { contains: 'CX-21' } },
            { tuyenXe: { is: { maTuyenXe: { contains: 'CX-21' } } } },
            { tuyenXe: { is: { diemDi: { contains: 'CX-21' } } } },
            { tuyenXe: { is: { diemDen: { contains: 'CX-21' } } } },
            { xe: { is: { bienSoXe: { contains: 'CX-21' } } } },
          ]),
        }),
      }),
    );
  });

  it('filters by departure date range with fromDepartureDate and toDepartureDate', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findMany.mockResolvedValue([]);
    prisma.chuyenXe.count = vi.fn().mockResolvedValue(0);

    await service.findAll(
      {
        page: 1,
        pageSize: 10,
        sortBy: 'departureDate',
        sortDirection: 'asc',
        fromDepartureDate: '2026-10-01',
        toDepartureDate: '2026-10-31',
      },
      tenantPrincipal as never,
    );

    expect(prisma.chuyenXe.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          nhaXeId: 3,
          ngayKhoiHanh: {
            gte: new Date('2026-10-01T00:00:00.000Z'),
            lte: new Date('2026-10-31T23:59:59.999Z'),
          },
        }),
      }),
    );
  });

  it('filters by origin and destination in findAll', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findMany.mockResolvedValue([]);
    prisma.chuyenXe.count = vi.fn().mockResolvedValue(0);

    await service.findAll(
      {
        page: 1,
        pageSize: 10,
        sortBy: 'departureDate',
        sortDirection: 'asc',
        origin: 'TP.HCM',
        destination: 'Đà Lạt',
      },
      tenantPrincipal as never,
    );

    expect(prisma.chuyenXe.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          nhaXeId: 3,
          tuyenXe: {
            is: {
              diemDi: { contains: 'TP.HCM' },
              diemDen: { contains: 'Đà Lạt' },
            },
          },
        }),
      }),
    );
  });

  it('filters by timeRange in findAll', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findMany.mockResolvedValue([]);
    prisma.chuyenXe.count = vi.fn().mockResolvedValue(0);

    await service.findAll(
      {
        page: 1,
        pageSize: 10,
        sortBy: 'departureDate',
        sortDirection: 'asc',
        timeRange: 'morning',
      },
      tenantPrincipal as never,
    );

    expect(prisma.chuyenXe.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          nhaXeId: 3,
          gioKhoiHanh: {
            gte: new Date('1970-01-01T06:00:00.000Z'),
            lt: new Date('1970-01-01T12:00:00.000Z'),
          },
        }),
      }),
    );
  });

  it('filters by departureTime in findAll', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findMany.mockResolvedValue([]);
    prisma.chuyenXe.count = vi.fn().mockResolvedValue(0);

    await service.findAll(
      {
        page: 1,
        pageSize: 10,
        sortBy: 'departureDate',
        sortDirection: 'asc',
        departureTime: '08:30',
      },
      tenantPrincipal as never,
    );

    expect(prisma.chuyenXe.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          nhaXeId: 3,
          gioKhoiHanh: {
            gte: new Date('1970-01-01T08:30:00.000Z'),
            lte: new Date('1970-01-01T08:30:59.999Z'),
          },
        }),
      }),
    );
  });
});

describe('TripsService findOne (Feature 05)', () => {
  it('returns trip details and aggregates seat summary', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst = vi.fn().mockResolvedValue({
      ...firstTrip,
      gheChuyenXes: [
        { trangThai: 'TRONG' },
        { trangThai: 'TRONG' },
        { trangThai: 'DANG_GIU' },
        { trangThai: 'DA_DAT' },
      ],
    });

    const result = await service.findOne(21, tenantPrincipal as never);

    expect(prisma.chuyenXe.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { chuyenXeId: 21, nhaXeId: 3 },
      }),
    );
    expect(result.data.seatSummary).toEqual({
      total: 4,
      available: 2,
      held: 1,
      booked: 1,
    });
    expect(result.data).toMatchObject({
      acceptsShipments: false,
      cargoCapacity: { motorbikes: 1, bulkyCargo: 2, lightCargo: 3 },
    });
  });

  it('throws 404 when trip is not found or belongs to another tenant', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst = vi.fn().mockResolvedValue(null);

    await expect(
      service.findOne(999, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 404,
      response: {
        error: 'TRIP_NOT_FOUND',
        message: 'Không tìm thấy chuyến xe.',
      },
    });
  });
});

describe('TripsService create (05.2)', () => {
  const createDto = {
    code: 'FUTA-CX-99',
    routeId: 8,
    vehicleId: 4,
    departureDate: '2026-10-20',
    departureTime: '08:00:00',
  };

  it('throws 404 ROUTE_NOT_FOUND when route does not belong to tenant', async () => {
    const { prisma, service } = createService();
    prisma.tuyenXe.findFirst.mockResolvedValue(null);

    await expect(
      service.create(createDto, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 404,
      response: {
        error: 'ROUTE_NOT_FOUND',
        message: 'Không tìm thấy tuyến xe trong nhà xe.',
      },
    });
  });

  it('throws 409 ROUTE_NOT_ACTIVE when route is not HOAT_DONG', async () => {
    const { prisma, service } = createService();
    prisma.tuyenXe.findFirst.mockResolvedValue({
      tuyenXeId: 8,
      nhaXeId: 3,
      trangThai: 'TAM_NGUNG',
    });

    await expect(
      service.create(createDto, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'ROUTE_NOT_ACTIVE',
        message: 'Tuyến xe đang tạm ngưng hoạt động, không thể lập chuyến.',
      },
    });
  });

  it('throws 404 VEHICLE_NOT_FOUND when vehicle does not belong to tenant', async () => {
    const { prisma, service } = createService();
    prisma.tuyenXe.findFirst.mockResolvedValue({
      tuyenXeId: 8,
      nhaXeId: 3,
      trangThai: 'HOAT_DONG',
    });
    prisma.xe.findFirst.mockResolvedValue(null);

    await expect(
      service.create(createDto, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 404,
      response: {
        error: 'VEHICLE_NOT_FOUND',
        message: 'Không tìm thấy xe trong nhà xe.',
      },
    });
  });

  it('throws 409 VEHICLE_NOT_ACTIVE when vehicle is not HOAT_DONG', async () => {
    const { prisma, service } = createService();
    prisma.tuyenXe.findFirst.mockResolvedValue({
      tuyenXeId: 8,
      nhaXeId: 3,
      trangThai: 'HOAT_DONG',
    });
    prisma.xe.findFirst.mockResolvedValue({
      xeId: 4,
      nhaXeId: 3,
      trangThai: 'TAM_NGUNG',
      ghes: [{ gheId: 1 }],
    });

    await expect(
      service.create(createDto, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'VEHICLE_NOT_ACTIVE',
        message: 'Xe đang không hoạt động, không thể phân công vào chuyến.',
      },
    });
  });

  it('throws 409 VEHICLE_HAS_NO_SEATS when vehicle has no configured seats', async () => {
    const { prisma, service } = createService();
    prisma.tuyenXe.findFirst.mockResolvedValue({
      tuyenXeId: 8,
      nhaXeId: 3,
      trangThai: 'HOAT_DONG',
    });
    prisma.xe.findFirst.mockResolvedValue({
      xeId: 4,
      nhaXeId: 3,
      trangThai: 'HOAT_DONG',
      ghes: [],
    });
    prisma.ghe.findMany.mockResolvedValueOnce([]);

    await expect(
      service.create(createDto, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'VEHICLE_HAS_NO_SEATS',
        message: 'Xe chưa được cấu hình ghế nên chưa thể lập chuyến.',
      },
    });
  });

  it('throws 409 TRIP_VEHICLE_SCHEDULE_CONFLICT when vehicle has schedule conflict in create', async () => {
    const { prisma, service } = createService();
    prisma.tuyenXe.findFirst.mockResolvedValue({
      tuyenXeId: 8,
      nhaXeId: 3,
      trangThai: 'HOAT_DONG',
    });
    prisma.xe.findFirst.mockResolvedValue({
      xeId: 4,
      nhaXeId: 3,
      trangThai: 'HOAT_DONG',
      ghes: [{ gheId: 1 }, { gheId: 2 }],
    });
    prisma.chuyenXe.findFirst.mockResolvedValueOnce({ chuyenXeId: 88 });

    await expect(
      service.create(createDto, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'TRIP_VEHICLE_SCHEDULE_CONFLICT',
        message:
          'Xe đã được phân công cho một chuyến xe khác trong cùng khung giờ.',
      },
    });
  });

  it('creates trip with derived arrival time and GheChuyenXe snapshot initialized to TRONG atomically', async () => {
    const { prisma, service } = createService();
    prisma.tuyenXe.findFirst.mockResolvedValue({
      tuyenXeId: 8,
      nhaXeId: 3,
      trangThai: 'HOAT_DONG',
      thoiGianChayPhut: 1260,
    });
    prisma.xe.findFirst.mockResolvedValue({
      xeId: 4,
      nhaXeId: 3,
      trangThai: 'HOAT_DONG',
      ghes: [{ gheId: 1 }, { gheId: 2 }],
      loaiXe: {
        sucChuaXeMayMacDinh: 2,
        sucChuaHangCongKenhMacDinh: 8,
        sucChuaHangNheMacDinh: 80,
      },
    });
    prisma.chuyenXe.findFirst.mockResolvedValue(null);

    const createdTrip = {
      ...firstTrip,
      chuyenXeId: 99,
      maChuyenXe: expect.stringMatching(/^[a-f0-9]{32}$/),
      gioDen: new Date('1970-01-01T05:00:00.000Z'),
      nhanGuiHang: false,
      sucChuaXeMay: 2,
      sucChuaHangCongKenh: 8,
      sucChuaHangNhe: 80,
      gheChuyenXes: [{ trangThai: 'TRONG' }, { trangThai: 'TRONG' }],
    };
    prisma.chuyenXe.create.mockResolvedValue(createdTrip);

    const result = await service.create(createDto, tenantPrincipal as never);

    expect(prisma.$transaction).toHaveBeenCalled();
    expect(prisma.$queryRaw).toHaveBeenCalled();
    expect(prisma.chuyenXe.create).toHaveBeenCalledWith({
      data: {
        maChuyenXe: expect.stringMatching(/^[a-f0-9]{32}$/),
        ngayKhoiHanh: new Date('2026-10-20T00:00:00.000Z'),
        gioKhoiHanh: new Date('1970-01-01T08:00:00.000Z'),
        gioDen: new Date('1970-01-01T05:00:00.000Z'),
        trangThai: 'CHUA_KHOI_HANH',
        nhaXeId: 3,
        tuyenXeId: 8,
        xeId: 4,
        nhanGuiHang: false,
        sucChuaXeMay: 2,
        sucChuaHangCongKenh: 8,
        sucChuaHangNhe: 80,
        gheChuyenXes: {
          create: [
            { gheId: 1, trangThai: 'TRONG', tang: 1, toaDoX: 100, toaDoY: 100 },
            { gheId: 2, trangThai: 'TRONG', tang: 1, toaDoX: 200, toaDoY: 100 },
          ],
        },
      },
      include: {
        tuyenXe: true,
        xe: { include: { loaiXe: true } },
        gheChuyenXes: { select: { trangThai: true } },
      },
    });
    expect(prisma.xe.findFirst).toHaveBeenCalledWith({
      where: { xeId: 4, nhaXeId: 3 },
      include: {
        loaiXe: {
          select: {
            sucChuaXeMayMacDinh: true,
            sucChuaHangCongKenhMacDinh: true,
            sucChuaHangNheMacDinh: true,
          },
        },
      },
    });
    expect(result.data.seatSummary).toEqual({
      total: 2,
      available: 2,
      held: 0,
      booked: 0,
    });
    expect(result.data).toMatchObject({
      acceptsShipments: false,
      cargoCapacity: { motorbikes: 2, bulkyCargo: 8, lightCargo: 80 },
    });
  });
});

describe('TripsService update (05.2)', () => {
  const updateDto = {
    departureDate: '2026-10-21',
    departureTime: '09:30:00',
  };

  it('throws 404 TRIP_NOT_FOUND when trip does not belong to tenant', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst.mockResolvedValue(null);

    await expect(
      service.update(999, updateDto, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 404,
      response: {
        error: 'TRIP_NOT_FOUND',
        message: 'Không tìm thấy chuyến xe.',
      },
    });
  });

  it('updates departure and derived arrival time and returns updated trip with seatSummary', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst
      .mockResolvedValueOnce({
        ...firstTrip,
        tuyenXe: { ...firstTrip.tuyenXe, thoiGianChayPhut: 420 },
      })
      .mockResolvedValueOnce(null);

    const updatedTrip = {
      ...firstTrip,
      ngayKhoiHanh: new Date('2026-10-21T00:00:00.000Z'),
      gioKhoiHanh: new Date('1970-01-01T09:30:00.000Z'),
      gioDen: new Date('1970-01-01T16:30:00.000Z'),
    };
    prisma.chuyenXe.updateMany.mockResolvedValue({ count: 1 });
    prisma.chuyenXe.findFirstOrThrow.mockResolvedValue(updatedTrip);

    const result = await service.update(
      21,
      updateDto,
      tenantPrincipal as never,
    );

    expect(prisma.$queryRaw).toHaveBeenCalled();
    expect(prisma.chuyenXe.updateMany).toHaveBeenCalledWith({
      where: { chuyenXeId: 21, nhaXeId: 3, trangThai: 'CHUA_KHOI_HANH' },
      data: {
        ngayKhoiHanh: new Date('2026-10-21T00:00:00.000Z'),
        gioKhoiHanh: new Date('1970-01-01T09:30:00.000Z'),
        gioDen: new Date('1970-01-01T16:30:00.000Z'),
      },
    });
    expect(result.data.departureDate).toBe('2026-10-21');
    expect(result.data.departureTime).toBe('09:30:00');
  });

  it('throws 409 TRIP_STATUS_TRANSITION_NOT_ALLOWED when updating non-CHUA_KHOI_HANH trip (e.g. DANG_CHAY, HOAN_THANH, DA_HUY)', async () => {
    const { prisma, service } = createService();

    // DANG_CHAY
    prisma.chuyenXe.findFirst.mockResolvedValue({
      ...firstTrip,
      trangThai: 'DANG_CHAY',
    });
    await expect(
      service.update(21, updateDto, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'TRIP_STATUS_TRANSITION_NOT_ALLOWED',
        message: 'Chỉ có thể cập nhật chuyến xe khi chưa khởi hành.',
      },
    });

    // HOAN_THANH
    prisma.chuyenXe.findFirst.mockResolvedValue({
      ...firstTrip,
      trangThai: 'HOAN_THANH',
    });
    await expect(
      service.update(21, updateDto, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'TRIP_STATUS_TRANSITION_NOT_ALLOWED',
        message: 'Chỉ có thể cập nhật chuyến xe khi chưa khởi hành.',
      },
    });

    // DA_HUY
    prisma.chuyenXe.findFirst.mockResolvedValue({
      ...firstTrip,
      trangThai: 'DA_HUY',
    });
    await expect(
      service.update(21, updateDto, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'TRIP_STATUS_TRANSITION_NOT_ALLOWED',
        message: 'Chỉ có thể cập nhật chuyến xe khi chưa khởi hành.',
      },
    });
  });

  it('throws 409 TRIP_VEHICLE_SCHEDULE_CONFLICT when update creates slot conflict for same vehicle', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst
      .mockResolvedValueOnce(firstTrip) // existing trip
      .mockResolvedValueOnce({ chuyenXeId: 99 }); // conflicting active trip

    await expect(
      service.update(21, updateDto, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'TRIP_VEHICLE_SCHEDULE_CONFLICT',
        message:
          'Xe đã được phân công cho một chuyến xe khác trong cùng khung giờ.',
      },
    });
  });

  it('handles race condition during update when state changes concurrently', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst
      .mockResolvedValueOnce({
        ...firstTrip,
        trangThai: 'CHUA_KHOI_HANH',
      })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        ...firstTrip,
        trangThai: 'DANG_CHAY',
      });
    prisma.chuyenXe.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.update(21, updateDto, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'TRIP_STATUS_TRANSITION_NOT_ALLOWED',
        message: 'Chỉ có thể cập nhật chuyến xe khi chưa khởi hành.',
      },
    });
  });
});

describe('TripsService.updateStatus', () => {
  it('throws 404 TRIP_NOT_FOUND when trip is not in tenant scope', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst.mockResolvedValue(null);

    await expect(
      service.updateStatus(
        999,
        { status: 'DANG_CHAY' },
        tenantPrincipal as never,
      ),
    ).rejects.toMatchObject({
      status: 404,
      response: {
        error: 'TRIP_NOT_FOUND',
        message: 'Không tìm thấy chuyến xe.',
      },
    });
  });

  it('handles idempotent same-state update without querying updateMany', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst.mockResolvedValue({
      ...firstTrip,
      trangThai: 'DANG_CHAY',
    });

    const result = await service.updateStatus(
      21,
      { status: 'DANG_CHAY' },
      tenantPrincipal as never,
    );

    expect(prisma.chuyenXe.updateMany).not.toHaveBeenCalled();
    expect(result.data.status).toBe('DANG_CHAY');
  });

  it('allows valid transition CHUA_KHOI_HANH -> DANG_CHAY', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst.mockResolvedValue({
      ...firstTrip,
      trangThai: 'CHUA_KHOI_HANH',
    });
    prisma.chuyenXe.updateMany.mockResolvedValue({ count: 1 });
    prisma.chuyenXe.findFirstOrThrow.mockResolvedValue({
      ...firstTrip,
      trangThai: 'DANG_CHAY',
    });

    const result = await service.updateStatus(
      21,
      { status: 'DANG_CHAY' },
      tenantPrincipal as never,
    );

    expect(prisma.chuyenXe.updateMany).toHaveBeenCalledWith({
      where: { chuyenXeId: 21, nhaXeId: 3, trangThai: 'CHUA_KHOI_HANH' },
      data: { trangThai: 'DANG_CHAY' },
    });
    expect(result.data.status).toBe('DANG_CHAY');
  });

  it('allows valid transition DANG_CHAY -> HOAN_THANH', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst.mockResolvedValue({
      ...firstTrip,
      trangThai: 'DANG_CHAY',
    });
    prisma.chuyenXe.updateMany.mockResolvedValue({ count: 1 });
    prisma.chuyenXe.findFirstOrThrow.mockResolvedValue({
      ...firstTrip,
      trangThai: 'HOAN_THANH',
    });

    const result = await service.updateStatus(
      21,
      { status: 'HOAN_THANH' },
      tenantPrincipal as never,
    );

    expect(prisma.chuyenXe.updateMany).toHaveBeenCalledWith({
      where: { chuyenXeId: 21, nhaXeId: 3, trangThai: 'DANG_CHAY' },
      data: { trangThai: 'HOAN_THANH' },
    });
    expect(result.data.status).toBe('HOAN_THANH');
  });

  it('rejects invalid backward or skipped transitions with 409', async () => {
    const { prisma, service } = createService();

    // CHUA_KHOI_HANH -> HOAN_THANH (skip)
    prisma.chuyenXe.findFirst.mockResolvedValue({
      ...firstTrip,
      trangThai: 'CHUA_KHOI_HANH',
    });
    await expect(
      service.updateStatus(
        21,
        { status: 'HOAN_THANH' },
        tenantPrincipal as never,
      ),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'TRIP_STATUS_TRANSITION_NOT_ALLOWED',
        message: 'Không thể chuyển chuyến xe sang trạng thái yêu cầu.',
      },
    });

    // DANG_CHAY -> CHUA_KHOI_HANH (backward)
    prisma.chuyenXe.findFirst.mockResolvedValue({
      ...firstTrip,
      trangThai: 'DANG_CHAY',
    });
    await expect(
      service.updateStatus(
        21,
        { status: 'CHUA_KHOI_HANH' },
        tenantPrincipal as never,
      ),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'TRIP_STATUS_TRANSITION_NOT_ALLOWED',
      },
    });

    // HOAN_THANH -> DANG_CHAY (terminal)
    prisma.chuyenXe.findFirst.mockResolvedValue({
      ...firstTrip,
      trangThai: 'HOAN_THANH',
    });
    await expect(
      service.updateStatus(
        21,
        { status: 'DANG_CHAY' },
        tenantPrincipal as never,
      ),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'TRIP_STATUS_TRANSITION_NOT_ALLOWED',
      },
    });
  });

  it('handles race condition when updateMany count is 0', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst
      .mockResolvedValueOnce({
        ...firstTrip,
        trangThai: 'CHUA_KHOI_HANH',
      })
      .mockResolvedValueOnce({
        ...firstTrip,
        trangThai: 'DA_HUY',
      });
    prisma.chuyenXe.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.updateStatus(
        21,
        { status: 'DANG_CHAY' },
        tenantPrincipal as never,
      ),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'TRIP_STATUS_TRANSITION_NOT_ALLOWED',
      },
    });
  });
});

describe('TripsService.cancel', () => {
  it('throws 404 TRIP_NOT_FOUND when trip is not in tenant scope', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst.mockResolvedValue(null);

    await expect(
      service.cancel(999, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 404,
      response: {
        error: 'TRIP_NOT_FOUND',
        message: 'Không tìm thấy chuyến xe.',
      },
    });
  });

  it('handles idempotent same-state cancellation when already DA_HUY', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst.mockResolvedValue({
      ...firstTrip,
      trangThai: 'DA_HUY',
    });

    const result = await service.cancel(21, tenantPrincipal as never);

    expect(prisma.chuyenXe.updateMany).not.toHaveBeenCalled();
    expect(result.data.status).toBe('DA_HUY');
  });

  it('successfully cancels trip in CHUA_KHOI_HANH state', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst.mockResolvedValue({
      ...firstTrip,
      trangThai: 'CHUA_KHOI_HANH',
    });
    prisma.gheChuyenXe.findFirst.mockResolvedValue(null);
    prisma.phieuGuiHang.findFirst.mockResolvedValue(null);
    prisma.chuyenXe.updateMany.mockResolvedValue({ count: 1 });
    prisma.chuyenXe.findFirstOrThrow.mockResolvedValue({
      ...firstTrip,
      trangThai: 'DA_HUY',
    });

    const result = await service.cancel(21, tenantPrincipal as never);

    expect(prisma.chuyenXe.updateMany).toHaveBeenCalledWith({
      where: { chuyenXeId: 21, nhaXeId: 3, trangThai: 'CHUA_KHOI_HANH' },
      data: { trangThai: 'DA_HUY' },
    });
    expect(result.data.status).toBe('DA_HUY');
  });

  it('throws 409 TRIP_HAS_ACTIVE_BOOKINGS when trip has active booked/held seats or tickets', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst.mockResolvedValue({
      ...firstTrip,
      trangThai: 'CHUA_KHOI_HANH',
    });
    prisma.gheChuyenXe.findFirst.mockResolvedValue({ gheChuyenXeId: 101 });

    await expect(
      service.cancel(21, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'TRIP_HAS_ACTIVE_BOOKINGS',
        message: 'Không thể hủy chuyến xe đã có vé hoặc đang có khách giữ chỗ.',
      },
    });
    expect(prisma.chuyenXe.updateMany).not.toHaveBeenCalled();
  });

  it('throws 409 TRIP_HAS_ACTIVE_SHIPMENTS when trip has active shipment dispatched to it', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst.mockResolvedValue({
      ...firstTrip,
      trangThai: 'CHUA_KHOI_HANH',
    });
    prisma.gheChuyenXe.findFirst.mockResolvedValue(null);
    prisma.phieuGuiHang.findFirst.mockImplementation(async ({ where }) => {
      const notIn = where?.trangThai?.notIn ?? [];
      const shipmentsInDb = [
        { phieuGuiHangId: 301, trangThai: 'CHO_DIEU_PHOI' },
      ];
      return shipmentsInDb.find((s) => !notIn.includes(s.trangThai)) ?? null;
    });

    await expect(
      service.cancel(21, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'TRIP_HAS_ACTIVE_SHIPMENTS',
        message: 'Không thể hủy chuyến xe đang có vận đơn được điều phối.',
      },
    });
    expect(prisma.phieuGuiHang.findFirst).toHaveBeenCalledWith({
      where: {
        chuyenXeId: 21,
        trangThai: { notIn: ['DA_GIAO', 'DA_HUY'] },
      },
      select: { phieuGuiHangId: true },
    });
    expect(prisma.chuyenXe.updateMany).not.toHaveBeenCalled();
  });

  it('allows cancellation when shipments attached to trip are terminal (DA_GIAO or DA_HUY)', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst.mockResolvedValue({
      ...firstTrip,
      trangThai: 'CHUA_KHOI_HANH',
    });
    prisma.gheChuyenXe.findFirst.mockResolvedValue(null);
    // Simulates terminal shipments existing in database.
    // If TripsService query fails to filter out DA_GIAO and DA_HUY (or queries all shipments by chuyenXeId),
    // this mock will return a record and the cancellation will incorrectly fail with 409.
    prisma.phieuGuiHang.findFirst.mockImplementation(async ({ where }) => {
      const notIn = where?.trangThai?.notIn ?? [];
      const terminalShipments = [
        { phieuGuiHangId: 301, trangThai: 'DA_GIAO' },
        { phieuGuiHangId: 302, trangThai: 'DA_HUY' },
      ];
      return (
        terminalShipments.find((s) => !notIn.includes(s.trangThai)) ?? null
      );
    });
    prisma.chuyenXe.updateMany.mockResolvedValue({ count: 1 });
    prisma.chuyenXe.findFirstOrThrow.mockResolvedValue({
      ...firstTrip,
      trangThai: 'DA_HUY',
    });

    const result = await service.cancel(21, tenantPrincipal as never);
    expect(prisma.phieuGuiHang.findFirst).toHaveBeenCalledWith({
      where: {
        chuyenXeId: 21,
        trangThai: { notIn: ['DA_GIAO', 'DA_HUY'] },
      },
      select: { phieuGuiHangId: true },
    });
    expect(prisma.chuyenXe.updateMany).toHaveBeenCalled();
    expect(result.data.status).toBe('DA_HUY');
  });

  it('rejects cancellation of running or completed trips with 409', async () => {
    const { prisma, service } = createService();

    // DANG_CHAY
    prisma.chuyenXe.findFirst.mockResolvedValue({
      ...firstTrip,
      trangThai: 'DANG_CHAY',
    });
    await expect(
      service.cancel(21, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'TRIP_STATUS_TRANSITION_NOT_ALLOWED',
        message: 'Không thể hủy chuyến xe đang chạy hoặc đã hoàn thành.',
      },
    });

    // HOAN_THANH
    prisma.chuyenXe.findFirst.mockResolvedValue({
      ...firstTrip,
      trangThai: 'HOAN_THANH',
    });
    await expect(
      service.cancel(21, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'TRIP_STATUS_TRANSITION_NOT_ALLOWED',
        message: 'Không thể hủy chuyến xe đang chạy hoặc đã hoàn thành.',
      },
    });
  });

  it('handles race condition during cancel when state changes concurrently', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst
      .mockResolvedValueOnce({
        ...firstTrip,
        trangThai: 'CHUA_KHOI_HANH',
      })
      .mockResolvedValueOnce({
        ...firstTrip,
        trangThai: 'DANG_CHAY',
      });
    prisma.chuyenXe.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.cancel(21, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        error: 'TRIP_STATUS_TRANSITION_NOT_ALLOWED',
      },
    });
  });
});

describe('TripsService.getSeats', () => {
  const mockSeats = [
    {
      gheChuyenXeId: 102,
      chuyenXeId: 21,
      gheId: 52,
      trangThai: 'DANG_GIU',
      createdAt: new Date('2026-10-01T10:00:00.000Z'),
      updatedAt: new Date('2026-10-01T10:00:00.000Z'),
      ghe: {
        gheId: 52,
        soGhe: 'A02',
        tenGhe: 'A02',
        viTri: 'Tầng dưới',
      },
    },
    {
      gheChuyenXeId: 101,
      chuyenXeId: 21,
      gheId: 51,
      trangThai: 'TRONG',
      createdAt: new Date('2026-10-01T10:00:00.000Z'),
      updatedAt: new Date('2026-10-01T10:00:00.000Z'),
      ghe: {
        gheId: 51,
        soGhe: 'A01',
        tenGhe: 'A01',
        viTri: 'Tầng dưới',
      },
    },
    {
      gheChuyenXeId: 103,
      chuyenXeId: 21,
      gheId: 53,
      trangThai: 'DA_DAT',
      createdAt: new Date('2026-10-01T10:00:00.000Z'),
      updatedAt: new Date('2026-10-01T10:00:00.000Z'),
      ghe: {
        gheId: 53,
        soGhe: 'B01',
        tenGhe: 'B01',
        viTri: 'Tầng trên',
      },
    },
  ];

  it('returns sorted seats with exact meta counts when query is empty', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst.mockResolvedValue({ chuyenXeId: 21 });
    prisma.gheChuyenXe.findMany.mockResolvedValue([...mockSeats]);

    const result = await service.getSeats(21, {}, tenantPrincipal as never);

    expect(prisma.chuyenXe.findFirst).toHaveBeenCalledWith({
      where: { chuyenXeId: 21, nhaXeId: 3 },
      select: { chuyenXeId: true },
    });
    expect(result.meta).toEqual({
      tripId: 21,
      total: 3,
      available: 1,
      held: 1,
      booked: 1,
    });
    expect(result.data).toHaveLength(3);
    expect(result.data[0].seat.code).toBe('A01');
    expect(result.data[0].status).toBe('TRONG');
    expect(result.data[0].seat.position).toBe('Tầng dưới');
    expect(result.data[1].seat.code).toBe('A02');
    expect(result.data[2].seat.code).toBe('B01');
  });

  it('filters data by status while keeping accurate total meta counts', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst.mockResolvedValue({ chuyenXeId: 21 });
    prisma.gheChuyenXe.findMany.mockResolvedValue([...mockSeats]);

    const result = await service.getSeats(
      21,
      { status: 'TRONG' },
      tenantPrincipal as never,
    );

    expect(result.data).toHaveLength(1);
    expect(result.data[0].seat.code).toBe('A01');
    expect(result.data[0].status).toBe('TRONG');
    expect(result.meta).toEqual({
      tripId: 21,
      total: 3,
      available: 1,
      held: 1,
      booked: 1,
    });
  });

  it('throws 404 TRIP_NOT_FOUND when trip is outside tenant scope', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findFirst.mockResolvedValue(null);

    await expect(
      service.getSeats(999, {}, tenantPrincipal as never),
    ).rejects.toMatchObject({
      status: 404,
      response: {
        error: 'TRIP_NOT_FOUND',
        message: 'Không tìm thấy chuyến xe.',
      },
    });
  });
  it('searches old province without broadening and expands new merged province to all constituent provinces', async () => {
    const { prisma, service } = createService();
    prisma.chuyenXe.findMany.mockResolvedValue([]);

    const mockLocationsService = {
      list: vi.fn().mockResolvedValue({
        data: [
          {
            id: 'legacy:province:77',
            name: 'Bà Rịa - Vũng Tàu',
            value: 'Bà Rịa - Vũng Tàu',
            aliases: ['Bà Rịa - Vũng Tàu', 'Vũng Tàu'],
            versions: ['legacy'],
            kind: 'province',
            isLegacy: true,
          },
          {
            id: 'current:province:79',
            name: 'Hồ Chí Minh',
            value: 'TP.HCM',
            aliases: ['TP. Hồ Chí Minh', 'TP.HCM', 'Hồ Chí Minh'],
            versions: ['current'],
            kind: 'province',
            isLegacy: false,
            mergedFromText:
              'Sáp nhập từ Bà Rịa - Vũng Tàu, Bình Dương, TP. Hồ Chí Minh',
          },
        ],
        meta: { stale: false },
      }),
    };

    (service as any).locations = mockLocationsService;

    // 1. Search with old province -> strictly only matches Bà Rịa - Vũng Tàu / Vũng Tàu
    await service.search({
      from: 'Bà Rịa - Vũng Tàu',
      to: 'Đà Lạt',
      page: 1,
      pageSize: 10,
      sortBy: 'departureTime',
      sortDirection: 'asc',
    });

    const call1Where = prisma.chuyenXe.findMany.mock.calls[0][0].where;
    const fromTerms1 = call1Where.tuyenXe.AND[0].OR.map(
      (o: any) => o.diemDi.contains,
    );
    expect(fromTerms1).toContain('Bà Rịa - Vũng Tàu');
    expect(fromTerms1).not.toContain('Bình Dương');

    // 2. Search with new merged province -> expands to TP.HCM, Bà Rịa - Vũng Tàu, Bình Dương
    await service.search({
      from: 'Hồ Chí Minh',
      to: 'Đà Lạt',
      page: 1,
      pageSize: 10,
      sortBy: 'departureTime',
      sortDirection: 'asc',
    });

    const call2Where = prisma.chuyenXe.findMany.mock.calls[1][0].where;
    const fromTerms2 = call2Where.tuyenXe.AND[0].OR.map(
      (o: any) => o.diemDi.contains,
    );
    expect(fromTerms2).toContain('Hồ Chí Minh');
    expect(fromTerms2).toContain('Bà Rịa - Vũng Tàu');
    expect(fromTerms2).toContain('Bình Dương');
  });

  it('computes durationMinutes from adjusted stopPoints firstPickupTimeIso and lastDropoffTimeIso', async () => {
    freezeClockBeforeFixtureDeparture();
    const { prisma, service } = createService();
    const tripWithStops = {
      ...firstTrip,
      ngayKhoiHanh: new Date('2026-10-15T00:00:00.000Z'),
      gioKhoiHanh: new Date('1970-01-01T00:55:00.000Z'), // 07:55 VN
      tuyenXe: {
        ...firstTrip.tuyenXe,
        thoiGianChayPhut: 420, // hardcoded 7h route duration
      },
      diemDonTraChuyenXes: [
        {
          diemDonTraChuyenXeId: 1,
          diemDonTraId: 10,
          loaiDiem: 'DON',
          thuTu: 1,
          phutLech: 0,
          thoiGianDuKien: new Date('1970-01-01T00:55:00.000Z'), // 07:55 VN
          diemDonTra: {
            diemDonTraId: 10,
            tenDiem: 'Bến xe Miền Đông Mới',
            diaChi: 'TP.HCM',
            loaiDiem: 'BEN_XE',
            trangThai: 'HOAT_DONG',
          },
        },
        {
          diemDonTraChuyenXeId: 2,
          diemDonTraId: 20,
          loaiDiem: 'TRA',
          thuTu: 2,
          phutLech: 525,
          thoiGianDuKien: new Date('1970-01-01T09:40:00.000Z'), // 16:40 VN
          diemDonTra: {
            diemDonTraId: 20,
            tenDiem: 'Bến xe Liên tỉnh Đà Lạt',
            diaChi: 'Đà Lạt',
            loaiDiem: 'BEN_XE',
            trangThai: 'HOAT_DONG',
          },
        },
      ],
    };
    prisma.chuyenXe.findUnique.mockResolvedValue(tripWithStops);
    prisma.bangGia.findFirst.mockResolvedValue(null);

    const details = await service.getDetails(21);
    expect(details.route.durationMinutes).toBe(525);
  });

  it('matches trips by DiemDonTra.tenDiem when searching by station name without station IDs', async () => {
    const { prisma, service } = createService();
    (prisma as any).diemDonTra = {
      findMany: vi
        .fn()
        .mockResolvedValueOnce([{ diemDonTraId: 10 }])
        .mockResolvedValueOnce([{ diemDonTraId: 20 }]),
    };
    prisma.chuyenXe.findMany.mockResolvedValue([]);

    await service.search({
      from: 'Bến xe Miền Đông Mới',
      to: 'Bến xe Liên tỉnh Đà Lạt',
      page: 1,
      pageSize: 10,
      sortBy: 'departureTime',
      sortDirection: 'asc',
    });

    expect((prisma as any).diemDonTra.findMany).toHaveBeenNthCalledWith(1, {
      where: {
        trangThai: 'HOAT_DONG',
        tenDiem: { contains: 'Bến xe Miền Đông Mới' },
      },
      select: { diemDonTraId: true, tenDiem: true },
    });
    expect((prisma as any).diemDonTra.findMany).toHaveBeenNthCalledWith(2, {
      where: {
        trangThai: 'HOAT_DONG',
        tenDiem: { contains: 'Bến xe Liên tỉnh Đà Lạt' },
      },
      select: { diemDonTraId: true, tenDiem: true },
    });
    expect(prisma.chuyenXe.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            expect.objectContaining({
              OR: expect.arrayContaining([
                {
                  diemDonTraChuyenXes: {
                    some: {
                      loaiDiem: 'DON',
                      diemDonTraId: { in: [10] },
                      diemDonTra: { trangThai: 'HOAT_DONG' },
                    },
                  },
                },
              ]),
            }),
            expect.objectContaining({
              OR: expect.arrayContaining([
                {
                  diemDonTraChuyenXes: {
                    some: {
                      loaiDiem: 'TRA',
                      diemDonTraId: { in: [20] },
                      diemDonTra: { trangThai: 'HOAT_DONG' },
                    },
                  },
                },
              ]),
            }),
          ]),
        }),
      }),
    );
  });
});
