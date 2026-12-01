/* eslint-disable react-hooks/set-state-in-effect */
'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations, useLocale } from 'next-intl';
import { CheckCircle2, ChevronLeft, ChevronRight, Info, Mail, Phone, Tag, Ticket, User, X } from 'lucide-react';
import type { Post } from '@/features/posts/types/post';
import { tripsApi, type ApiTrip, type ApiTripSeat, type ApiTripStopPoint } from '@/features/trips/services/trips.api';
import {
  calculateRoundTripFare,
  getReturnTripLocations,
} from '../utils/round-trip-booking';
import { getTripSeatFloorLayouts } from '../utils/seat-layout';
import { formatTripDateTime } from '../utils/one-way-booking';
import { validatePassengerInfo } from '../utils/passenger-validation';
import { FeaturePlaceholderModal } from './feature-placeholder-modal';
import { LuggageStep, calculateLuggageFee } from './luggage/luggage-step';
import { LuggageSummary } from './luggage/luggage-summary';
import type { ILuggageItem, LuggageSizePackage } from './luggage/luggage-item';
import {
  findOverweightRegularCargoItem,
  getEffectiveCargoUnitWeightKg,
  MAX_REGULAR_CARGO_PACKAGE_WEIGHT_KG,
} from '../utils/cargo-weight';
import { useAuthSession } from '@/features/auth/auth-session';
import { customerApi } from '@/features/account/services/customer.api';
import { hydrateUntouchedProfileField } from '../utils/profile-hydration';
import { resolveInitialStopPointSelection } from '../utils/stop-point-selection';
import {
  bookingsApi,
  type BookingQuoteData,
  type CreateBookingPayload,
  type CreatedBookingData,
} from '@/features/account/services/bookings.api';
import {
  promotionsApi,
  type AvailablePromotion,
} from '@/features/promotions/services/promotions.api';
import { PromotionSelectorModal } from '@/features/promotions/components/promotion-selector-modal';
import { createPaymentDraft } from '@/features/booking/services/payment-draft';
import {
  ApiError,
  shipmentsApi,
  type ShipmentRoutePoints,
} from '@/features/shipments/services/shipments.api';

export interface RoundTripBookingProps {
  outboundPost: Post;
  returnPost: Post;
  departureDate: string;
  returnDate: string;
  outboundTripSeats: ApiTripSeat[];
  returnTripSeats: ApiTripSeat[];
  outboundApiTrip?: ApiTrip;
  returnApiTrip?: ApiTrip;
  initialOutboundPickupStationId?: number;
  initialOutboundDropoffStationId?: number;
  initialReturnPickupStationId?: number;
  initialReturnDropoffStationId?: number;
}

const ChairIcon = ({ className = 'w-7 h-9' }: { className?: string }) => (
  <svg
    viewBox="0 0 40 48"
    className={className}
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <g strokeWidth="2.5">
      <rect x="1" y="14" width="8" height="20" rx="3" />
      <rect x="31" y="14" width="8" height="20" rx="3" />
      <rect x="9" y="34" width="22" height="12" rx="3" />
      <rect x="7" y="2" width="26" height="38" rx="5" />
    </g>
  </svg>
);

const SeatIcon = ChairIcon;

interface SeatButtonProps {
  seat: string;
  booked: boolean;
  selected: boolean;
  onToggle: (seat: string) => void;
  style?: React.CSSProperties;
}

const SeatButton = ({
  seat,
  booked,
  selected,
  onToggle,
  style,
}: SeatButtonProps) => {
  const t = useTranslations('booking');
  const seatClass = booked
    ? 'fill-slate-200 stroke-slate-300'
    : selected
      ? 'fill-[#F5A623] stroke-[#D98A12]'
      : 'fill-sky-100 stroke-sky-300 group-hover:fill-sky-200 group-hover:stroke-sky-400';
  const textClass = booked
    ? 'text-slate-400'
    : selected
      ? 'text-white'
      : 'text-sky-600';

  return (
    <button
      type="button"
      disabled={booked}
      aria-label={`${seat}${booked ? ' ' + t('sold').toLowerCase() : selected ? ' ' + t('selecting').toLowerCase() : ' ' + t('available').toLowerCase()}`}
      aria-pressed={selected}
      onClick={() => onToggle(seat)}
      className="group absolute min-h-11 min-w-11 -translate-x-1/2 -translate-y-1/2 inline-flex items-center justify-center rounded-md disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      style={style}
    >
      <ChairIcon className={`w-7 h-9 transition-colors ${seatClass}`} />
      <span
        className={`absolute top-[8px] text-[9px] font-bold ${textClass}`}
      >
        {seat}
      </span>
    </button>
  );
};

interface SeatGridProps {
  title: string;
  date: string;
  vehicleType?: string;
  tripSeats: ApiTripSeat[];
  selectedSeats: string[];
  onToggle: (seat: string) => void;
  onVehicleInfoClick?: () => void;
}

const SeatGrid = ({
  title,
  date,
  vehicleType,
  tripSeats,
  selectedSeats,
  onToggle,
  onVehicleInfoClick,
}: SeatGridProps) => {
  const t = useTranslations('booking');
  const locale = useLocale();
  const seatFloorLayouts = getTripSeatFloorLayouts(tripSeats);
  const isSleeper =
    vehicleType?.toUpperCase().includes('GIƯỜNG') ||
    seatFloorLayouts.some((layout) => layout.floor > 1) ||
    tripSeats.some((seat) => seat.position?.toLocaleLowerCase('vi-VN').includes('tầng'));

  return (
    <div className="min-w-0 flex-1 p-4 md:p-5">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-black text-slate-950 whitespace-nowrap">{t('selectSeats')}</h2>
            <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200 whitespace-nowrap">
              {t('seatsCount', { count: tripSeats.length })}
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-amber-50 text-amber-700 border-amber-200 whitespace-nowrap">
              {isSleeper ? (locale === 'vi' ? 'Giường nằm' : 'Sleeper') : (locale === 'vi' ? 'Ghế ngồi' : 'Seater')}
            </span>
          </div>
          <p className="text-xs font-bold text-slate-500 mt-1">
            {title} - {date}
          </p>
        </div>
        <button
          type="button"
          onClick={onVehicleInfoClick}
          className="min-h-11 px-2 text-xs font-bold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded-md cursor-pointer whitespace-nowrap shrink-0"
        >
          {t('vehicleInfo')}
        </button>
      </div>

      <div
        className={
          seatFloorLayouts.length > 1
            ? 'grid grid-cols-2 gap-3 sm:gap-4'
            : 'mx-auto w-full max-w-[420px]'
        }
      >
        {seatFloorLayouts.map((floorLayout) => (
          <div
            key={floorLayout.floor}
            className={`bg-slate-50/80 border border-slate-200 rounded-xl ${isSleeper ? 'p-3' : 'p-3.5'} flex flex-col items-center`}
          >
            <div className="w-full flex items-center justify-between pb-2 mb-3 border-b border-dashed border-slate-200 px-1">
              <span className="text-[10px] font-bold text-slate-400">{t('driver')}</span>
              <h3 className="text-[11px] font-black text-[#0060c4] uppercase">
                {floorLayout.floor === 1 ? t('lowerFloor') : floorLayout.floor === 2 ? t('upperFloor') : floorLayout.label}
              </h3>
              <span className="text-[9px] font-bold text-slate-400 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                {t('entranceDoorShort')}
              </span>
            </div>
            <div
              className="relative w-full"
              style={{ height: `${floorLayout.heightPx}px` }}
            >
              {floorLayout.seats.map(({ seat, leftPercent, topPx }) => (
                <SeatButton
                  key={seat.tripSeatId}
                  seat={seat.seatNumber}
                  booked={seat.status !== 'TRONG'}
                  selected={selectedSeats.includes(seat.seatNumber)}
                  onToggle={onToggle}
                  style={{ left: `${leftPercent}%`, top: `${topPx}px` }}
                />
              ))}
            </div>
            <div className="w-full text-center pt-2 mt-3 border-t border-dashed border-slate-200 text-[9px] font-bold text-slate-400 uppercase tracking-widest">
              {t('rearOfBus')}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

function formatDisplayPhone(phone?: string | null): string {
  if (!phone) return '';
  const trimmed = phone.trim();
  if (trimmed.startsWith('+84')) return '0' + trimmed.slice(3);
  if (trimmed.startsWith('84') && trimmed.length === 11) return '0' + trimmed.slice(2);
  return trimmed;
}

function isValidCargoItem(item: ILuggageItem): boolean {
  return (
    item.type === 'Xe máy' ||
    item.type === 'Xe đạp' ||
    (item.weight || 0) > 0 ||
    Boolean(item.length && item.width && item.height)
  );
}

function generateRoundTripComboCode() {
  return `RT-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
}

export const RoundTripBooking: React.FC<RoundTripBookingProps> = ({
  outboundPost,
  returnPost,
  departureDate,
  returnDate,
  outboundTripSeats,
  returnTripSeats,
  outboundApiTrip,
  returnApiTrip,
  initialOutboundPickupStationId,
  initialOutboundDropoffStationId,
  initialReturnPickupStationId,
  initialReturnDropoffStationId,
}) => {
  const router = useRouter();
  const t = useTranslations('booking');
  const locale = useLocale();
  const formatMoney = (amount: number) => locale === 'vi' ? `${amount.toLocaleString('vi-VN')}đ` : `${amount.toLocaleString('en-US')} VND`;
  const { user, executeWithAuth, isAuthenticated, isHydrated } = useAuthSession();
  const [userNameOverride, setUserNameOverride] = useState<string | null>(null);
  const [userPhoneOverride, setUserPhoneOverride] = useState<string | null>(null);
  const [customerEmail, setCustomerEmail] = useState('');
  const [outboundSeats, setOutboundSeats] = useState<string[]>([]);
  const [returnSeats, setReturnSeats] = useState<string[]>([]);
  const [outboundSeatMap, setOutboundSeatMap] = useState<ApiTripSeat[]>(outboundTripSeats);
  const [returnSeatMap, setReturnSeatMap] = useState<ApiTripSeat[]>(returnTripSeats);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [validationAttempted, setValidationAttempted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showCustomerInfoAlert, setShowCustomerInfoAlert] = useState(false);
  const [customerInfoAlertMessage, setCustomerInfoAlertMessage] = useState('');
  const mountedRef = useRef(true);
  const submissionLockRef = useRef(false);
  const activeHoldsRef = useRef<{ outbound: string | null; return: string | null; bookingStarted: boolean } | null>(null);
  const [showVehicleInfoModal, setShowVehicleInfoModal] = useState(false);
  const [showOutboundTripModal, setShowOutboundTripModal] = useState(false);
  const [showReturnTripModal, setShowReturnTripModal] = useState(false);
  const [showCargoInfoModal, setShowCargoInfoModal] = useState(false);

  // Khuyến mãi / Promotion state
  const [promotionInput, setPromotionInput] = useState('');
  const [activePromotionCode, setActivePromotionCode] = useState<string | null>(null);
  const [promotionRequestVersion, setPromotionRequestVersion] = useState(0);
  const [promotionQuoteState, setPromotionQuoteState] = useState<{
    requestKey: string;
    status: 'idle' | 'loading' | 'valid' | 'invalid';
    message: string;
    quote?: BookingQuoteData;
  }>({ requestKey: '', status: 'idle', message: '' });
  const [availablePromotions, setAvailablePromotions] = useState<AvailablePromotion[]>([]);
  const [loadingPromotions, setLoadingPromotions] = useState(false);
  const [showPromoModal, setShowPromoModal] = useState(false);
  const promotionInputRef = useRef<HTMLInputElement | null>(null);

  // Sức chứa hàng hóa cho Chuyến đi
  const [outboundCargoCapacity, setOutboundCargoCapacity] = useState<{
    acceptsShipments: boolean;
    capacities: {
      motorcycles: { total: number; used: number; remaining: number };
      bulkyGoods: { total: number; used: number; remaining: number };
      parcels: { total: number; used: number; remaining: number };
    };
  } | null>(null);

  // Sức chứa hàng hóa cho Chuyến về
  const [returnCargoCapacity, setReturnCargoCapacity] = useState<{
    acceptsShipments: boolean;
    capacities: {
      motorcycles: { total: number; used: number; remaining: number };
      bulkyGoods: { total: number; used: number; remaining: number };
      parcels: { total: number; used: number; remaining: number };
    };
  } | null>(null);

  useEffect(() => {
    let active = true;
    const outboundTripId = Number(outboundPost.id);
    if (!Number.isNaN(outboundTripId) && outboundTripId > 0) {
      tripsApi
        .getCargoCapacity(outboundTripId)
        .then((res) => {
          if (active && res) {
            setOutboundCargoCapacity(res);
          }
        })
        .catch(() => {});
    }
    const returnTripId = Number(returnPost.id);
    if (!Number.isNaN(returnTripId) && returnTripId > 0) {
      tripsApi
        .getCargoCapacity(returnTripId)
        .then((res) => {
          if (active && res) {
            setReturnCargoCapacity(res);
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [outboundPost.id, returnPost.id]);

  useEffect(() => {
    let active = true;
    const outboundTripId = Number(outboundPost.id);
    if (!Number.isSafeInteger(outboundTripId) || outboundTripId <= 0) {
      setAvailablePromotions([]);
      return;
    }

    setLoadingPromotions(true);
    promotionsApi
      .getAvailablePromotions({ tripId: outboundTripId })
      .then(({ data }) => {
        if (active) {
          setAvailablePromotions(data);
        }
      })
      .catch(() => {
        if (active) {
          setAvailablePromotions([]);
        }
      })
      .finally(() => {
        if (active) {
          setLoadingPromotions(false);
        }
      });

    return () => {
      active = false;
    };
  }, [outboundPost.id]);

  // Hành lý chuyến đi
  const [outboundLuggageFee, setOutboundLuggageFee] = useState(0);
  const [outboundLuggageWeight, setOutboundLuggageWeight] = useState(0);
  const [outboundLuggageItems, setOutboundLuggageItems] = useState<ILuggageItem[]>([]);
  const [outboundLuggagePackages, setOutboundLuggagePackages] = useState<LuggageSizePackage[]>([]);

  // Hành lý chuyến về
  const [returnLuggageFee, setReturnLuggageFee] = useState(0);
  const [returnLuggageWeight, setReturnLuggageWeight] = useState(0);
  const [returnLuggageItems, setReturnLuggageItems] = useState<ILuggageItem[]>([]);
  const [returnLuggagePackages, setReturnLuggagePackages] = useState<LuggageSizePackage[]>([]);

  // Tùy chọn: Áp dụng giống chuyến đi
  const [copyOutboundToReturn, setCopyOutboundToReturn] = useState(false);

  const handleOutboundLuggageChange = useCallback(
    (fee: number, weight: number, items: ILuggageItem[]) => {
      setOutboundLuggageFee(fee);
      setOutboundLuggageWeight(weight);
      setOutboundLuggageItems(items);
      if (copyOutboundToReturn) {
        setReturnLuggageItems(
          items.map((it) => ({
            ...it,
            id: `return-${it.id || Math.random().toString(36).slice(2, 9)}`,
          })),
        );
        setReturnLuggageFee(fee);
        setReturnLuggageWeight(weight);
      }
    },
    [copyOutboundToReturn],
  );

  const handleReturnLuggageChange = useCallback(
    (fee: number, weight: number, items: ILuggageItem[]) => {
      setReturnLuggageFee(fee);
      setReturnLuggageWeight(weight);
      setReturnLuggageItems(items);
    },
    [],
  );

  // Khi người dùng tích/bỏ tích "Áp dụng giống chuyến đi"
  const handleToggleCopyOutbound = (checked: boolean) => {
    if (checked && returnCargoCapacity && !returnCargoCapacity.acceptsShipments) {
      setSubmitError(t('tripNoCargoNotice'));
      return;
    }
    setCopyOutboundToReturn(checked);
    if (checked) {
      // Sao chép các món hàng từ chuyến đi sang chuyến về (tạo id mới để độc lập)
      const copiedItems: ILuggageItem[] = outboundLuggageItems.map((item) => ({
        ...item,
        id: `return-${item.id || Math.random().toString(36).slice(2, 9)}`,
      }));
      setReturnLuggageItems(copiedItems);
      setReturnLuggageFee(outboundLuggageFee);
      setReturnLuggageWeight(outboundLuggageWeight);
    } else {
      setReturnLuggageItems([]);
      setReturnLuggageFee(0);
      setReturnLuggageWeight(0);
    }
  };

  const luggageFee = outboundLuggageFee + returnLuggageFee;
  const luggageWeight = outboundLuggageWeight + returnLuggageWeight;
  const allLuggageItems = [
    ...outboundLuggageItems.map((it) => ({ ...it, legTitle: 'Chuyến đi' as const })),
    ...returnLuggageItems.map((it) => ({ ...it, legTitle: 'Chuyến về' as const })),
  ];
  const hasCargoItems = allLuggageItems.length > 0;
  const totalFareLabel = t('totalAmount');

  const [outboundCargoRoutePoints, setOutboundCargoRoutePoints] =
    useState<ShipmentRoutePoints | null>(null);
  const [outboundCargoRoutePointsLoading, setOutboundCargoRoutePointsLoading] =
    useState(false);
  const [outboundCargoRoutePointsError, setOutboundCargoRoutePointsError] =
    useState<string | null>(null);
  const [returnCargoRoutePoints, setReturnCargoRoutePoints] =
    useState<ShipmentRoutePoints | null>(null);
  const [returnCargoRoutePointsLoading, setReturnCargoRoutePointsLoading] =
    useState(false);
  const [returnCargoRoutePointsError, setReturnCargoRoutePointsError] =
    useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const tripId = Number(outboundPost.id);
    setOutboundCargoRoutePoints(null);
    setOutboundCargoRoutePointsError(null);
    if (
      outboundLuggageItems.filter(isValidCargoItem).length > 0 &&
      Number.isSafeInteger(tripId) &&
      tripId > 0
    ) {
      setOutboundCargoRoutePointsLoading(true);
      shipmentsApi
        .getRoutePoints(tripId)
        .then(({ data }) => {
          if (active) setOutboundCargoRoutePoints(data);
        })
        .catch((error: unknown) => {
          if (active) {
            setOutboundCargoRoutePointsError(
              error instanceof Error
                ? error.message
                : locale === 'en'
                  ? 'Cannot load cargo sender and receiver points.'
                  : 'Không thể tải điểm gửi và điểm nhận hàng.',
            );
          }
        })
        .finally(() => {
          if (active) setOutboundCargoRoutePointsLoading(false);
        });
    } else {
      setOutboundCargoRoutePointsLoading(false);
    }
    return () => {
      active = false;
    };
  }, [outboundLuggageItems, outboundPost.id, locale]);

  useEffect(() => {
    let active = true;
    const tripId = Number(returnPost.id);
    setReturnCargoRoutePoints(null);
    setReturnCargoRoutePointsError(null);
    if (
      returnLuggageItems.filter(isValidCargoItem).length > 0 &&
      Number.isSafeInteger(tripId) &&
      tripId > 0
    ) {
      setReturnCargoRoutePointsLoading(true);
      shipmentsApi
        .getRoutePoints(tripId)
        .then(({ data }) => {
          if (active) setReturnCargoRoutePoints(data);
        })
        .catch((error: unknown) => {
          if (active) {
            setReturnCargoRoutePointsError(
              error instanceof Error
                ? error.message
                : locale === 'en'
                  ? 'Cannot load cargo sender and receiver points.'
                  : 'Không thể tải điểm gửi và điểm nhận hàng.',
            );
          }
        })
        .finally(() => {
          if (active) setReturnCargoRoutePointsLoading(false);
        });
    } else {
      setReturnCargoRoutePointsLoading(false);
    }
    return () => {
      active = false;
    };
  }, [returnLuggageItems, returnPost.id, locale]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    executeWithAuth((token) => customerApi.getMe(token))
      .then((res) => {
        if (!active || !res?.data) return;
        if (res.data.email) {
          setCustomerEmail((curr) => curr || res.data.email || '');
        }
        if (res.data.fullName) {
          setUserNameOverride((current) => hydrateUntouchedProfileField(current, res.data.fullName));
        }
        if (res.data.phoneNumber) {
          setUserPhoneOverride((current) => hydrateUntouchedProfileField(current, formatDisplayPhone(res.data.phoneNumber)));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated, executeWithAuth]);

  const customerName =
    userNameOverride !== null ? userNameOverride : user?.fullName || '';
  const customerPhone =
    userPhoneOverride !== null
      ? userPhoneOverride
      : formatDisplayPhone(user?.phoneNumber) || '';


  const passengerValidation = validatePassengerInfo({
    fullName: customerName,
    phoneNumber: customerPhone,
    email: customerEmail,
  });
  const passengerErrors = validationAttempted ? passengerValidation.errors : {};

  const returnLocations = getReturnTripLocations(returnPost);

  // Outbound stop points
  const outboundPickupPoints = React.useMemo(() => outboundApiTrip?.pickupPoints ?? [], [outboundApiTrip]);
  const outboundDropoffPoints = React.useMemo(() => outboundApiTrip?.dropoffPoints ?? [], [outboundApiTrip]);

  const outboundPickupStations = React.useMemo(
    () => outboundPickupPoints.filter((p) => p.type !== 'transfer'),
    [outboundPickupPoints],
  );
  const outboundPickupTransfers = React.useMemo(
    () => outboundPickupPoints.filter((p) => p.type === 'transfer'),
    [outboundPickupPoints],
  );

  const outboundDropoffStations = React.useMemo(
    () => outboundDropoffPoints.filter((p) => p.type !== 'transfer'),
    [outboundDropoffPoints],
  );
  const outboundDropoffTransfers = React.useMemo(
    () => outboundDropoffPoints.filter((p) => p.type === 'transfer'),
    [outboundDropoffPoints],
  );

  const initialOutboundPickupSelection = resolveInitialStopPointSelection(
    outboundPickupPoints,
    initialOutboundPickupStationId,
  );
  const initialOutboundDropoffSelection = resolveInitialStopPointSelection(
    outboundDropoffPoints,
    initialOutboundDropoffStationId,
  );

  const [outboundPickupMode, setOutboundPickupMode] = useState<'station' | 'transfer'>(
    initialOutboundPickupSelection.mode,
  );
  const [outboundDropoffMode, setOutboundDropoffMode] = useState<'station' | 'transfer'>(
    initialOutboundDropoffSelection.mode,
  );

  const [selectedOutboundPickupPointId, setSelectedOutboundPickupPointId] = useState<number | null>(
    initialOutboundPickupSelection.pointId,
  );
  const [selectedOutboundDropoffPointId, setSelectedOutboundDropoffPointId] = useState<number | null>(
    initialOutboundDropoffSelection.pointId,
  );
  const [missingOutboundPickupStation, setMissingOutboundPickupStation] = useState<boolean>(
    initialOutboundPickupSelection.missingRequestedStation,
  );
  const [missingOutboundDropoffStation, setMissingOutboundDropoffStation] = useState<boolean>(
    initialOutboundDropoffSelection.missingRequestedStation,
  );

  const [outboundPickupOverride, setOutboundPickupOverride] = useState<string | null>(null);
  const [outboundDropoffOverride, setOutboundDropoffOverride] = useState<string | null>(null);

  // Return stop points
  const returnPickupPoints = React.useMemo(() => returnApiTrip?.pickupPoints ?? [], [returnApiTrip]);
  const returnDropoffPoints = React.useMemo(() => returnApiTrip?.dropoffPoints ?? [], [returnApiTrip]);

  const returnPickupStations = React.useMemo(
    () => returnPickupPoints.filter((p) => p.type !== 'transfer'),
    [returnPickupPoints],
  );
  const returnPickupTransfers = React.useMemo(
    () => returnPickupPoints.filter((p) => p.type === 'transfer'),
    [returnPickupPoints],
  );

  const returnDropoffStations = React.useMemo(
    () => returnDropoffPoints.filter((p) => p.type !== 'transfer'),
    [returnDropoffPoints],
  );
  const returnDropoffTransfers = React.useMemo(
    () => returnDropoffPoints.filter((p) => p.type === 'transfer'),
    [returnDropoffPoints],
  );

  const initialReturnPickupSelection = resolveInitialStopPointSelection(
    returnPickupPoints,
    initialReturnPickupStationId,
  );
  const initialReturnDropoffSelection = resolveInitialStopPointSelection(
    returnDropoffPoints,
    initialReturnDropoffStationId,
  );

  const [returnPickupMode, setReturnPickupMode] = useState<'station' | 'transfer'>(
    initialReturnPickupSelection.mode,
  );
  const [returnDropoffMode, setReturnDropoffMode] = useState<'station' | 'transfer'>(
    initialReturnDropoffSelection.mode,
  );

  const [selectedReturnPickupPointId, setSelectedReturnPickupPointId] = useState<number | null>(
    initialReturnPickupSelection.pointId,
  );
  const [selectedReturnDropoffPointId, setSelectedReturnDropoffPointId] = useState<number | null>(
    initialReturnDropoffSelection.pointId,
  );
  const [missingReturnPickupStation, setMissingReturnPickupStation] = useState<boolean>(
    initialReturnPickupSelection.missingRequestedStation,
  );
  const [missingReturnDropoffStation, setMissingReturnDropoffStation] = useState<boolean>(
    initialReturnDropoffSelection.missingRequestedStation,
  );

  const [returnPickupOverride, setReturnPickupOverride] = useState<string | null>(null);
  const [returnDropoffOverride, setReturnDropoffOverride] = useState<string | null>(null);

  const outboundPickupKey = `${outboundApiTrip?.id ?? 'none'}:${initialOutboundPickupStationId ?? 'none'}:${outboundPickupPoints.length > 0 ? 'ready' : 'empty'}`;
  const outboundDropoffKey = `${outboundApiTrip?.id ?? 'none'}:${initialOutboundDropoffStationId ?? 'none'}:${outboundDropoffPoints.length > 0 ? 'ready' : 'empty'}`;
  const returnPickupKey = `${returnApiTrip?.id ?? 'none'}:${initialReturnPickupStationId ?? 'none'}:${returnPickupPoints.length > 0 ? 'ready' : 'empty'}`;
  const returnDropoffKey = `${returnApiTrip?.id ?? 'none'}:${initialReturnDropoffStationId ?? 'none'}:${returnDropoffPoints.length > 0 ? 'ready' : 'empty'}`;

  const resolvedOutboundPickupKeyRef = useRef<string>(outboundPickupKey);
  const resolvedOutboundDropoffKeyRef = useRef<string>(outboundDropoffKey);
  const resolvedReturnPickupKeyRef = useRef<string>(returnPickupKey);
  const resolvedReturnDropoffKeyRef = useRef<string>(returnDropoffKey);

  useEffect(() => {
    if (resolvedOutboundPickupKeyRef.current === outboundPickupKey) return;
    resolvedOutboundPickupKeyRef.current = outboundPickupKey;
    const resolved = resolveInitialStopPointSelection(
      outboundPickupPoints,
      initialOutboundPickupStationId,
    );
    setSelectedOutboundPickupPointId(resolved.pointId);
    setOutboundPickupMode(resolved.mode);
    setMissingOutboundPickupStation(resolved.missingRequestedStation);
  }, [outboundPickupKey, outboundPickupPoints, initialOutboundPickupStationId]);

  useEffect(() => {
    if (resolvedOutboundDropoffKeyRef.current === outboundDropoffKey) return;
    resolvedOutboundDropoffKeyRef.current = outboundDropoffKey;
    const resolved = resolveInitialStopPointSelection(
      outboundDropoffPoints,
      initialOutboundDropoffStationId,
    );
    setSelectedOutboundDropoffPointId(resolved.pointId);
    setOutboundDropoffMode(resolved.mode);
    setMissingOutboundDropoffStation(resolved.missingRequestedStation);
  }, [outboundDropoffKey, outboundDropoffPoints, initialOutboundDropoffStationId]);

  useEffect(() => {
    if (resolvedReturnPickupKeyRef.current === returnPickupKey) return;
    resolvedReturnPickupKeyRef.current = returnPickupKey;
    const resolved = resolveInitialStopPointSelection(
      returnPickupPoints,
      initialReturnPickupStationId,
    );
    setSelectedReturnPickupPointId(resolved.pointId);
    setReturnPickupMode(resolved.mode);
    setMissingReturnPickupStation(resolved.missingRequestedStation);
  }, [returnPickupKey, returnPickupPoints, initialReturnPickupStationId]);

  useEffect(() => {
    if (resolvedReturnDropoffKeyRef.current === returnDropoffKey) return;
    resolvedReturnDropoffKeyRef.current = returnDropoffKey;
    const resolved = resolveInitialStopPointSelection(
      returnDropoffPoints,
      initialReturnDropoffStationId,
    );
    setSelectedReturnDropoffPointId(resolved.pointId);
    setReturnDropoffMode(resolved.mode);
    setMissingReturnDropoffStation(resolved.missingRequestedStation);
  }, [returnDropoffKey, returnDropoffPoints, initialReturnDropoffStationId]);

  const selectedOutboundPickupStop = React.useMemo(() => {
    if (!selectedOutboundPickupPointId) return null;
    return outboundPickupPoints.find((p) => p.diemDonTraChuyenXeId === selectedOutboundPickupPointId) ?? null;
  }, [outboundPickupPoints, selectedOutboundPickupPointId]);

  const selectedOutboundDropoffStop = React.useMemo(() => {
    if (!selectedOutboundDropoffPointId) return null;
    return outboundDropoffPoints.find((p) => p.diemDonTraChuyenXeId === selectedOutboundDropoffPointId) ?? null;
  }, [outboundDropoffPoints, selectedOutboundDropoffPointId]);

  const selectedReturnPickupStop = React.useMemo(() => {
    if (!selectedReturnPickupPointId) return null;
    return returnPickupPoints.find((p) => p.diemDonTraChuyenXeId === selectedReturnPickupPointId) ?? null;
  }, [returnPickupPoints, selectedReturnPickupPointId]);

  const selectedReturnDropoffStop = React.useMemo(() => {
    if (!selectedReturnDropoffPointId) return null;
    return returnDropoffPoints.find((p) => p.diemDonTraChuyenXeId === selectedReturnDropoffPointId) ?? null;
  }, [returnDropoffPoints, selectedReturnDropoffPointId]);

  const outboundPickupSurcharge = Number(selectedOutboundPickupStop?.phuPhi ?? 0);
  const outboundDropoffSurcharge = Number(selectedOutboundDropoffStop?.phuPhi ?? 0);
  const outboundTotalSurcharge = outboundPickupSurcharge + outboundDropoffSurcharge;

  const returnPickupSurcharge = Number(selectedReturnPickupStop?.phuPhi ?? 0);
  const returnDropoffSurcharge = Number(selectedReturnDropoffStop?.phuPhi ?? 0);
  const returnTotalSurcharge = returnPickupSurcharge + returnDropoffSurcharge;

  const handleOutboundPickupModeChange = (mode: 'station' | 'transfer') => {
    setOutboundPickupMode(mode);
    const pool = mode === 'transfer' ? outboundPickupTransfers : outboundPickupStations;
    if (pool.length > 0) {
      const first = pool[0];
      setSelectedOutboundPickupPointId(first.diemDonTraChuyenXeId ?? null);
      setOutboundPickupOverride(first.name);
      setMissingOutboundPickupStation(false);
    }
  };

  const handleOutboundDropoffModeChange = (mode: 'station' | 'transfer') => {
    setOutboundDropoffMode(mode);
    const pool = mode === 'transfer' ? outboundDropoffTransfers : outboundDropoffStations;
    if (pool.length > 0) {
      const first = pool[0];
      setSelectedOutboundDropoffPointId(first.diemDonTraChuyenXeId ?? null);
      setOutboundDropoffOverride(first.name);
      setMissingOutboundDropoffStation(false);
    }
  };

  const handleReturnPickupModeChange = (mode: 'station' | 'transfer') => {
    setReturnPickupMode(mode);
    const pool = mode === 'transfer' ? returnPickupTransfers : returnPickupStations;
    if (pool.length > 0) {
      const first = pool[0];
      setSelectedReturnPickupPointId(first.diemDonTraChuyenXeId ?? null);
      setReturnPickupOverride(first.name);
      setMissingReturnPickupStation(false);
    }
  };

  const handleReturnDropoffModeChange = (mode: 'station' | 'transfer') => {
    setReturnDropoffMode(mode);
    const pool = mode === 'transfer' ? returnDropoffTransfers : returnDropoffStations;
    if (pool.length > 0) {
      const first = pool[0];
      setSelectedReturnDropoffPointId(first.diemDonTraChuyenXeId ?? null);
      setReturnDropoffOverride(first.name);
      setMissingReturnDropoffStation(false);
    }
  };

  const handleOutboundPickupSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    const numId = Number(val);
    if (!Number.isNaN(numId) && numId > 0) {
      setSelectedOutboundPickupPointId(numId);
      setMissingOutboundPickupStation(false);
      const stop = outboundPickupPoints.find((p) => p.diemDonTraChuyenXeId === numId);
      if (stop) setOutboundPickupOverride(stop.name);
    } else if (val) {
      setOutboundPickupOverride(val);
    }
  };

  const handleOutboundDropoffSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    const numId = Number(val);
    if (!Number.isNaN(numId) && numId > 0) {
      setSelectedOutboundDropoffPointId(numId);
      setMissingOutboundDropoffStation(false);
      const stop = outboundDropoffPoints.find((p) => p.diemDonTraChuyenXeId === numId);
      if (stop) setOutboundDropoffOverride(stop.name);
    } else if (val) {
      setOutboundDropoffOverride(val);
    }
  };

  const handleReturnPickupSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    const numId = Number(val);
    if (!Number.isNaN(numId) && numId > 0) {
      setSelectedReturnPickupPointId(numId);
      setMissingReturnPickupStation(false);
      const stop = returnPickupPoints.find((p) => p.diemDonTraChuyenXeId === numId);
      if (stop) setReturnPickupOverride(stop.name);
    } else if (val) {
      setReturnPickupOverride(val);
    }
  };

  const handleReturnDropoffSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    const numId = Number(val);
    if (!Number.isNaN(numId) && numId > 0) {
      setSelectedReturnDropoffPointId(numId);
      setMissingReturnDropoffStation(false);
      const stop = returnDropoffPoints.find((p) => p.diemDonTraChuyenXeId === numId);
      if (stop) setReturnDropoffOverride(stop.name);
    } else if (val) {
      setReturnDropoffOverride(val);
    }
  };

  const outboundDepartureTimeText = formatTripDateTime(
    outboundPost.createdAt,
    outboundPost.timeAgo || (departureDate ? `${departureDate}` : 'Chưa cập nhật'),
  );
  const returnDepartureTimeText = formatTripDateTime(
    returnPost.createdAt,
    returnPost.timeAgo || (returnDate ? `${returnDate}` : 'Chưa cập nhật'),
  );

  const releaseSeatHoldSafely = useCallback(async (holdToken: string) => {
    try {
      const res = await bookingsApi.releaseSeatHold(holdToken);
      return res.data?.success === true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const active = activeHoldsRef.current;
      if (active && !active.bookingStarted) {
        if (active.outbound) void releaseSeatHoldSafely(active.outbound);
        if (active.return) void releaseSeatHoldSafely(active.return);
        activeHoldsRef.current = null;
      }
    };
  }, [releaseSeatHoldSafely]);

  useEffect(() => {
    setOutboundSeatMap(outboundTripSeats);
  }, [outboundTripSeats]);

  useEffect(() => {
    setReturnSeatMap(returnTripSeats);
  }, [returnTripSeats]);

  const refreshSeatMaps = async () => {
    try {
      const [outSeats, retSeats] = await Promise.all([
        tripsApi.getTripSeats(Number(outboundPost.id)),
        tripsApi.getTripSeats(Number(returnPost.id)),
      ]);
      if (mountedRef.current) {
        setOutboundSeatMap(outSeats);
        setReturnSeatMap(retSeats);
        setOutboundSeats((current) =>
          current.filter((seatNum) =>
            outSeats.some((s) => s.seatNumber === seatNum && s.status === 'TRONG'),
          ),
        );
        setReturnSeats((current) =>
          current.filter((seatNum) =>
            retSeats.some((s) => s.seatNumber === seatNum && s.status === 'TRONG'),
          ),
        );
      }
    } catch {
      // Fallback
    }
  };

  const toggleOutboundSeat = (seat: string) => {
    if (isSubmitting) return;
    setSubmitError(null);
    setOutboundSeats((current) => {
      if (current.includes(seat)) {
        return current.filter((item) => item !== seat);
      }
      if (current.length >= 5) {
        setSubmitError(t('errorOutboundMax5Seats'));
        return current;
      }
      return [...current, seat];
    });
  };
  const toggleReturnSeat = (seat: string) => {
    if (isSubmitting) return;
    setSubmitError(null);
    setReturnSeats((current) => {
      if (current.includes(seat)) {
        return current.filter((item) => item !== seat);
      }
      if (current.length >= 5) {
        setSubmitError(t('errorReturnMax5Seats'));
        return current;
      }
      return [...current, seat];
    });
  };

  const handleApplyPromotion = (codeOverride?: unknown) => {
    const rawCode =
      typeof codeOverride === 'string' ? codeOverride : promotionInput;
    const code = rawCode.trim().toUpperCase();
    if (!code) {
      promotionInputRef.current?.focus();
      return;
    }
    if (typeof codeOverride === 'string') {
      setPromotionInput(codeOverride);
    }
    setSubmitError(null);
    setActivePromotionCode(code);
    setPromotionRequestVersion((version) => version + 1);
  };

  const handleRemovePromotion = () => {
    setPromotionInput('');
    setActivePromotionCode(null);
    setPromotionQuoteState({ requestKey: '', status: 'idle', message: '' });
    setSubmitError(null);
  };

  const handleSubmit = async () => {
    if (submissionLockRef.current) return;

    setValidationAttempted(true);
    setSubmitError(null);

    if (!isHydrated) {
      setSubmitError(t('errorLoadingAccountState'));
      return;
    }

    if (!passengerValidation.isValid) {
      const missingDetails: string[] = [];
      if (!customerName.trim()) {
        missingDetails.push(t('customerName'));
      }
      if (!customerPhone.trim()) {
        missingDetails.push(t('customerPhone'));
      } else if (passengerValidation.errors.phoneNumber) {
        missingDetails.push(t('errorFieldPhoneInvalid'));
      }
      if (!customerEmail.trim()) {
        missingDetails.push(t('customerEmail'));
      } else if (passengerValidation.errors.email) {
        missingDetails.push(t('errorFieldEmailInvalid'));
      }

      const msg =
        missingDetails.length > 0
          ? `${t('errorEnterRequiredCustomerInfo')}\n• ${missingDetails.join('\n• ')}`
          : t('errorIncompleteInfoSimple');

      setCustomerInfoAlertMessage(msg);
      setShowCustomerInfoAlert(true);
      return;
    }

    if (outboundSeats.length === 0) {
      setSubmitError(t('errSelectOutboundSeat'));
      return;
    }
    if (outboundSeats.length > 5) {
      setSubmitError(t('errorOutboundMax5Seats'));
      return;
    }
    if (returnSeats.length === 0) {
      setSubmitError(t('errSelectReturnSeat'));
      return;
    }
    if (returnSeats.length > 5) {
      setSubmitError(t('errorReturnMax5Seats'));
      return;
    }

    if (!acceptedTerms) {
      setSubmitError(t('errAgreeTermsRequired'));
      return;
    }

    if (promotionInput.trim() && !activePromotionCode) {
      setSubmitError(t('errorApplyOrDiscardPromo'));
      promotionInputRef.current?.focus();
      return;
    }
    if (activePromotionCode && !hasCurrentPromotionQuote) {
      setSubmitError(
        promotionMessage || (locale === 'vi' ? 'Đang kiểm tra mã khuyến mãi. Vui lòng đợi rồi thử lại.' : 'Checking promo code. Please wait and try again.'),
      );
      promotionInputRef.current?.focus();
      return;
    }

    const oversizedItem = allLuggageItems.find(
      (item) =>
        item.type !== 'Xe máy' &&
        item.type !== 'Xe đạp' &&
        ((item.length && item.length > 150) ||
          (item.width && item.width > 80) ||
          (item.height && item.height > 80)),
    );
    if (oversizedItem) {
      const legLabel =
        oversizedItem.legTitle === 'Chuyến đi'
          ? t('outboundTripLeg')
          : t('returnTripLeg');
      setSubmitError(
        locale === 'en'
          ? `Package "${oversizedItem.type}" (${legLabel}) exceeds bus cargo hold dimensions (L ≤ 150cm, W ≤ 80cm, H ≤ 80cm).`
          : `Kiện "${oversizedItem.type}" (${legLabel}) vượt quá kích thước cho phép của hầm xe khách (Dài ≤ 150cm, Rộng ≤ 80cm, Cao ≤ 80cm).`,
      );
      return;
    }

    const outboundTripId = Number(outboundPost.id);
    const returnTripId = Number(returnPost.id);
    if (!Number.isSafeInteger(outboundTripId) || outboundTripId <= 0 || !Number.isSafeInteger(returnTripId) || returnTripId <= 0) {
      setSubmitError(t('errorTripNotFound'));
      return;
    }

    const resolvedOutboundSeats = outboundSeats.map((seatNumber) =>
      outboundSeatMap.find(
        (seat) => seat.seatNumber === seatNumber && seat.status === 'TRONG',
      ),
    );
    const outboundSeatIds = resolvedOutboundSeats
      .map((seat) => seat?.tripSeatId)
      .filter((id): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0);

    const resolvedReturnSeats = returnSeats.map((seatNumber) =>
      returnSeatMap.find(
        (seat) => seat.seatNumber === seatNumber && seat.status === 'TRONG',
      ),
    );
    const returnSeatIds = resolvedReturnSeats
      .map((seat) => seat?.tripSeatId)
      .filter((id): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0);

    if (
      resolvedOutboundSeats.some((seat) => !seat) ||
      outboundSeatIds.length !== outboundSeats.length
    ) {
      setSubmitError(t('outboundSeatChangedError'));
      await refreshSeatMaps();
      return;
    }

    if (
      resolvedReturnSeats.some((seat) => !seat) ||
      returnSeatIds.length !== returnSeats.length
    ) {
      setSubmitError(t('returnSeatChangedError'));
      await refreshSeatMaps();
      return;
    }


    const overweightRegularCargoItem = findOverweightRegularCargoItem(allLuggageItems);
    if (overweightRegularCargoItem) {
      const effectiveUnitWeight = getEffectiveCargoUnitWeightKg(
        overweightRegularCargoItem,
      );
      setSubmitError(
        locale === 'en'
          ? `Package "${overweightRegularCargoItem.type}" has an effective weight of ${effectiveUnitWeight}kg; maximum ${MAX_REGULAR_CARGO_PACKAGE_WEIGHT_KG}kg per package when accompanying a ticket.`
          : `Kiện "${overweightRegularCargoItem.type}" có khối lượng hiệu dụng ${effectiveUnitWeight}kg; mỗi kiện tối đa ${MAX_REGULAR_CARGO_PACKAGE_WEIGHT_KG}kg khi đi kèm vé.`,
      );
      return;
    }

    const mapCargo = (items: ILuggageItem[]) => {
      const valid = items.filter(isValidCargoItem);
      if (valid.length === 0) return undefined;
      return valid.map((item) => ({
        name:
          item.type === 'Xe máy'
            ? `Xe máy (${item.motorbikeType || 'Xe số'})`
            : item.type === 'Xe đạp'
              ? `Xe đạp (${item.bicycleType || 'Xe đạp thường'})`
              : item.customTypeName?.trim()
                ? `${item.type}: ${item.customTypeName.trim()}`
                : item.type || 'Hành lý gửi kèm',
        type: item.type,
        quantity: item.quantity || 1,
        weight:
          item.type === 'Xe máy'
            ? 100
            : item.type === 'Xe đạp'
              ? 15
              : item.weight || 0,
        length: item.length,
        width: item.width,
        height: item.height,
        loaiHangHoaId: item.loaiHangHoaId,
        category: item.category,
        note: item.note,
        motorbikeModel: item.motorbikeType,
        bicycleType: item.bicycleType,
        licensePlate: item.licensePlate,
      }));
    };

    const outboundCargo = mapCargo(outboundLuggageItems);
    const returnCargo = mapCargo(returnLuggageItems);

    if ((outboundCargo && outboundCargoRoutePointsLoading) || (returnCargo && returnCargoRoutePointsLoading)) {
      setSubmitError(
        locale === 'en'
          ? 'Loading cargo stations. Please try again.'
          : 'Đang tải điểm gửi và điểm nhận hàng. Vui lòng thử lại.',
      );
      return;
    }

    if (outboundCargo && outboundCargoRoutePointsError) {
      setSubmitError(outboundCargoRoutePointsError);
      return;
    }

    if (
      (outboundPickupPoints.length > 0 && selectedOutboundPickupPointId === null) ||
      (outboundDropoffPoints.length > 0 && selectedOutboundDropoffPointId === null)
    ) {
      setSubmitError(
        locale === 'en'
          ? 'Please select valid pickup and drop-off points for the outbound trip.'
          : 'Vui lòng chọn lại điểm đón/trả phù hợp cho chuyến đi.',
      );
      return;
    }

    if (
      (returnPickupPoints.length > 0 && selectedReturnPickupPointId === null) ||
      (returnDropoffPoints.length > 0 && selectedReturnDropoffPointId === null)
    ) {
      setSubmitError(
        locale === 'en'
          ? 'Please select valid pickup and drop-off points for the return trip.'
          : 'Vui lòng chọn lại điểm đón/trả phù hợp cho chuyến về.',
      );
      return;
    }

    if (returnCargo && returnCargoRoutePointsError) {
      setSubmitError(returnCargoRoutePointsError);
      return;
    }

    if (returnCargo && returnCargoCapacity) {
      if (!returnCargoCapacity.acceptsShipments) {
        setSubmitError(
          locale === 'en'
            ? 'Return trip does not accept cargo or luggage shipments.'
            : 'Chuyến về không nhận gửi hàng hóa/hành lý ký gửi.',
        );
        return;
      }
      if (copyOutboundToReturn) {
        const validReturnItems = returnLuggageItems.filter(isValidCargoItem);
        let motoCount = 0;
        let bulkyCount = 0;
        let parcelCount = 0;
        for (const item of validReturnItems) {
          const qty = item.quantity || 1;
          if (item.type === 'Xe máy') {
            motoCount += qty;
          } else if (
            item.type === 'Xe đạp' ||
            item.packageSize === 'XL' ||
            getEffectiveCargoUnitWeightKg(item) > 20
          ) {
            bulkyCount += qty;
          } else {
            parcelCount += qty;
          }
        }
        if (
          motoCount > returnCargoCapacity.capacities.motorcycles.remaining ||
          bulkyCount > returnCargoCapacity.capacities.bulkyGoods.remaining ||
          parcelCount > returnCargoCapacity.capacities.parcels.remaining
        ) {
          setSubmitError(
            locale === 'en'
              ? 'Return trip does not have enough remaining cargo capacity for the copied luggage.'
              : 'Chuyến về không đủ sức chứa hàng hóa cho hành lý được sao chép từ chuyến đi.',
          );
          return;
        }
      }
    }

    let outSenderPointId: number | undefined;
    let outReceiverPointId: number | undefined;
    if (outboundCargo) {
      if (outboundCargoRoutePoints?.senderPoints.length) {
        outSenderPointId = outboundCargoRoutePoints.senderPoints[0].id;
      }
      if (outboundCargoRoutePoints?.receiverPoints.length) {
        const candidate =
          outboundCargoRoutePoints.receiverPoints.find((p) => p.id !== outSenderPointId) ??
          outboundCargoRoutePoints.receiverPoints[outboundCargoRoutePoints.receiverPoints.length - 1];
        outReceiverPointId = candidate?.id;
      }
      if (!outSenderPointId || !outReceiverPointId) {
        setSubmitError(
          locale === 'en'
            ? 'No cargo stations available for the outbound route.'
            : 'Chuyến đi chưa có điểm gửi/nhận hàng khả dụng.',
        );
        return;
      }
      if (outSenderPointId === outReceiverPointId) {
        setSubmitError(
          locale === 'en'
            ? 'Outbound cargo sender and receiver points must be different.'
            : 'Điểm gửi và điểm nhận hàng chuyến đi phải khác nhau.',
        );
        return;
      }
    }

    let retSenderPointId: number | undefined;
    let retReceiverPointId: number | undefined;
    if (returnCargo) {
      if (returnCargoRoutePoints?.senderPoints.length) {
        retSenderPointId = returnCargoRoutePoints.senderPoints[0].id;
      }
      if (returnCargoRoutePoints?.receiverPoints.length) {
        const candidate =
          returnCargoRoutePoints.receiverPoints.find((p) => p.id !== retSenderPointId) ??
          returnCargoRoutePoints.receiverPoints[returnCargoRoutePoints.receiverPoints.length - 1];
        retReceiverPointId = candidate?.id;
      }
      if (!retSenderPointId || !retReceiverPointId) {
        setSubmitError(
          locale === 'en'
            ? 'No cargo stations available for the return route.'
            : 'Chuyến về chưa có điểm gửi/nhận hàng khả dụng.',
        );
        return;
      }
      if (retSenderPointId === retReceiverPointId) {
        setSubmitError(
          locale === 'en'
            ? 'Return cargo sender and receiver points must be different.'
            : 'Điểm gửi và điểm nhận hàng chuyến về phải khác nhau.',
        );
        return;
      }
    }

    submissionLockRef.current = true;
    setIsSubmitting(true);

    let outboundHoldToken: string | null = null;
    let returnHoldToken: string | null = null;

    try {
      const outHoldRes = isAuthenticated
        ? await executeWithAuth((token) =>
            bookingsApi.createSeatHold({ tripId: outboundTripId, seatIds: outboundSeatIds }, token),
          )
        : await bookingsApi.createSeatHold({ tripId: outboundTripId, seatIds: outboundSeatIds });
      outboundHoldToken = outHoldRes.data.holdToken;

      try {
        const retHoldRes = isAuthenticated
          ? await executeWithAuth((token) =>
              bookingsApi.createSeatHold({ tripId: returnTripId, seatIds: returnSeatIds }, token),
            )
          : await bookingsApi.createSeatHold({ tripId: returnTripId, seatIds: returnSeatIds });
        returnHoldToken = retHoldRes.data.holdToken;
      } catch (retError) {
        if (outboundHoldToken) {
          await releaseSeatHoldSafely(outboundHoldToken);
          outboundHoldToken = null;
        }
        throw retError;
      }

      activeHoldsRef.current = {
        outbound: outboundHoldToken,
        return: returnHoldToken,
        bookingStarted: false,
      };

      activeHoldsRef.current.bookingStarted = true;

      const roundTripComboCode = generateRoundTripComboCode();

      const outboundPayload: CreateBookingPayload = {
        tripId: outboundTripId,
        seatIds: outboundSeatIds,
        comboCode: roundTripComboCode,
        contact: {
          fullName: customerName.trim(),
          phone: customerPhone.trim(),
          ...(customerEmail.trim() ? { email: customerEmail.trim() } : {}),
        },
        pickupPoint: selectedOutboundPickupStop?.name || outboundPickupOverride || outboundPost.province,
        dropoffPoint: selectedOutboundDropoffStop?.name || outboundDropoffOverride || outboundPost.district,
        diemDonChuyenXeId: selectedOutboundPickupPointId ?? undefined,
        diemTraChuyenXeId: selectedOutboundDropoffPointId ?? undefined,
        holdToken: outboundHoldToken,
        cargoItems: outboundCargo,
        ...(activePromotionCode && promotionQuote ? {
          promotionCode: activePromotionCode,
          expectedPromotionQuote: {
            originalTotal: String(promotionQuote.originalTotal),
            discountAmount: String(promotionQuote.discountAmount),
            finalTotal: String(promotionQuote.finalTotal),
          },
        } : {}),
        ...(outboundCargo && outSenderPointId && outReceiverPointId
          ? { senderPointId: outSenderPointId, receiverPointId: outReceiverPointId }
          : {}),
      };

      let outboundBookingRes;
      try {
        outboundBookingRes = isAuthenticated
          ? await executeWithAuth((token) =>
              bookingsApi.createBooking(outboundPayload, token),
            )
          : await bookingsApi.createBooking(outboundPayload);
      } catch (outErr) {
        if (outboundHoldToken) await releaseSeatHoldSafely(outboundHoldToken);
        if (returnHoldToken) await releaseSeatHoldSafely(returnHoldToken);
        activeHoldsRef.current = null;
        throw outErr;
      }

      const returnPayload: CreateBookingPayload = {
        tripId: returnTripId,
        seatIds: returnSeatIds,
        comboCode: roundTripComboCode,
        contact: {
          fullName: customerName.trim(),
          phone: customerPhone.trim(),
          ...(customerEmail.trim() ? { email: customerEmail.trim() } : {}),
        },
        pickupPoint: selectedReturnPickupStop?.name || returnPickupOverride || returnLocations.pickup,
        dropoffPoint: selectedReturnDropoffStop?.name || returnDropoffOverride || returnLocations.dropoff,
        diemDonChuyenXeId: selectedReturnPickupPointId ?? undefined,
        diemTraChuyenXeId: selectedReturnDropoffPointId ?? undefined,
        holdToken: returnHoldToken,
        cargoItems: returnCargo,
        ...(returnCargo && retSenderPointId && retReceiverPointId
          ? { senderPointId: retSenderPointId, receiverPointId: retReceiverPointId }
          : {}),
      };

      let returnBookingRes;
      try {
        returnBookingRes = isAuthenticated
          ? await executeWithAuth((token) =>
              bookingsApi.createBooking(returnPayload, token),
            )
          : await bookingsApi.createBooking(returnPayload);
      } catch (retErr) {
        if (returnHoldToken) await releaseSeatHoldSafely(returnHoldToken);
        activeHoldsRef.current = null;
        throw retErr;
      }

      activeHoldsRef.current = null;
      if (!mountedRef.current) return;

      const b1 = outboundBookingRes.data as CreatedBookingData;
      const b2 = returnBookingRes.data as CreatedBookingData;

      const totalOrderAmount = Number(b1.totalAmount) + Number(b2.totalAmount);
      const serverLuggageFee = Number(b1.shippingFee || 0) + Number(b2.shippingFee || 0);
      const finalLuggageFee = Number.isFinite(serverLuggageFee) ? serverLuggageFee : 0;

      const draft = createPaymentDraft({
        tripType: 'round-trip',
        comboCode: roundTripComboCode,
        passenger: {
          fullName: customerName.trim(),
          phoneNumber: customerPhone.trim(),
          email: customerEmail.trim(),
        },
        legs: [
          {
            tripId: outboundTripId,
            route: outboundRoute,
            departureTime: outboundDepartureTimeText,
            seats: outboundSeats,
            pickup: outboundPayload.pickupPoint,
            dropoff: outboundPayload.dropoffPoint,
            unitFare: outboundUnitFare,
            subtotal: Number(b1.totalAmount),
            busCompanyName: outboundPost.authorName || 'VexGo Transport',
            vehicleType: outboundPost.propertyType || 'Xe khách chất lượng cao',
            bookingId: b1.bookingId,
            bookingCode: b1.bookingCode,
            orderId: b1.orderId,
            orderCode: b1.orderCode,
            comboCode: roundTripComboCode,
            status: b1.status,
          },
          {
            tripId: returnTripId,
            route: returnRoute,
            departureTime: returnDepartureTimeText,
            seats: returnSeats,
            pickup: returnPayload.pickupPoint,
            dropoff: returnPayload.dropoffPoint,
            unitFare: returnUnitFare,
            subtotal: Number(b2.totalAmount),
            busCompanyName: returnPost.authorName || 'VexGo Transport',
            vehicleType: returnPost.propertyType || 'Xe khách chất lượng cao',
            bookingId: b2.bookingId,
            bookingCode: b2.bookingCode,
            orderId: b2.orderId,
            orderCode: b2.orderCode,
            comboCode: roundTripComboCode,
            status: b2.status,
          },
        ],
        luggage:
          luggageWeight > 0 || finalLuggageFee > 0 || allLuggageItems.length > 0
            ? {
                fee: finalLuggageFee,
                weight: luggageWeight,
                items: allLuggageItems,
                info: {
                  count: allLuggageItems.length,
                  weight: luggageWeight,
                  fee: finalLuggageFee,
                  category: allLuggageItems[0]?.category || 'normal',
                },
              }
            : undefined,
        totalFare: totalOrderAmount,
        bookingId: b1.bookingId,
        bookingCode: b1.bookingCode,
        orderId: b1.orderId,
        orderCode: roundTripComboCode,
        status: b1.status,
        paymentExpiresAt: b1.paymentExpiresAt || b2.paymentExpiresAt,
      });

      if (totalOrderAmount === 0 && b1.status === 'DA_THANH_TOAN' && b2.status === 'DA_THANH_TOAN') {
        router.push(`/invoice/${b1.bookingId}?returnBookingId=${b2.bookingId}`);
      } else {
        router.push(`/payment?draftId=${encodeURIComponent(draft.id)}`);
      }
    } catch (error) {
      if (mountedRef.current) {
        submissionLockRef.current = false;
        setIsSubmitting(false);
        if (error instanceof ApiError && error.status === 409) {
          setSubmitError(
            error.message || t('errorSeatHeldConflict'),
          );
          void refreshSeatMaps();
          return;
        }
        setSubmitError(
          error instanceof Error ? error.message : (locale === 'vi' ? 'Không thể tạo đơn đặt vé khứ hồi. Vui lòng thử lại.' : 'Cannot create round-trip booking. Please try again.'),
        );
      }
    }
  };

  const outboundUnitFare = (outboundPost.minPriceNum ?? 0) + outboundTotalSurcharge;
  const returnUnitFare = (returnPost.minPriceNum ?? 0) + returnTotalSurcharge;
  const outboundFare = outboundUnitFare * outboundSeats.length;
  const returnFare = returnUnitFare * returnSeats.length;

  const quoteOutboundTripId = Number(outboundPost.id);
  const quoteOutboundSeatIds = outboundSeats
    .map((seatNumber) =>
      outboundSeatMap.find((seat) => seat.seatNumber === seatNumber && seat.status === 'TRONG')?.tripSeatId,
    )
    .filter(
      (seatId): seatId is number =>
        typeof seatId === 'number' && Number.isSafeInteger(seatId) && seatId > 0,
    );
  const promotionIdentityPhone = isAuthenticated ? '' : customerPhone.trim();
  const promotionRequestKey = JSON.stringify({
    tripId: quoteOutboundTripId,
    seatIds: quoteOutboundSeatIds,
    selectedSeats: outboundSeats,
    promotionCode: activePromotionCode,
    identityPhone: promotionIdentityPhone,
    isAuthenticated,
    isHydrated,
    fare: outboundUnitFare,
    diemDonChuyenXeId: selectedOutboundPickupPointId,
    diemTraChuyenXeId: selectedOutboundDropoffPointId,
    version: promotionRequestVersion,
  });

  const currentPromotionState =
    promotionQuoteState.requestKey === promotionRequestKey
      ? promotionQuoteState
      : null;
  const promotionStatus = activePromotionCode
    ? currentPromotionState?.status ?? 'loading'
    : 'idle';
  const promotionMessage = currentPromotionState?.message ?? '';
  const promotionQuote =
    promotionStatus === 'valid' ? currentPromotionState?.quote ?? null : null;
  const hasCurrentPromotionQuote = Boolean(promotionQuote);

  useEffect(() => {
    if (!activePromotionCode) {
      setPromotionQuoteState({
        requestKey: promotionRequestKey,
        status: 'idle',
        message: '',
      });
      return;
    }

    if (!isHydrated) {
      setPromotionQuoteState({
        requestKey: promotionRequestKey,
        status: 'idle',
        message: locale === 'vi' ? 'Đang xác minh trạng thái tài khoản trước khi kiểm tra mã.' : 'Verifying account status before checking promo code.',
      });
      return;
    }

    if (outboundSeats.length === 0) {
      setPromotionQuoteState({
        requestKey: promotionRequestKey,
        status: 'idle',
        message: locale === 'vi' ? 'Chọn ít nhất một ghế cho chuyến đi để kiểm tra mã khuyến mãi.' : 'Select at least one seat for outbound trip to apply promo code.',
      });
      return;
    }

    if (!isAuthenticated && !customerPhone.trim()) {
      setPromotionQuoteState({
        requestKey: promotionRequestKey,
        status: 'idle',
        message: locale === 'vi' ? 'Nhập số điện thoại để kiểm tra điều kiện sử dụng mã.' : 'Enter phone number to verify promo code eligibility.',
      });
      return;
    }

    if (
      !Number.isSafeInteger(quoteOutboundTripId) ||
      quoteOutboundTripId <= 0 ||
      quoteOutboundSeatIds.length !== outboundSeats.length
    ) {
      setPromotionQuoteState({
        requestKey: promotionRequestKey,
        status: 'invalid',
        message: locale === 'vi' ? 'Không thể xác minh chuyến hoặc ghế đã chọn. Hãy tải lại sơ đồ ghế.' : 'Cannot verify selected trip or seats. Please reload seat map.',
      });
      promotionInputRef.current?.focus();
      return;
    }

    const controller = new AbortController();
    let isCurrent = true;
    setPromotionQuoteState({
      requestKey: promotionRequestKey,
      status: 'loading',
      message: t('checkingPromo'),
    });

    const timeout = setTimeout(async () => {
      try {
        const payload = {
          tripId: quoteOutboundTripId,
          seatIds: [...quoteOutboundSeatIds].sort((a, b) => a - b),
          diemDonChuyenXeId: selectedOutboundPickupPointId ?? undefined,
          diemTraChuyenXeId: selectedOutboundDropoffPointId ?? undefined,
          promotionCode: activePromotionCode,
          ...(!isAuthenticated ? { contactPhone: customerPhone.trim() } : {}),
        };
        const response = isAuthenticated
          ? await executeWithAuth((token) =>
              bookingsApi.getBookingQuote(payload, token, controller.signal),
            )
          : await bookingsApi.getBookingQuote(payload, undefined, controller.signal);
        if (!isCurrent || controller.signal.aborted) return;

        const quote = response.data;
        const amounts = [quote.originalTotal, quote.discountAmount, quote.finalTotal].map(Number);
        if (
          !quote.appliedPromotionCode ||
          quote.appliedPromotionCode.toUpperCase() !== activePromotionCode ||
          amounts.some((amount) => !Number.isFinite(amount) || amount < 0)
        ) {
          throw new Error(locale === 'vi' ? 'Máy chủ chưa xác nhận được mã khuyến mãi. Hãy kiểm tra lại mã.' : 'Server could not verify promo code. Please check again.');
        }

        setPromotionQuoteState({
          requestKey: promotionRequestKey,
          status: 'valid',
          message: t('promoAppliedSuccess', { code: quote.appliedPromotionCode }),
          quote,
        });
      } catch (error) {
        if (!isCurrent || controller.signal.aborted) return;
        setPromotionQuoteState({
          requestKey: promotionRequestKey,
          status: 'invalid',
          message:
            error instanceof Error
              ? error.message
              : (locale === 'vi' ? 'Không thể kiểm tra mã khuyến mãi. Vui lòng thử lại.' : 'Cannot verify promo code. Please try again.'),
        });
        promotionInputRef.current?.focus();
      }
    }, 250);

    return () => {
      isCurrent = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [promotionRequestKey]);

  const rawRoundTripFare = calculateRoundTripFare({
    outboundUnitFare,
    outboundSeatCount: outboundSeats.length,
    returnUnitFare,
    returnSeatCount: returnSeats.length,
  });

  const promotionDiscountAmount = (() => {
    if (!promotionQuote || !promotionQuote.discountAmount) return 0;
    const baseDiscount = Number(promotionQuote.discountAmount) || 0;
    if (baseDiscount <= 0 || rawRoundTripFare <= 0) return 0;
    return Math.min(rawRoundTripFare, baseDiscount);
  })();

  const totalFare = Math.max(0, rawRoundTripFare - promotionDiscountAmount);
  const departureDateLabel = departureDate
    ? departureDate.split('-').reverse().join('/')
    : outboundPost.createdAt;
  const returnDateLabel = returnDate
    ? returnDate.split('-').reverse().join('/')
    : returnPost.createdAt;
  const departureLabel = departureDate
    ? `${new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', { weekday: 'long' }).format(new Date(`${departureDate}T00:00:00`))}, ${departureDateLabel}`
    : departureDateLabel;
  const returnLabel = returnDate
    ? `${new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', { weekday: 'long' }).format(new Date(`${returnDate}T00:00:00`))}, ${returnDateLabel}`
    : returnDateLabel;
  const outboundRoute = `${outboundPost.province} - ${outboundPost.district}`;
  const returnRoute = `${returnPost.province} - ${returnPost.district}`;
  return (
    <div className="min-h-screen bg-[#F8FAF9] font-sans pb-12">
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="flex items-center gap-1 text-[15px] font-medium text-slate-700 hover:text-[#F05929] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
            {t('actionBack')}
          </button>
        </div>
      </div>

      <main className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-5">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5 items-start">
          <section className="bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden">
            {/* Chọn ghế 2 chiều */}
            <div className="flex flex-col md:flex-row border-b border-slate-200 divide-y md:divide-y-0 md:divide-x divide-slate-200">
              <SeatGrid
                title={t('outboundTripLeg')}
                date={departureLabel}
                vehicleType={outboundPost.propertyType}
                tripSeats={outboundSeatMap}
                selectedSeats={outboundSeats}
                onToggle={toggleOutboundSeat}
                onVehicleInfoClick={() => setShowVehicleInfoModal(true)}
              />
              <SeatGrid
                title={t('returnTripLeg')}
                date={returnLabel}
                vehicleType={returnPost.propertyType}
                tripSeats={returnSeatMap}
                selectedSeats={returnSeats}
                onToggle={toggleReturnSeat}
                onVehicleInfoClick={() => setShowVehicleInfoModal(true)}
              />
            </div>

            {/* Chú giải */}
            <div className="p-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-center gap-6 sm:gap-8 text-[11px] font-bold text-slate-600">
              <span className="inline-flex items-center gap-2">
                <SeatIcon className="w-4 h-5 fill-slate-200 stroke-slate-300" />{' '}
                {t('sold')}
              </span>
              <span className="inline-flex items-center gap-2">
                <SeatIcon className="w-4 h-5 fill-sky-100 stroke-sky-300" /> {t('available')}
              </span>
              <span className="inline-flex items-center gap-2">
                <SeatIcon className="w-4 h-5 fill-[#F5A623] stroke-[#D98A12]" />{' '}
                {t('selecting')}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-200/70 text-slate-600 text-[10px] font-bold">
                {t('maxSeatsPerTrip')}
              </span>
            </div>

            {/* Thông tin khách hàng & Điều khoản */}
            <div className="grid grid-cols-1 md:grid-cols-2 border-b border-slate-200 divide-y md:divide-y-0 md:divide-x divide-slate-200">
              <div className="p-4 md:p-5">
                <h2 className="text-base font-black text-slate-950 mb-4">
                  {t('customerInfo')}
                </h2>
                <div className="space-y-4">
                  <label className="block">
                    <span className="text-xs font-bold text-slate-700">
                      {t('customerName')} <span className="text-red-500">*</span>
                    </span>
                    <div className="mt-1.5 relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        className={`h-11 w-full rounded-lg border pl-9 pr-3 text-sm font-semibold outline-none focus:border-brand ${
                          passengerErrors.fullName
                            ? 'border-red-500'
                            : 'border-slate-300'
                        }`}
                        value={customerName}
                        onChange={(e) => setUserNameOverride(e.target.value)}
                        placeholder={t('customerNamePlaceholder')}
                      />
                    </div>
                    {passengerErrors.fullName && (
                      <p className="mt-1 text-xs text-red-500 font-medium">
                        {passengerErrors.fullName}
                      </p>
                    )}
                  </label>
                  <label className="block">
                    <span className="text-xs font-bold text-slate-700">
                      {t('customerPhone')} <span className="text-red-500">*</span>
                    </span>
                    <div className="mt-1.5 relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        className={`h-11 w-full rounded-lg border pl-9 pr-3 text-sm font-semibold outline-none focus:border-brand ${
                          passengerErrors.phoneNumber
                            ? 'border-red-500'
                            : 'border-slate-300'
                        }`}
                        value={customerPhone}
                        onChange={(e) => setUserPhoneOverride(e.target.value)}
                        placeholder={t('customerPhonePlaceholder')}
                      />
                    </div>
                    {passengerErrors.phoneNumber && (
                      <p className="mt-1 text-xs text-red-500 font-medium">
                        {passengerErrors.phoneNumber}
                      </p>
                    )}
                  </label>
                  <label className="block">
                    <span className="text-xs font-bold text-slate-700">
                      {t('customerEmail')} <span className="text-red-500">*</span>
                    </span>
                    <div className="mt-1.5 relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        className={`h-11 w-full rounded-lg border pl-9 pr-3 text-sm font-semibold outline-none focus:border-brand ${
                          passengerErrors.email
                            ? 'border-red-500'
                            : 'border-slate-300'
                        }`}
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        placeholder={t('customerEmailPlaceholder')}
                      />
                    </div>
                    {passengerErrors.email && (
                      <p className="mt-1 text-xs text-red-500 font-medium">
                        {passengerErrors.email}
                      </p>
                    )}
                  </label>
                </div>
              </div>

              <div className="p-4 md:p-5">
                <h2 className="text-base font-black text-accent mb-4 uppercase">
                  {t('termsAndNotes')}
                </h2>
                <div className="space-y-3 text-[11px] font-semibold text-slate-700 leading-relaxed">
                  <p className="text-accent font-black">
                    {t('termsLoginRewardNotice')}
                  </p>
                  <p>
                    {t('termsArriveEarlyNotice')}
                  </p>
                  <p>
                    {t('termsShuttleHotlineNotice', { hotline: '1900 6918' })}
                  </p>
                </div>
              </div>
            </div>

            {/* Mã khuyến mãi */}
            <section
              className="p-4 md:p-5 border-b border-slate-200"
              aria-labelledby="booking-promotion-heading"
            >
              <h2
                id="booking-promotion-heading"
                className="text-base font-black text-slate-950 mb-3 flex items-center gap-2"
              >
                <Tag className="w-4 h-4 text-accent" />
                {t('promoCodeTitle')}
              </h2>
              <div className="max-w-2xl">
                <label
                  htmlFor="booking-promotion-code"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  {t('enterPromoCode')}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    ref={promotionInputRef}
                    id="booking-promotion-code"
                    type="text"
                    autoComplete="off"
                    value={promotionInput}
                    onChange={(event) => {
                      const value = event.target.value.toUpperCase();
                      setPromotionInput(value);
                      if (activePromotionCode && value.trim() !== activePromotionCode) {
                        setActivePromotionCode(null);
                      }
                    }}
                    aria-invalid={promotionStatus === 'invalid'}
                    aria-describedby="booking-promotion-feedback"
                    className={`h-11 min-w-0 flex-1 rounded-lg border px-3 text-sm font-bold uppercase tracking-wide outline-none focus:ring-2 focus:ring-accent/20 ${
                      promotionStatus === 'invalid'
                        ? 'border-red-500 focus:border-red-500'
                        : promotionStatus === 'valid'
                          ? 'border-emerald-500 focus:border-emerald-500'
                          : 'border-slate-300 focus:border-accent'
                    }`}
                    placeholder={t('promoCodePlaceholder')}
                  />
                  <button
                    type="button"
                    onClick={handleApplyPromotion}
                    disabled={!promotionInput.trim() || promotionStatus === 'loading'}
                    className="min-h-11 rounded-lg bg-accent px-5 text-sm font-black text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {promotionStatus === 'loading'
                      ? t('checkingPromo')
                      : activePromotionCode
                        ? t('recheckPromo')
                        : t('apply')}
                  </button>
                  {(promotionInput || activePromotionCode) && (
                    <button
                      type="button"
                      onClick={handleRemovePromotion}
                      className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
                    >
                      {t('remove')}
                    </button>
                  )}
                </div>
                {promotionMessage && (
                  <p
                    id="booking-promotion-feedback"
                    role={promotionStatus === 'invalid' ? 'alert' : 'status'}
                    aria-live="polite"
                    className={`mt-2 text-sm font-semibold flex items-center gap-1.5 ${
                      promotionStatus === 'invalid'
                        ? 'text-red-700'
                        : promotionStatus === 'valid'
                          ? 'text-emerald-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {promotionStatus === 'valid' && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    {promotionMessage}
                  </p>
                )}

                {availablePromotions.length > 0 && (
                  <div className="mt-3.5 pt-3.5 border-t border-dashed border-slate-200">
                    <button
                      type="button"
                      onClick={() => setShowPromoModal(true)}
                      className="group flex w-full items-center justify-between rounded-xl border border-orange-200/90 bg-orange-50/50 p-3 hover:bg-orange-50 hover:border-orange-300 transition-all cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-100 text-accent font-bold">
                          <Ticket className="h-4 w-4" />
                        </div>
                        <div className="text-left">
                          <div className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                            {t('promoAvailableVouchers')}
                            <span className="rounded-full bg-accent px-1.5 py-0.2 text-[10px] font-extrabold text-white">
                              {t('promoVouchersCount', { count: availablePromotions.length })}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 font-medium">
                            {activePromotionCode
                              ? t('promoActiveUsing', { code: activePromotionCode })
                              : t('promoViewAllTripPromos')}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 text-xs font-bold text-accent group-hover:translate-x-0.5 transition-transform">
                        <span>{activePromotionCode ? t('promoChangeCode') : t('promoSelectCode')}</span>
                        <ChevronRight className="h-4 w-4" />
                      </div>
                    </button>
                  </div>
                )}
              </div>
            </section>

            {/* Thông tin đón trả 2 chiều */}
            <div className="flex flex-col md:flex-row divide-y md:divide-y-0 md:divide-x divide-slate-200">
              <div className="flex-1 p-4 md:p-5">
                <h2 className="text-base font-black text-slate-950 mb-4 flex items-center gap-2">
                  {t('pickupDropoffInfo')} <Info className="w-4 h-4 text-accent" />
                </h2>
                <p className="text-xs font-bold text-slate-500 mb-4 capitalize">
                  {t('outboundTripLeg')} - {departureLabel}
                </p>

                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-xs font-black text-slate-700 uppercase">
                        {t('pickupPoint')}
                      </h3>
                      {outboundPickupSurcharge > 0 && (
                        <span className="text-xs font-bold text-accent">
                          +{formatMoney(outboundPickupSurcharge)} / {locale === 'vi' ? 'vé' : 'ticket'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-4 text-xs font-bold text-slate-600 mb-2">
                      <label className={`inline-flex items-center gap-1.5 cursor-pointer ${outboundPickupMode === 'station' ? 'text-accent' : ''}`}>
                        <input
                          type="radio"
                          name="pickupOut"
                          checked={outboundPickupMode === 'station'}
                          onChange={() => handleOutboundPickupModeChange('station')}
                          className="accent-accent"
                        />{' '}
                        {t('stationOffice')} {outboundPickupStations.length > 0 ? `(${outboundPickupStations.length})` : ''}
                      </label>
                      <label className={`inline-flex items-center gap-1.5 cursor-pointer ${outboundPickupMode === 'transfer' ? 'text-accent' : ''} ${outboundPickupTransfers.length === 0 ? 'opacity-40 cursor-not-allowed' : ''}`}>
                        <input
                          type="radio"
                          name="pickupOut"
                          checked={outboundPickupMode === 'transfer'}
                          disabled={outboundPickupTransfers.length === 0}
                          onChange={() => handleOutboundPickupModeChange('transfer')}
                          className="accent-accent"
                        />{' '}
                        {t('shuttleTransfer')} {outboundPickupTransfers.length > 0 ? `(${outboundPickupTransfers.length})` : ''}
                      </label>
                    </div>
                    <select
                      value={
                        (outboundPickupMode === 'transfer' ? outboundPickupTransfers : outboundPickupStations).length > 0
                          ? (selectedOutboundPickupPointId ?? '')
                          : (outboundPickupOverride || outboundPost.province)
                      }
                      onChange={handleOutboundPickupSelect}
                      className={`w-full h-10 px-3 rounded-lg border text-sm font-semibold outline-none focus:border-brand bg-white ${
                        missingOutboundPickupStation ? 'border-amber-500' : 'border-slate-300'
                      }`}
                    >
                      {(outboundPickupMode === 'transfer' ? outboundPickupTransfers : outboundPickupStations).length > 0 ? (
                        <>
                          {selectedOutboundPickupPointId === null && (
                            <option value="" disabled>
                              {locale === 'en' ? '-- Please select a pickup point --' : '-- Vui lòng chọn điểm đón --'}
                            </option>
                          )}
                          {(outboundPickupMode === 'transfer' ? outboundPickupTransfers : outboundPickupStations).map((p) => (
                            <option key={p.diemDonTraChuyenXeId ?? p.id} value={p.diemDonTraChuyenXeId ?? p.name}>
                              {p.time ? `${p.time} - ` : ''}{p.name}{p.phuPhi && p.phuPhi > 0 ? ` (+${formatMoney(p.phuPhi)})` : ''}
                            </option>
                          ))}
                        </>
                      ) : (
                        <option value={outboundPost.province}>{outboundPost.province}</option>
                      )}
                    </select>
                    {missingOutboundPickupStation && (
                      <p className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 mt-1.5">
                        {locale === 'en'
                          ? 'The pickup station from your search is no longer available on this trip. Please select again.'
                          : 'Điểm đón từ tìm kiếm không còn khả dụng trên chuyến đi này. Vui lòng chọn lại.'}
                      </p>
                    )}
                    {selectedOutboundPickupStop?.address && (
                      <p className="text-[11px] text-slate-500 mt-1.5">
                        {selectedOutboundPickupStop.address}
                      </p>
                    )}
                    <p className="text-[11px] font-semibold text-slate-600 mt-2">
                      {t('pickupBeThereEarly', { minutes: selectedOutboundPickupStop?.phutCoMatTruoc ?? 20 })}{' '}
                      <strong className="text-accent">({outboundDepartureTimeText})</strong>
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-xs font-black text-slate-700 uppercase">
                        {t('dropoffPoint')}
                      </h3>
                      {outboundDropoffSurcharge > 0 && (
                        <span className="text-xs font-bold text-accent">
                          +{formatMoney(outboundDropoffSurcharge)} / {locale === 'vi' ? 'vé' : 'ticket'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-4 text-xs font-bold text-slate-600 mb-2">
                      <label className={`inline-flex items-center gap-1.5 cursor-pointer ${outboundDropoffMode === 'station' ? 'text-accent' : ''}`}>
                        <input
                          type="radio"
                          name="dropoffOut"
                          checked={outboundDropoffMode === 'station'}
                          onChange={() => handleOutboundDropoffModeChange('station')}
                          className="accent-accent"
                        />{' '}
                        {t('stationOffice')} {outboundDropoffStations.length > 0 ? `(${outboundDropoffStations.length})` : ''}
                      </label>
                      <label className={`inline-flex items-center gap-1.5 cursor-pointer ${outboundDropoffMode === 'transfer' ? 'text-accent' : ''} ${outboundDropoffTransfers.length === 0 ? 'opacity-40 cursor-not-allowed' : ''}`}>
                        <input
                          type="radio"
                          name="dropoffOut"
                          checked={outboundDropoffMode === 'transfer'}
                          disabled={outboundDropoffTransfers.length === 0}
                          onChange={() => handleOutboundDropoffModeChange('transfer')}
                          className="accent-accent"
                        />{' '}
                        {t('shuttleTransfer')} {outboundDropoffTransfers.length > 0 ? `(${outboundDropoffTransfers.length})` : ''}
                      </label>
                    </div>
                    <select
                      value={
                        (outboundDropoffMode === 'transfer' ? outboundDropoffTransfers : outboundDropoffStations).length > 0
                          ? (selectedOutboundDropoffPointId ?? '')
                          : (outboundDropoffOverride || outboundPost.district)
                      }
                      onChange={handleOutboundDropoffSelect}
                      className={`w-full h-10 px-3 rounded-lg border text-sm font-semibold outline-none focus:border-brand bg-white ${
                        missingOutboundDropoffStation ? 'border-amber-500' : 'border-slate-300'
                      }`}
                    >
                      {(outboundDropoffMode === 'transfer' ? outboundDropoffTransfers : outboundDropoffStations).length > 0 ? (
                        <>
                          {selectedOutboundDropoffPointId === null && (
                            <option value="" disabled>
                              {locale === 'en' ? '-- Please select a drop-off point --' : '-- Vui lòng chọn điểm trả --'}
                            </option>
                          )}
                          {(outboundDropoffMode === 'transfer' ? outboundDropoffTransfers : outboundDropoffStations).map((p) => (
                            <option key={p.diemDonTraChuyenXeId ?? p.id} value={p.diemDonTraChuyenXeId ?? p.name}>
                              {p.time ? `${p.time} - ` : ''}{p.name}{p.phuPhi && p.phuPhi > 0 ? ` (+${formatMoney(p.phuPhi)})` : ''}
                            </option>
                          ))}
                        </>
                      ) : (
                        <option value={outboundPost.district}>{outboundPost.district}</option>
                      )}
                    </select>
                    {missingOutboundDropoffStation && (
                      <p className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 mt-1.5">
                        {locale === 'en'
                          ? 'The drop-off station from your search is no longer available on this trip. Please select again.'
                          : 'Điểm trả từ tìm kiếm không còn khả dụng trên chuyến đi này. Vui lòng chọn lại.'}
                      </p>
                    )}
                    {selectedOutboundDropoffStop?.address && (
                      <p className="text-[11px] text-slate-500 mt-1.5">
                        {selectedOutboundDropoffStop.address}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex-1 p-4 md:p-5">
                <h2 className="text-base font-black text-slate-950 mb-4 flex items-center gap-2">
                  {t('pickupDropoffInfo')} <Info className="w-4 h-4 text-accent" />
                </h2>
                <p className="text-xs font-bold text-slate-500 mb-4 capitalize">
                  {t('returnTripLeg')} - {returnLabel}
                </p>

                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-xs font-black text-slate-700 uppercase">
                        {t('pickupPoint')}
                      </h3>
                      {returnPickupSurcharge > 0 && (
                        <span className="text-xs font-bold text-accent">
                          +{formatMoney(returnPickupSurcharge)} / {locale === 'vi' ? 'vé' : 'ticket'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-4 text-xs font-bold text-slate-600 mb-2">
                      <label className={`inline-flex items-center gap-1.5 cursor-pointer ${returnPickupMode === 'station' ? 'text-accent' : ''}`}>
                        <input
                          type="radio"
                          name="pickupIn"
                          checked={returnPickupMode === 'station'}
                          onChange={() => handleReturnPickupModeChange('station')}
                          className="accent-accent"
                        />{' '}
                        {t('stationOffice')} {returnPickupStations.length > 0 ? `(${returnPickupStations.length})` : ''}
                      </label>
                      <label className={`inline-flex items-center gap-1.5 cursor-pointer ${returnPickupMode === 'transfer' ? 'text-accent' : ''} ${returnPickupTransfers.length === 0 ? 'opacity-40 cursor-not-allowed' : ''}`}>
                        <input
                          type="radio"
                          name="pickupIn"
                          checked={returnPickupMode === 'transfer'}
                          disabled={returnPickupTransfers.length === 0}
                          onChange={() => handleReturnPickupModeChange('transfer')}
                          className="accent-accent"
                        />{' '}
                        {t('shuttleTransfer')} {returnPickupTransfers.length > 0 ? `(${returnPickupTransfers.length})` : ''}
                      </label>
                    </div>
                    <select
                      value={
                        (returnPickupMode === 'transfer' ? returnPickupTransfers : returnPickupStations).length > 0
                          ? (selectedReturnPickupPointId ?? '')
                          : (returnPickupOverride || returnLocations.pickup)
                      }
                      onChange={handleReturnPickupSelect}
                      className={`w-full h-10 px-3 rounded-lg border text-sm font-semibold outline-none focus:border-brand bg-white ${
                        missingReturnPickupStation ? 'border-amber-500' : 'border-slate-300'
                      }`}
                    >
                      {(returnPickupMode === 'transfer' ? returnPickupTransfers : returnPickupStations).length > 0 ? (
                        <>
                          {selectedReturnPickupPointId === null && (
                            <option value="" disabled>
                              {locale === 'en' ? '-- Please select a pickup point --' : '-- Vui lòng chọn điểm đón --'}
                            </option>
                          )}
                          {(returnPickupMode === 'transfer' ? returnPickupTransfers : returnPickupStations).map((p) => (
                            <option key={p.diemDonTraChuyenXeId ?? p.id} value={p.diemDonTraChuyenXeId ?? p.name}>
                              {p.time ? `${p.time} - ` : ''}{p.name}{p.phuPhi && p.phuPhi > 0 ? ` (+${formatMoney(p.phuPhi)})` : ''}
                            </option>
                          ))}
                        </>
                      ) : (
                        <option value={returnLocations.pickup}>{returnLocations.pickup}</option>
                      )}
                    </select>
                    {missingReturnPickupStation && (
                      <p className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 mt-1.5">
                        {locale === 'en'
                          ? 'The pickup station from your search is no longer available on this trip. Please select again.'
                          : 'Điểm đón từ tìm kiếm không còn khả dụng trên chuyến về này. Vui lòng chọn lại.'}
                      </p>
                    )}
                    {selectedReturnPickupStop?.address && (
                      <p className="text-[11px] text-slate-500 mt-1.5">
                        {selectedReturnPickupStop.address}
                      </p>
                    )}
                    <p className="text-[11px] font-semibold text-slate-600 mt-2">
                      {t('pickupBeThereEarly', { minutes: selectedReturnPickupStop?.phutCoMatTruoc ?? 20 })}{' '}
                      <strong className="text-accent">({returnDepartureTimeText})</strong>
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-xs font-black text-slate-700 uppercase">
                        {t('dropoffPoint')}
                      </h3>
                      {returnDropoffSurcharge > 0 && (
                        <span className="text-xs font-bold text-accent">
                          +{formatMoney(returnDropoffSurcharge)} / {locale === 'vi' ? 'vé' : 'ticket'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-4 text-xs font-bold text-slate-600 mb-2">
                      <label className={`inline-flex items-center gap-1.5 cursor-pointer ${returnDropoffMode === 'station' ? 'text-accent' : ''}`}>
                        <input
                          type="radio"
                          name="dropoffIn"
                          checked={returnDropoffMode === 'station'}
                          onChange={() => handleReturnDropoffModeChange('station')}
                          className="accent-accent"
                        />{' '}
                        {t('stationOffice')} {returnDropoffStations.length > 0 ? `(${returnDropoffStations.length})` : ''}
                      </label>
                      <label className={`inline-flex items-center gap-1.5 cursor-pointer ${returnDropoffMode === 'transfer' ? 'text-accent' : ''} ${returnDropoffTransfers.length === 0 ? 'opacity-40 cursor-not-allowed' : ''}`}>
                        <input
                          type="radio"
                          name="dropoffIn"
                          checked={returnDropoffMode === 'transfer'}
                          disabled={returnDropoffTransfers.length === 0}
                          onChange={() => handleReturnDropoffModeChange('transfer')}
                          className="accent-accent"
                        />{' '}
                        {t('shuttleTransfer')} {returnDropoffTransfers.length > 0 ? `(${returnDropoffTransfers.length})` : ''}
                      </label>
                    </div>
                    <select
                      value={
                        (returnDropoffMode === 'transfer' ? returnDropoffTransfers : returnDropoffStations).length > 0
                          ? (selectedReturnDropoffPointId ?? '')
                          : (returnDropoffOverride || returnLocations.dropoff)
                      }
                      onChange={handleReturnDropoffSelect}
                      className={`w-full h-10 px-3 rounded-lg border text-sm font-semibold outline-none focus:border-brand bg-white ${
                        missingReturnDropoffStation ? 'border-amber-500' : 'border-slate-300'
                      }`}
                    >
                      {(returnDropoffMode === 'transfer' ? returnDropoffTransfers : returnDropoffStations).length > 0 ? (
                        <>
                          {selectedReturnDropoffPointId === null && (
                            <option value="" disabled>
                              {locale === 'en' ? '-- Please select a drop-off point --' : '-- Vui lòng chọn điểm trả --'}
                            </option>
                          )}
                          {(returnDropoffMode === 'transfer' ? returnDropoffTransfers : returnDropoffStations).map((p) => (
                            <option key={p.diemDonTraChuyenXeId ?? p.id} value={p.diemDonTraChuyenXeId ?? p.name}>
                              {p.time ? `${p.time} - ` : ''}{p.name}{p.phuPhi && p.phuPhi > 0 ? ` (+${formatMoney(p.phuPhi)})` : ''}
                            </option>
                          ))}
                        </>
                      ) : (
                        <option value={returnLocations.dropoff}>{returnLocations.dropoff}</option>
                      )}
                    </select>
                    {missingReturnDropoffStation && (
                      <p className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 mt-1.5">
                        {locale === 'en'
                          ? 'The drop-off station from your search is no longer available on this trip. Please select again.'
                          : 'Điểm trả từ tìm kiếm không còn khả dụng trên chuyến về này. Vui lòng chọn lại.'}
                      </p>
                    )}
                    {selectedReturnDropoffStop?.address && (
                      <p className="text-[11px] text-slate-500 mt-1.5">
                        {selectedReturnDropoffStop.address}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Phần Hành lý / Hàng gửi 2 chiều */}
            <div className="border-b border-slate-200 divide-y divide-slate-200">
              {/* Hành lý Chuyến đi */}
              <div className="bg-white">
                <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                    <h3 className="text-xs font-black text-slate-800 uppercase tracking-wide">
                      {t('cargoHoldItems')} • {t('outboundTripLeg')} ({outboundRoute})
                    </h3>
                  </div>
                  {outboundLuggageFee > 0 && (
                    <span className="text-xs font-black text-red-600">
                      +{formatMoney(outboundLuggageFee)}
                    </span>
                  )}
                </div>
                <LuggageStep
                  title={t('cargoOutboundTitle')}
                  route={outboundRoute}
                  time={outboundDepartureTimeText}
                  seat={`${t('seat')}: ${outboundSeats.join(', ') || '-'}`}
                  passenger={customerName || (locale === 'vi' ? 'Khách hàng' : 'Customer')}
                  cargoCapacity={outboundCargoCapacity}
                  tripId={Number(outboundPost.id)}
                  onPackagesChange={setOutboundLuggagePackages}
                  onFeeChange={handleOutboundLuggageChange}
                />
              </div>

              {/* Hành lý Chuyến về */}
              <div className="bg-white">
                <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
                    <h3 className="text-xs font-black text-slate-800 uppercase tracking-wide">
                      {t('cargoHoldItems')} • {t('returnTripLeg')} ({returnRoute})
                    </h3>
                  </div>

                  <div className="flex items-center gap-3">
                    {/* Checkbox sao chép từ chuyến đi */}
                    <label
                      className={`inline-flex items-center gap-2 select-none text-xs font-bold transition-colors ${
                        returnCargoCapacity && !returnCargoCapacity.acceptsShipments
                          ? 'text-slate-400 cursor-not-allowed'
                          : 'text-accent hover:text-accent-hover cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={copyOutboundToReturn}
                        disabled={Boolean(returnCargoCapacity && !returnCargoCapacity.acceptsShipments)}
                        onChange={(e) => handleToggleCopyOutbound(e.target.checked)}
                        className="rounded border-slate-300 text-accent focus:ring-accent accent-accent w-4 h-4 cursor-pointer disabled:cursor-not-allowed"
                      />
                      <span>{t('copyOutboundLuggage')}</span>
                    </label>

                    {returnLuggageFee > 0 && (
                      <span className="text-xs font-black text-red-600">
                        +{formatMoney(returnLuggageFee)}
                      </span>
                    )}
                  </div>
                </div>

                {copyOutboundToReturn ? (
                  <div className="p-4 md:p-6 text-center bg-slate-50/50">
                    <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-accent/10 border border-accent/20 text-xs font-bold text-accent">
                      <span>{t('copiedLuggageNotice')}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1.5 font-medium">
                      {t('uncheckCopyNotice')}
                    </p>
                  </div>
                ) : (
                  <LuggageStep
                    title={t('cargoReturnTitle')}
                    route={returnRoute}
                    time={returnDepartureTimeText}
                    seat={`${t('seat')}: ${returnSeats.join(', ') || '-'}`}
                    passenger={customerName || (locale === 'vi' ? 'Khách hàng' : 'Customer')}
                    cargoCapacity={returnCargoCapacity}
                    tripId={Number(returnPost.id)}
                    onPackagesChange={setReturnLuggagePackages}
                    onFeeChange={handleReturnLuggageChange}
                  />
                )}
              </div>
            </div>

            <div className="p-4 md:p-5 border-b border-slate-200 flex items-center justify-center">
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <div
                  className={`w-5 h-5 rounded-md border-[1.5px] flex items-center justify-center transition-colors ${acceptedTerms ? 'bg-accent border-accent' : 'bg-white border-slate-300'}`}
                >
                  {acceptedTerms && (
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="w-3.5 h-3.5 text-white"
                      viewBox="0 0 20 20"
                      fill="currentColor"
                    >
                      <path
                        fillRule="evenodd"
                        d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                        clipRule="evenodd"
                      />
                    </svg>
                  )}
                </div>
                <input
                  type="checkbox"
                  className="hidden"
                  checked={acceptedTerms}
                  onChange={(event) => setAcceptedTerms(event.target.checked)}
                />
                <span className="text-[13px] md:text-sm text-slate-800">
                  <span className="text-accent font-bold underline underline-offset-2">
                    {t('acceptTerms')}
                  </span>{' '}
                  {t('andPrivacyPolicy')}
                </span>
              </label>
            </div>

            {/* Thanh toán Footer */}
            <div className="p-4 md:p-5 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="inline-flex px-2 py-1 rounded-md bg-brand text-white text-[10px] font-black">
                    VEXGO
                  </span>
                  <span className="text-xs font-bold text-slate-500">
                    {totalFareLabel}
                  </span>
                </div>
                <span className="text-2xl font-black text-red-600">
                  {formatMoney(totalFare)}
                </span>
              </div>
              <div className="flex flex-col gap-3 sm:items-end">
                {submitError && (
                  <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
                    {submitError}
                  </div>
                )}
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => router.back()}
                    disabled={isSubmitting}
                    className="min-h-11 px-6 rounded-lg border border-slate-300 bg-white text-slate-600 font-bold text-sm hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-60"
                  >
                    {t('actionCancel')}
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={isSubmitting}
                    className="min-h-11 px-6 rounded-lg bg-accent text-white font-bold text-sm hover:bg-accent-hover shadow-sm disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand transition-colors"
                  >
                    {isSubmitting ? t('actionProcessing') : t('actionPay')}
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Sidebar */}
          <aside className="space-y-4 lg:sticky lg:top-24">
            <div className="bg-white rounded-lg border border-slate-200 shadow-sm p-4">
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-black text-slate-900 text-sm">
                  {t('tripInfoOutbound')}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowOutboundTripModal(true)}
                  className="min-h-11 px-2 text-xs font-bold text-accent hover:underline cursor-pointer"
                >
                  {t('tripDetailsBtn')}
                </button>
              </div>
              <div className="space-y-2 text-xs font-semibold text-slate-600">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">{t('routeLabel')}</span>
                  <span className="text-right text-slate-900">
                    {outboundRoute}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">{t('departureTimeLabel')}</span>
                  <span className="text-emerald-600 font-black text-right">
                    {outboundDepartureTimeText}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">{t('seatTypeLabel')}</span>
                  <span className="text-slate-900 font-bold">
                    {outboundPost.propertyType?.toUpperCase().includes('GIƯỜNG') || outboundTripSeats.some((s) => s.position?.includes('Tầng')) ? (locale === 'vi' ? 'Giường nằm' : 'Sleeper') : (locale === 'vi' ? 'Ghế ngồi' : 'Seater')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('seatCountLabel')}</span>
                  <span className="text-slate-900">
                    {t('seatsQuantity', { count: outboundSeats.length })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('seatNumbersLabel')}</span>
                  <span className="text-brand font-bold">
                    {outboundSeats.join(', ') || '-'}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-100">
                  <span className="text-slate-500 font-bold">
                    {t('outboundFareLabel')}
                  </span>
                  <span className="text-accent font-black">
                    {formatMoney(outboundFare)}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg border border-slate-200 shadow-sm p-4">
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-black text-slate-900 text-sm">
                  {t('tripInfoReturn')}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowReturnTripModal(true)}
                  className="min-h-11 px-2 text-xs font-bold text-accent hover:underline cursor-pointer"
                >
                  {t('tripDetailsBtn')}
                </button>
              </div>
              <div className="space-y-2 text-xs font-semibold text-slate-600">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">{t('routeLabel')}</span>
                  <span className="text-right text-slate-900">
                    {returnRoute}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">{t('departureTimeLabel')}</span>
                  <span className="text-emerald-600 font-black text-right">
                    {returnDepartureTimeText}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">{t('seatTypeLabel')}</span>
                  <span className="text-slate-900 font-bold">
                    {returnPost.propertyType?.toUpperCase().includes('GIƯỜNG') || returnTripSeats.some((s) => s.position?.includes('Tầng')) ? (locale === 'vi' ? 'Giường nằm' : 'Sleeper') : (locale === 'vi' ? 'Ghế ngồi' : 'Seater')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('seatCountLabel')}</span>
                  <span className="text-slate-900">
                    {t('seatsQuantity', { count: returnSeats.length })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('seatNumbersLabel')}</span>
                  <span className="text-brand font-bold">
                    {returnSeats.join(', ') || '-'}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-100">
                  <span className="text-slate-500 font-bold">
                    {t('returnFareLabel')}
                  </span>
                  <span className="text-accent font-black">
                    {formatMoney(returnFare)}
                  </span>
                </div>
              </div>
            </div>

            {/* Hàng gửi hầm xe Sidebar Card */}
            {allLuggageItems.length > 0 && (
              <div className="bg-white rounded-lg border border-slate-200 shadow-sm p-4">
                <div className="flex justify-between items-center mb-3">
                  <div className="flex items-center gap-2">
                    <h3 className="font-black text-slate-900 text-sm">
                      {t('cargoHoldItems')}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowCargoInfoModal(true)}
                      className="text-xs font-black text-accent hover:underline"
                    >
                      {t('tripDetailsBtn')}
                    </button>
                  </div>
                  <div className="flex items-center">
                    <span className="text-[11px] font-bold text-accent bg-accent/10 px-2.5 py-0.5 rounded-full border border-accent/20">
                      {t('cargoPackageCountWeight', { count: allLuggageItems.length, weight: Number(luggageWeight.toFixed(2)) })}
                    </span>
                  </div>
                </div>
                <div className="space-y-2.5">
                  {allLuggageItems.map((item, idx) => (
                    <div
                      key={item.id || idx}
                      className="p-3 rounded-xl bg-slate-50/90 border border-slate-200/80 flex items-start justify-between gap-3 transition-colors hover:bg-slate-100/70"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                            <span className="text-slate-500 font-medium">
                              {item.legTitle === 'Chuyến đi' ? t('outboundLegShort') : t('returnLegShort')}
                            </span>
                            <span>{item.type}</span>
                          </div>
                          {item.quantity > 1 && (
                            <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-slate-200 text-slate-700">
                              x{item.quantity}
                            </span>
                          )}
                          {item.category === 'fragile' && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-900 text-white">
                              {t('cargoCategoryFragile')}
                            </span>
                          )}
                          {item.category === 'valuable' && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-900 text-white">
                              {t('cargoCategoryValuable')}
                            </span>
                          )}
                        </div>

                        {item.type === 'Xe máy' ? (
                          <div className="flex items-center gap-2 text-[11px] text-slate-600 font-medium mt-1 flex-wrap">
                            <span className="font-semibold text-slate-800">{item.motorbikeType || 'Xe số'}</span>
                            {item.licensePlate && (
                              <>
                                <span className="text-slate-300">•</span>
                                <span className="bg-slate-200 text-slate-800 font-bold px-1.5 py-0.2 rounded text-[10px]">
                                  {item.licensePlate}
                                </span>
                              </>
                            )}
                          </div>
                        ) : item.type === 'Xe đạp' ? (
                          <div className="flex items-center gap-2 text-[11px] text-slate-600 font-medium mt-1 flex-wrap">
                            <span className="font-semibold text-slate-800">{item.bicycleType || 'Xe đạp thường'}</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 text-[11px] text-slate-600 font-medium mt-1 flex-wrap">
                            {item.packageSize && (
                              <span className="bg-accent/10 text-accent font-bold px-1.5 py-0.5 rounded text-[10px]">
                                {locale === 'vi' ? 'Gói Size' : 'Package Size'} {item.packageSize}
                              </span>
                            )}
                            <span>
                              {item.weight > 0 ? (
                                <strong className="text-slate-800">{locale === 'vi' ? 'Tối đa' : 'Max'} {Number(item.weight.toFixed(2))} kg</strong>
                              ) : (
                                <span className="text-slate-600 font-normal">{locale === 'vi' ? 'Chưa chọn gói' : 'Package not selected'}</span>
                              )}
                            </span>
                            {item.length && item.width && item.height ? (
                              <>
                                <span className="text-slate-300">•</span>
                                <span className="text-slate-500">
                                  ≤ {item.length}×{item.width}×{item.height}cm
                                </span>
                              </>
                            ) : null}
                          </div>
                        )}

                        {item.note && (
                          <p className="text-[11px] text-slate-500 italic mt-1 line-clamp-2">
                            &quot;{item.note}&quot;
                          </p>
                        )}
                      </div>

                      {(() => {
                        const itemPackages = item.legTitle === 'Chuyến đi' ? outboundLuggagePackages : returnLuggagePackages;
                        const itemFee = calculateLuggageFee([item], itemPackages);
                        return itemFee > 0 ? (
                          <span className="shrink-0 text-right text-xs font-bold text-red-600">
                            {formatMoney(itemFee)}
                          </span>
                        ) : (
                          <span className="shrink-0 text-right text-xs font-semibold text-slate-500">
                            {t('cargoFeePerRouteRate')}
                          </span>
                        );
                      })()}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-white rounded-lg border border-slate-200 shadow-sm p-4">
              <h3 className="font-black text-slate-900 text-sm mb-4 flex items-center gap-1.5">
                {t('priceDetails')} <Info className="w-3.5 h-3.5 text-accent" />
              </h3>
              <div className="space-y-3 text-xs font-semibold text-slate-600">
                <div className="flex justify-between">
                  <span>{t('outboundFareWithCount', { count: outboundSeats.length })}</span>
                  <span>{formatMoney(outboundFare)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{t('returnFareWithCount', { count: returnSeats.length })}</span>
                  <span>{formatMoney(returnFare)}</span>
                </div>
                {promotionQuote && promotionDiscountAmount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span className="font-semibold flex items-center gap-1">
                      {t('discountWithCode', { code: promotionQuote.appliedPromotionCode || '' })}
                    </span>
                    <strong className="font-bold">
                      −{formatMoney(promotionDiscountAmount)}
                    </strong>
                  </div>
                )}
                <LuggageSummary
                  fee={luggageFee}
                  totalWeight={luggageWeight}
                  hasCargo={hasCargoItems}
                />
                <div className="flex justify-between">
                  <span>{t('paymentFee')}</span>
                  <span>{formatMoney(0)}</span>
                </div>
                <div className="flex justify-between pt-3 border-t border-slate-200">
                  <span className="text-sm font-bold text-slate-900">
                    {totalFareLabel}
                  </span>
                  <span className="text-sm font-black text-accent">
                    {formatMoney(totalFare)}
                  </span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* Cargo Info Modal */}
      {showCargoInfoModal && (
        <div
          className="fixed inset-0 z-[80] bg-black/45 px-4 py-6 flex items-start justify-center"
          onClick={() => setShowCargoInfoModal(false)}
        >
          <section
            className="w-full max-w-[420px] rounded-xl bg-white p-5 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-black text-slate-950">
                  {t('cargoHoldItemsDetailModalTitle')}
                </h2>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  {locale === 'vi' ? 'Tổng cộng: ' : 'Total: '}{t('cargoPackageCountWeight', { count: allLuggageItems.length, weight: Number(luggageWeight.toFixed(2)) })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCargoInfoModal(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-800 hover:bg-slate-100"
                aria-label={t('cargoHoldItemsDetailModalTitle')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-3.5 space-y-2.5 max-h-[60vh] overflow-y-auto pr-1">
              {allLuggageItems.map((item, idx) => {
                const isMoto = item.type === 'Xe máy';
                const isBike = item.type === 'Xe đạp';
                const actualW = item.weight || 0;
                const volW =
                  !isMoto && !isBike && item.length && item.width && item.height
                    ? Math.round(((item.length * item.width * item.height) / 5000) * 10) / 10
                    : 0;

                return (
                  <div
                    key={item.id || idx}
                    className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <strong className="text-slate-900 font-bold">
                          <span className="text-slate-500 font-medium mr-1.5">
                            {item.legTitle === 'Chuyến đi' ? t('outboundLegShort') : t('returnLegShort')}
                          </span>
                          {isMoto || isBike
                            ? `${locale === 'vi' ? 'Phương tiện: ' : 'Vehicle: '}${item.type}`
                            : `${locale === 'vi' ? 'Kiện: ' : 'Package: '}${item.customTypeName?.trim() ? `${item.type} (${item.customTypeName.trim()})` : item.type}`}
                        </strong>
                        {item.quantity > 1 && (
                          <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-slate-200 text-slate-700">
                            x{item.quantity}
                          </span>
                        )}
                      </div>

                      {isMoto ? (
                        <div className="flex items-center gap-2 text-[11px] text-slate-600 font-medium flex-wrap">
                          <span className="font-semibold text-slate-800">{item.motorbikeType || 'Xe số'}</span>
                          {item.licensePlate && (
                            <>
                              <span className="text-slate-300">•</span>
                              <span className="font-mono bg-slate-200/80 px-1.5 py-0.5 rounded text-slate-800 font-bold text-[10px]">
                                {item.licensePlate}
                              </span>
                            </>
                          )}
                        </div>
                      ) : isBike ? (
                        <div className="flex items-center gap-2 text-[11px] text-slate-600 font-medium flex-wrap">
                          <span className="font-semibold text-slate-800">{item.bicycleType || 'Xe đạp thường'}</span>
                        </div>
                      ) : (
                        <div className="text-slate-600 flex items-center gap-1.5 flex-wrap">
                          <span>
                            {actualW > 0 ? (
                              <strong className="text-slate-800 font-semibold">{Number(actualW.toFixed(2))} kg</strong>
                            ) : (
                              <span className="text-slate-600 font-normal">{locale === 'vi' ? 'Chưa nhập khối lượng' : 'Weight not specified'}</span>
                            )}
                          </span>
                          {item.length && item.width && item.height ? (
                            <>
                              <span className="text-slate-300">•</span>
                              <span>{item.length}×{item.width}×{item.height}cm</span>
                              {volW > actualW && (
                                <span className="text-accent font-semibold">
                                  {t('cargoVolumetricWeight', { weight: volW })}
                                </span>
                              )}
                            </>
                          ) : null}
                        </div>
                      )}

                      {item.note && (
                        <p className="text-slate-500 italic mt-0.5">
                          &quot;{item.note}&quot;
                        </p>
                      )}
                    </div>

                    {(() => {
                      const itemPackages = item.legTitle === 'Chuyến đi' ? outboundLuggagePackages : returnLuggagePackages;
                      const itemFee = calculateLuggageFee([item], itemPackages);
                      return itemFee > 0 ? (
                        <span className="font-extrabold text-red-600">
                          +{formatMoney(itemFee)}
                        </span>
                      ) : (
                        <span className="font-bold text-emerald-600">
                          {t('cargoFeePerRouteRate')}
                        </span>
                      );
                    })()}
                  </div>
                );
              })}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-200 flex items-center justify-between text-xs">
              <div>
                <span className="font-bold text-slate-600 block">{locale === 'vi' ? 'Cước hàng dự tính' : 'Estimated freight fee'}</span>
                <span className="text-[11px] text-amber-600 font-medium block">{t('estimatedCargoFeeNotice')}</span>
              </div>
              <strong className="text-amber-700 text-sm font-bold">
                {luggageFee > 0 ? formatMoney(luggageFee) : (locale === 'vi' ? 'Miễn phí' : 'Free')}
              </strong>
            </div>
          </section>
        </div>
      )}

      <FeaturePlaceholderModal
        isOpen={showVehicleInfoModal}
        onClose={() => setShowVehicleInfoModal(false)}
        title={t('vehicleInfoModalTitle')}
        message={t('vehicleInfoModalDesc')}
      />

      {/* Outbound Trip Detail Modal */}
      {showOutboundTripModal && (
        <div
          className="fixed inset-0 z-[80] bg-black/45 px-4 py-6 flex items-start justify-center"
          onClick={() => setShowOutboundTripModal(false)}
        >
          <section
            className="w-full max-w-[340px] rounded-xl bg-white p-4 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-slate-950">
                  {t('outboundTripModalTitle')}
                </h2>
                <span className="w-5 h-5 rounded-full border-[1.5px] border-accent text-accent flex items-center justify-center font-black text-[10px]">
                  i
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowOutboundTripModal(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-800 hover:bg-slate-100"
                aria-label={t('outboundTripModalTitle')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 rounded-lg border border-slate-200 p-3 bg-slate-50">
              <div className="flex flex-col gap-2.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="font-bold text-slate-500">{t('routeLabel')}</span>
                  <strong className="text-right text-slate-950">
                    {outboundRoute}
                  </strong>
                </div>

                <div className="flex justify-between gap-2">
                  <span className="font-bold text-slate-500">{t('departureTimeLabel')}</span>
                  <strong className="text-right text-emerald-600">
                    {outboundDepartureTimeText}
                  </strong>
                </div>

                <div className="flex justify-between gap-2">
                  <span className="font-bold text-slate-500">{t('seatTypeLabel')}</span>
                  <strong className="text-right text-slate-950">
                    {outboundPost.propertyType?.toUpperCase().includes('GIƯỜNG') || outboundTripSeats.some((s) => s.position?.includes('Tầng')) ? (locale === 'vi' ? 'Giường nằm' : 'Sleeper') : (locale === 'vi' ? 'Ghế ngồi' : 'Seater')}
                  </strong>
                </div>

                <div className="flex justify-between gap-2">
                  <span className="font-bold text-slate-500">{t('seatCountLabel')}</span>
                  <strong className="text-right text-slate-950">
                    {outboundSeats.length}
                  </strong>
                </div>

                <div className="flex justify-between gap-2">
                  <span className="font-bold text-slate-500">{t('seatNumbersLabel')}</span>
                  <strong className="text-right text-brand font-bold">
                    {outboundSeats.join(', ') || t('unselected')}
                  </strong>
                </div>

                <div className="flex justify-between gap-2 pt-2.5 border-t border-slate-200 mt-0.5">
                  <span className="font-black text-slate-700">{t('outboundFareLabel')}</span>
                  <strong className="text-right text-red-600 text-sm">
                    {formatMoney(outboundFare)}
                  </strong>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Return Trip Detail Modal */}
      {showReturnTripModal && (
        <div
          className="fixed inset-0 z-[80] bg-black/45 px-4 py-6 flex items-start justify-center"
          onClick={() => setShowReturnTripModal(false)}
        >
          <section
            className="w-full max-w-[340px] rounded-xl bg-white p-4 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-slate-950">
                  {t('returnTripModalTitle')}
                </h2>
                <span className="w-5 h-5 rounded-full border-[1.5px] border-accent text-accent flex items-center justify-center font-black text-[10px]">
                  i
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowReturnTripModal(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-800 hover:bg-slate-100"
                aria-label={t('returnTripModalTitle')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 rounded-lg border border-slate-200 p-3 bg-slate-50">
              <div className="flex flex-col gap-2.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="font-bold text-slate-500">{t('routeLabel')}</span>
                  <strong className="text-right text-slate-950">
                    {returnRoute}
                  </strong>
                </div>

                <div className="flex justify-between gap-2">
                  <span className="font-bold text-slate-500">{t('departureTimeLabel')}</span>
                  <strong className="text-right text-emerald-600">
                    {returnDepartureTimeText}
                  </strong>
                </div>

                <div className="flex justify-between gap-2">
                  <span className="font-bold text-slate-500">{t('seatTypeLabel')}</span>
                  <strong className="text-right text-slate-950">
                    {returnPost.propertyType?.toUpperCase().includes('GIƯỜNG') || returnTripSeats.some((s) => s.position?.includes('Tầng')) ? (locale === 'vi' ? 'Giường nằm' : 'Sleeper') : (locale === 'vi' ? 'Ghế ngồi' : 'Seater')}
                  </strong>
                </div>

                <div className="flex justify-between gap-2">
                  <span className="font-bold text-slate-500">{t('seatCountLabel')}</span>
                  <strong className="text-right text-slate-950">
                    {returnSeats.length}
                  </strong>
                </div>

                <div className="flex justify-between gap-2">
                  <span className="font-bold text-slate-500">{t('seatNumbersLabel')}</span>
                  <strong className="text-right text-brand font-bold">
                    {returnSeats.join(', ') || t('unselected')}
                  </strong>
                </div>

                <div className="flex justify-between gap-2 pt-2.5 border-t border-slate-200 mt-0.5">
                  <span className="font-black text-slate-700">{t('returnFareLabel')}</span>
                  <strong className="text-right text-red-600 text-sm">
                    {formatMoney(returnFare)}
                  </strong>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Customer Info Alert Modal */}
      {showCustomerInfoAlert && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              {t('errorIncompleteCustomerInfoTitle')}
            </h3>
            <p className="mt-3 whitespace-pre-line text-sm text-slate-600">
              {customerInfoAlertMessage}
            </p>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowCustomerInfoAlert(false)}
                className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-accent-hover focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 cursor-pointer"
              >
                {t('btnUnderstood')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal chọn mã ưu đãi có sẵn */}
      <PromotionSelectorModal
        isOpen={showPromoModal}
        onClose={() => setShowPromoModal(false)}
        promotions={availablePromotions}
        isLoading={loadingPromotions}
        activeCode={activePromotionCode}
        onSelectPromotion={(code) => {
          handleApplyPromotion(code);
        }}
        onRemovePromotion={handleRemovePromotion}
      />
    </div>
  );
};
