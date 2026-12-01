import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import { Prisma, TrangThaiPhieuGuiHang } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockPaymentOrder } from '../payments/payment-order-lock.js';
import { requireTenantPrincipal } from '../auth/tenant-scope.js';
import { CargoPricingService } from '../cargo-pricing/cargo-pricing.service.js';
import { CargoCapacityService } from '../cargo-capacity/cargo-capacity.service.js';
import type { CargoCapacityGroup } from '../cargo-capacity/cargo-capacity.service.js';
import {
  assertPrincipalScope,
  hasTenantRole,
} from '../auth/principal-scope.js';
import {
  businessDateStartUtc,
  computeArrival,
  getBusinessDate,
  resolveBusinessTimeZone,
} from '../common/time/business-date.js';
import { getBookingPaymentDeadline } from '../common/booking-payment-deadline.js';
import type { AuthPrincipal } from '../auth/tokens/auth-principal.js';
import type { CreateShipmentDto } from './dto/create-shipment.dto.js';
import type { LookupShipmentDto } from './dto/lookup-shipment.dto.js';
import type { CancelShipmentDto } from './dto/cancel-shipment.dto.js';
import type { ShipmentQueryDto } from './dto/shipment-query.dto.js';
import type { UpdateShipmentStatusDto } from './dto/update-shipment-status.dto.js';
import type {
  CargoFeeDetail,
  CargoItemDetail,
  ShipmentHistoryItem,
  ShipmentSummary,
} from './dto/shipment-response.dto.js';
import { ShipmentPersistenceService } from './shipment-persistence.service.js';
import { LocationsService } from '../locations/locations.service.js';
import { locationSearchTerms } from '../locations/location-search.js';
import { generateStandaloneShipmentCodes } from './shipment-codes.js';
import { generateBusinessUuid } from '../common/business-uuid.js';
import { resolveEffectiveLuggageRates } from '../bus-companies/dto/luggage-rates.dto.js';
import {
  parseShipmentDate,
  type ShipmentOptionsQueryDto,
  type ShipmentQuoteDto,
  type AcceptShipmentDto,
  type AssignShipmentDto,
  type CollectShipmentPaymentDto,
} from './dto/shipment-operations.dto.js';

const SHIPMENT_CANCELLATION_SELECT = {
  phieuGuiHangId: true,
  maVanDon: true,
  trangThai: true,
  diemGuiId: true,
  diemNhanId: true,
  tuyenXeId: true,
  chuyenXeId: true,
  cuocChinh: true,
  phiDichVu: true,
  soTienGiam: true,
  tongPhi: true,
  chuyenXe: {
    select: {
      chuyenXeId: true,
      tuyenXeId: true,
      nhaXeId: true,
      ngayKhoiHanh: true,
    },
  },
  hangHoas: { include: { loaiHangHoa: true } },
  chiTietCuocGuiHangs: { select: { chiTietCuocGuiHangId: true } },
  donGiaoDich: {
    select: {
      donGiaoDichId: true,
      nhaXeId: true,
      trangThai: true,
      phieuDatVe: { select: { phieuDatVeId: true } },
      thanhToans: { select: { loaiGiaoDich: true, trangThai: true } },
    },
  },
} as const satisfies Prisma.PhieuGuiHangSelect;

type ShipmentCancellationRecord = Prisma.PhieuGuiHangGetPayload<{
  select: typeof SHIPMENT_CANCELLATION_SELECT;
}>;

function combineDeparture(
  date: Date,
  time: Date,
  businessTimeZone: string,
): Date {
  const businessDate = date.toISOString().slice(0, 10);
  const businessDayStart = businessDateStartUtc(businessDate, businessTimeZone);
  const elapsedSinceMidnight =
    ((time.getUTCHours() * 60 + time.getUTCMinutes()) * 60 +
      time.getUTCSeconds()) *
    1000;
  return new Date(businessDayStart.getTime() + elapsedSinceMidnight);
}

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('84') && digits.length >= 11) {
    return '0' + digits.slice(2);
  }
  return digits;
}

function extractReceiverCccd(note: string | null | undefined): string | null {
  if (!note) return null;
  const match = note.match(/\[CCCD người nhận:\s*([^\]]+)\]/);
  return match ? match[1].trim() : null;
}

function formatTripDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function formatTripTime(time: Date): string {
  return time.toISOString().slice(11, 19);
}

function toVnd(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Math.round(Number(value));
}

const SHIPMENT_LIST_INCLUDE = {
  donGiaoDich: true,
  tuyenXe: { include: { nhaXe: true } },
  diemGui: true,
  diemNhan: true,
  chuyenXe: {
    include: {
      tuyenXe: { include: { nhaXe: true } },
      xe: true,
    },
  },
  hangHoas: {
    include: { loaiHangHoa: true },
    orderBy: { hangHoaId: 'asc' },
  },
} satisfies Prisma.PhieuGuiHangInclude;

const SHIPMENT_DETAIL_INCLUDE = {
  donGiaoDich: {
    include: {
      thanhToans: {
        orderBy: [{ thoiGian: 'desc' }, { thanhToanId: 'desc' }],
      },
    },
  },
  tuyenXe: { include: { nhaXe: true } },
  diemGui: true,
  diemNhan: true,
  chuyenXe: {
    include: {
      tuyenXe: { include: { nhaXe: true } },
      xe: true,
    },
  },
  hangHoas: {
    include: { loaiHangHoa: true },
    orderBy: { hangHoaId: 'asc' },
  },
  chiTietCuocGuiHangs: {
    include: { loaiHangHoa: true },
    orderBy: { chiTietCuocGuiHangId: 'asc' },
  },
  lichSuPhanChuyens: {
    include: {
      taiKhoan: {
        select: {
          taiKhoanId: true,
          nhanVien: { select: { hoTen: true } },
          khachHang: { select: { hoTen: true } },
        },
      },
    },
    orderBy: { thoiGian: 'asc' },
  },
  lichSuTrangThais: {
    include: {
      taiKhoan: {
    select: {
      taiKhoanId: true,
      nhanVien: { select: { hoTen: true } },
      khachHang: { select: { hoTen: true } },
    },
  },
    },
    orderBy: [{ thoiGian: 'asc' }, { lichSuTrangThaiId: 'asc' }],
  },
} satisfies Prisma.PhieuGuiHangInclude;

@Injectable()
export class ShipmentsService {
  private readonly businessTimeZone: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
    private readonly cargoPricingService: CargoPricingService,
    private readonly cargoCapacityService: CargoCapacityService,
    private readonly shipmentPersistenceService: ShipmentPersistenceService,
    @Optional() private readonly locations?: LocationsService,
  ) {
    this.businessTimeZone = resolveBusinessTimeZone(
      config.get<string>('BUSINESS_TIME_ZONE'),
    );
  }

  private shipmentOperationalInfo(record: {
    tuyenXe: {
      tuyenXeId: number;
      diemDi: string;
      diemDen: string;
      nhaXe: { nhaXeId: number; tenNhaXe: string };
    } | null;
    chuyenXe: {
      tuyenXe: {
        tuyenXeId: number;
        diemDi: string;
        diemDen: string;
        nhaXe: { nhaXeId: number; tenNhaXe: string };
      };
    } | null;
    hanMangHangDen: Date | null;
    ngayDuKienGui: Date | null;
  }) {
    const route = record.tuyenXe ?? record.chuyenXe?.tuyenXe;
    return {
      route: route
        ? {
            routeId: route.tuyenXeId,
            origin: route.diemDi,
            destination: route.diemDen,
          }
        : null,
      carrier: route
        ? { id: route.nhaXe.nhaXeId, name: route.nhaXe.tenNhaXe }
        : null,
      dropoffDeadline: record.hanMangHangDen?.toISOString() ?? null,
      expectedSendDate:
        record.ngayDuKienGui
          ?.toISOString()
          .slice(0, 10)
          .split('-')
          .reverse()
          .join('-') ?? null,
    };
  }

  private validateSendDate(value?: string | null, now = new Date()): Date {
    const today = new Date(
      `${getBusinessDate(this.businessTimeZone, now)}T00:00:00Z`,
    );
    if (!value) {
      return today;
    }
    const day = parseShipmentDate(value);
    if (day < today)
      throw new BadRequestException({
        error: 'SHIPMENT_SEND_DATE_INVALID',
        message: 'Ngày dự kiến gửi không thể ở trong quá khứ.',
      });
    return day;
  }

  private async requireAvailableRoute(routeId: number, sendDate: Date) {
    void sendDate;
    const route = await this.prisma.tuyenXe.findUnique({
      where: { tuyenXeId: routeId },
      include: { nhaXe: true },
    });
    if (!route || route.trangThai !== 'HOAT_DONG')
      throw new NotFoundException({
        error: 'SHIPMENT_ROUTE_NOT_FOUND',
        message: 'Không tìm thấy tuyến nhận hàng.',
      });
    return route;
  }

  async getShipmentOptions(
    query: ShipmentOptionsQueryDto,
    principal?: AuthPrincipal,
  ) {
    const date = this.validateSendDate(query.sendDate);
    const catalogue = this.locations ? (await this.locations.list()).data : [];
    const isTenant = Boolean(principal && hasTenantRole(principal.roles));
    const tenantId = isTenant ? requireTenantPrincipal(principal!) : null;

    if (!isTenant && (!query.from?.trim() || !query.to?.trim())) {
      throw new BadRequestException({
        error: 'MISSING_QUERY_PARAMS',
        message: 'Điểm gửi và điểm nhận không được để trống.',
      });
    }

    const conditions: Prisma.TuyenXeWhereInput[] = [
      { trangThai: 'HOAT_DONG' },
    ];
    if (tenantId) {
      conditions.push({ nhaXeId: tenantId });
    }
    if (query.from?.trim()) {
      conditions.push({
        OR: locationSearchTerms(query.from, catalogue).map((term) => ({
          diemDi: { contains: term },
        })),
      });
    }
    if (query.to?.trim()) {
      conditions.push({
        OR: locationSearchTerms(query.to, catalogue).map((term) => ({
          diemDen: { contains: term },
        })),
      });
    }

    const routes = await this.prisma.tuyenXe.findMany({
      where: { AND: conditions },
      include: {
        nhaXe: true,
      },
      orderBy: { tuyenXeId: 'asc' },
    });
    const available = routes;
    const availableRouteIds = available.map((route) => route.tuyenXeId);
    const minimumFeeByRouteId = new Map<number, Prisma.Decimal>();
    if (availableRouteIds.length > 0) {
      const rates = await this.prisma.bangCuocGuiHang.findMany({
        where: {
          tuyenXeId: { in: availableRouteIds },
          trangThai: 'HOAT_DONG',
          tuNgay: { lte: date },
          OR: [{ denNgay: null }, { denNgay: { gte: date } }],
        },
        select: {
          tuyenXeId: true,
          mucCuoc: true,
        },
      });
      for (const rate of rates) {
        const current = minimumFeeByRouteId.get(rate.tuyenXeId);
        if (!current || rate.mucCuoc.lessThan(current)) {
          minimumFeeByRouteId.set(rate.tuyenXeId, rate.mucCuoc);
        }
      }
    }
    const options = available
      .map((route) => {
        const rates = resolveEffectiveLuggageRates(
          route.nhaXe.cauHinhHanhLy,
          route.tuyenXeId,
        );
        return {
          routeId: route.tuyenXeId,
          busCompany: { id: route.nhaXeId, name: route.nhaXe.tenNhaXe },
          route: { origin: route.diemDi, destination: route.diemDen },
          minimumEstimatedFee:
            minimumFeeByRouteId.get(route.tuyenXeId)?.toNumber() ?? null,
          surcharges: {
            fragile: rates.fragileSurcharge,
            valuable: rates.valuableSurcharge,
          },
        };
      })
      .sort((left, right) => {
        if (left.minimumEstimatedFee === null)
          return right.minimumEstimatedFee === null
            ? left.routeId - right.routeId
            : 1;
        if (right.minimumEstimatedFee === null) return -1;
        return (
          left.minimumEstimatedFee - right.minimumEstimatedFee ||
          left.routeId - right.routeId
        );
      });
    const page = query.page ?? 1,
      pageSize = query.pageSize ?? 10,
      totalItems = options.length;
    return {
      data: options.slice((page - 1) * pageSize, page * pageSize),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    };
  }

  async getRoutePointsByRoute(routeId: number, principal?: AuthPrincipal) {
    const route = await this.prisma.tuyenXe.findUnique({
      where: { tuyenXeId: routeId },
    });
    if (!route || route.trangThai !== 'HOAT_DONG')
      throw new NotFoundException({
        error: 'SHIPMENT_ROUTE_NOT_FOUND',
        message: 'Không tìm thấy tuyến nhận hàng.',
      });
    if (principal && hasTenantRole(principal.roles)) {
      const tenantId = requireTenantPrincipal(principal);
      if (route.nhaXeId !== tenantId) {
        throw new NotFoundException({
          error: 'SHIPMENT_ROUTE_NOT_FOUND',
          message: 'Không tìm thấy tuyến nhận hàng.',
        });
      }
    }
    const points = await this.prisma.diemGiaoNhanTuyenXe.findMany({
      where: {
        tuyenXeId: routeId,
        diemGiaoNhanHang: { nhaXeId: route.nhaXeId, trangThai: 'HOAT_DONG' },
      },
      include: { diemGiaoNhanHang: true },
      orderBy: { diemGiaoNhanHangId: 'asc' },
    });
    const option = (point: (typeof points)[number]) => ({
      id: point.diemGiaoNhanHangId,
      name: point.diemGiaoNhanHang.tenDiem,
      address: point.diemGiaoNhanHang.diaChi,
    });
    return {
      senderPoints: points
        .filter((p) => p.vaiTro === 'GUI_HANG' || p.vaiTro === 'CA_HAI')
        .map(option),
      receiverPoints: points
        .filter((p) => p.vaiTro === 'NHAN_HANG' || p.vaiTro === 'CA_HAI')
        .map(option),
      rates: [],
    };
  }

  async quoteShipment(dto: ShipmentQuoteDto, principal?: AuthPrincipal) {
    const date = this.validateSendDate(dto.sendDate);
    const route = await this.requireAvailableRoute(dto.routeId, date);
    if (principal && hasTenantRole(principal.roles)) {
      const tenantId = requireTenantPrincipal(principal);
      if (route.nhaXeId !== tenantId) {
        throw new NotFoundException({
          error: 'SHIPMENT_ROUTE_NOT_FOUND',
          message: 'Không tìm thấy tuyến nhận hàng.',
        });
      }
    }
    const quote = await this.cargoPricingService.calculate(
      this.prisma,
      {
        tuyenXeId: route.tuyenXeId,
        nhaXeId: route.nhaXeId,
        ngayKhoiHanh: date,
      },
      {
        senderPointId: dto.senderPointId,
        receiverPointId: dto.receiverPointId,
        isFragile: dto.isFragile,
        isValuable: dto.isValuable,
        items: dto.items.map((item) => ({
          name: item.name,
          quantity: item.quantity,
          weight: item.weight,
          loaiHangHoaId: item.loaiHangHoaId,
          length: item.length,
          width: item.width,
          height: item.height,
          serviceType: item.serviceType,
          categoryName: item.category,
        })),
      },
    );
    return {
      baseFee: quote.baseFee.toNumber(),
      serviceFee: quote.serviceFee.toNumber(),
      totalFee: quote.totalFee.toNumber(),
      rates: quote.rates.map((rate) => ({
        categoryId: rate.loaiHangHoaId,
        rateId: rate.bangCuocGuiHangId,
        billableWeight: rate.totalWeight.toNumber(),
        fee: rate.fee.toNumber(),
      })),
      surcharges: quote.surcharges,
    };
  }

  private async lockScopedShipment(
    tx: Prisma.TransactionClient,
    id: number,
    principal: AuthPrincipal,
  ) {
    const tenantId = requireTenantPrincipal(principal);
    const snapshot = await tx.phieuGuiHang.findUnique({
      where: { phieuGuiHangId: id },
      select: { donGiaoDichId: true },
    });
    if (!snapshot || !(await lockPaymentOrder(tx, snapshot.donGiaoDichId)))
      throw new NotFoundException({
        error: 'SHIPMENT_NOT_FOUND',
        message: 'Không tìm thấy phiếu gửi hàng.',
      });
    const shipment = await tx.phieuGuiHang.findUnique({
      where: { phieuGuiHangId: id },
      include: {
        ...SHIPMENT_DETAIL_INCLUDE,
        donGiaoDich: { include: { thanhToans: true, phieuDatVe: true } },
      },
    });
    if (!shipment || !this.isShipmentInTenant(shipment, tenantId))
      throw new NotFoundException({
        error: 'SHIPMENT_NOT_FOUND',
        message: 'Không tìm thấy phiếu gửi hàng.',
      });
    return shipment;
  }

  private paidAmount(
    payments: Array<{
      loaiGiaoDich: string;
      trangThai: string;
      soTien: Prisma.Decimal;
      laQuyetToanHopLe?: boolean;
    }>,
  ): Prisma.Decimal {
    return (payments ?? [])
      .filter(
        (p) =>
          ['THANH_CONG', 'DA_THANH_TOAN'].includes(p.trangThai) &&
          (p.loaiGiaoDich !== 'HOAN_TIEN' || p.laQuyetToanHopLe !== false),
      )
      .reduce(
        (sum, p) =>
          p.loaiGiaoDich === 'HOAN_TIEN'
            ? sum.minus(p.soTien)
            : sum.plus(p.soTien),
        new Prisma.Decimal(0),
      );
  }

  async acceptShipment(
    id: number,
    dto: AcceptShipmentDto,
    principal: AuthPrincipal,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const shipment = await this.lockScopedShipment(tx, id, principal);
      const now = new Date();
      if (
        shipment.trangThai !== 'MOI_TAO' ||
        (shipment.hanMangHangDen && shipment.hanMangHangDen <= now)
      )
        throw new ConflictException({
          error: 'SHIPMENT_NOT_ACCEPTABLE',
          message: 'Đơn đã tiếp nhận, hủy hoặc hết hạn mang hàng đến.',
        });
      if (
        dto.items.length !== shipment.hangHoas.length ||
        new Set(dto.items.map((i) => i.cargoId)).size !== dto.items.length ||
        dto.items.some(
          (i) => !shipment.hangHoas.some((h) => h.hangHoaId === i.cargoId),
        )
      )
        throw new BadRequestException({
          error: 'SHIPMENT_MEASUREMENTS_INVALID',
          message: 'Cần cân đo đúng một lần cho tất cả kiện hàng.',
        });
      const route = shipment.tuyenXe ?? shipment.chuyenXe?.tuyenXe;
      if (!route)
        throw new ConflictException({
          error: 'SHIPMENT_ROUTE_NOT_FOUND',
          message: 'Đơn chưa có tuyến hợp lệ.',
        });
      const pricing = await this.cargoPricingService.calculate(
        tx,
        {
          tuyenXeId: route.tuyenXeId,
          nhaXeId: shipment.donGiaoDich.nhaXeId,
          ngayKhoiHanh: new Date(
            `${getBusinessDate(this.businessTimeZone, now)}T00:00:00Z`,
          ),
        },
        {
          senderPointId: shipment.diemGuiId,
          receiverPointId: shipment.diemNhanId,
          pricingContext: shipment.donGiaoDich.phieuDatVe && shipment.chiTietCuocGuiHangs.length === 0
            ? 'BOOKING_LUGGAGE' : 'CARGO_TARIFF',
          items: shipment.hangHoas.map((item) => {
            const measured = dto.items.find(
              (i) => i.cargoId === item.hangHoaId,
            )!;
            return {
              name: item.tenHang,
              tariffType: item.phanLoaiCuoc,
              quantity: item.soLuong,
              loaiHangHoaId: item.loaiHangHoaId,
              weight: measured.weight,
              length: measured.length,
              width: measured.width,
              height: measured.height,
            };
          }),
        },
      );
      // Keep the original service selection surcharge; acceptance changes measured base fee.
      const total = pricing.baseFee
        .plus(shipment.phiDichVu)
        .minus(shipment.soTienGiam);
      if (
        !total.equals(shipment.tongPhi) &&
        (!dto.confirmPriceChange || !dto.note?.trim())
      )
        throw new ConflictException({
          error: 'SHIPMENT_PRICE_CONFIRMATION_REQUIRED',
          message:
            'Cước thay đổi; xác nhận tại quầy và ghi lý do trước khi tiếp nhận.',
          previousFee: shipment.tongPhi.toNumber(),
          totalFee: total.toNumber(),
        });
      for (const item of pricing.items) {
        // Match by persisted cargo order rather than name when names repeat.
        const index = pricing.items.indexOf(item);
        const cargo = shipment.hangHoas[index];
        const measured = dto.items.find((i) => i.cargoId === cargo.hangHoaId)!;
        await tx.hangHoa.update({
          where: { hangHoaId: cargo.hangHoaId },
          data: {
            khoiLuong: item.effectiveUnitWeight,
            khoiLuongThucTe: measured.weight,
            chieuDaiThucTe: measured.length ?? null,
            chieuRongThucTe: measured.width ?? null,
            chieuCaoThucTe: measured.height ?? null,
            chieuDai: measured.length ?? null,
            chieuRong: measured.width ?? null,
            chieuCao: measured.height ?? null,
          },
        });
      }
      await tx.chiTietCuocGuiHang.deleteMany({ where: { phieuGuiHangId: id } });
      for (const rate of pricing.rates)
        await tx.chiTietCuocGuiHang.create({
          data: {
            phieuGuiHangId: id,
            loaiHangHoaId: rate.loaiHangHoaId,
            bangCuocGuiHangId: rate.bangCuocGuiHangId,
            khoiLuongTinhCuoc: rate.totalWeight,
            soTienCuoc: rate.fee,
          },
        });

      const orderTotal = shipment.donGiaoDich.tongTien
        .minus(shipment.tongPhi)
        .plus(total);
      const paid = this.paidAmount(shipment.donGiaoDich.thanhToans);
      await tx.donGiaoDich.update({
        where: { donGiaoDichId: shipment.donGiaoDichId },
        data: {
          tongTien: orderTotal,
          trangThai: paid.greaterThanOrEqualTo(orderTotal)
            ? 'DA_THANH_TOAN'
            : 'CHO_THANH_TOAN',
        },
      });

      await tx.phieuGuiHang.update({
        where: { phieuGuiHangId: id },
        data: {
          trangThai: 'DA_TIEP_NHAN',
          cuocChinh: pricing.baseFee,
          tongPhi: total,
          thoiDiemXacNhanCuoc: now,
          nhanVienXacNhanCuocId: principal.nhanVienId,
        },
      });
      const priceChanged = !total.equals(shipment.tongPhi);
      const historyNote = priceChanged
        ? `Tiếp nhận tại bến. Cân đo thực tế: cước ${shipment.tongPhi.toString()} -> ${total.toString()} đồng.${dto.note?.trim() ? ` Lý do: ${dto.note.trim()}` : ''}`
        : `Tiếp nhận tại bến.${dto.note?.trim() ? ` ${dto.note.trim()}` : ''}`;
      await tx.lichSuTrangThaiPhieuGuiHang.create({
        data: {
          phieuGuiHangId: id,
          trangThai: 'DA_TIEP_NHAN',
          thoiGian: now,
          taiKhoanId: principal.taiKhoanId,
          ghiChu: historyNote,
        },
      });
    });
    return this.findOne(id, principal);
  }

  async availableTrips(id: number, principal: AuthPrincipal) {
    const shipment = await this.findShipmentDetailRecord(id);
    const tenantId = requireTenantPrincipal(principal);
    if (!shipment || !this.isShipmentInTenant(shipment, tenantId))
      throw new NotFoundException({
        error: 'SHIPMENT_NOT_FOUND',
        message: 'Không tìm thấy phiếu gửi hàng.',
      });
    const trips = await this.prisma.chuyenXe.findMany({
      where: {
        tuyenXeId: shipment.tuyenXeId ?? shipment.chuyenXe?.tuyenXeId,
        nhaXeId: tenantId,
        nhanGuiHang: true,
        trangThai: 'CHUA_KHOI_HANH',
      },
      orderBy: [{ ngayKhoiHanh: 'asc' }, { gioKhoiHanh: 'asc' }],
    });
    const data = [];
    for (const trip of trips)
      if (
        combineDeparture(
          trip.ngayKhoiHanh,
          trip.gioKhoiHanh,
          this.businessTimeZone,
        ) > new Date()
      ) {
        const snapshot = await this.cargoCapacityService.getSnapshot(
          this.prisma,
          trip.chuyenXeId,
        );
        if (snapshot)
          data.push({
            tripId: trip.chuyenXeId,
            code: trip.maChuyenXe,
            departureDate: trip.ngayKhoiHanh
              .toISOString()
              .slice(0, 10)
              .split('-')
              .reverse()
              .join('-'),
            departureTime: formatTripTime(trip.gioKhoiHanh),
            capacities: snapshot.capacities,
          });
      }
    return { data };
  }

  async assignShipment(
    id: number,
    dto: AssignShipmentDto,
    principal: AuthPrincipal,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const shipment = await this.lockScopedShipment(tx, id, principal);
      if (shipment.donGiaoDich.phieuDatVe)
        throw new ConflictException({
          error: 'BOOKING_SHIPMENT_TRIP_FIXED',
          message: 'Hàng đi kèm vé phải theo chuyến của hành khách.',
        });
      if (shipment.trangThai !== 'DA_TIEP_NHAN')
        throw new ConflictException({
          error: 'SHIPMENT_NOT_ASSIGNABLE',
          message: 'Chỉ phân chuyến sau khi tiếp nhận hàng.',
        });
      if (shipment.chuyenXeId === dto.tripId) return;
      const tripIds = [
        ...new Set(
          [shipment.chuyenXeId, dto.tripId].filter(
            (id): id is number => id !== null,
          ),
        ),
      ].sort((a, b) => a - b);
      for (const tripId of tripIds)
        await this.cargoCapacityService.lockTrip(tx, tripId);
      const trip = await tx.chuyenXe.findUnique({
        where: { chuyenXeId: dto.tripId },
      });
      if (
        !trip ||
        !trip.nhanGuiHang ||
        trip.trangThai !== 'CHUA_KHOI_HANH' ||
        trip.nhaXeId !== shipment.donGiaoDich.nhaXeId ||
        trip.tuyenXeId !==
          (shipment.tuyenXeId ?? shipment.chuyenXe?.tuyenXeId) ||
        combineDeparture(
          trip.ngayKhoiHanh,
          trip.gioKhoiHanh,
          this.businessTimeZone,
        ) <= new Date()
      )
        throw new ConflictException({
          error: 'SHIPMENT_ASSIGNMENT_INVALID',
          message: 'Chuyến không đúng nhà xe/tuyến hoặc đã khởi hành.',
        });
      const snapshot = await this.cargoCapacityService.getSnapshot(
        tx,
        dto.tripId,
      );
      if (!snapshot)
        throw new ConflictException({
          error: 'TRIP_NOT_FOUND',
          message: 'Không tìm thấy chuyến xe.',
        });
      this.cargoCapacityService.assertAvailable(
        snapshot,
        shipment.hangHoas.map((item) => ({
          group: item.loaiHangHoa.nhomSucChua,
          quantity: item.soLuong,
        })),
      );
      await tx.phieuGuiHang.update({
        where: { phieuGuiHangId: id },
        data: { chuyenXeId: dto.tripId },
      });
      await tx.lichSuPhanChuyenGuiHang.create({
        data: {
          phieuGuiHangId: id,
          chuyenXeTruocId: shipment.chuyenXeId,
          chuyenXeSauId: dto.tripId,
          taiKhoanId: principal.taiKhoanId,
          lyDo: dto.note?.trim() ?? null,
        },
      });
    });
    return this.findOne(id, principal);
  }

  async collectPayment(
    id: number,
    dto: CollectShipmentPaymentDto,
    principal: AuthPrincipal,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const shipment = await this.lockScopedShipment(tx, id, principal);
      if (shipment.trangThai === 'DA_HUY')
        throw new ConflictException({
          error: 'SHIPMENT_CANCELLED',
          message: 'Không thể thu tiền đơn đã hủy.',
        });
      if (shipment.hanMangHangDen && shipment.trangThai === 'MOI_TAO') {
        throw new ConflictException({
          error: 'SHIPMENT_ACCEPTANCE_REQUIRED',
          message: 'Cần cân đo và chốt cước trước khi thu tiền tại bến.',
        });
      }
      const outstanding = new Prisma.Decimal(
        shipment.donGiaoDich.tongTien,
      ).minus(this.paidAmount(shipment.donGiaoDich.thanhToans));
      if (outstanding.lessThanOrEqualTo(0) || !outstanding.equals(dto.amount))
        throw new ConflictException({
          error: 'SHIPMENT_PAYMENT_AMOUNT_MISMATCH',
          message: 'Số tiền phải bằng khoản còn cần thu.',
          outstandingAmount: Prisma.Decimal.max(0, outstanding).toNumber(),
        });
      await tx.thanhToan.create({
        data: {
          donGiaoDichId: shipment.donGiaoDichId,
          soTien: outstanding,
          phuongThuc: 'TAI_BEN',
          loaiGiaoDich: 'THANH_TOAN',
          trangThai: 'THANH_CONG',
          thoiGian: new Date(),
          thoiDiemHoanTat: new Date(),
          laQuyetToanHopLe: true,
          nhanVienXacNhanId: principal.nhanVienId,
        },
      });
      await tx.donGiaoDich.update({
        where: { donGiaoDichId: shipment.donGiaoDichId },
        data: { trangThai: 'DA_THANH_TOAN' },
      });
      await tx.thanhToan.updateMany({
        where: {
          donGiaoDichId: shipment.donGiaoDichId,
          loaiGiaoDich: 'THANH_TOAN',
          trangThai: { in: ['DANG_XU_LY', 'CHO_THANH_TOAN'] },
        },
        data: { trangThai: 'THAT_BAI' },
      });
      await tx.lichSuTrangThaiPhieuGuiHang.create({
        data: {
          phieuGuiHangId: id,
          trangThai: shipment.trangThai,
          thoiGian: new Date(),
          taiKhoanId: principal.taiKhoanId,
          ghiChu: `Thu tại bến ${outstanding.toString()} đồng.${dto.note?.trim() ? ` ${dto.note.trim()}` : ''}`,
        },
      });
    });
    return this.findOne(id, principal);
  }

  async getRoutePoints(tripId: number) {
    const trip = await this.prisma.chuyenXe.findUnique({
      where: { chuyenXeId: tripId },
      select: {
        chuyenXeId: true,
        tuyenXeId: true,
        nhaXeId: true,
        nhanGuiHang: true,
      },
    });

    if (!trip) {
      throw new NotFoundException({
        error: 'TRIP_NOT_FOUND',
        message: 'Không tìm thấy chuyến xe tiếp nhận hàng.',
      });
    }

    if (!trip.nhanGuiHang) {
      throw new ConflictException({
        error: 'TRIP_DOES_NOT_ACCEPT_CARGO',
        message: 'Chuyến xe này không hỗ trợ nhận gửi hàng.',
      });
    }

    const routePoints = await this.prisma.diemGiaoNhanTuyenXe.findMany({
      where: {
        tuyenXeId: trip.tuyenXeId,
        diemGiaoNhanHang: {
          nhaXeId: trip.nhaXeId,
          trangThai: 'HOAT_DONG',
        },
      },
      include: { diemGiaoNhanHang: true },
      orderBy: { diemGiaoNhanHangId: 'asc' },
    });
    const toOption = (point: (typeof routePoints)[number]) => ({
      id: point.diemGiaoNhanHangId,
      name: point.diemGiaoNhanHang.tenDiem,
      address: point.diemGiaoNhanHang.diaChi,
    });

    const senderPoints = routePoints
      .filter(
        (point) =>
          point.diemGiaoNhanHang.trangThai === 'HOAT_DONG' &&
          point.diemGiaoNhanHang.nhaXeId === trip.nhaXeId &&
          (point.vaiTro === 'GUI_HANG' || point.vaiTro === 'CA_HAI'),
      )
      .map(toOption);
    const receiverPoints = routePoints
      .filter(
        (point) =>
          point.diemGiaoNhanHang.trangThai === 'HOAT_DONG' &&
          point.diemGiaoNhanHang.nhaXeId === trip.nhaXeId &&
          (point.vaiTro === 'NHAN_HANG' || point.vaiTro === 'CA_HAI'),
      )
      .map(toOption);

    let rates: Array<{
      senderPointId: number;
      receiverPointId: number;
      categoryId: number;
      minWeight: number;
      maxWeight: number | null;
      fee: number;
    }> = [];
    if (
      typeof this.prisma.bangCuocGuiHang?.findMany === 'function'
    ) {
      const rawRates =
        (await this.prisma.bangCuocGuiHang.findMany({
          where: {
            tuyenXeId: trip.tuyenXeId,
            trangThai: 'HOAT_DONG',
          },
          orderBy: [{ khoiLuongTu: 'asc' }, { loaiHangHoaId: 'asc' }],
        })) ?? [];
      rates = rawRates.map((r) => ({
        senderPointId: 0,
        receiverPointId: 0,
        categoryId: r.loaiHangHoaId,
        minWeight: Number(r.khoiLuongTu),
        maxWeight: r.khoiLuongDen !== null ? Number(r.khoiLuongDen) : null,
        fee: Number(r.mucCuoc),
      }));
    }

    const minFee =
      rates.length > 0 ? Math.min(...rates.map((r) => r.fee)) : null;

    return {
      tripId: trip.chuyenXeId,
      senderPoints,
      receiverPoints,
      rates,
      minFee,
    };
  }

  async createShipment(
    dto: CreateShipmentDto,
    principalOrAccountId?: AuthPrincipal | number,
    idempotencyKey?: string,
  ) {
    const principal =
      typeof principalOrAccountId === 'object' && principalOrAccountId !== null
        ? principalOrAccountId
        : undefined;
    const taiKhoanId =
      typeof principalOrAccountId === 'number'
        ? principalOrAccountId
        : principal?.taiKhoanId;
    const isTenantStaff = principal ? hasTenantRole(principal.roles) : false;
    const isCustomerPrincipal = principal
      ? principal.roles.includes('KHACH_HANG')
      : false;

    if (dto.acceptAtCounter || dto.collectPaymentAtCounter) {
      if (!isTenantStaff) {
        throw new ForbiddenException({
          error: 'FORBIDDEN_COUNTER_OPERATION',
          message:
            'Chỉ nhân viên nhà xe mới được tiếp nhận hoặc thu cước trực tiếp tại quầy.',
        });
      }
      if (dto.collectPaymentAtCounter && !dto.acceptAtCounter) {
        throw new BadRequestException({
          error: 'SHIPMENT_ACCEPTANCE_REQUIRED',
          message:
            'Cần tiếp nhận và chốt cước tại quầy trước khi xác nhận thu tiền.',
        });
      }
    }
    if (dto.tripId === undefined && !idempotencyKey?.trim())
      throw new BadRequestException({
        error: 'IDEMPOTENCY_KEY_REQUIRED',
        message: 'Vui lòng gửi Idempotency-Key để tạo vận đơn.',
      });
    if (
      idempotencyKey &&
      (idempotencyKey.length > 100 || !/^[A-Za-z0-9_-]+$/.test(idempotencyKey))
    )
      throw new BadRequestException({
        error: 'IDEMPOTENCY_KEY_INVALID',
        message: 'Idempotency-Key không hợp lệ.',
      });
    const scope = taiKhoanId
      ? `account:${taiKhoanId}`
      : `guest:${createHash('sha256').update(normalizePhone(dto.sender.phoneNumber)).digest('hex')}`;
    const hash = createHash('sha256').update(JSON.stringify(dto)).digest('hex');
    if (idempotencyKey) {
      const replay = await this.prisma.yeuCauTaoPhieuGuiHang.findUnique({
        where: { phamVi_key: { phamVi: scope, key: idempotencyKey } },
      });
      if (replay) {
        if (replay.payloadHash !== hash)
          throw new ConflictException({
            error: 'IDEMPOTENCY_KEY_CONFLICT',
            message: 'Khóa đã được sử dụng cho nội dung khác.',
          });
        return replay.ketQua as unknown as Omit<
          Awaited<ReturnType<ShipmentsService['getShipmentDetail']>>,
          'timeline' | 'pricing'
        > & {
          pricing: {
            baseFee: number;
            serviceFee: number;
            discount: number;
            totalFee: number;
          };
        };
      }
    }
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException({
        error: 'EMPTY_CARGO_ITEMS',
        message: 'Vui lòng nhập ít nhất một kiện hàng cần gửi.',
      });
    }

    const now = new Date();
    const sendDate =
      dto.tripId === undefined
        ? dto.sendDate
          ? this.validateSendDate(dto.sendDate, now)
          : null
        : null;
    const legacyTrip =
      dto.tripId === undefined
        ? null
        : await this.prisma.chuyenXe.findUnique({
            where: { chuyenXeId: dto.tripId },
            include: {
              tuyenXe: { include: { nhaXe: true } },
              xe: { include: { loaiXe: true } },
            },
          });
    if (dto.tripId !== undefined && !legacyTrip)
      throw new NotFoundException({
        error: 'TRIP_NOT_FOUND',
        message: 'Không tìm thấy chuyến xe tiếp nhận hàng.',
      });
    const route =
      legacyTrip?.tuyenXe ??
      (await this.requireAvailableRoute(
        dto.routeId!,
        sendDate ?? this.validateSendDate(undefined, now),
      ));
    if (isTenantStaff) {
      const tenantId = requireTenantPrincipal(principal!);
      if (route.nhaXeId !== tenantId) {
        throw new NotFoundException({
          error: 'SHIPMENT_ROUTE_NOT_FOUND',
          message: 'Không tìm thấy tuyến nhận hàng.',
        });
      }
      if (legacyTrip && legacyTrip.nhaXeId !== tenantId) {
        throw new NotFoundException({
          error: 'TRIP_NOT_FOUND',
          message: 'Không tìm thấy chuyến xe tiếp nhận hàng.',
        });
      }
    }
    const trip = legacyTrip ?? {
      chuyenXeId: null,
      tuyenXeId: route.tuyenXeId,
      nhaXeId: route.nhaXeId,
      tuyenXe: route,
      maChuyenXe: null,
      xe: null,
    };
    const departureAt = legacyTrip
      ? combineDeparture(
          legacyTrip.ngayKhoiHanh,
          legacyTrip.gioKhoiHanh,
          this.businessTimeZone,
        )
      : null;
    if (legacyTrip) {
      if (!legacyTrip.nhanGuiHang) {
        throw new ConflictException({
          error: 'TRIP_DOES_NOT_ACCEPT_CARGO',
          message: 'Chuyến xe không hỗ trợ nhận gửi hàng.',
        });
      }
      if (
        legacyTrip.trangThai !== 'CHUA_KHOI_HANH' ||
        departureAt! <= now
      ) {
        throw new ConflictException({
          error: 'TRIP_NOT_AVAILABLE',
          message: 'Chuyến xe không mở nhận hàng hoặc đã khởi hành.',
        });
      }
    }

    const senderPhone = normalizePhone(dto.sender.phoneNumber);
    const receiverPhone = normalizePhone(dto.receiver.phoneNumber);

    try {
      return await this.prisma.$transaction(async (tx) => {
        if (idempotencyKey)
          await tx.yeuCauTaoPhieuGuiHang.create({
            data: {
              phamVi: scope,
              key: idempotencyKey,
              payloadHash: hash,
              hetHanLuc: new Date(now.getTime() + 7 * 86400000),
            },
          });
        if (trip.chuyenXeId !== null)
          await this.cargoCapacityService.lockTrip(tx, trip.chuyenXeId);

        const pricing = await this.cargoPricingService.calculate(
          tx,
          {
            chuyenXeId: trip.chuyenXeId ?? undefined,
            tuyenXeId: trip.tuyenXeId,
            nhaXeId: trip.nhaXeId,
            ngayKhoiHanh:
              legacyTrip?.ngayKhoiHanh ??
              sendDate ??
              this.validateSendDate(undefined, now),
          },
          {
            senderPointId: dto.senderPointId,
            receiverPointId: dto.receiverPointId,
            isFragile:
              dto.isFragile ??
              dto.items.some((i) => i.serviceType === 'FRAGILE'),
            isValuable:
              dto.isValuable ??
              dto.items.some((i) => i.serviceType === 'VALUABLE'),
            items: dto.items.map((item) => ({
              name: item.name,
              quantity: item.quantity,
              weight: item.weight,
              categoryName: item.category,
              loaiHangHoaId: item.loaiHangHoaId,
              length: item.length,
              width: item.width,
              height: item.height,
              serviceType: item.serviceType,
            })),
          },
        );
        const diemGuiId = pricing.senderPointId;
        const diemNhanId = pricing.receiverPointId;
        const cuocChinh = pricing.baseFee;
        const phiDichVu = pricing.serviceFee;
        const tongPhi = pricing.totalFee;

        if (trip.chuyenXeId !== null) {
          const capacitySnapshot = await this.cargoCapacityService.getSnapshot(
            tx,
            trip.chuyenXeId,
          );
          if (!capacitySnapshot) {
            throw new NotFoundException({
              error: 'TRIP_NOT_FOUND',
              message: 'Không tìm thấy chuyến xe.',
            });
          }
          this.cargoCapacityService.assertAvailable(
            capacitySnapshot,
            pricing.items.map((item) => ({
              group: item.loaiHangHoa.nhomSucChua as CargoCapacityGroup,
              quantity: item.input.quantity,
            })),
          );
        }
        // Chỉ danh tính đăng nhập đã xác thực mới được gắn với hồ sơ Customer.
        // Guest contact phone là dữ liệu liên hệ, không chứng minh quyền sở hữu tài khoản.
        let customerId: number | null = null;
        if (isCustomerPrincipal && taiKhoanId) {
          const cust = await tx.khachHang.findUnique({
            where: { taiKhoanId },
            select: { khachHangId: true },
          });
          if (cust) {
            customerId = cust.khachHangId;
          } else {
            const newCust = await tx.khachHang.create({
              data: {
                maKhachHang: generateBusinessUuid(),
                taiKhoanId,
              },
            });
            customerId = newCust.khachHangId;
          }
        }

        // 1. Generate collision-resistant transaction and waybill codes.
        const { orderCode: maDonGiaoDich, waybillCode: maVanDon } =
          generateStandaloneShipmentCodes(trip.tuyenXe.nhaXe.maNhaXe, now);

        const isCounterPaid = Boolean(dto.collectPaymentAtCounter);
        // 3. Create DonGiaoDich
        const donGiaoDich = await tx.donGiaoDich.create({
          data: {
            maDonGiaoDich,
            ngayTao: now,
            tongTien: tongPhi,
            trangThai: isCounterPaid ? 'DA_THANH_TOAN' : 'CHO_THANH_TOAN',
            tenKhachHang: dto.sender.fullName.trim(),
            soDienThoaiKhachHang: senderPhone,
            emailKhachHang: dto.sender.email?.trim() || null,
            khachHangId: customerId,
            nhaXeId: trip.nhaXeId,
          },
        });

        const freightPayer = dto.freightPayer ?? 'NGUOI_GUI';

        const paymentAttempt = await tx.thanhToan.create({
          data: {
            soTien: tongPhi,
            phuongThuc: 'TAI_BEN',
            loaiGiaoDich: 'THANH_TOAN',
            thoiGian: now,
            thoiDiemHoanTat: isCounterPaid ? now : null,
            laQuyetToanHopLe: isCounterPaid ? true : undefined,
            nhanVienXacNhanId: isCounterPaid ? (principal?.nhanVienId ?? null) : null,
            trangThai: isCounterPaid
              ? 'THANH_CONG'
              : freightPayer === 'NGUOI_NHAN'
                ? 'CHO_THANH_TOAN'
                : 'DANG_XU_LY',
            donGiaoDichId: donGiaoDich.donGiaoDichId,
          },
          select: { thanhToanId: true, trangThai: true },
        });
        const paymentExpiresAt = new Date(now.getTime() + 72 * 60 * 60 * 1000);

        const receiverCccd = dto.receiver.cccd?.trim() || null;
        const combinedNote =
          [
            receiverCccd ? `[CCCD người nhận: ${receiverCccd}]` : '',
            dto.note?.trim() || '',
          ]
            .filter(Boolean)
            .join(' ') || null;

        const { shipment: phieuGui, items: createdItems } =
          await this.shipmentPersistenceService.persistInTransaction(tx, {
            waybillCode: maVanDon,
            recipientName: dto.receiver.fullName.trim(),
            recipientPhone: receiverPhone,
            sentAt: now,
            baseFee: cuocChinh,
            serviceFee: phiDichVu,
            discount: 0,
            totalFee: tongPhi,
            payer: freightPayer,
            note: combinedNote,
            tripId: trip.chuyenXeId,
            routeId: route.tuyenXeId,
            expectedSendDate: sendDate,
            dropoffDeadline: legacyTrip
              ? null
              : new Date(now.getTime() + 72 * 3600000),
            senderPointId: diemGuiId,
            receiverPointId: diemNhanId,
            orderId: donGiaoDich.donGiaoDichId,
            actorAccountId: taiKhoanId ?? null,
            actorEmployeeId: dto.acceptAtCounter ? (principal?.nhanVienId ?? null) : null,
            historyNote: dto.acceptAtCounter
              ? 'Tạo và tiếp nhận trực tiếp tại quầy'
              : 'Tạo phiếu gửi hàng độc lập',
            acceptedAtCounter: Boolean(dto.acceptAtCounter),
            items: pricing.items.map((resolvedItem, index) => {
              const item = dto.items[index];
              return {
                name: item.name.trim(),
                quantity: item.quantity,
                unitWeight: resolvedItem.effectiveUnitWeight,
                declaredWeight: item.weight,
                length: item.length || null,
                width: item.width || null,
                height: item.height || null,
                description: item.note?.trim() || null,
                cargoTypeId: resolvedItem.loaiHangHoa.loaiHangHoaId,
              };
            }),
            rates: pricing.rates.map((rate) => ({
              cargoTypeId: rate.loaiHangHoaId,
              rateId: rate.bangCuocGuiHangId,
              billableWeight: rate.totalWeight,
              fee: rate.fee,
            })),
          });

        if (isCounterPaid) {
          await tx.lichSuTrangThaiPhieuGuiHang.create({
            data: {
              phieuGuiHangId: phieuGui.phieuGuiHangId,
              trangThai: phieuGui.trangThai,
              thoiGian: now,
              taiKhoanId: taiKhoanId ?? null,
              ghiChu: `Thu tại bến ${tongPhi.toString()} đồng.`,
            },
          });
        }

        const result = {
          dropoffDeadline: legacyTrip
            ? null
            : new Date(now.getTime() + 72 * 3600000).toISOString(),
          expectedSendDate: sendDate ? dto.sendDate! : null,
          shipmentId: phieuGui.phieuGuiHangId,
          orderId: donGiaoDich.donGiaoDichId,
          paymentId: paymentAttempt.thanhToanId,
          paymentExpiresAt: paymentExpiresAt.toISOString(),
          paymentMethod: 'TAI_BEN',
          freightPayer,
          waybillCode: phieuGui.maVanDon,
          orderCode: donGiaoDich.maDonGiaoDich,
          status: phieuGui.trangThai,
          paymentStatus: donGiaoDich.trangThai,
          sentAt: phieuGui.ngayGui.toISOString(),
          pricing: {
            baseFee: cuocChinh.toNumber(),
            serviceFee: phiDichVu.toNumber(),
            discount: 0,
            totalFee: tongPhi.toNumber(),
          },
          sender: {
            fullName: dto.sender.fullName,
            phoneNumber: senderPhone,
            email: dto.sender.email || null,
          },
          receiver: {
            fullName: dto.receiver.fullName,
            phoneNumber: receiverPhone,
            cccd: receiverCccd,
          },
          pickupPoint: {
            id: phieuGui.diemGui.diemGiaoNhanHangId,
            name: phieuGui.diemGui.tenDiem,
            address: phieuGui.diemGui.diaChi,
          },
          dropoffPoint: {
            id: phieuGui.diemNhan.diemGiaoNhanHangId,
            name: phieuGui.diemNhan.tenDiem,
            address: phieuGui.diemNhan.diaChi,
          },
          trip: {
            tripId: trip.chuyenXeId,
            code: trip.maChuyenXe,
            departureTime: departureAt?.toISOString() ?? null,
            route: {
              origin: trip.tuyenXe.diemDi,
              destination: trip.tuyenXe.diemDen,
            },
            busCompany: {
              id: trip.tuyenXe.nhaXe.nhaXeId,
              name: trip.tuyenXe.nhaXe.tenNhaXe,
            },
            vehicle: trip.xe ? { licensePlate: trip.xe.bienSoXe } : null,
          },
          items: createdItems.map((itm) => ({
            id: itm.hangHoaId,
            name: itm.tenHang,
            quantity: itm.soLuong,
            weight: Number(itm.khoiLuong),
            category: itm.loaiHangHoa.tenLoai,
            dimensions:
              itm.chieuDai && itm.chieuRong && itm.chieuCao
                ? `${Number(itm.chieuDai)}x${Number(itm.chieuRong)}x${Number(itm.chieuCao)}cm`
                : null,
            note: itm.moTa,
          })),
          note: phieuGui.ghiChu,
        };
        if (idempotencyKey)
          await tx.yeuCauTaoPhieuGuiHang.update({
            where: { phamVi_key: { phamVi: scope, key: idempotencyKey } },
            data: {
              phieuGuiHangId: phieuGui.phieuGuiHangId,
              ketQua: JSON.parse(
                JSON.stringify(result),
              ) as Prisma.InputJsonValue,
            },
          });
        return result;
      });
    } catch (error: unknown) {
      // A concurrent writer may win the unique key after the initial replay read.
      if (
        idempotencyKey &&
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        const replay = await this.prisma.yeuCauTaoPhieuGuiHang.findUnique({
          where: { phamVi_key: { phamVi: scope, key: idempotencyKey } },
        });
        if (replay?.ketQua) {
          if (replay.payloadHash !== hash)
            throw new ConflictException({
              error: 'IDEMPOTENCY_KEY_CONFLICT',
              message: 'Khóa đã được sử dụng cho nội dung khác.',
            });
          return replay.ketQua as unknown as Omit<
            Awaited<ReturnType<ShipmentsService['getShipmentDetail']>>,
            'timeline' | 'pricing'
          > & {
            pricing: {
              baseFee: number;
              serviceFee: number;
              discount: number;
              totalFee: number;
            };
          };
        }
      }
      throw error;
    }
  }

  async lookupShipment(dto: LookupShipmentDto) {
    const waybillCode = dto.waybillCode.trim().toUpperCase();
    const phone = normalizePhone(dto.phoneNumber);

    const shipment = await this.prisma.phieuGuiHang.findFirst({
      where: {
        OR: [
          { maVanDon: waybillCode },
          { donGiaoDich: { maDonGiaoDich: waybillCode } },
        ],
      },
      select: {
        tuyenXe: { include: { nhaXe: true } },
        hanMangHangDen: true,
        ngayDuKienGui: true,
        maVanDon: true,
        trangThai: true,
        soDienThoaiNguoiNhan: true,
        nguoiTraCuoc: true,
        donGiaoDich: {
          select: {
            donGiaoDichId: true,
            maDonGiaoDich: true,
            soDienThoaiKhachHang: true,
            phieuDatVe: {
              select: {
                khuyenMai: { select: { maKhuyenMai: true } },
              },
            },
            ngayTao: true,
            tongTien: true,
            trangThai: true,
            thanhToans: {
              where: { loaiGiaoDich: 'THANH_TOAN' },
              orderBy: [{ thoiGian: 'desc' }, { thanhToanId: 'desc' }],
              take: 1,
              select: { phuongThuc: true, trangThai: true },
            },
          },
        },
        diemGui: { select: { tenDiem: true, diaChi: true } },
        diemNhan: { select: { tenDiem: true, diaChi: true } },
        chuyenXe: {
          select: {
            ngayKhoiHanh: true,
            gioKhoiHanh: true,
            gioDen: true,
            tuyenXe: {
              select: {
                diemDi: true,
                diemDen: true,
                thoiGianChayPhut: true,
                nhaXe: { select: { tenNhaXe: true } },
              },
            },
          },
        },
        hangHoas: { select: { soLuong: true } },
        lichSuTrangThais: {
          select: { trangThai: true, thoiGian: true },
          orderBy: { thoiGian: 'asc' },
        },
      },
    });

    if (!shipment) {
      throw new NotFoundException({
        error: 'SHIPMENT_NOT_FOUND',
        message:
          'Không tìm thấy phiếu gửi hàng khớp với mã vận đơn đã cung cấp.',
      });
    }

    const senderPhoneMatch =
      normalizePhone(shipment.donGiaoDich.soDienThoaiKhachHang) === phone;
    const receiverPhoneMatch =
      normalizePhone(shipment.soDienThoaiNguoiNhan) === phone;

    if (!senderPhoneMatch && !receiverPhoneMatch) {
      throw new NotFoundException({
        error: 'SHIPMENT_NOT_FOUND',
        message:
          'Số điện thoại không khớp với người gửi hoặc người nhận của mã vận đơn này.',
      });
    }

    const departureAt = shipment.chuyenXe
      ? combineDeparture(
          shipment.chuyenXe.ngayKhoiHanh,
          shipment.chuyenXe.gioKhoiHanh,
          this.businessTimeZone,
        )
      : null;
    const estimatedArrivalAt = shipment.chuyenXe
      ? computeArrival(
          shipment.chuyenXe.ngayKhoiHanh,
          shipment.chuyenXe.gioKhoiHanh,
          shipment.chuyenXe.tuyenXe.thoiGianChayPhut,
          shipment.chuyenXe.gioDen,
          this.businessTimeZone,
        )
      : null;
    const latestPayment = shipment.donGiaoDich.thanhToans[0] ?? null;
    const additionalSePayTransfer = await this.prisma.thanhToan.findFirst({
      where: {
        donGiaoDichId: shipment.donGiaoDich.donGiaoDichId,
        phuongThuc: 'SEPAY',
        loaiGiaoDich: 'THANH_TOAN',
        trangThai: 'CAN_DOI_SOAT',
        maGiaoDichSePay: { not: null },
      },
      select: { phuongThuc: true, trangThai: true },
      orderBy: [{ thoiGian: 'desc' }, { thanhToanId: 'desc' }],
    });
    const isCounterPayment =
      shipment.nguoiTraCuoc === 'NGUOI_NHAN' ||
      latestPayment?.phuongThuc === 'TAI_BEN';
    const paymentExpiresAt = isCounterPayment
      ? new Date(shipment.donGiaoDich.ngayTao.getTime() + 48 * 60 * 60 * 1000)
      : getBookingPaymentDeadline(shipment.donGiaoDich.ngayTao);
    const paymentExpired =
      !isCounterPayment &&
      shipment.donGiaoDich.trangThai === 'CHO_THANH_TOAN' &&
      latestPayment?.trangThai === 'DANG_XU_LY' &&
      paymentExpiresAt <= new Date();

    return {
      waybillCode: shipment.maVanDon,
      status: shipment.trangThai,
      freightPayer: shipment.nguoiTraCuoc,
      orderCode: shipment.donGiaoDich.maDonGiaoDich,
      amount: Number(shipment.donGiaoDich.tongTien),
      orderStatus: shipment.donGiaoDich.trangThai,
      paymentStatus: paymentExpired
        ? 'HET_HAN'
        : (additionalSePayTransfer?.trangThai ??
          latestPayment?.trangThai ??
          null),
      requiresReconciliation:
        Boolean(additionalSePayTransfer) ||
        (latestPayment?.trangThai === 'THANH_CONG' &&
          (['DA_HUY', 'HUY'].includes(shipment.donGiaoDich.trangThai) ||
            shipment.trangThai === 'DA_HUY')),
      paymentMethod:
        additionalSePayTransfer?.phuongThuc ??
        latestPayment?.phuongThuc ??
        null,
      paymentExpiresAt: paymentExpiresAt.toISOString(),
      serverTime: new Date().toISOString(),
      pickupPoint: {
        name: shipment.diemGui.tenDiem,
        address: shipment.diemGui.diaChi,
      },
      dropoffPoint: {
        name: shipment.diemNhan.tenDiem,
        address: shipment.diemNhan.diaChi,
      },
      carrier: {
        name:
          (shipment.tuyenXe ?? shipment.chuyenXe?.tuyenXe)?.nhaXe.tenNhaXe ??
          '',
      },
      route: {
        origin: (shipment.tuyenXe ?? shipment.chuyenXe?.tuyenXe)?.diemDi ?? '',
        destination:
          (shipment.tuyenXe ?? shipment.chuyenXe?.tuyenXe)?.diemDen ?? '',
      },
      scheduledDepartureAt: departureAt?.toISOString() ?? null,
      dropoffDeadline: shipment.hanMangHangDen?.toISOString() ?? null,
      expectedSendDate:
        shipment.ngayDuKienGui
          ?.toISOString()
          .slice(0, 10)
          .split('-')
          .reverse()
          .join('-') ?? null,
      estimatedArrivalAt,
      packageCount: shipment.hangHoas.reduce(
        (total, item) => total + item.soLuong,
        0,
      ),
      bookingPromotionCode:
        shipment.donGiaoDich.phieuDatVe?.khuyenMai?.maKhuyenMai ?? null,
      timeline: shipment.lichSuTrangThais.map((log) => ({
        status: log.trangThai,
        time: log.thoiGian.toISOString(),
      })),
    };
  }

  private async cancelPartialShipmentItemsInTransaction(
    tx: Prisma.TransactionClient,
    shipment: ShipmentCancellationRecord,
    effectiveItemIds: number[],
    remainingItems: ShipmentCancellationRecord['hangHoas'],
    now: Date,
    principalId: number | null,
  ) {
    const isAttachedToTicketBooking = Boolean(shipment.donGiaoDich?.phieuDatVe);
    const hasPaidBeforeCancel =
      shipment.donGiaoDich?.trangThai === 'DA_THANH_TOAN' ||
      (shipment.donGiaoDich?.thanhToans ?? []).some(
        (payment) =>
          payment.loaiGiaoDich !== 'HOAN_TIEN' &&
          (payment.trangThai === 'THANH_CONG' ||
            payment.trangThai === 'DA_THANH_TOAN'),
      );

    if (!isAttachedToTicketBooking && hasPaidBeforeCancel) {
      throw new ConflictException({
        error: 'PAID_SHIPMENT_PARTIAL_CANCEL_NOT_ALLOWED',
        message:
          'Đơn gửi hàng đã thanh toán không hỗ trợ hủy từng kiện. Vui lòng hủy toàn bộ đơn hoặc liên hệ nhà xe để được hỗ trợ.',
      });
    }

    // PARTIAL cancellation of selected items
    await tx.hinhAnhHangHoa.deleteMany({
      where: { hangHoaId: { in: effectiveItemIds } },
    });
    await tx.hangHoa.deleteMany({
      where: {
        phieuGuiHangId: shipment.phieuGuiHangId,
        hangHoaId: { in: effectiveItemIds },
      },
    });

    const tuyenXeId = shipment.tuyenXeId ?? shipment.chuyenXe?.tuyenXeId;
    const nhaXeId =
      shipment.donGiaoDich.nhaXeId ?? shipment.chuyenXe?.nhaXeId;
    const departureDate = shipment.chuyenXe?.ngayKhoiHanh
      ? new Date(shipment.chuyenXe.ngayKhoiHanh)
      : now;

    let newBaseFee = new Prisma.Decimal(0);
    let newServiceFee = shipment.phiDichVu;
    let newTotalFee = newServiceFee;

    if (tuyenXeId && nhaXeId) {
      try {
        const pricing = await this.cargoPricingService.calculate(
          tx,
          {
            tuyenXeId,
            nhaXeId,
            ngayKhoiHanh: departureDate,
          },
          {
            senderPointId: shipment.diemGuiId,
            receiverPointId: shipment.diemNhanId,
            pricingContext: isAttachedToTicketBooking && shipment.chiTietCuocGuiHangs.length === 0
              ? 'BOOKING_LUGGAGE' : 'CARGO_TARIFF',
            items: remainingItems.map((item) => ({
              name: item.tenHang,
              tariffType: item.phanLoaiCuoc,
              quantity: item.soLuong,
              loaiHangHoaId: item.loaiHangHoaId,
              weight: Number(item.khoiLuong),
              length: item.chieuDai ? Number(item.chieuDai) : undefined,
              width: item.chieuRong ? Number(item.chieuRong) : undefined,
              height: item.chieuCao ? Number(item.chieuCao) : undefined,
            })),
          },
        );

        newBaseFee = pricing.baseFee;
        newServiceFee = shipment.phiDichVu;
        newTotalFee = newBaseFee.plus(newServiceFee);

        await tx.chiTietCuocGuiHang.deleteMany({
          where: { phieuGuiHangId: shipment.phieuGuiHangId },
        });

        for (const rate of pricing.rates) {
          await tx.chiTietCuocGuiHang.create({
            data: {
              phieuGuiHangId: shipment.phieuGuiHangId,
              loaiHangHoaId: rate.loaiHangHoaId,
              bangCuocGuiHangId: rate.bangCuocGuiHangId,
              khoiLuongTinhCuoc: new Prisma.Decimal(rate.totalWeight),
              soTienCuoc: new Prisma.Decimal(rate.fee),
            },
          });
        }
      } catch (error) {
        // Classified accompanying items must never silently fall back to an
        // item-count ratio: vehicle and package prices can differ substantially.
        if (isAttachedToTicketBooking && remainingItems.some(item => item.phanLoaiCuoc != null)) throw error;
        const remainingRatio =
          remainingItems.length / shipment.hangHoas.length;
        newBaseFee = shipment.cuocChinh
          .mul(remainingRatio)
          .toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);
        newServiceFee = shipment.phiDichVu;
        newTotalFee = newBaseFee.plus(newServiceFee);
      }
    }

    await tx.phieuGuiHang.update({
      where: { phieuGuiHangId: shipment.phieuGuiHangId },
      data: {
        cuocChinh: newBaseFee,
        phiDichVu: newServiceFee,
        tongPhi: newTotalFee,
        updatedAt: now,
      },
    });

    if (!isAttachedToTicketBooking) {
      await tx.donGiaoDich.updateMany({
        where: {
          donGiaoDichId: shipment.donGiaoDich.donGiaoDichId,
          trangThai: 'CHO_THANH_TOAN',
        },
        data: { tongTien: newTotalFee },
      });

      await tx.thanhToan.updateMany({
        where: {
          donGiaoDichId: shipment.donGiaoDich.donGiaoDichId,
          loaiGiaoDich: { not: 'HOAN_TIEN' },
          trangThai: { in: ['DANG_XU_LY', 'CHO_THANH_TOAN'] },
        },
        data: { soTien: newTotalFee },
      });
    }

    const itemsToRemove = shipment.hangHoas.filter((h) =>
      effectiveItemIds.includes(h.hangHoaId),
    );
    const removedNames = itemsToRemove
      .map((h) => `${h.soLuong}x ${h.tenHang}`)
      .join(', ');

    await tx.lichSuTrangThaiPhieuGuiHang.create({
      data: {
        phieuGuiHangId: shipment.phieuGuiHangId,
        trangThai: 'MOI_TAO',
        thoiGian: now,
        taiKhoanId: principalId,
        ghiChu: `Khách hàng hủy ${effectiveItemIds.length} kiện: ${removedNames}. Cước mới: ${newTotalFee.toString()} đ.`,
      },
    });

    return {
      waybillCode: shipment.maVanDon,
      status: 'MOI_TAO' as const,
      updatedAt: now.toISOString(),
      hasPaidBeforeCancel: false,
      cancelledItemIds: effectiveItemIds,
      remainingItemsCount: remainingItems.length,
      newTotalFee: newTotalFee.toNumber(),
      message: `Đã hủy ${effectiveItemIds.length} kiện hành lý. Còn lại ${remainingItems.length} kiện trong đơn.`,
    };
  }

  async cancelAttachedCargoSelectionInTransaction(
    tx: Prisma.TransactionClient,
    orderId: number,
    itemIds: number[],
    now: Date,
  ) {
    const shipment = await tx.phieuGuiHang.findUnique({
      where: { donGiaoDichId: orderId },
      select: SHIPMENT_CANCELLATION_SELECT,
    });
    if (!shipment || shipment.trangThai !== 'MOI_TAO') {
      throw new ConflictException({
        error: 'SHIPMENT_CANNOT_BE_CANCELLED_ONLINE',
        message: 'Hành lý không còn ở trạng thái Mới tạo. Vui lòng tải lại thông tin đơn.',
      });
    }

    const selectedIds = [...new Set(itemIds)];
    const currentIds = new Set(shipment.hangHoas.map((item) => item.hangHoaId));
    if (
      selectedIds.length === 0 ||
      selectedIds.some((id) => !Number.isInteger(id) || !currentIds.has(id))
    ) {
      throw new BadRequestException({
        error: 'INVALID_CARGO_ITEM_IDS',
        message: 'Một hoặc nhiều mục hành lý đã thay đổi. Vui lòng tải lại thông tin đơn.',
      });
    }

    const remainingItems = shipment.hangHoas.filter(
      (item) => !selectedIds.includes(item.hangHoaId),
    );
    if (remainingItems.length > 0) {
      return this.cancelPartialShipmentItemsInTransaction(
        tx,
        shipment,
        selectedIds,
        remainingItems,
        now,
        null,
      );
    }

    const updated = await tx.phieuGuiHang.updateMany({
      where: { phieuGuiHangId: shipment.phieuGuiHangId, trangThai: 'MOI_TAO' },
      data: { trangThai: 'DA_HUY', updatedAt: now },
    });
    if (updated.count !== 1) {
      throw new ConflictException({
        error: 'CONCURRENT_STATUS_UPDATE',
        message: 'Trạng thái hành lý đã thay đổi. Vui lòng tải lại thông tin đơn.',
      });
    }
    await tx.lichSuTrangThaiPhieuGuiHang.create({
      data: {
        phieuGuiHangId: shipment.phieuGuiHangId,
        trangThai: 'DA_HUY',
        thoiGian: now,
        taiKhoanId: null,
        ghiChu: 'Khách hàng chọn hủy toàn bộ hành lý khi xác nhận hủy vé',
      },
    });
    return {
      waybillCode: shipment.maVanDon,
      status: 'DA_HUY' as const,
      cancelledItemIds: selectedIds,
      remainingItemsCount: 0,
      newTotalFee: 0,
    };
  }

  async cancelCustomerShipment(
    dto: CancelShipmentDto,
    principal?: AuthPrincipal,
  ) {
    const waybillCode = dto.waybillCode.trim().toUpperCase();
    const phone = normalizePhone(dto.phoneNumber);

    const snapshot = await this.prisma.phieuGuiHang.findFirst({
      where: {
        OR: [
          { maVanDon: waybillCode },
          { donGiaoDich: { maDonGiaoDich: waybillCode } },
        ],
      },
      select: {
        phieuGuiHangId: true,
        donGiaoDichId: true,
        soDienThoaiNguoiNhan: true,
        donGiaoDich: {
          select: {
            soDienThoaiKhachHang: true,
          },
        },
      },
    });

    if (!snapshot) {
      throw new NotFoundException({
        error: 'SHIPMENT_NOT_FOUND',
        message:
          'Không tìm thấy phiếu gửi hàng khớp với mã vận đơn đã cung cấp.',
      });
    }

    const senderPhoneMatch =
      normalizePhone(snapshot.donGiaoDich.soDienThoaiKhachHang) === phone;
    const receiverPhoneMatch =
      normalizePhone(snapshot.soDienThoaiNguoiNhan) === phone;

    if (!senderPhoneMatch && !receiverPhoneMatch) {
      throw new NotFoundException({
        error: 'SHIPMENT_NOT_FOUND',
        message:
          'Số điện thoại không khớp với người gửi hoặc người nhận của mã vận đơn này.',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const orderLocked = await lockPaymentOrder(tx, snapshot.donGiaoDichId);
      if (!orderLocked) {
        throw new NotFoundException({
          error: 'SHIPMENT_NOT_FOUND',
          message: 'Không tìm thấy phiếu gửi hàng.',
        });
      }

      const shipment = await tx.phieuGuiHang.findUnique({
        where: { phieuGuiHangId: snapshot.phieuGuiHangId },
        select: SHIPMENT_CANCELLATION_SELECT,
      });

      if (!shipment) {
        throw new NotFoundException({
          error: 'SHIPMENT_NOT_FOUND',
          message: 'Không tìm thấy phiếu gửi hàng.',
        });
      }

      if (shipment.trangThai === 'DA_HUY') {
        throw new BadRequestException({
          error: 'SHIPMENT_ALREADY_CANCELLED',
          message: 'Đơn gửi hàng này đã được hủy trước đó.',
        });
      }

      if (shipment.trangThai !== 'MOI_TAO') {
        throw new ConflictException({
          error: 'SHIPMENT_CANNOT_BE_CANCELLED_ONLINE',
          message:
            'Chỉ có thể hủy trực tuyến khi đơn hàng ở trạng thái Mới tạo (chưa mang hàng ra bến). Hàng đã được tiếp nhận, vui lòng liên hệ trực tiếp nhà xe để được hỗ trợ.',
        });
      }

      const now = new Date();
      const isAttachedToTicketBooking = Boolean(shipment.donGiaoDich.phieuDatVe);

      // Handle partial cancellation if specific itemIds or itemIndices are provided
      let effectiveItemIds: number[] | null = null;
      if (dto.itemIds && dto.itemIds.length > 0) {
        effectiveItemIds = dto.itemIds;
      } else if (dto.itemIndices && dto.itemIndices.length > 0) {
        effectiveItemIds = dto.itemIndices
          .map((idx) => shipment.hangHoas[idx]?.hangHoaId)
          .filter((id): id is number => typeof id === 'number');
      }

      if (effectiveItemIds && effectiveItemIds.length > 0) {
        const allCurrentIds = shipment.hangHoas.map((h) => h.hangHoaId);
        const invalidIds = effectiveItemIds.filter((id) => !allCurrentIds.includes(id));
        if (invalidIds.length > 0) {
          throw new BadRequestException({
            error: 'INVALID_CARGO_ITEM_IDS',
            message: 'Một hoặc nhiều kiện hàng không thuộc vận đơn này.',
          });
        }

        const remainingItems = shipment.hangHoas.filter(
          (h) => !effectiveItemIds!.includes(h.hangHoaId),
        );

        if (remainingItems.length > 0) {
          return this.cancelPartialShipmentItemsInTransaction(
            tx,
            shipment,
            effectiveItemIds,
            remainingItems,
            now,
            principal?.taiKhoanId ?? null,
          );
        }
      }

      // FULL cancellation of the entire shipment
      if (!isAttachedToTicketBooking) {
        await tx.donGiaoDich.updateMany({
          where: {
            donGiaoDichId: shipment.donGiaoDich.donGiaoDichId,
          },
          data: { trangThai: 'DA_HUY' },
        });

        await tx.thanhToan.updateMany({
          where: {
            donGiaoDichId: shipment.donGiaoDich.donGiaoDichId,
            trangThai: { in: ['DANG_XU_LY', 'CHO_THANH_TOAN'] },
          },
          data: { trangThai: 'THAT_BAI' },
        });
      }

      const updated = await tx.phieuGuiHang.updateMany({
        where: {
          phieuGuiHangId: shipment.phieuGuiHangId,
          trangThai: 'MOI_TAO',
        },
        data: {
          trangThai: 'DA_HUY',
          updatedAt: now,
        },
      });

      if (updated.count !== 1) {
        throw new ConflictException({
          error: 'CONCURRENT_STATUS_UPDATE',
          message:
            'Trạng thái phiếu gửi hàng đã bị thay đổi bởi thao tác khác.',
        });
      }

      const cancelReason =
        dto.reason?.trim() || 'Khách hàng chủ động hủy đơn trực tuyến';

      await tx.lichSuTrangThaiPhieuGuiHang.create({
        data: {
          phieuGuiHangId: shipment.phieuGuiHangId,
          trangThai: 'DA_HUY',
          thoiGian: now,
          taiKhoanId: principal?.taiKhoanId ?? null,
          ghiChu: cancelReason,
        },
      });

      const hasPaidBeforeCancel = shipment.donGiaoDich.thanhToans.some(
        (payment) =>
          payment.loaiGiaoDich !== 'HOAN_TIEN' &&
          (payment.trangThai === 'THANH_CONG' ||
            payment.trangThai === 'DA_THANH_TOAN'),
      );

      return {
        waybillCode: shipment.maVanDon,
        status: 'DA_HUY' as const,
        updatedAt: now.toISOString(),
        hasPaidBeforeCancel,
        message: hasPaidBeforeCancel
          ? 'Hủy đơn gửi hàng thành công. Quý khách đã thanh toán cước trước đó vui lòng liên hệ trực tiếp nhà xe để được hỗ trợ hoàn tiền.'
          : 'Hủy đơn gửi hàng thành công.',
      };
    });
  }

  async getShipmentDetail(id: number, principal?: AuthPrincipal) {
    this.assertShipmentPrincipal(principal);
    const shipment = await this.findShipmentDetailRecord(id);

    if (!shipment) {
      throw new NotFoundException({
        error: 'SHIPMENT_NOT_FOUND',
        message: 'Không tìm thấy phiếu gửi hàng.',
      });
    }

    await this.assertShipmentOwnership(principal, shipment);

    const departureAt = shipment.chuyenXe
      ? combineDeparture(
          shipment.chuyenXe.ngayKhoiHanh,
          shipment.chuyenXe.gioKhoiHanh,
          this.businessTimeZone,
        )
      : null;
    const latestPayment = shipment.donGiaoDich.thanhToans?.[0] ?? null;
    const isCounterPayment =
      shipment.nguoiTraCuoc === 'NGUOI_NHAN' ||
      latestPayment?.phuongThuc === 'TAI_BEN';
    const paymentExpiresAt = isCounterPayment
      ? new Date(shipment.donGiaoDich.ngayTao.getTime() + 48 * 60 * 60 * 1000)
      : getBookingPaymentDeadline(shipment.donGiaoDich.ngayTao);

    return {
      shipmentId: shipment.phieuGuiHangId,
      orderId: shipment.donGiaoDich.donGiaoDichId,
      paymentId: latestPayment?.thanhToanId ?? 0,
      paymentExpiresAt: paymentExpiresAt.toISOString(),
      paymentMethod:
        latestPayment?.phuongThuc ?? (isCounterPayment ? 'TAI_BEN' : 'ONLINE'),
      freightPayer: shipment.nguoiTraCuoc,
      waybillCode: shipment.maVanDon,
      orderCode: shipment.donGiaoDich.maDonGiaoDich,
      status: shipment.trangThai,
      paymentStatus: shipment.donGiaoDich.trangThai,
      dropoffDeadline: shipment.hanMangHangDen?.toISOString() ?? null,
      expectedSendDate:
        shipment.ngayDuKienGui
          ?.toISOString()
          .slice(0, 10)
          .split('-')
          .reverse()
          .join('-') ?? null,
      sentAt: shipment.ngayGui.toISOString(),
      pricing: {
        baseFee: Number(shipment.cuocChinh),
        serviceFee: Number(shipment.phiDichVu),
        discount: Number(shipment.soTienGiam),
        totalFee: Number(shipment.tongPhi),
        estimatedFee:
          shipment.cuocDuTinh == null ? null : Number(shipment.cuocDuTinh),
        confirmedAt: shipment.thoiDiemXacNhanCuoc?.toISOString() ?? null,
        paidAmount: this.paidAmount(shipment.donGiaoDich.thanhToans).toNumber(),
        outstandingAmount: Prisma.Decimal.max(
          0,
          new Prisma.Decimal(shipment.donGiaoDich.tongTien).minus(
            this.paidAmount(shipment.donGiaoDich.thanhToans),
          ),
        ).toNumber(),
      },
      sender: {
        fullName: shipment.donGiaoDich.tenKhachHang,
        phoneNumber: shipment.donGiaoDich.soDienThoaiKhachHang,
        email: shipment.donGiaoDich.emailKhachHang,
      },
      receiver: {
        fullName: shipment.tenNguoiNhan,
        phoneNumber: shipment.soDienThoaiNguoiNhan,
        cccd: extractReceiverCccd(shipment.ghiChu),
      },
      pickupPoint: {
        id: shipment.diemGui.diemGiaoNhanHangId,
        name: shipment.diemGui.tenDiem,
        address: shipment.diemGui.diaChi,
      },
      dropoffPoint: {
        id: shipment.diemNhan.diemGiaoNhanHangId,
        name: shipment.diemNhan.tenDiem,
        address: shipment.diemNhan.diaChi,
      },
      trip: {
        tripId: shipment.chuyenXe?.chuyenXeId ?? null,
        code: shipment.chuyenXe?.maChuyenXe ?? null,
        departureTime: departureAt?.toISOString() ?? null,
        route: {
          origin:
            (shipment.tuyenXe ?? shipment.chuyenXe?.tuyenXe)?.diemDi ?? '',
          destination:
            (shipment.tuyenXe ?? shipment.chuyenXe?.tuyenXe)?.diemDen ?? '',
        },
        busCompany: {
          id: shipment.donGiaoDich.nhaXeId,
          name:
            (shipment.tuyenXe ?? shipment.chuyenXe?.tuyenXe)?.nhaXe.tenNhaXe ??
            '',
        },
        vehicle: shipment.chuyenXe
          ? { licensePlate: shipment.chuyenXe.xe.bienSoXe }
          : null,
      },
      items: shipment.hangHoas.map((itm) => ({
        id: itm.hangHoaId,
        name: itm.tenHang,
        quantity: itm.soLuong,
        weight: Number(itm.khoiLuong),
        category: itm.loaiHangHoa.tenLoai,
        dimensions:
          itm.chieuDai && itm.chieuRong && itm.chieuCao
            ? `${Number(itm.chieuDai)}x${Number(itm.chieuRong)}x${Number(itm.chieuCao)}cm`
            : null,
        note: itm.moTa,
      })),
      timeline: shipment.lichSuTrangThais.map((log) => ({
        id: log.lichSuTrangThaiId,
        status: log.trangThai,
        time: log.thoiGian.toISOString(),
        note: log.ghiChu,
      })),
      note: shipment.ghiChu,
    };
  }

  async findAll(
    query: ShipmentQueryDto,
    principal: AuthPrincipal,
  ): Promise<{
    data: ShipmentSummary[];
    meta: {
      page: number;
      pageSize: number;
      totalItems: number;
      totalPages: number;
    };
  }> {
    requireTenantPrincipal(principal);
    const page = await this.queryShipmentPage(query, principal);
    return {
      data: page.records.map((record) => ({
        shipmentId: record.phieuGuiHangId,
        waybillCode: record.maVanDon,
        ...this.shipmentOperationalInfo(record),
        sentAt: record.ngayGui.toISOString(),
        status: record.trangThai,
        sender: {
          fullName: record.donGiaoDich.tenKhachHang,
          phoneNumber: record.donGiaoDich.soDienThoaiKhachHang,
        },
        receiver: {
          fullName: record.tenNguoiNhan,
          phoneNumber: record.soDienThoaiNguoiNhan,
        },
        trip: record.chuyenXe
          ? {
              tripId: record.chuyenXe.chuyenXeId,
              code: record.chuyenXe.maChuyenXe,
              departureDate: formatTripDate(record.chuyenXe.ngayKhoiHanh),
              departureTime: formatTripTime(record.chuyenXe.gioKhoiHanh),
            }
          : null,
        originPoint: {
          pointId: record.diemGui.diemGiaoNhanHangId,
          name: record.diemGui.tenDiem,
          code: record.diemGui.maDiem,
          address: record.diemGui.diaChi,
        },
        destinationPoint: {
          pointId: record.diemNhan.diemGiaoNhanHangId,
          name: record.diemNhan.tenDiem,
          code: record.diemNhan.maDiem,
          address: record.diemNhan.diaChi,
        },
        totalFee: toVnd(record.tongPhi),
      })),
      meta: page.meta,
    };
  }

  async listShipments(query: ShipmentQueryDto, principal?: AuthPrincipal) {
    this.assertShipmentPrincipal(principal);
    const page = await this.queryShipmentPage(query, principal);

    return {
      data: page.records.map((shipment) => ({
        shipmentId: shipment.phieuGuiHangId,
        waybillCode: shipment.maVanDon,
        orderCode: shipment.donGiaoDich.maDonGiaoDich,
        sentAt: shipment.ngayGui.toISOString(),
        status: shipment.trangThai,
        paymentStatus: shipment.donGiaoDich.trangThai,
        paymentExpiresAt: getBookingPaymentDeadline(
          shipment.donGiaoDich.ngayTao,
        ).toISOString(),
        totalFee: toVnd(shipment.tongPhi),
        sender: {
          fullName: shipment.donGiaoDich.tenKhachHang,
          phoneNumber: shipment.donGiaoDich.soDienThoaiKhachHang,
        },
        receiver: {
          fullName: shipment.tenNguoiNhan,
          phoneNumber: shipment.soDienThoaiNguoiNhan,
        },
        trip: {
          tripId: shipment.chuyenXe?.chuyenXeId ?? null,
          code: shipment.chuyenXe?.maChuyenXe ?? null,
          route: `${(shipment.tuyenXe ?? shipment.chuyenXe?.tuyenXe)?.diemDi ?? ''} → ${(shipment.tuyenXe ?? shipment.chuyenXe?.tuyenXe)?.diemDen ?? ''}`,
          busCompany:
            (shipment.tuyenXe ?? shipment.chuyenXe?.tuyenXe)?.nhaXe.tenNhaXe ??
            '',
        },
        itemsCount: shipment.hangHoas.length,
      })),
      meta: page.meta,
    };
  }

  async findOne(id: number, principal: AuthPrincipal) {
    const tenantId = requireTenantPrincipal(principal);
    const record = await this.findShipmentDetailRecord(id);
    if (!record || !this.isShipmentInTenant(record, tenantId)) {
      throw new NotFoundException({
        error: 'SHIPMENT_NOT_FOUND',
        message: 'Không tìm thấy phiếu gửi hàng.',
      });
    }

    const data = {
      shipmentId: record.phieuGuiHangId,
      waybillCode: record.maVanDon,
      ...this.shipmentOperationalInfo(record),
      sentAt: record.ngayGui.toISOString(),
      status: record.trangThai,
      paymentStatus: record.donGiaoDich.trangThai,
      note: record.ghiChu ?? null,
      sender: {
        fullName: record.donGiaoDich.tenKhachHang,
        phoneNumber: record.donGiaoDich.soDienThoaiKhachHang,
      },
      receiver: {
        fullName: record.tenNguoiNhan,
        phoneNumber: record.soDienThoaiNguoiNhan,
      },
      trip: record.chuyenXe
        ? {
            tripId: record.chuyenXe.chuyenXeId,
            code: record.chuyenXe.maChuyenXe,
            departureDate: formatTripDate(record.chuyenXe.ngayKhoiHanh),
            departureTime: formatTripTime(record.chuyenXe.gioKhoiHanh),
          }
        : null,
      originPoint: {
        pointId: record.diemGui.diemGiaoNhanHangId,
        name: record.diemGui.tenDiem,
        code: record.diemGui.maDiem,
        address: record.diemGui.diaChi,
      },
      destinationPoint: {
        pointId: record.diemNhan.diemGiaoNhanHangId,
        name: record.diemNhan.tenDiem,
        code: record.diemNhan.maDiem,
        address: record.diemNhan.diaChi,
      },
      cargoItems: record.hangHoas.map((item): CargoItemDetail => ({
        cargoId: item.hangHoaId,
        name: item.tenHang,
        typeName: item.loaiHangHoa.tenLoai,
        weightKg: Number(item.khoiLuong),
        declaredWeightKg:
          item.khoiLuongKhaiBao == null ? null : Number(item.khoiLuongKhaiBao),
        actualWeightKg:
          item.khoiLuongThucTe == null ? null : Number(item.khoiLuongThucTe),
        quantity: item.soLuong,
        dimensions:
          item.chieuDai != null &&
          item.chieuRong != null &&
          item.chieuCao != null
            ? {
                length: Number(item.chieuDai),
                width: Number(item.chieuRong),
                height: Number(item.chieuCao),
              }
            : null,
        declaredValue:
          item.giaTriKhaiBao != null ? toVnd(item.giaTriKhaiBao) : null,
        description: item.moTa ?? null,
      })),
      cargoFeeDetails: record.chiTietCuocGuiHangs.map(
        (detail): CargoFeeDetail => ({
          feeDetailId: detail.chiTietCuocGuiHangId,
          cargoTypeName: detail.loaiHangHoa.tenLoai,
          chargeableWeightKg: Number(detail.khoiLuongTinhCuoc),
          fee: toVnd(detail.soTienCuoc),
        }),
      ),
      feeSummary: {
        mainFee: toVnd(record.cuocChinh),
        serviceFee: toVnd(record.phiDichVu),
        discountAmount: toVnd(record.soTienGiam),
        totalFee: toVnd(record.tongPhi),
        estimatedFee:
          record.cuocDuTinh == null ? null : Number(record.cuocDuTinh),
        confirmedAt: record.thoiDiemXacNhanCuoc?.toISOString() ?? null,
        paidAmount: this.paidAmount(record.donGiaoDich.thanhToans).toNumber(),
        outstandingAmount: Prisma.Decimal.max(
          0,
          new Prisma.Decimal(record.donGiaoDich.tongTien).minus(
            this.paidAmount(record.donGiaoDich.thanhToans),
          ),
        ).toNumber(),
        freightPayer: record.nguoiTraCuoc,
      },
      history: record.lichSuTrangThais.map((history): ShipmentHistoryItem => ({
        historyId: history.lichSuTrangThaiId,
        status: history.trangThai,
        time: history.thoiGian.toISOString(),
        note: history.ghiChu ?? null,
        actor: history.taiKhoan
          ? {
              accountId: history.taiKhoan.taiKhoanId,
              fullName: history.taiKhoan?.nhanVien?.hoTen ?? history.taiKhoan?.khachHang?.hoTen ?? 'Người dùng',
            }
          : null,
      })),
      assignmentHistory: (record.lichSuPhanChuyens ?? []).map((log) => ({
        id: log.lichSuPhanChuyenGuiHangId,
        previousTripId: log.chuyenXeTruocId,
        tripId: log.chuyenXeSauId,
        note: log.lyDo,
        time: log.thoiGian.toISOString(),
        actor: log.taiKhoan
          ? { accountId: log.taiKhoanId, fullName: log.taiKhoan?.nhanVien?.hoTen ?? log.taiKhoan?.khachHang?.hoTen ?? 'Người dùng' }
          : null,
      })),
      };

    return { data };
  }

  private async queryShipmentPage(
    query: ShipmentQueryDto,
    principal: AuthPrincipal,
  ) {
    this.assertShipmentPrincipal(principal);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const sortDirection: Prisma.SortOrder =
      query.sortDirection === 'asc' ? 'asc' : 'desc';
    const conditions: Prisma.PhieuGuiHangWhereInput[] = [];

    if (hasTenantRole(principal.roles)) {
      const tenantId = requireTenantPrincipal(principal);
      conditions.push(
        { donGiaoDich: { nhaXeId: tenantId } },
        { OR: [{ chuyenXeId: null }, { chuyenXe: { nhaXeId: tenantId } }] },
        { diemGui: { nhaXeId: tenantId } },
        { diemNhan: { nhaXeId: tenantId } },
      );
    } else if (principal.roles.includes('KHACH_HANG')) {
      const customer = await this.prisma.khachHang.findUnique({
        where: { taiKhoanId: principal.taiKhoanId },
        select: { khachHangId: true },
      });
      if (!customer) {
        throw new ForbiddenException({
          error: 'FORBIDDEN_SCOPE',
          message: 'Tài khoản chưa có hồ sơ khách hàng hợp lệ.',
        });
      }
      conditions.push({
        donGiaoDich: { khachHangId: customer.khachHangId },
      });
    } else {
      throw new ForbiddenException({
        error: 'FORBIDDEN_SCOPE',
        message: 'Bạn không có quyền xem danh sách phiếu gửi hàng.',
      });
    }

    if (query.status) conditions.push({ trangThai: query.status });
    if (query.search?.trim()) {
      const search = query.search.trim();
      conditions.push({
        OR: [
          { maVanDon: { contains: search } },
          { tenNguoiNhan: { contains: search } },
          { soDienThoaiNguoiNhan: { contains: search } },
          { donGiaoDich: { tenKhachHang: { contains: search } } },
          { donGiaoDich: { soDienThoaiKhachHang: { contains: search } } },
        ],
      });
    }

    const where: Prisma.PhieuGuiHangWhereInput = { AND: conditions };
    const [totalItems, records] = await Promise.all([
      this.prisma.phieuGuiHang.count({ where }),
      this.prisma.phieuGuiHang.findMany({
        where,
        orderBy: [
          { ngayGui: sortDirection },
          { phieuGuiHangId: sortDirection },
        ],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: SHIPMENT_LIST_INCLUDE,
      }),
    ]);

    return {
      records,
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / pageSize),
      },
    };
  }

  private findShipmentDetailRecord(id: number) {
    return this.prisma.phieuGuiHang.findUnique({
      where: { phieuGuiHangId: id },
      include: SHIPMENT_DETAIL_INCLUDE,
    });
  }

  private isShipmentInTenant(
    shipment: {
      donGiaoDich: { nhaXeId: number };
      chuyenXe: { nhaXeId: number } | null;
      diemGui: { nhaXeId: number };
      diemNhan: { nhaXeId: number };
    },
    tenantId: number,
  ): boolean {
    return (
      shipment.donGiaoDich.nhaXeId === tenantId &&
      (!shipment.chuyenXe || shipment.chuyenXe.nhaXeId === tenantId) &&
      shipment.diemGui.nhaXeId === tenantId &&
      shipment.diemNhan.nhaXeId === tenantId
    );
  }

  async updateStatus(
    id: number,
    dto: UpdateShipmentStatusDto,
    principal: AuthPrincipal,
  ): Promise<{
    data: {
      shipmentId: number;
      status: TrangThaiPhieuGuiHang;
      updatedAt: string;
    };
  }> {
    const tenantId = requireTenantPrincipal(principal);
    if (dto.status === 'DA_HUY' && !dto.note?.trim()) {
      throw new BadRequestException({
        error: 'CANCELLATION_REASON_REQUIRED',
        message: 'Vui lòng nhập lý do từ chối / hủy phiếu gửi hàng.',
      });
    }

    const snapshot = await this.prisma.phieuGuiHang.findUnique({
      where: { phieuGuiHangId: id },
      select: { donGiaoDichId: true },
    });
    if (!snapshot) {
      throw new NotFoundException({
        error: 'SHIPMENT_NOT_FOUND',
        message: 'Không tìm thấy phiếu gửi hàng.',
      });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const orderLocked = await lockPaymentOrder(tx, snapshot.donGiaoDichId);
      if (!orderLocked) {
        throw new NotFoundException({
          error: 'SHIPMENT_NOT_FOUND',
          message: 'Không tìm thấy phiếu gửi hàng.',
        });
      }

      const shipment = await tx.phieuGuiHang.findUnique({
        where: { phieuGuiHangId: id },
        include: {
          donGiaoDich: {
            select: {
              donGiaoDichId: true,
              nhaXeId: true,
              trangThai: true,
              phieuDatVe: { select: { phieuDatVeId: true } },
              thanhToans: {
                select: {
                  loaiGiaoDich: true,
                  trangThai: true,
                  phuongThuc: true,
                  soTien: true,
                },
              },
            },
          },
          chuyenXe: { select: { nhaXeId: true } },
          diemGui: { select: { nhaXeId: true } },
          diemNhan: { select: { nhaXeId: true } },
        },
      });
      if (!shipment || !this.isShipmentInTenant(shipment, tenantId)) {
        throw new NotFoundException({
          error: 'SHIPMENT_NOT_FOUND',
          message: 'Không tìm thấy phiếu gửi hàng.',
        });
      }

      const currentStatus = shipment.trangThai;
      const targetStatus = dto.status;
      const transitions: Record<
        TrangThaiPhieuGuiHang,
        TrangThaiPhieuGuiHang[]
      > = {
        MOI_TAO: ['DA_TIEP_NHAN', 'DA_HUY'],
        DA_TIEP_NHAN: ['DANG_VAN_CHUYEN', 'DA_HUY'],
        DANG_VAN_CHUYEN: ['DA_GIAO'],
        DA_GIAO: [],
        DA_HUY: [],
      };
      if (!transitions[currentStatus].includes(targetStatus)) {
        throw new ConflictException({
          error: 'INVALID_STATUS_TRANSITION',
          message: `Không thể chuyển trạng thái từ ${currentStatus} sang ${targetStatus}.`,
        });
      }

      const now = new Date();

      if (targetStatus === 'DA_HUY') {
        if (shipment.donGiaoDich.phieuDatVe)
          throw new ConflictException({
            error: 'BOOKING_SHIPMENT_TRIP_FIXED',
            message: 'Vui lòng xử lý hàng kèm vé qua nghiệp vụ đặt vé.',
          });

        await tx.donGiaoDich.updateMany({
          where: {
            donGiaoDichId: shipment.donGiaoDich.donGiaoDichId,
          },
          data: { trangThai: 'DA_HUY' },
        });
        await tx.thanhToan.updateMany({
          where: {
            donGiaoDichId: shipment.donGiaoDich.donGiaoDichId,
            trangThai: { in: ['DANG_XU_LY', 'CHO_THANH_TOAN'] },
          },
          data: { trangThai: 'THAT_BAI' },
        });
      } else {
        const hasSuccessfulCharge = shipment.donGiaoDich.thanhToans.some(
          (payment) =>
            payment.loaiGiaoDich !== 'HOAN_TIEN' &&
            (payment.trangThai === 'THANH_CONG' ||
              payment.trangThai === 'DA_THANH_TOAN'),
        );
        const isRecipientPaying = shipment.nguoiTraCuoc === 'NGUOI_NHAN';

        if (targetStatus === 'DA_TIEP_NHAN' && shipment.hanMangHangDen)
          throw new ConflictException({
            error: 'SHIPMENT_ACCEPTANCE_REQUIRED',
            message: 'Vui lòng cân đo và chốt cước qua thao tác tiếp nhận.',
          });
        if (
          targetStatus === 'DA_TIEP_NHAN' &&
          !shipment.hanMangHangDen &&
          !hasSuccessfulCharge &&
          !isRecipientPaying
        ) {
          throw new ConflictException({
            error: 'SHIPMENT_PAYMENT_NOT_CONFIRMED',
            message:
              'Chỉ được cập nhật trạng thái vận chuyển sau khi đơn đã thanh toán.',
          });
        }
        if (targetStatus === 'DANG_VAN_CHUYEN' && !shipment.chuyenXeId)
          throw new ConflictException({
            error: 'SHIPMENT_ASSIGNMENT_REQUIRED',
            message: 'Cần phân chuyến trước khi vận chuyển.',
          });
        if (
          ((targetStatus === 'DANG_VAN_CHUYEN' && !isRecipientPaying) ||
            targetStatus === 'DA_GIAO') &&
          (!hasSuccessfulCharge ||
            shipment.donGiaoDich.trangThai !== 'DA_THANH_TOAN')
        )
          throw new ConflictException({
            error: 'SHIPMENT_PAYMENT_NOT_CONFIRMED',
            message: 'Vui lòng xác nhận thu đủ tiền qua thao tác thu tiền.',
          });
      }

      const updated = await tx.phieuGuiHang.updateMany({
        where: {
          phieuGuiHangId: id,
          trangThai: currentStatus,
          donGiaoDich: { nhaXeId: tenantId },
          OR: [{ chuyenXeId: null }, { chuyenXe: { nhaXeId: tenantId } }],
          diemGui: { nhaXeId: tenantId },
          diemNhan: { nhaXeId: tenantId },
        },
        data: { trangThai: targetStatus, updatedAt: now },
      });
      if (updated.count !== 1) {
        throw new ConflictException({
          error: 'CONCURRENT_STATUS_UPDATE',
          message:
            'Trạng thái phiếu gửi hàng đã bị thay đổi bởi thao tác khác.',
        });
      }

      await tx.lichSuTrangThaiPhieuGuiHang.create({
        data: {
          phieuGuiHangId: id,
          trangThai: targetStatus,
          thoiGian: now,
          taiKhoanId: principal.taiKhoanId,
          ghiChu: dto.note?.trim() || null,
        },
      });

      return {
        shipmentId: id,
        status: targetStatus,
        updatedAt: now.toISOString(),
      };
    });

    return { data: result };
  }

  async getCargoCategories() {
    const list = await this.prisma.loaiHangHoa.findMany({
      where: { trangThai: 'HOAT_DONG' },
      orderBy: { loaiHangHoaId: 'asc' },
    });

    return list.map((item) => ({
      categoryId: item.loaiHangHoaId,
      name: item.tenLoai,
      description: item.moTa ?? '',
      capacityGroup: item.nhomSucChua,
    }));
  }

  private assertShipmentPrincipal(
    principal: AuthPrincipal | undefined,
  ): asserts principal is AuthPrincipal {
    if (!principal) {
      throw new UnauthorizedException({
        error: 'ACCESS_TOKEN_INVALID',
        message: 'Cần đăng nhập để xem thông tin phiếu gửi hàng.',
      });
    }
    assertPrincipalScope(principal);
    if (principal.roles.includes('SUPER_ADMIN')) {
      throw new ForbiddenException({
        error: 'FORBIDDEN_SCOPE',
        message:
          'SUPER_ADMIN không có phạm vi dữ liệu vận hành phiếu gửi hàng.',
      });
    }
    if (
      !hasTenantRole(principal.roles) &&
      !principal.roles.includes('KHACH_HANG')
    ) {
      throw new ForbiddenException({
        error: 'FORBIDDEN_SCOPE',
        message: 'Bạn không có quyền truy cập phiếu gửi hàng.',
      });
    }
  }

  private async assertShipmentOwnership(
    principal: AuthPrincipal,
    shipment: {
      donGiaoDich: { khachHangId: number | null; nhaXeId: number };
      chuyenXe: { nhaXeId: number } | null;
      diemGui: { nhaXeId: number };
      diemNhan: { nhaXeId: number };
    },
  ) {
    if (principal.roles.includes('KHACH_HANG')) {
      const customer = await this.prisma.khachHang.findUnique({
        where: { taiKhoanId: principal.taiKhoanId },
        select: { khachHangId: true },
      });
      if (
        !customer ||
        shipment.donGiaoDich.khachHangId !== customer.khachHangId
      ) {
        throw new ForbiddenException({
          error: 'FORBIDDEN_SCOPE',
          message: 'Bạn không có quyền truy cập phiếu gửi hàng này.',
        });
      }
      return;
    }

    if (hasTenantRole(principal.roles)) {
      const tenantId = requireTenantPrincipal(principal);
      if (this.isShipmentInTenant(shipment, tenantId)) return;
    }

    throw new ForbiddenException({
      error: 'FORBIDDEN_SCOPE',
      message: 'Bạn không có quyền truy cập phiếu gửi hàng này.',
    });
  }
}
