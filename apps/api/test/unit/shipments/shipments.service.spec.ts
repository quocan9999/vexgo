import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '../../../src/generated/prisma/client.js';
import { ShipmentsService } from '../../../src/shipments/shipments.service.js';
import type { PrismaService } from '../../../src/prisma/prisma.service.js';
import type { ConfigService } from '@nestjs/config';
import { CargoPricingService } from '../../../src/cargo-pricing/cargo-pricing.service.js';

describe('ShipmentsService', () => {
  let service: ShipmentsService;
  let prismaMock: any;
  let configMock: any;
  let cargoCapacityServiceMock: any;
  let shipmentPersistenceServiceMock: any;

  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    configMock = {
      get: vi.fn().mockReturnValue('Asia/Ho_Chi_Minh'),
    };
    cargoCapacityServiceMock = {
      lockTrip: vi.fn().mockResolvedValue(undefined),
      getSnapshot: vi.fn().mockResolvedValue({
        trip: { chuyenXeId: 1, trangThai: 'CHUA_KHOI_HANH', nhanGuiHang: true },
        capacities: {
          XE_MAY: { total: 100, used: 0, remaining: 100 },
          HANG_CONG_KENH: { total: 100, used: 0, remaining: 100 },
          HANG_NHE: { total: 100, used: 0, remaining: 100 },
        },
      }),
      assertAvailable: vi.fn(),
    };
    shipmentPersistenceServiceMock = {
      persistInTransaction: vi.fn(async (_tx: unknown, input: any) => ({
        shipment: {
          phieuGuiHangId: 300,
          maVanDon: input.waybillCode,
          ngayGui: input.sentAt,
          trangThai: input.acceptedAtCounter ? 'DA_TIEP_NHAN' : 'MOI_TAO',
          ghiChu: input.note,
          diemGui: {
            diemGiaoNhanHangId: input.senderPointId,
            tenDiem: 'Bến xe Miền Đông',
            diaChi: 'TP.HCM',
          },
          diemNhan: {
            diemGiaoNhanHangId: input.receiverPointId,
            tenDiem: 'Bến xe Đà Lạt',
            diaChi: 'Đà Lạt',
          },
        },
        items: input.items.map((item: any, index: number) => ({
          hangHoaId: 400 + index,
          tenHang: item.name,
          soLuong: item.quantity,
          khoiLuong: item.unitWeight,
          chieuDai: item.length,
          chieuRong: item.width,
          chieuCao: item.height,
          moTa: item.description,
          loaiHangHoa: { tenLoai: 'BƯU PHẨM' },
        })),
      })),
    };

    prismaMock = {
      tuyenXe: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
      },
      chuyenXe: {
        findUnique: vi.fn(),
      },
      diemGiaoNhanTuyenXe: {
        findMany: vi.fn(),
      },
      diemGiaoNhanHang: {
        findFirst: vi.fn(),
      },
      khachHang: {
        findUnique: vi.fn(),
      },
      bangCuocGuiHang: {
        findMany: vi.fn(),
      },
      loaiHangHoa: {
        findMany: vi.fn(),
      },
      phieuGuiHang: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        count: vi.fn(),
        findMany: vi.fn(),
      },
      yeuCauTaoPhieuGuiHang: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
        update: vi.fn(),
      },
      thanhToan: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
      $transaction: vi.fn(async (callback) => callback(prismaMock)),
    };

    service = new ShipmentsService(
      prismaMock as unknown as PrismaService,
      configMock as unknown as ConfigService,
      new CargoPricingService(),
      cargoCapacityServiceMock,
      shipmentPersistenceServiceMock,
    );
  });

  describe('createShipment', () => {
    it('throws BadRequestException when items array is empty', async () => {
      await expect(
        service.createShipment({
          tripId: 1,
          sender: { fullName: 'Nguyễn Văn A', phoneNumber: '0901234567' },
          receiver: { fullName: 'Trần Thị B', phoneNumber: '0912345678' },
          items: [],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException when trip is not found', async () => {
      prismaMock.chuyenXe.findUnique.mockResolvedValue(null);

      await expect(
        service.createShipment({
          tripId: 999,
          sender: { fullName: 'Nguyễn Văn A', phoneNumber: '0901234567' },
          receiver: { fullName: 'Trần Thị B', phoneNumber: '0912345678' },
          items: [{ name: 'Thùng hoa quả', quantity: 1, weight: 5 }],
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ConflictException when trip does not accept cargo', async () => {
      prismaMock.chuyenXe.findUnique.mockResolvedValue({
        chuyenXeId: 1,
        trangThai: 'CHUA_KHOI_HANH',
        nhanGuiHang: false,
        ngayKhoiHanh: new Date(Date.now() + 86400000),
        gioKhoiHanh: new Date('1970-01-01T07:00:00.000Z'),
        tuyenXe: {
          tuyenXeId: 1,
          diemDi: 'TP.HCM',
          diemDen: 'Đà Lạt',
          nhaXe: { nhaXeId: 1, maNhaXe: 'FUTA', tenNhaXe: 'Phương Trang' },
        },
        xe: { bienSoXe: '51B-12345' },
      });

      await expect(
        service.createShipment({
          tripId: 1,
          sender: { fullName: 'Nguyễn Văn A', phoneNumber: '0901234567' },
          receiver: { fullName: 'Trần Thị B', phoneNumber: '0912345678' },
          items: [{ name: 'Hộp bánh', quantity: 1, weight: 2 }],
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects sender or receiver points that are not active route points for the trip', async () => {
      prismaMock.chuyenXe.findUnique.mockResolvedValue({
        chuyenXeId: 1,
        trangThai: 'CHUA_KHOI_HANH',
        nhanGuiHang: true,
        ngayKhoiHanh: new Date(Date.now() + 86400000),
        gioKhoiHanh: new Date('1970-01-01T07:00:00.000Z'),
        nhaXeId: 1,
        tuyenXeId: 1,
        tuyenXe: { nhaXe: { maNhaXe: 'FUTA' } },
      });
      prismaMock.diemGiaoNhanTuyenXe.findMany.mockResolvedValue([
        {
          vaiTro: 'GUI_HANG',
          diemGiaoNhanHangId: 1,
          diemGiaoNhanHang: {
            diemGiaoNhanHangId: 1,
            nhaXeId: 1,
            trangThai: 'HOAT_DONG',
          },
        },
        {
          vaiTro: 'NHAN_HANG',
          diemGiaoNhanHangId: 2,
          diemGiaoNhanHang: {
            diemGiaoNhanHangId: 2,
            nhaXeId: 1,
            trangThai: 'HOAT_DONG',
          },
        },
      ]);

      await expect(
        service.createShipment({
          tripId: 1,
          sender: { fullName: 'Nguyễn Văn A', phoneNumber: '0901234567' },
          receiver: { fullName: 'Trần Thị B', phoneNumber: '0912345678' },
          items: [{ name: 'Hộp bánh', quantity: 1, weight: 2 }],
          senderPointId: 99,
          receiverPointId: 2,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('successfully creates shipment with correct pricing calculation in transaction', async () => {
      // Keep this pricing scenario before its fixed departure, regardless of run date.
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-10-19T00:00:00.000Z'));
      const trip = {
        chuyenXeId: 1,
        maChuyenXe: 'FUTA-CX-20102026-01',
        trangThai: 'CHUA_KHOI_HANH',
        nhanGuiHang: true,
        ngayKhoiHanh: new Date('2026-10-20T00:00:00.000Z'),
        gioKhoiHanh: new Date('1970-01-01T07:00:00.000Z'),
        nhaXeId: 1,
        tuyenXeId: 1,
        tuyenXe: {
          tuyenXeId: 1,
          diemDi: 'TP.HCM',
          diemDen: 'Đà Lạt',
          nhaXe: { nhaXeId: 1, maNhaXe: 'FUTA', tenNhaXe: 'Phương Trang' },
        },
        xe: { bienSoXe: '51B-12345' },
      };

      prismaMock.chuyenXe.findUnique.mockResolvedValue(trip);
      prismaMock.diemGiaoNhanTuyenXe.findMany.mockResolvedValue([
        {
          vaiTro: 'GUI_HANG',
          diemGiaoNhanHangId: 1,
          diemGiaoNhanHang: {
            diemGiaoNhanHangId: 1,
            nhaXeId: 1,
            tenDiem: 'Bến xe Miền Đông',
            diaChi: 'TP.HCM',
            trangThai: 'HOAT_DONG',
          },
        },
        {
          vaiTro: 'NHAN_HANG',
          diemGiaoNhanHangId: 2,
          diemGiaoNhanHang: {
            diemGiaoNhanHangId: 2,
            nhaXeId: 1,
            tenDiem: 'Bến xe Đà Lạt',
            diaChi: 'Đà Lạt',
            trangThai: 'HOAT_DONG',
          },
        },
      ]);

      prismaMock.loaiHangHoa.findMany.mockResolvedValue([
        {
          loaiHangHoaId: 1,
          tenLoai: 'BƯU PHẨM',
          nhomSucChua: 'HANG_NHE',
          trangThai: 'HOAT_DONG',
        },
      ]);
      prismaMock.bangCuocGuiHang.findMany.mockResolvedValue([
        {
          bangCuocGuiHangId: 55,
          loaiHangHoaId: 1,
          khoiLuongTu: 5,
          khoiLuongDen: 10,
          mucCuoc: 75000,
        },
      ]);

      // Mock transaction
      let transactionMock: any;
      prismaMock.$transaction.mockImplementation(async (callback: any) => {
        const txMock = {
          diemGiaoNhanTuyenXe: {
            findMany: prismaMock.diemGiaoNhanTuyenXe.findMany,
          },
          loaiHangHoa: { findMany: prismaMock.loaiHangHoa.findMany },
          bangCuocGuiHang: { findMany: prismaMock.bangCuocGuiHang.findMany },
          khachHang: {
            findUnique: vi.fn().mockResolvedValue({ khachHangId: 10 }),
            count: vi.fn().mockResolvedValue(10),
            create: vi.fn().mockResolvedValue({ khachHangId: 10 }),
          },
          taiKhoan: {
            findUnique: vi.fn().mockResolvedValue(null),
            count: vi.fn().mockResolvedValue(5),
            create: vi.fn().mockResolvedValue({ taiKhoanId: 100 }),
          },
          donGiaoDich: {
            count: vi.fn().mockResolvedValue(12),
            create: vi.fn().mockImplementation(async ({ data }: any) => ({
              ...data,
              donGiaoDichId: 200,
              maDonGiaoDich: 'FUTA-GD-20102026-0013',
              trangThai: 'CHO_THANH_TOAN',
            })),
          },
          yeuCauTaoPhieuGuiHang: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
        update: vi.fn(),
      },
      thanhToan: {
            create: vi.fn().mockResolvedValue({ thanhToanId: 500 }),
          },
          phieuGuiHang: {
            create: vi.fn().mockResolvedValue({
              phieuGuiHangId: 300,
              maVanDon: 'FUTA-VD-20102026-0013',
              ngayGui: new Date('2026-10-09T08:00:00.000Z'),
              cuocChinh: 70000,
              phiDichVu: 20000,
              tongPhi: 90000,
              trangThai: 'MOI_TAO',
              ghiChu: 'Hàng dễ vỡ xin nhẹ tay',
              diemGui: {
                diemGiaoNhanHangId: 1,
                tenDiem: 'Bến xe Miền Đông',
                diaChi: 'TP.HCM',
              },
              diemNhan: {
                diemGiaoNhanHangId: 2,
                tenDiem: 'Bến xe Đà Lạt',
                diaChi: 'Đà Lạt',
              },
              chuyenXe: trip,
            }),
          },
          hangHoa: {
            create: vi.fn().mockResolvedValue({
              hangHoaId: 400,
              tenHang: 'Bình gốm sứ',
              soLuong: 1,
              khoiLuong: 7,
              loaiHangHoa: { tenLoai: 'BƯU PHẨM' },
            }),
          },
          lichSuTrangThaiPhieuGuiHang: {
            create: vi.fn().mockResolvedValue({}),
          },
          chiTietCuocGuiHang: {
            create: vi.fn().mockResolvedValue({}),
          },
        };
        transactionMock = txMock;
        return callback(txMock);
      });

      const result = await service.createShipment({
        tripId: 1,
        sender: { fullName: 'Nguyễn Văn A', phoneNumber: '0901234567' },
        receiver: { fullName: 'Trần Thị B', phoneNumber: '0912345678' },
        items: [{ name: 'Bình gốm sứ', quantity: 1, weight: 7 }],
        isFragile: true,
        note: 'Hàng dễ vỡ xin nhẹ tay',
      });

      expect(result).toBeDefined();
      expect(result.waybillCode).toMatch(/^[0-9a-f]{32}$/);
      expect(result.pricing.totalFee).toBe(95000);
      expect(result.paymentId).toBe(500);
      expect(result.sender.phoneNumber).toBe('0901234567');
      expect(result.receiver.fullName).toBe('Trần Thị B');
      expect(transactionMock.khachHang.findUnique).not.toHaveBeenCalled();
      expect(transactionMock.taiKhoan.findUnique).not.toHaveBeenCalled();
      expect(transactionMock.donGiaoDich.count).not.toHaveBeenCalled();
      expect(transactionMock.khachHang.count).not.toHaveBeenCalled();
      expect(transactionMock.taiKhoan.count).not.toHaveBeenCalled();
      expect(transactionMock.donGiaoDich.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ khachHangId: null }),
        }),
      );
      const paymentAttempt = transactionMock.thanhToan.create.mock.calls[0][0];
      const orderCreatedAt =
        transactionMock.donGiaoDich.create.mock.calls[0][0].data.ngayTao;
      expect(paymentAttempt.data).toMatchObject({
        phuongThuc: 'TAI_BEN',
        loaiGiaoDich: 'THANH_TOAN',
        thoiGian: orderCreatedAt,
        trangThai: 'DANG_XU_LY',
        donGiaoDichId: 200,
      });
      expect(Number(paymentAttempt.data.soTien)).toBe(result.pricing.totalFee);
      expect(result.paymentExpiresAt).toBe(
        new Date(orderCreatedAt.getTime() + 72 * 60 * 60_000).toISOString(),
      );
      expect(
        shipmentPersistenceServiceMock.persistInTransaction,
      ).toHaveBeenCalledWith(
        transactionMock,
        expect.objectContaining({
          tripId: 1,
          senderPointId: 1,
          receiverPointId: 2,
          orderId: 200,
          actorAccountId: null,
          historyNote: 'Tạo phiếu gửi hàng độc lập',
          items: [
            expect.objectContaining({
              name: 'Bình gốm sứ',
              quantity: 1,
              cargoTypeId: 1,
            }),
          ],
        }),
      );
      expect(prismaMock.bangCuocGuiHang.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tuyenXeId: 1,
            trangThai: 'HOAT_DONG',
          }),
        }),
      );
    });

    it('fails instead of selecting a rate from another weight bracket', async () => {
      prismaMock.chuyenXe.findUnique.mockResolvedValue({
        chuyenXeId: 1,
        trangThai: 'CHUA_KHOI_HANH',
        nhanGuiHang: true,
        ngayKhoiHanh: new Date(Date.now() + 86400000),
        gioKhoiHanh: new Date('1970-01-01T07:00:00.000Z'),
        nhaXeId: 1,
        tuyenXeId: 1,
        tuyenXe: { nhaXe: { maNhaXe: 'FUTA' } },
      });
      prismaMock.diemGiaoNhanTuyenXe.findMany.mockResolvedValue([
        {
          vaiTro: 'GUI_HANG',
          diemGiaoNhanHangId: 1,
          diemGiaoNhanHang: {
            diemGiaoNhanHangId: 1,
            nhaXeId: 1,
            trangThai: 'HOAT_DONG',
          },
        },
        {
          vaiTro: 'NHAN_HANG',
          diemGiaoNhanHangId: 2,
          diemGiaoNhanHang: {
            diemGiaoNhanHangId: 2,
            nhaXeId: 1,
            trangThai: 'HOAT_DONG',
          },
        },
      ]);
      prismaMock.loaiHangHoa.findMany.mockResolvedValue([
        {
          loaiHangHoaId: 1,
          tenLoai: 'BƯU PHẨM',
          nhomSucChua: 'HANG_NHE',
          trangThai: 'HOAT_DONG',
        },
      ]);
      prismaMock.bangCuocGuiHang.findMany.mockResolvedValue([
        {
          bangCuocGuiHangId: 55,
          loaiHangHoaId: 1,
          khoiLuongTu: 1,
          khoiLuongDen: 5,
          mucCuoc: 50000,
        },
      ]);

      await expect(
        service.createShipment({
          tripId: 1,
          sender: { fullName: 'Nguyễn Văn A', phoneNumber: '0901234567' },
          receiver: { fullName: 'Trần Thị B', phoneNumber: '0912345678' },
          items: [{ name: 'Hộp bánh', quantity: 1, weight: 7 }],
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('throws ForbiddenException when non-tenant principal attempts counter acceptance or payment', async () => {
      await expect(
        service.createShipment(
          {
            routeId: 1,
            acceptAtCounter: true,
            sender: { fullName: 'Nguyễn Văn A', phoneNumber: '0901234567' },
            receiver: { fullName: 'Trần Thị B', phoneNumber: '0912345678' },
            items: [{ name: 'Thùng hoa quả', quantity: 1, weight: 5 }],
          },
          {
            taiKhoanId: 10,
            roles: ['KHACH_HANG'],
            nhanVienId: null,
            nhaXeId: null,
          } as any,
          'idem-key-1',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws BadRequestException when collectPaymentAtCounter is true but acceptAtCounter is false', async () => {
      await expect(
        service.createShipment(
          {
            routeId: 1,
            acceptAtCounter: false,
            collectPaymentAtCounter: true,
            sender: { fullName: 'Nguyễn Văn A', phoneNumber: '0901234567' },
            receiver: { fullName: 'Trần Thị B', phoneNumber: '0912345678' },
            items: [{ name: 'Thùng hoa quả', quantity: 1, weight: 5 }],
          },
          {
            taiKhoanId: 5,
            roles: ['NHA_XE_ADMIN'],
            nhanVienId: 1,
            nhaXeId: 1,
          } as any,
          'idem-key-2',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException when tenant staff creates shipment on route of another operator', async () => {
      prismaMock.tuyenXe.findUnique.mockResolvedValue({
        tuyenXeId: 99,
        trangThai: 'HOAT_DONG',
        nhaXeId: 2,
        nhaXe: { maNhaXe: 'TB' },
      });

      await expect(
        service.createShipment(
          {
            routeId: 99,
            acceptAtCounter: true,
            sender: { fullName: 'Nguyễn Văn A', phoneNumber: '0901234567' },
            receiver: { fullName: 'Trần Thị B', phoneNumber: '0912345678' },
            items: [{ name: 'Thùng hoa quả', quantity: 1, weight: 5 }],
          },
          {
            taiKhoanId: 5,
            roles: ['NHA_XE_ADMIN'],
            nhanVienId: 1,
            nhaXeId: 1,
          } as any,
          'idem-key-3',
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('allows tenant staff to create, accept and collect payment at counter in one transaction', async () => {
      const route = {
        tuyenXeId: 1,
        trangThai: 'HOAT_DONG',
        nhaXeId: 1,
        nhaXe: { maNhaXe: 'FUTA' },
      };
      prismaMock.tuyenXe.findUnique.mockResolvedValue(route);
      prismaMock.diemGiaoNhanTuyenXe.findMany.mockResolvedValue([
        {
          vaiTro: 'GUI_HANG',
          diemGiaoNhanHangId: 1,
          diemGiaoNhanHang: {
            diemGiaoNhanHangId: 1,
            nhaXeId: 1,
            trangThai: 'HOAT_DONG',
          },
        },
        {
          vaiTro: 'NHAN_HANG',
          diemGiaoNhanHangId: 2,
          diemGiaoNhanHang: {
            diemGiaoNhanHangId: 2,
            nhaXeId: 1,
            trangThai: 'HOAT_DONG',
          },
        },
      ]);
      prismaMock.loaiHangHoa.findMany.mockResolvedValue([
        {
          loaiHangHoaId: 1,
          tenLoai: 'BƯU PHẨM',
          nhomSucChua: 'HANG_NHE',
          trangThai: 'HOAT_DONG',
        },
      ]);
      prismaMock.bangCuocGuiHang.findMany.mockResolvedValue([
        {
          bangCuocGuiHangId: 1,
          loaiHangHoaId: 1,
          khoiLuongTu: 1,
          khoiLuongDen: 10,
          mucCuoc: 50000,
        },
      ]);

      let txCapture: any;
      prismaMock.$transaction.mockImplementation(async (callback: any) => {
        const txMock = {
          diemGiaoNhanTuyenXe: { findMany: prismaMock.diemGiaoNhanTuyenXe.findMany },
          loaiHangHoa: { findMany: prismaMock.loaiHangHoa.findMany },
          bangCuocGuiHang: { findMany: prismaMock.bangCuocGuiHang.findMany },
          khachHang: { findUnique: vi.fn(), create: vi.fn() },
          donGiaoDich: {
            create: vi.fn().mockImplementation((args: any) => ({
              donGiaoDichId: 300,
              ...args.data,
            })),
          },
          yeuCauTaoPhieuGuiHang: {
            findUnique: vi.fn().mockResolvedValue(null),
            create: vi.fn(),
            update: vi.fn(),
          },
          thanhToan: {
            create: vi.fn().mockResolvedValue({ thanhToanId: 777, trangThai: 'THANH_CONG' }),
          },
          lichSuTrangThaiPhieuGuiHang: { create: vi.fn() },
        };
        txCapture = txMock;
        return callback(txMock);
      });

      const staffPrincipal = {
        taiKhoanId: 88,
        roles: ['NHA_XE_ADMIN'],
        nhanVienId: 12,
        nhaXeId: 1,
      } as any;

      const result = await service.createShipment(
        {
          routeId: 1,
          acceptAtCounter: true,
          collectPaymentAtCounter: true,
          sender: { fullName: 'Lê Văn C', phoneNumber: '0909999999' },
          receiver: { fullName: 'Phạm Thị D', phoneNumber: '0908888888' },
          items: [{ name: 'Hộp tài liệu', quantity: 1, weight: 2 }],
        },
        staffPrincipal,
        'idem-counter-key',
      );

      expect(result).toBeDefined();
      expect(result.status).toBe('DA_TIEP_NHAN');
      expect(result.paymentStatus).toBe('DA_THANH_TOAN');
      expect(txCapture.khachHang.create).not.toHaveBeenCalled();
      expect(txCapture.donGiaoDich.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            khachHangId: null,
            trangThai: 'DA_THANH_TOAN',
          }),
        }),
      );
      expect(txCapture.thanhToan.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            trangThai: 'THANH_CONG',
            phuongThuc: 'TAI_BEN',
            nhanVienXacNhanId: 12,
          }),
        }),
      );
      expect(shipmentPersistenceServiceMock.persistInTransaction).toHaveBeenCalledWith(
        txCapture,
        expect.objectContaining({
          acceptedAtCounter: true,
          actorAccountId: 88,
        }),
      );
    });

    it('scopes getShipmentOptions to tenant operator without requiring from and to', async () => {
      prismaMock.tuyenXe.findMany.mockResolvedValue([
        {
          tuyenXeId: 1,
          nhaXeId: 1,
          nhaXe: { tenNhaXe: 'Phương Trang' },
          diemDi: 'Hồ Chí Minh',
          diemDen: 'Đà Lạt',
        },
      ]);
      prismaMock.bangCuocGuiHang.findMany.mockResolvedValue([]);

      const options = await service.getShipmentOptions(
        {} as any,
        {
          taiKhoanId: 88,
          roles: ['NHA_XE_ADMIN'],
          nhanVienId: 12,
          nhaXeId: 1,
        } as any,
      );

      expect(options.data).toHaveLength(1);
      expect(prismaMock.tuyenXe.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([
              expect.objectContaining({ nhaXeId: 1 }),
            ]),
          }),
        }),
      );
    });
  });

  describe('shipment access', () => {
    it('rejects anonymous detail reads before querying shipment data', async () => {
      await expect(service.getShipmentDetail(12)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(prismaMock.phieuGuiHang.findUnique).not.toHaveBeenCalled();
    });

    it('rejects anonymous list reads before querying shipment data', async () => {
      await expect(service.listShipments({} as any)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(prismaMock.phieuGuiHang.findMany).not.toHaveBeenCalled();
      expect(prismaMock.phieuGuiHang.count).not.toHaveBeenCalled();
    });

    it('does not grant SUPER_ADMIN an implicit shipment data scope', async () => {
      await expect(
        service.listShipments(
          {} as any,
          {
            taiKhoanId: 1,
            roles: ['SUPER_ADMIN'],
            nhanVienId: null,
            nhaXeId: null,
          } as any,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(prismaMock.phieuGuiHang.findMany).not.toHaveBeenCalled();
      expect(prismaMock.phieuGuiHang.count).not.toHaveBeenCalled();
    });

    it('does not let one customer read another customer shipment detail', async () => {
      prismaMock.phieuGuiHang.findUnique.mockResolvedValue({
        phieuGuiHangId: 12,
        chuyenXe: { nhaXeId: 1 },
        donGiaoDich: { khachHangId: 88 },
      });
      prismaMock.khachHang.findUnique.mockResolvedValue({ khachHangId: 10 });

      await expect(
        service.getShipmentDetail(12, {
          taiKhoanId: 7,
          roles: ['KHACH_HANG'],
        } as any),
      ).rejects.toThrow(ForbiddenException);
    });

    it('does not let a tenant read another operator shipment detail', async () => {
      prismaMock.phieuGuiHang.findUnique.mockResolvedValue({
        phieuGuiHangId: 12,
        chuyenXe: { nhaXeId: 1 },
        donGiaoDich: { khachHangId: 88 },
      });

      await expect(
        service.getShipmentDetail(12, {
          taiKhoanId: 7,
          nhaXeId: 2,
          roles: ['NHA_XE_ADMIN'],
        } as any),
      ).rejects.toThrow(ForbiddenException);
    });

    it('scopes customer shipment lists to the linked customer profile', async () => {
      prismaMock.khachHang.findUnique.mockResolvedValue({ khachHangId: 10 });
      prismaMock.phieuGuiHang.count.mockResolvedValue(0);
      prismaMock.phieuGuiHang.findMany.mockResolvedValue([]);

      await service.listShipments(
        {} as any,
        {
          taiKhoanId: 7,
          nhanVienId: null,
          nhaXeId: null,
          roles: ['KHACH_HANG'],
        } as any,
      );

      expect(prismaMock.phieuGuiHang.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [{ donGiaoDich: { khachHangId: 10 } }],
          },
        }),
      );
    });

    it('scopes tenant shipment lists to the operator company', async () => {
      prismaMock.phieuGuiHang.count.mockResolvedValue(0);
      prismaMock.phieuGuiHang.findMany.mockResolvedValue([]);

      await service.listShipments(
        {} as any,
        {
          taiKhoanId: 7,
          nhanVienId: 7,
          nhaXeId: 2,
          roles: ['NHA_XE_ADMIN'],
        } as any,
      );

      expect(prismaMock.phieuGuiHang.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              { donGiaoDich: { nhaXeId: 2 } },
              { OR: [{ chuyenXeId: null }, { chuyenXe: { nhaXeId: 2 } }] },
              { diemGui: { nhaXeId: 2 } },
              { diemNhan: { nhaXeId: 2 } },
            ],
          },
        }),
      );
    });

    it('does not let a customer list shipments when no customer profile is linked', async () => {
      prismaMock.khachHang.findUnique.mockResolvedValue(null);

      await expect(
        service.listShipments(
          {} as any,
          {
            taiKhoanId: 7,
            nhanVienId: null,
            nhaXeId: null,
            roles: ['KHACH_HANG'],
          } as any,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(prismaMock.phieuGuiHang.findMany).not.toHaveBeenCalled();
    });
  });

  describe('lookupShipment', () => {
    it('returns a tracking-only projection after matching either contact phone', async () => {
      prismaMock.phieuGuiHang.findFirst.mockResolvedValue({
        phieuGuiHangId: 12,
        maVanDon: 'FUTA-VD-PUBLIC-12',
        trangThai: 'DANG_VAN_CHUYEN',
        ngayGui: new Date('2026-10-15T08:00:00.000Z'),
        tenNguoiNhan: 'PII_RECEIVER_NAME',
        soDienThoaiNguoiNhan: '0907654321',
        ghiChu: 'PRIVATE_SHIPMENT_NOTE',
        cuocChinh: 100_000,
        phiDichVu: 20_000,
        soTienGiam: 0,
        tongPhi: 120_000,
        donGiaoDich: {
          donGiaoDichId: 22,
          maDonGiaoDich: 'ORDER-22',
          ngayTao: new Date('2026-10-15T08:00:00.000Z'),
          tongTien: 120_000,
          trangThai: 'DA_THANH_TOAN',
          tenKhachHang: 'PII_SENDER_NAME',
          soDienThoaiKhachHang: '0901234567',
          emailKhachHang: 'PII_SENDER_EMAIL',
          thanhToans: [{ phuongThuc: 'SEPAY', trangThai: 'THANH_CONG' }],
        },
        diemGui: {
          diemGiaoNhanHangId: 3,
          tenDiem: 'Bến gửi',
          diaChi: 'Địa chỉ gửi',
        },
        diemNhan: {
          diemGiaoNhanHangId: 4,
          tenDiem: 'Bến nhận',
          diaChi: 'Địa chỉ nhận',
        },
        chuyenXe: {
          chuyenXeId: 5,
          maChuyenXe: 'TRIP-5',
          ngayKhoiHanh: new Date(Date.now() + 86400000),
          gioKhoiHanh: new Date('1970-01-01T08:00:00.000Z'),
          gioDen: new Date('1970-01-01T12:00:00.000Z'),
          tuyenXe: {
            diemDi: 'TP.HCM',
            diemDen: 'Đà Lạt',
            thoiGianChayPhut: 240,
            nhaXe: { tenNhaXe: 'Nhà xe công khai' },
          },
          xe: { bienSoXe: '51A-00012' },
        },
        hangHoas: [
          { soLuong: 2, tenHang: 'PRIVATE_CARGO_NAME' },
          { soLuong: 1, tenHang: 'PRIVATE_CARGO_NAME_2' },
        ],
        lichSuTrangThais: [
          {
            lichSuTrangThaiId: 8,
            trangThai: 'DA_TIEP_NHAN',
            thoiGian: new Date('2026-10-15T09:00:00.000Z'),
            ghiChu: 'PRIVATE_HISTORY_NOTE',
          },
        ],
      });

      const result = await service.lookupShipment({
        waybillCode: 'futa-vd-public-12',
        phoneNumber: '0901234567',
      });

      expect(prismaMock.thanhToan.findFirst).toHaveBeenCalledWith({
        where: {
          donGiaoDichId: 22,
          phuongThuc: 'SEPAY',
          loaiGiaoDich: 'THANH_TOAN',
          trangThai: 'CAN_DOI_SOAT',
          maGiaoDichSePay: { not: null },
        },
        select: { phuongThuc: true, trangThai: true },
        orderBy: [{ thoiGian: 'desc' }, { thanhToanId: 'desc' }],
      });

      expect(result).toEqual({
        waybillCode: 'FUTA-VD-PUBLIC-12',
        status: 'DANG_VAN_CHUYEN',
        orderCode: 'ORDER-22',
        amount: 120_000,
        orderStatus: 'DA_THANH_TOAN',
        paymentStatus: 'THANH_CONG',
        requiresReconciliation: false,
        paymentMethod: 'SEPAY',
        paymentExpiresAt: new Date('2026-10-15T08:10:00.000Z').toISOString(),
        serverTime: expect.any(String),
        carrier: { name: 'Nhà xe công khai' },
        route: { origin: 'TP.HCM', destination: 'Đà Lạt' },
        pickupPoint: { name: 'Bến gửi', address: 'Địa chỉ gửi' },
        dropoffPoint: { name: 'Bến nhận', address: 'Địa chỉ nhận' },
        scheduledDepartureAt: expect.any(String),
        estimatedArrivalAt: expect.any(String),
        packageCount: 3,
        bookingPromotionCode: null,
        dropoffDeadline: null,
        expectedSendDate: null,
        timeline: [
          {
            status: 'DA_TIEP_NHAN',
            time: '2026-10-15T09:00:00.000Z',
          },
        ],
      });
      const serializedResult = JSON.stringify(result);
      for (const privateValue of [
        'PII_RECEIVER_NAME',
        'PII_SENDER_NAME',
        'PII_SENDER_EMAIL',
        '0901234567',
        '0907654321',
        'PRIVATE_SHIPMENT_NOTE',
        'PRIVATE_HISTORY_NOTE',
        'PRIVATE_CARGO_NAME',
        'donGiaoDichId',
        'PII_SENDER_NAME',
      ]) {
        expect(serializedResult).not.toContain(privateValue);
      }
    });

    it.each([
      {
        code: 'SAVE50',
        linked: true,
        paid: true,
        expired: false,
        lookupPhone: '0901234567',
      },
      {
        code: null,
        linked: true,
        paid: false,
        expired: false,
        lookupPhone: '+84907654321',
      },
      {
        code: null,
        linked: false,
        paid: false,
        expired: true,
        lookupPhone: '0901234567',
      },
    ])(
      'projects ticket-only coupon $code and payment for linked=$linked expired=$expired',
      async ({ code, linked, paid, expired, lookupPhone }) => {
        const orderCreatedAt = new Date(
          Date.now() - (expired ? 11 : 1) * 60_000,
        );
        prismaMock.phieuGuiHang.findFirst.mockResolvedValue({
          maVanDon: 'FUTA-VD-LINKED-12',
          trangThai: 'DANG_VAN_CHUYEN',
          soDienThoaiNguoiNhan: '0907654321',
          donGiaoDich: {
            donGiaoDichId: 22,
            maDonGiaoDich: 'ORDER-LINKED-22',
            ngayTao: orderCreatedAt,
            tongTien: 60000,
            trangThai: paid ? 'DA_THANH_TOAN' : 'CHO_THANH_TOAN',
            thanhToans: [
              {
                phuongThuc: 'SEPAY',
                trangThai: paid ? 'THANH_CONG' : 'DANG_XU_LY',
              },
            ],
            soDienThoaiKhachHang: '0901234567',
            phieuDatVe: linked
              ? { khuyenMai: code ? { maKhuyenMai: code } : null }
              : null,
          },
          diemGui: { tenDiem: 'Bến gửi', diaChi: 'Địa chỉ gửi' },
          diemNhan: { tenDiem: 'Bến nhận', diaChi: 'Địa chỉ nhận' },
          chuyenXe: {
            ngayKhoiHanh: new Date(Date.now() + 86400000),
            gioKhoiHanh: new Date('1970-01-01T08:00:00.000Z'),
            gioDen: new Date('1970-01-01T12:00:00.000Z'),
            tuyenXe: {
              diemDi: 'TP.HCM',
              diemDen: 'Đà Lạt',
              thoiGianChayPhut: 240,
              nhaXe: { tenNhaXe: 'Nhà xe công khai' },
            },
          },
          hangHoas: [],
          lichSuTrangThais: [],
        });

        const result = await service.lookupShipment({
          waybillCode: 'FUTA-VD-LINKED-12',
          phoneNumber: lookupPhone,
        });

        expect(result.bookingPromotionCode).toBe(code);
        expect(result.amount).toBe(60000);
        expect(result.paymentExpiresAt).toBe(
          new Date(orderCreatedAt.getTime() + 600_000).toISOString(),
        );
        expect(result.paymentStatus).toBe(
          paid ? 'THANH_CONG' : expired ? 'HET_HAN' : 'DANG_XU_LY',
        );
        expect(result.requiresReconciliation).toBe(false);
        expect(prismaMock.phieuGuiHang.findFirst).toHaveBeenCalledWith(
          expect.objectContaining({
            select: expect.objectContaining({
              donGiaoDich: {
                select: expect.objectContaining({
                  ngayTao: true,
                  tongTien: true,
                  trangThai: true,
                  phieuDatVe: {
                    select: { khuyenMai: { select: { maKhuyenMai: true } } },
                  },
                  thanhToans: {
                    where: { loaiGiaoDich: 'THANH_TOAN' },
                    orderBy: [{ thoiGian: 'desc' }, { thanhToanId: 'desc' }],
                    take: 1,
                    select: { phuongThuc: true, trangThai: true },
                  },
                }),
              },
            }),
          }),
        );
        expect(result).not.toHaveProperty('shipmentPromotionCode');
        expect(result).not.toHaveProperty('discountAmount');
      },
    );

    it('returns reconciliation status without exposing the additional SePay transfer', async () => {
      prismaMock.phieuGuiHang.findFirst.mockResolvedValue({
        maVanDon: 'FUTA-VD-RECON-22',
        trangThai: 'DA_HUY',
        soDienThoaiNguoiNhan: '0907654321',
        donGiaoDich: {
          donGiaoDichId: 22,
          maDonGiaoDich: 'ORDER-22',
          soDienThoaiKhachHang: '0901234567',
          ngayTao: new Date('2026-10-15T08:00:00.000Z'),
          tongTien: 120_000,
          trangThai: 'DA_HUY',
          thanhToans: [{ phuongThuc: 'SEPAY', trangThai: 'THANH_CONG' }],
        },
        diemGui: { tenDiem: 'Bến gửi', diaChi: 'Địa chỉ gửi' },
        diemNhan: { tenDiem: 'Bến nhận', diaChi: 'Địa chỉ nhận' },
        chuyenXe: {
          ngayKhoiHanh: new Date(Date.now() + 86400000),
          gioKhoiHanh: new Date('1970-01-01T08:00:00.000Z'),
          gioDen: new Date('1970-01-01T12:00:00.000Z'),
          tuyenXe: {
            diemDi: 'TP.HCM',
            diemDen: 'Đà Lạt',
            thoiGianChayPhut: 240,
            nhaXe: { tenNhaXe: 'Nhà xe công khai' },
          },
        },
        hangHoas: [],
        lichSuTrangThais: [],
      });
      prismaMock.thanhToan.findFirst.mockResolvedValue({
        phuongThuc: 'SEPAY',
        trangThai: 'CAN_DOI_SOAT',
        maGiaoDichSePay: 'PRIVATE_PROVIDER_TRANSACTION_ID',
      });

      const result = await service.lookupShipment({
        waybillCode: 'futa-vd-recon-22',
        phoneNumber: '0901234567',
      });

      expect(result).toMatchObject({
        waybillCode: 'FUTA-VD-RECON-22',
        status: 'DA_HUY',
        orderCode: 'ORDER-22',
        orderStatus: 'DA_HUY',
        paymentStatus: 'CAN_DOI_SOAT',
        requiresReconciliation: true,
        paymentMethod: 'SEPAY',
        packageCount: 0,
      });
      const serializedResult = JSON.stringify(result);
      expect(serializedResult).not.toContain('PRIVATE_PROVIDER_TRANSACTION_ID');
      expect(serializedResult).not.toContain('0901234567');
      expect(serializedResult).not.toContain('0907654321');
    });

    it('throws NotFoundException when waybill code not found', async () => {
      prismaMock.phieuGuiHang.findFirst.mockResolvedValue(null);

      await expect(
        service.lookupShipment({
          waybillCode: 'NON_EXISTENT_CODE',
          phoneNumber: '0901234567',
        }),
      ).rejects.toThrow(NotFoundException);
      expect(prismaMock.thanhToan.findFirst).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when phone number does not match sender or receiver', async () => {
      prismaMock.phieuGuiHang.findFirst.mockResolvedValue({
        phieuGuiHangId: 1,
        maVanDon: 'FUTA-VD-001',
        soDienThoaiNguoiNhan: '0988888888',
        donGiaoDich: {
          soDienThoaiKhachHang: '0977777777',
        },
      });

      await expect(
        service.lookupShipment({
          waybillCode: 'FUTA-VD-001',
          phoneNumber: '0900000000',
        }),
      ).rejects.toThrow(NotFoundException);
      expect(prismaMock.thanhToan.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('cancelCustomerShipment', () => {
    it('cancels a MOI_TAO shipment atomically and records cancellation history', async () => {
      prismaMock.phieuGuiHang.findFirst.mockResolvedValue({
        phieuGuiHangId: 50,
        donGiaoDichId: 200,
        soDienThoaiNguoiNhan: '0907654321',
        donGiaoDich: {
          soDienThoaiKhachHang: '0901234567',
        },
      });

      const txMock = {
        $queryRaw: vi.fn().mockResolvedValue([{ donGiaoDichId: 200 }]),
        phieuGuiHang: {
          findUnique: vi.fn().mockResolvedValue({
            phieuGuiHangId: 50,
            maVanDon: 'FUTA-VD-050',
            trangThai: 'MOI_TAO',
            donGiaoDich: {
              donGiaoDichId: 200,
              trangThai: 'CHO_THANH_TOAN',
              phieuDatVe: null,
              thanhToans: [{ loaiGiaoDich: 'THANH_TOAN', trangThai: 'DANG_XU_LY' }],
            },
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        donGiaoDich: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        thanhToan: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        lichSuTrangThaiPhieuGuiHang: {
          create: vi.fn().mockResolvedValue({ lichSuTrangThaiId: 1 }),
        },
      };
      prismaMock.$transaction.mockImplementation(async (cb: any) => cb(txMock));

      const result = await service.cancelCustomerShipment({
        waybillCode: 'futa-vd-050',
        phoneNumber: '0901234567',
        reason: 'Đặt nhầm thông tin người nhận',
      });

      expect(result).toEqual({
        waybillCode: 'FUTA-VD-050',
        status: 'DA_HUY',
        updatedAt: expect.any(String),
        hasPaidBeforeCancel: false,
        message: 'Hủy đơn gửi hàng thành công.',
      });
      expect(txMock.phieuGuiHang.updateMany).toHaveBeenCalledWith({
        where: { phieuGuiHangId: 50, trangThai: 'MOI_TAO' },
        data: { trangThai: 'DA_HUY', updatedAt: expect.any(Date) },
      });
      expect(txMock.lichSuTrangThaiPhieuGuiHang.create).toHaveBeenCalledWith({
        data: {
          phieuGuiHangId: 50,
          trangThai: 'DA_HUY',
          thoiGian: expect.any(Date),
          taiKhoanId: null,
          ghiChu: 'Đặt nhầm thông tin người nhận',
        },
      });
    });

    it('cancels specific cargo items partially when itemIds is provided and keeps remaining items', async () => {
      prismaMock.phieuGuiHang.findFirst.mockResolvedValue({
        phieuGuiHangId: 50,
        donGiaoDichId: 200,
        soDienThoaiNguoiNhan: '0907654321',
        donGiaoDich: {
          soDienThoaiKhachHang: '0901234567',
        },
      });

      const txMock = {
        $queryRaw: vi.fn().mockResolvedValue([{ donGiaoDichId: 200 }]),
        phieuGuiHang: {
          findUnique: vi.fn().mockResolvedValue({
            phieuGuiHangId: 50,
            maVanDon: 'FUTA-VD-050',
            trangThai: 'MOI_TAO',
            diemGuiId: 1,
            diemNhanId: 2,
            tuyenXeId: 1,
            cuocChinh: new Prisma.Decimal(200000),
            phiDichVu: new Prisma.Decimal(0),
            soTienGiam: new Prisma.Decimal(0),
            tongPhi: new Prisma.Decimal(200000),
            chuyenXe: null,
            hangHoas: [
              {
                hangHoaId: 101,
                tenHang: 'Xe máy Wave Alpha',
                soLuong: 1,
                khoiLuong: new Prisma.Decimal(100),
                loaiHangHoaId: 1,
              },
              {
                hangHoaId: 102,
                tenHang: 'Vali du lịch',
                soLuong: 1,
                khoiLuong: new Prisma.Decimal(15),
                loaiHangHoaId: 2,
              },
            ],
            donGiaoDich: {
              donGiaoDichId: 200,
              nhaXeId: 1,
              trangThai: 'CHO_THANH_TOAN',
              phieuDatVe: { phieuDatVeId: 1 },
              thanhToans: [],
            },
          }),
          update: vi.fn().mockResolvedValue({ phieuGuiHangId: 50 }),
        },
        hinhAnhHangHoa: {
          deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
        hangHoa: {
          deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        chiTietCuocGuiHang: {
          deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
          create: vi.fn().mockResolvedValue({ chiTietCuocGuiHangId: 1 }),
        },
        lichSuTrangThaiPhieuGuiHang: {
          create: vi.fn().mockResolvedValue({ lichSuTrangThaiId: 1 }),
        },
      };
      prismaMock.$transaction.mockImplementation(async (cb: any) => cb(txMock));

      const result = await service.cancelCustomerShipment({
        waybillCode: 'FUTA-VD-050',
        phoneNumber: '0901234567',
        itemIds: [101],
      });

      expect(result).toMatchObject({
        waybillCode: 'FUTA-VD-050',
        status: 'MOI_TAO',
        cancelledItemIds: [101],
        remainingItemsCount: 1,
      });
      expect(txMock.hangHoa.deleteMany).toHaveBeenCalledWith({
        where: { phieuGuiHangId: 50, hangHoaId: { in: [101] } },
      });
      expect(txMock.phieuGuiHang.findUnique.mock.calls[0][0].select.chuyenXe.select).toMatchObject({
        ngayKhoiHanh: true,
      });
      expect(txMock.phieuGuiHang.findUnique.mock.calls[0][0].select.chuyenXe.select).not.toHaveProperty('thoiGianKhoiHanh');
      expect(txMock.phieuGuiHang.update).toHaveBeenCalled();
    });

    it('updates DonGiaoDich.tongTien and pending ThanhToan.soTien on partial cancel of unpaid standalone shipment', async () => {
      prismaMock.phieuGuiHang.findFirst.mockResolvedValue({
        phieuGuiHangId: 53,
        donGiaoDichId: 203,
        soDienThoaiNguoiNhan: '0907654321',
        donGiaoDich: {
          soDienThoaiKhachHang: '0901234567',
        },
      });

      const txMock = {
        $queryRaw: vi.fn().mockResolvedValue([{ donGiaoDichId: 203 }]),
        phieuGuiHang: {
          findUnique: vi.fn().mockResolvedValue({
            phieuGuiHangId: 53,
            maVanDon: 'FUTA-VD-053',
            trangThai: 'MOI_TAO',
            diemGuiId: 1,
            diemNhanId: 2,
            tuyenXeId: 1,
            cuocChinh: new Prisma.Decimal(200000),
            phiDichVu: new Prisma.Decimal(0),
            soTienGiam: new Prisma.Decimal(0),
            tongPhi: new Prisma.Decimal(200000),
            chuyenXe: null,
            hangHoas: [
              {
                hangHoaId: 101,
                tenHang: 'Kiện 1',
                soLuong: 1,
                khoiLuong: new Prisma.Decimal(5),
                loaiHangHoaId: 1,
              },
              {
                hangHoaId: 102,
                tenHang: 'Kiện 2',
                soLuong: 1,
                khoiLuong: new Prisma.Decimal(5),
                loaiHangHoaId: 1,
              },
            ],
            donGiaoDich: {
              donGiaoDichId: 203,
              nhaXeId: 1,
              trangThai: 'CHO_THANH_TOAN',
              phieuDatVe: null,
              thanhToans: [{ loaiGiaoDich: 'THANH_TOAN', trangThai: 'CHO_THANH_TOAN' }],
            },
          }),
          update: vi.fn().mockResolvedValue({ phieuGuiHangId: 53 }),
        },
        donGiaoDich: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        thanhToan: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        hinhAnhHangHoa: {
          deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
        hangHoa: {
          deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        lichSuTrangThaiPhieuGuiHang: {
          create: vi.fn().mockResolvedValue({ lichSuTrangThaiId: 1 }),
        },
      };
      prismaMock.$transaction.mockImplementation(async (cb: any) => cb(txMock));

      const result = await service.cancelCustomerShipment({
        waybillCode: 'FUTA-VD-053',
        phoneNumber: '0901234567',
        itemIds: [101],
      });

      expect(result).toMatchObject({
        waybillCode: 'FUTA-VD-053',
        status: 'MOI_TAO',
        newTotalFee: 100000,
      });
      expect(txMock.donGiaoDich.updateMany).toHaveBeenCalledWith({
        where: { donGiaoDichId: 203, trangThai: 'CHO_THANH_TOAN' },
        data: { tongTien: new Prisma.Decimal(100000) },
      });
      expect(txMock.thanhToan.updateMany).toHaveBeenCalledWith({
        where: {
          donGiaoDichId: 203,
          loaiGiaoDich: { not: 'HOAN_TIEN' },
          trangThai: { in: ['DANG_XU_LY', 'CHO_THANH_TOAN'] },
        },
        data: { soTien: new Prisma.Decimal(100000) },
      });
    });

    it('blocks partial item cancellation on standalone shipments that are already DA_THANH_TOAN', async () => {
      prismaMock.phieuGuiHang.findFirst.mockResolvedValue({
        phieuGuiHangId: 54,
        donGiaoDichId: 204,
        soDienThoaiNguoiNhan: '0907654321',
        donGiaoDich: {
          soDienThoaiKhachHang: '0901234567',
        },
      });

      const txMock = {
        $queryRaw: vi.fn().mockResolvedValue([{ donGiaoDichId: 204 }]),
        phieuGuiHang: {
          findUnique: vi.fn().mockResolvedValue({
            phieuGuiHangId: 54,
            maVanDon: 'FUTA-VD-054',
            trangThai: 'MOI_TAO',
            diemGuiId: 1,
            diemNhanId: 2,
            tuyenXeId: 1,
            cuocChinh: new Prisma.Decimal(200000),
            phiDichVu: new Prisma.Decimal(0),
            soTienGiam: new Prisma.Decimal(0),
            tongPhi: new Prisma.Decimal(200000),
            chuyenXe: null,
            hangHoas: [
              { hangHoaId: 101, tenHang: 'Kiện 1', soLuong: 1, khoiLuong: new Prisma.Decimal(5), loaiHangHoaId: 1 },
              { hangHoaId: 102, tenHang: 'Kiện 2', soLuong: 1, khoiLuong: new Prisma.Decimal(5), loaiHangHoaId: 1 },
            ],
            donGiaoDich: {
              donGiaoDichId: 204,
              nhaXeId: 1,
              trangThai: 'DA_THANH_TOAN',
              phieuDatVe: null,
              thanhToans: [{ loaiGiaoDich: 'THANH_TOAN', trangThai: 'THANH_CONG' }],
            },
          }),
        },
        hangHoa: { deleteMany: vi.fn() },
      };
      prismaMock.$transaction.mockImplementation(async (cb: any) => cb(txMock));

      await expect(
        service.cancelCustomerShipment({
          waybillCode: 'FUTA-VD-054',
          phoneNumber: '0901234567',
          itemIds: [101],
        }),
      ).rejects.toMatchObject({
        response: { error: 'PAID_SHIPMENT_PARTIAL_CANCEL_NOT_ALLOWED' },
      });
      expect(txMock.hangHoa.deleteMany).not.toHaveBeenCalled();
    });

    it('preserves shipment.phiDichVu when recalculating remaining accompanied luggage items', async () => {
      prismaMock.phieuGuiHang.findFirst.mockResolvedValue({
        phieuGuiHangId: 55,
        donGiaoDichId: 205,
        soDienThoaiNguoiNhan: '0907654321',
        donGiaoDich: {
          soDienThoaiKhachHang: '0901234567',
        },
      });

      const txMock = {
        $queryRaw: vi.fn().mockResolvedValue([{ donGiaoDichId: 205 }]),
        phieuGuiHang: {
          findUnique: vi.fn().mockResolvedValue({
            phieuGuiHangId: 55,
            maVanDon: 'FUTA-VD-055',
            trangThai: 'MOI_TAO',
            diemGuiId: 1,
            diemNhanId: 2,
            tuyenXeId: 1,
            cuocChinh: new Prisma.Decimal(200000),
            phiDichVu: new Prisma.Decimal(20000),
            soTienGiam: new Prisma.Decimal(0),
            tongPhi: new Prisma.Decimal(220000),
            chuyenXe: null,
            hangHoas: [
              { hangHoaId: 101, tenHang: 'Kiện 1', soLuong: 1, khoiLuong: new Prisma.Decimal(5), loaiHangHoaId: 1 },
              { hangHoaId: 102, tenHang: 'Kiện 2', soLuong: 1, khoiLuong: new Prisma.Decimal(5), loaiHangHoaId: 1 },
            ],
            donGiaoDich: {
              donGiaoDichId: 205,
              nhaXeId: 1,
              trangThai: 'DA_THANH_TOAN',
              phieuDatVe: { phieuDatVeId: 10 },
              thanhToans: [{ loaiGiaoDich: 'THANH_TOAN', trangThai: 'THANH_CONG' }],
            },
          }),
          update: vi.fn().mockResolvedValue({ phieuGuiHangId: 55 }),
        },
        hinhAnhHangHoa: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
        hangHoa: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
        lichSuTrangThaiPhieuGuiHang: { create: vi.fn().mockResolvedValue({ lichSuTrangThaiId: 1 }) },
      };
      prismaMock.$transaction.mockImplementation(async (cb: any) => cb(txMock));

      const result = await service.cancelCustomerShipment({
        waybillCode: 'FUTA-VD-055',
        phoneNumber: '0901234567',
        itemIds: [101],
      });

      expect(result).toMatchObject({
        waybillCode: 'FUTA-VD-055',
        newTotalFee: 120000,
      });
      expect(txMock.phieuGuiHang.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            cuocChinh: new Prisma.Decimal(100000),
            phiDichVu: new Prisma.Decimal(20000),
            tongPhi: new Prisma.Decimal(120000),
          }),
        }),
      );
    });

    it('cancels all selected cargo in the locked ticket order without cancelling the ticket order', async () => {
      const txMock = {
        phieuGuiHang: {
          findUnique: vi.fn().mockResolvedValue({
            phieuGuiHangId: 50,
            maVanDon: 'VD-50',
            trangThai: 'MOI_TAO',
            hangHoas: [{ hangHoaId: 101 }, { hangHoaId: 102 }],
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        lichSuTrangThaiPhieuGuiHang: { create: vi.fn().mockResolvedValue({}) },
        donGiaoDich: { updateMany: vi.fn() },
      };

      const result = await service.cancelAttachedCargoSelectionInTransaction(
        txMock as never, 200, [101, 102], new Date('2026-11-11T00:00:00Z'),
      );

      expect(txMock.phieuGuiHang.findUnique).toHaveBeenCalledWith({
        where: { donGiaoDichId: 200 },
        select: expect.any(Object),
      });
      expect(result).toMatchObject({ status: 'DA_HUY', cancelledItemIds: [101, 102] });
      expect(txMock.donGiaoDich.updateMany).not.toHaveBeenCalled();
    });

    it('rejects cargo IDs that no longer belong to the locked ticket order', async () => {
      const txMock = {
        phieuGuiHang: {
          findUnique: vi.fn().mockResolvedValue({
            phieuGuiHangId: 50,
            trangThai: 'MOI_TAO',
            hangHoas: [{ hangHoaId: 101 }],
          }),
          updateMany: vi.fn(),
        },
      };

      await expect(service.cancelAttachedCargoSelectionInTransaction(
        txMock as never, 200, [999], new Date('2026-11-11T00:00:00Z'),
      )).rejects.toMatchObject({ response: { error: 'INVALID_CARGO_ITEM_IDS' } });
      expect(txMock.phieuGuiHang.updateMany).not.toHaveBeenCalled();
    });

    it('rejects online cancellation when shipment has already been accepted (DA_TIEP_NHAN)', async () => {
      prismaMock.phieuGuiHang.findFirst.mockResolvedValue({
        phieuGuiHangId: 51,
        donGiaoDichId: 201,
        soDienThoaiNguoiNhan: '0907654321',
        donGiaoDich: {
          soDienThoaiKhachHang: '0901234567',
        },
      });

      const txMock = {
        $queryRaw: vi.fn().mockResolvedValue([{ donGiaoDichId: 201 }]),
        phieuGuiHang: {
          findUnique: vi.fn().mockResolvedValue({
            phieuGuiHangId: 51,
            maVanDon: 'FUTA-VD-051',
            trangThai: 'DA_TIEP_NHAN',
            donGiaoDich: {
              donGiaoDichId: 201,
              trangThai: 'DA_THANH_TOAN',
              phieuDatVe: null,
              thanhToans: [],
            },
          }),
          updateMany: vi.fn(),
        },
      };
      prismaMock.$transaction.mockImplementation(async (cb: any) => cb(txMock));

      await expect(
        service.cancelCustomerShipment({
          waybillCode: 'FUTA-VD-051',
          phoneNumber: '0901234567',
        }),
      ).rejects.toMatchObject({
        response: { error: 'SHIPMENT_CANNOT_BE_CANCELLED_ONLINE' },
      });
      expect(txMock.phieuGuiHang.updateMany).not.toHaveBeenCalled();
    });

    it('rejects online cancellation when shipment is already cancelled (DA_HUY)', async () => {
      prismaMock.phieuGuiHang.findFirst.mockResolvedValue({
        phieuGuiHangId: 52,
        donGiaoDichId: 202,
        soDienThoaiNguoiNhan: '0907654321',
        donGiaoDich: {
          soDienThoaiKhachHang: '0901234567',
        },
      });

      const txMock = {
        $queryRaw: vi.fn().mockResolvedValue([{ donGiaoDichId: 202 }]),
        phieuGuiHang: {
          findUnique: vi.fn().mockResolvedValue({
            phieuGuiHangId: 52,
            maVanDon: 'FUTA-VD-052',
            trangThai: 'DA_HUY',
            donGiaoDich: {
              donGiaoDichId: 202,
              trangThai: 'DA_HUY',
              phieuDatVe: null,
              thanhToans: [],
            },
          }),
          updateMany: vi.fn(),
        },
      };
      prismaMock.$transaction.mockImplementation(async (cb: any) => cb(txMock));

      await expect(
        service.cancelCustomerShipment({
          waybillCode: 'FUTA-VD-052',
          phoneNumber: '0901234567',
        }),
      ).rejects.toMatchObject({
        response: { error: 'SHIPMENT_ALREADY_CANCELLED' },
      });
    });
  });

  describe('getRoutePoints', () => {
    it('returns only active route points owned by the trip company and matching each role', async () => {
      prismaMock.chuyenXe.findUnique.mockResolvedValue({
        chuyenXeId: 12,
        tuyenXeId: 22,
        nhaXeId: 33,
        nhanGuiHang: true,
      });
      prismaMock.diemGiaoNhanTuyenXe.findMany.mockResolvedValue([
        {
          vaiTro: 'GUI_HANG',
          diemGiaoNhanHangId: 101,
          diemGiaoNhanHang: {
            tenDiem: 'Điểm gửi A',
            diaChi: 'Địa chỉ A',
            nhaXeId: 33,
            trangThai: 'HOAT_DONG',
          },
        },
        {
          vaiTro: 'NHAN_HANG',
          diemGiaoNhanHangId: 102,
          diemGiaoNhanHang: {
            tenDiem: 'Điểm nhận B',
            diaChi: 'Địa chỉ B',
            nhaXeId: 33,
            trangThai: 'HOAT_DONG',
          },
        },
        {
          vaiTro: 'CA_HAI',
          diemGiaoNhanHangId: 103,
          diemGiaoNhanHang: {
            tenDiem: 'Điểm chung',
            diaChi: 'Địa chỉ chung',
            nhaXeId: 33,
            trangThai: 'HOAT_DONG',
          },
        },
        {
          vaiTro: 'GUI_HANG',
          diemGiaoNhanHangId: 104,
          diemGiaoNhanHang: {
            tenDiem: 'Điểm đã ngừng',
            diaChi: 'Địa chỉ cũ',
            nhaXeId: 33,
            trangThai: 'NGUNG_HOAT_DONG',
          },
        },
      ]);

      const result = await service.getRoutePoints(12);

      expect(prismaMock.chuyenXe.findUnique).toHaveBeenCalledWith({
        where: { chuyenXeId: 12 },
        select: {
          chuyenXeId: true,
          tuyenXeId: true,
          nhaXeId: true,
          nhanGuiHang: true,
        },
      });
      expect(prismaMock.diemGiaoNhanTuyenXe.findMany).toHaveBeenCalledWith({
        where: {
          tuyenXeId: 22,
          diemGiaoNhanHang: { nhaXeId: 33, trangThai: 'HOAT_DONG' },
        },
        include: { diemGiaoNhanHang: true },
        orderBy: { diemGiaoNhanHangId: 'asc' },
      });
      expect(result.senderPoints.map((point) => point.id)).toEqual([101, 103]);
      expect(result.receiverPoints.map((point) => point.id)).toEqual([
        102, 103,
      ]);
      expect(result.senderPoints[0]).toEqual({
        id: 101,
        name: 'Điểm gửi A',
        address: 'Địa chỉ A',
      });
    });

    it('rejects a nonexistent trip instead of exposing unrelated route points', async () => {
      prismaMock.chuyenXe.findUnique.mockResolvedValue(null);

      await expect(service.getRoutePoints(999)).rejects.toMatchObject({
        response: { error: 'TRIP_NOT_FOUND' },
      });
      expect(prismaMock.diemGiaoNhanTuyenXe.findMany).not.toHaveBeenCalled();
    });
  });

  describe('getCargoCategories', () => {
    it('returns list of active cargo categories with mapped fields', async () => {
      prismaMock.loaiHangHoa.findMany.mockResolvedValue([
        {
          loaiHangHoaId: 1,
          tenLoai: 'BƯU PHẨM',
          moTa: 'Bưu phẩm đóng gói thông thường',
          nhomSucChua: 'HANG_NHE',
          trangThai: 'HOAT_DONG',
        },
        {
          loaiHangHoaId: 2,
          tenLoai: 'THỰC PHẨM',
          moTa: null,
          nhomSucChua: 'HANG_NHE',
          trangThai: 'HOAT_DONG',
        },
      ]);

      const result = await service.getCargoCategories();

      expect(prismaMock.loaiHangHoa.findMany).toHaveBeenCalledWith({
        where: { trangThai: 'HOAT_DONG' },
        orderBy: { loaiHangHoaId: 'asc' },
      });
      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        categoryId: 1,
        name: 'BƯU PHẨM',
        description: 'Bưu phẩm đóng gói thông thường',
        capacityGroup: 'HANG_NHE',
      });
      expect(result[1].description).toBe('');
    });
  });
});
