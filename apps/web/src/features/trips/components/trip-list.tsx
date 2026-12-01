'use client';

import { useState, useEffect, useLayoutEffect, useId, useRef } from 'react';
import {
  Filter,
  ChevronDown,
  Check,
  MapPin,
  X,
  Bus,
  Loader2,
  RotateCcw,
  AlertCircle,
  Search,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { TripCard } from '@/features/trips/components/trip-card';
import type { Trip } from '@/types/customer';
import {
  tripsApi,
  busCompaniesApi,
  type ApiTrip,
} from '@/features/trips/services/trips.api';
import {
  buildTripBookingHref,
  buildTripListSearchParams,
  buildRoundTripBookingHrefAfterSelection,
  filterUpcomingTrips,
  getTripSummaryCardStates,
  keepSelectedFilterValue,
} from '@/features/trips/services/trip-list-state';

type TripPage = {
  trips: Trip[];
  meta: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
  fromSubAreas?: Array<{
    diaDiemId: number;
    tenDiaDiem: string;
    tripCount: number;
  }>;
  toSubAreas?: Array<{
    diaDiemId: number;
    tenDiaDiem: string;
    tripCount: number;
  }>;
};

const EMPTY_META = {
  page: 1,
  pageSize: 10,
  totalItems: 0,
  totalPages: 0,
};

type DurationLabels = {
  notUpdated: string;
  hours: string;
  minutes: string;
};

const DEFAULT_DURATION_LABELS: DurationLabels = {
  notUpdated: 'Chưa cập nhật',
  hours: 'giờ',
  minutes: 'phút',
};

function mapApiToTrip(
  item: ApiTrip,
  durationLabels: DurationLabels = DEFAULT_DURATION_LABELS,
): Trip {
  const depDate = new Date(item.departureTime);
  const arrDate = item.arrivalTime ? new Date(item.arrivalTime) : null;
  const duration = item.route.durationMinutes;
  const hrs = duration === null ? 0 : Math.floor(duration / 60);
  const mins = duration === null ? 0 : duration % 60;
  return {
    id: String(item.id),
    operator: item.busCompany.name,
    origin: item.route.origin,
    destination: item.route.destination,
    departureTime: `${String(depDate.getHours()).padStart(2, '0')}:${String(depDate.getMinutes()).padStart(2, '0')}`,
    arrivalTime: arrDate
      ? `${String(arrDate.getHours()).padStart(2, '0')}:${String(arrDate.getMinutes()).padStart(2, '0')}`
      : '—',
    duration:
      duration === null
        ? durationLabels.notUpdated
        : mins > 0
          ? `${hrs} ${durationLabels.hours} ${mins} ${durationLabels.minutes}`
          : `${hrs} ${durationLabels.hours}`,
    vehicleType: item.vehicle.type,
    price: item.price ?? Number.NaN,
    availableSeats: item.availableSeats,
    totalSeats: item.vehicle.capacity,
    rating: item.busCompany.rating ?? Number.NaN,
    busCompanyId: item.busCompany.id,
    reviewsCount: item.busCompany.reviewsCount ?? undefined,
    departureDate: item.departureTime,
    image: item.busCompany.logo || '/images/route1.jpg',
    amenities: item.vehicle.amenities || [],
    status:
      item.availableSeats === 0
        ? 'sold-out'
        : item.availableSeats <= 5
          ? 'nearly-full'
          : 'open',
    pickupPoints: item.pickupPoints,
    dropoffPoints: item.dropoffPoints,
    stops: item.stops,
    pickupPoint: item.pickupPoint,
    pickupAddress: item.pickupAddress ?? undefined,
    dropoffPoint: item.dropoffPoint,
    dropoffAddress: item.dropoffAddress ?? undefined,
  };
}

async function fetchTripsByRoute(
  origin: string,
  destination: string,
  date: string,
  page: number,
  sort: string,
  search: string,
  vehicleType: string,
  timeRange: string,
  operator: string,
  options?: {
    fromLocationId?: number;
    toLocationId?: number;
    fromStationId?: number;
    toStationId?: number;
    fromAreaId?: number;
    toAreaId?: number;
    durationLabels?: DurationLabels;
  },
): Promise<TripPage> {
  if (
    !origin &&
    !destination &&
    !options?.fromLocationId &&
    !options?.toLocationId
  ) {
    return { trips: [], meta: EMPTY_META };
  }
  const response = await tripsApi.searchTrips(
    buildTripListSearchParams({
      origin,
      destination,
      date,
      page,
      sort,
      search,
      vehicleType,
      timeRange,
      operator,
      fromLocationId: options?.fromLocationId,
      toLocationId: options?.toLocationId,
      fromStationId: options?.fromStationId,
      toStationId: options?.toStationId,
      fromAreaId: options?.fromAreaId,
      toAreaId: options?.toAreaId,
    }),
  );
  const mappedTrips = response.data.map((item) =>
    mapApiToTrip(item, options?.durationLabels),
  );
  const upcomingTrips = filterUpcomingTrips(mappedTrips);
  const filteredOutCount = mappedTrips.length - upcomingTrips.length;
  return {
    trips: upcomingTrips,
    meta: {
      ...response.meta,
      totalItems: Math.max(0, response.meta.totalItems - filteredOutCount),
    },
    fromSubAreas: response.fromSubAreas,
    toSubAreas: response.toSubAreas,
  };
}

function formatDateLabel(dateStr: string): string {
  if (!dateStr) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [year, month, day] = dateStr.split('-');
    return `${day}-${month}-${year}`;
  }
  const d = new Date(dateStr);
  if (!isNaN(d.getTime())) {
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}-${month}-${year}`;
  }
  return dateStr;
}

function TripSlot({
  num,
  trip,
  label,
  origin,
  destination,
  active,
  onActivate,
  notSelectedText = 'Chưa chọn',
}: {
  num: number;
  trip: Trip | null;
  label: string;
  origin: string;
  destination: string;
  active: boolean;
  onActivate: () => void;
  notSelectedText?: string;
}) {
  return (
    <button
      type="button"
      onClick={onActivate}
      aria-pressed={active}
      className={`flex w-full gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f05123] focus-visible:ring-offset-2 ${
        active
          ? 'border-[#f05123] bg-orange-50/80 shadow-sm ring-1 ring-[#f05123]/15'
          : 'border-slate-200 bg-slate-100 text-slate-500 hover:border-slate-300'
      }`}
    >
      <div
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white ${active ? 'bg-[#f05123]' : 'bg-slate-400'}`}
      >
        {num}
      </div>
      <div className="flex-1 min-w-0">
        {trip ? (
          <>
            <p
              className={`text-[11px] font-medium ${active ? 'text-slate-600' : 'text-slate-500'}`}
            >
              {label}
            </p>
            <p
              className={`truncate text-[12px] font-bold ${active ? 'text-slate-800' : 'text-slate-600'}`}
            >
              {trip.origin} - {trip.destination}
            </p>
            <div className="flex items-center gap-1.5 mt-1.5 text-[11px] text-slate-600">
              <span className="font-bold">{trip.departureTime}</span>
              <div className="w-1.5 h-1.5 rounded-full border border-[#00b14f]"></div>
              <div className="flex-1 border-t border-dotted border-slate-300"></div>
              <MapPin size={10} className="text-[#f05123]" fill="#f05123" />
              <span className="font-bold">{trip.arrivalTime}</span>
            </div>
          </>
        ) : (
          <>
            <p className="text-[11px] text-slate-400">
              {label ? `${label} (${notSelectedText})` : notSelectedText}
            </p>
            <p className="text-[12px] font-medium text-slate-500">
              {origin || '—'} - {destination || '—'}
            </p>
            <div className="flex items-center gap-1 mt-1.5 text-[11px] text-slate-400">
              <span>--:--</span>
              <div className="flex-1 border-t border-dotted border-slate-200"></div>
              <span>--:--</span>
            </div>
          </>
        )}
      </div>
    </button>
  );
}

function normalizeDropdownSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function DropdownSelect({
  value,
  options,
  onChange,
  ariaLabel,
  compact = false,
  align = 'left',
  searchable = false,
  searchPlaceholder = 'Tìm kiếm...',
  emptySearchText = 'Không tìm thấy kết quả',
}: {
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
  ariaLabel: string;
  compact?: boolean;
  align?: 'left' | 'right';
  searchable?: boolean;
  searchPlaceholder?: string;
  emptySearchText?: string;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const normalizedQuery = searchable ? normalizeDropdownSearch(searchQuery) : '';
  const visibleOptions = normalizedQuery
    ? options.filter((opt) =>
        normalizeDropdownSearch(opt.label).includes(normalizedQuery),
      )
    : options;
  const selectedIndex = Math.max(
    options.findIndex((opt) => opt.value === value),
    0,
  );
  const selectedOption =
    options.find((opt) => opt.value === value) ??
    (value && value !== 'all' ? { value, label: value } : options[0]);

  function openMenu(index = selectedIndex) {
    setSearchQuery('');
    setActiveIndex(index);
    setOpen(true);
  }

  function closeMenu({ restoreFocus = false } = {}) {
    setOpen(false);
    setSearchQuery('');
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }

  function focusOption(index: number) {
    if (visibleOptions.length === 0) return;
    const nextIndex =
      ((index % visibleOptions.length) + visibleOptions.length) %
      visibleOptions.length;
    setActiveIndex(nextIndex);
    if (searchable) {
      optionRefs.current[nextIndex]?.scrollIntoView({ block: 'nearest' });
    } else {
      optionRefs.current[nextIndex]?.focus();
    }
  }

  function selectOption(option: { value: string; label: string }) {
    onChange(option.value);
    closeMenu({ restoreFocus: true });
  }

  useEffect(() => {
    if (!open) return;
    if (searchable) {
      searchInputRef.current?.focus();
    } else {
      optionRefs.current[activeIndex]?.focus();
    }
  }, [activeIndex, open, searchable]);

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        closeMenu();
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu({ restoreFocus: true });
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => {
          if (open) closeMenu();
          else openMenu();
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            openMenu(selectedIndex);
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            openMenu(selectedIndex);
          } else if (event.key === 'Home') {
            event.preventDefault();
            openMenu(0);
          } else if (event.key === 'End') {
            event.preventDefault();
            openMenu(Math.max(options.length - 1, 0));
          }
        }}
        className={`flex items-center justify-between gap-2 bg-white border transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#f05123] focus-visible:ring-offset-2 cursor-pointer ${
          open
            ? 'border-[#f05123] ring-2 ring-[#f05123]/15'
            : 'border-slate-200 hover:border-slate-300'
        } ${
          compact
            ? 'w-full rounded-lg px-3 py-2 text-[13px] font-medium text-slate-700 sm:min-w-[165px]'
            : 'w-full rounded-lg px-3 py-2.5 text-sm text-slate-700'
        }`}
      >
        <span className="truncate">{selectedOption?.label ?? ''}</span>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className={`shrink-0 text-slate-400 transition-transform duration-150 ${
            open ? 'rotate-180 text-[#f05123]' : ''
          }`}
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className={`absolute top-full z-40 mt-1.5 rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden ${
            align === 'right'
              ? 'right-0 min-w-full max-w-[calc(100vw-2rem)]'
              : 'left-0 right-0 w-full min-w-full'
          }`}
        >
          {searchable && (
            <div className="p-2 border-b border-slate-100 bg-slate-50/70">
              <div className="relative flex items-center">
                <Search
                  size={14}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-2.5 text-slate-400"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(event) => {
                    setSearchQuery(event.target.value);
                    setActiveIndex(0);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowDown') {
                      event.preventDefault();
                      focusOption(activeIndex + 1);
                    } else if (event.key === 'ArrowUp') {
                      event.preventDefault();
                      focusOption(activeIndex - 1);
                    } else if (event.key === 'Home') {
                      event.preventDefault();
                      focusOption(0);
                    } else if (event.key === 'End') {
                      event.preventDefault();
                      focusOption(visibleOptions.length - 1);
                    } else if (event.key === 'Enter') {
                      event.preventDefault();
                      const target = visibleOptions[activeIndex];
                      if (target) selectOption(target);
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      closeMenu({ restoreFocus: true });
                    } else if (event.key === 'Tab') {
                      closeMenu();
                    }
                  }}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-7 text-[13px] text-slate-700 outline-none focus:border-[#f05123] focus:ring-2 focus:ring-[#f05123]/15"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearchQuery('');
                      setActiveIndex(0);
                      searchInputRef.current?.focus();
                    }}
                    className="absolute right-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="max-h-60 overflow-y-auto p-1">
            {visibleOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                {emptySearchText}
              </div>
            ) : (
              visibleOptions.map((opt, index) => {
                const isSelected = opt.value === value;
                const isHighlighted = searchable && index === activeIndex;
                return (
                  <button
                    key={opt.value}
                    ref={(node) => {
                      optionRefs.current[index] = node;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    tabIndex={!searchable && index === activeIndex ? 0 : -1}
                    onFocus={() => setActiveIndex(index)}
                    onMouseEnter={() => {
                      if (searchable) setActiveIndex(index);
                    }}
                    onClick={() => selectOption(opt)}
                    onKeyDown={(event) => {
                      if (event.key === 'ArrowDown') {
                        event.preventDefault();
                        focusOption(index + 1);
                      } else if (event.key === 'ArrowUp') {
                        event.preventDefault();
                        focusOption(index - 1);
                      } else if (event.key === 'Home') {
                        event.preventDefault();
                        focusOption(0);
                      } else if (event.key === 'End') {
                        event.preventDefault();
                        focusOption(visibleOptions.length - 1);
                      } else if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        selectOption(opt);
                      } else if (event.key === 'Tab') {
                        closeMenu();
                      }
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#f05123] cursor-pointer ${
                      isSelected
                        ? 'bg-orange-50 font-semibold text-[#f05123]'
                        : isHighlighted
                          ? 'bg-slate-100 font-medium text-slate-800'
                          : 'font-medium text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="truncate whitespace-nowrap">{opt.label}</span>
                    {isSelected && (
                      <Check
                        size={14}
                        aria-hidden="true"
                        className="shrink-0 text-[#f05123]"
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function TripList() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations('trips');
  const tCommon = useTranslations('common');
  const [outboundTrips, setOutboundTrips] = useState<Trip[]>([]);
  const [returnTrips, setReturnTrips] = useState<Trip[]>([]);
  const [outboundMeta, setOutboundMeta] = useState(EMPTY_META);
  const [returnMeta, setReturnMeta] = useState(EMPTY_META);
  const [outboundPageState, setOutboundPageState] = useState({
    searchKey: '',
    page: 1,
  });
  const [returnPageState, setReturnPageState] = useState({
    searchKey: '',
    page: 1,
  });
  const [loadingOutbound, setLoadingOutbound] = useState(true);
  const [loadingReturn, setLoadingReturn] = useState(false);
  const [loadingMoreOutbound, setLoadingMoreOutbound] = useState(false);
  const [loadingMoreReturn, setLoadingMoreReturn] = useState(false);
  const [errorOutbound, setErrorOutbound] = useState('');
  const [errorReturn, setErrorReturn] = useState('');
  const [query, setQuery] = useState('');
  const [vehicleType, setVehicleType] = useState('all');
  const [timeRange, setTimeRange] = useState('all');
  const [operator, setOperator] = useState('all');
  const [busCompanies, setBusCompanies] = useState<string[]>([]);
  const [sort, setSort] = useState('departure');
  const [retryCount, setRetryCount] = useState(0);
  const handleRetry = () => {
    setRetryCount((prev) => prev + 1);
  };

  useEffect(() => {
    let ignore = false;
    busCompaniesApi.getBusCompanies().then((companies) => {
      if (ignore) return;
      const valid = companies
        .filter((c) => !c.code.startsWith('RBAC') && !c.code.startsWith('T04'))
        .map((c) => c.name);
      setBusCompanies(valid);
    });
    return () => {
      ignore = true;
    };
  }, []);

  const allOperators = Array.from(
    new Set([
      ...busCompanies,
      ...outboundTrips.map((t) => t.operator),
      ...returnTrips.map((t) => t.operator),
    ]),
  ).filter(Boolean);

  const origin = searchParams.get('from') || searchParams.get('origin') || '';
  const destination =
    searchParams.get('to') || searchParams.get('destination') || '';
  const date =
    searchParams.get('departureDate') || searchParams.get('date') || '';
  const returnDate = searchParams.get('returnDate') || '';
  const tripType = searchParams.get('tripType') || '';

  const fromLocationId = searchParams.get('fromLocationId')
    ? Number(searchParams.get('fromLocationId'))
    : undefined;
  const toLocationId = searchParams.get('toLocationId')
    ? Number(searchParams.get('toLocationId'))
    : undefined;
  const fromStationId = searchParams.get('fromStationId')
    ? Number(searchParams.get('fromStationId'))
    : undefined;
  const toStationId = searchParams.get('toStationId')
    ? Number(searchParams.get('toStationId'))
    : undefined;

  const [fromAreaId, setFromAreaId] = useState<number | undefined>(
    searchParams.get('fromAreaId')
      ? Number(searchParams.get('fromAreaId'))
      : undefined,
  );
  const [toAreaId, setToAreaId] = useState<number | undefined>(
    searchParams.get('toAreaId')
      ? Number(searchParams.get('toAreaId'))
      : undefined,
  );

  const [subAreas, setSubAreas] = useState<{
    from?: Array<{ diaDiemId: number; tenDiaDiem: string; tripCount: number }>;
    to?: Array<{ diaDiemId: number; tenDiaDiem: string; tripCount: number }>;
  }>({});

  const [pickupPointFilter, setPickupPointFilter] = useState('all');
  const [dropoffPointFilter, setDropoffPointFilter] = useState('all');
  // Round-trip nếu tripType=round-trip HOẶC có returnDate
  const isRoundTrip = tripType === 'round-trip' || !!returnDate;

  const outboundDateFormatted = formatDateLabel(date);
  const outboundLabel = outboundDateFormatted
    ? t('outboundDateLabel', { date: outboundDateFormatted })
    : t('outboundDateEmpty');

  const returnDateFormatted = formatDateLabel(returnDate);
  const returnLabel = returnDateFormatted
    ? t('returnDateLabel', { date: returnDateFormatted })
    : t('returnDateEmpty');

  // Route key: changes when from/to/date change → used to auto-reset selections
  const routeKey = JSON.stringify([origin, destination, date, returnDate, tripType || 'one-way', fromAreaId, toAreaId,
    fromLocationId, toLocationId, fromStationId, toStationId]);

  // Selected trips keyed by routeKey (auto-resets when search criteria change)
  const [selectedOutboundKeyed, setSelectedOutboundKeyed] = useState<{
    key: string;
    trip: Trip | null;
  }>({ key: routeKey, trip: null });
  const [selectedReturnKeyed, setSelectedReturnKeyed] = useState<{
    key: string;
    trip: Trip | null;
  }>({ key: routeKey, trip: null });

  // Active tab keyed by routeKey (auto-resets to 'outbound' when search criteria change)
  const [activeTabKeyed, setActiveTabKeyed] = useState<{
    key: string;
    tab: 'outbound' | 'return';
  }>({ key: routeKey, tab: 'outbound' });

  // Derive effective values — null/reset when routeKey has changed
  const selectedOutbound =
    selectedOutboundKeyed.key === routeKey ? selectedOutboundKeyed.trip : null;
  const selectedReturn =
    selectedReturnKeyed.key === routeKey ? selectedReturnKeyed.trip : null;
  const activeTab =
    activeTabKeyed.key === routeKey ? activeTabKeyed.tab : 'outbound';

  function setSelectedOutbound(trip: Trip | null) {
    setSelectedOutboundKeyed({ key: routeKey, trip });
  }
  function setSelectedReturn(trip: Trip | null) {
    setSelectedReturnKeyed({ key: routeKey, trip });
  }
  function setActiveTab(tab: 'outbound' | 'return') {
    setActiveTabKeyed({ key: routeKey, tab });
  }

  const outboundSearchKey = JSON.stringify([origin, destination, date, sort, query, vehicleType, timeRange, operator,
    fromAreaId, toAreaId, fromLocationId, toLocationId, fromStationId, toStationId]);
  const returnSearchKey = JSON.stringify([destination, origin, returnDate, date, sort, query, vehicleType, timeRange, operator,
    toAreaId, fromAreaId, toLocationId, fromLocationId, toStationId, fromStationId, isRoundTrip]);
  const durationLabels: DurationLabels = {
    notUpdated: t('durationNotUpdated'),
    hours: t('hours'),
    minutes: t('minutes'),
  };
  const outboundPage =
    outboundPageState.searchKey === outboundSearchKey
      ? outboundPageState.page
      : 1;
  const returnPage =
    returnPageState.searchKey === returnSearchKey ? returnPageState.page : 1;

  const outboundGeneration = useRef(0);
  const returnGeneration = useRef(0);
  useLayoutEffect(() => {
    outboundGeneration.current += 1;
    return () => { outboundGeneration.current += 1; };
  }, [outboundSearchKey, retryCount]);
  useLayoutEffect(() => {
    returnGeneration.current += 1;
    return () => { returnGeneration.current += 1; };
  }, [returnSearchKey, retryCount]);

  // Fetch outbound trips
  useEffect(() => {
    let ignore = false;
    const generation = outboundGeneration.current;
    const isCurrent = () => !ignore && generation === outboundGeneration.current;
    const fetchOutboundTrips = async () => {
      setLoadingMoreOutbound(false);
      setLoadingOutbound(true);
      setErrorOutbound('');
      try {
        const response = await fetchTripsByRoute(
          origin,
          destination,
          date,
          1,
          sort,
          query,
          vehicleType,
          timeRange,
          operator,
          {
            fromLocationId,
            toLocationId,
            fromStationId,
            toStationId,
            fromAreaId,
            toAreaId,
            durationLabels,
          },
        );
        if (!isCurrent()) return;
        setOutboundTrips(response.trips);
        setOutboundMeta(response.meta);
        if (response.fromSubAreas || response.toSubAreas) {
          setSubAreas({
            from: response.fromSubAreas,
            to: response.toSubAreas,
          });
        }
        setOutboundPageState({ searchKey: outboundSearchKey, page: 1 });
      } catch (error) {
        if (!isCurrent()) return;
        setOutboundTrips([]);
        setOutboundMeta(EMPTY_META);
        setErrorOutbound(
          error instanceof Error ? error.message : t('loadError'),
        );
      } finally {
        if (isCurrent()) setLoadingOutbound(false);
      }
    };
    void fetchOutboundTrips();
    return () => {
      ignore = true;
    };
  }, [
    origin,
    destination,
    date,
    sort,
    query,
    vehicleType,
    timeRange,
    operator,
    retryCount,
    fromLocationId,
    toLocationId,
    fromStationId,
    toStationId,
    fromAreaId,
    toAreaId,
  ]);

  // Fetch return trips if round-trip
  useEffect(() => {
    if (!isRoundTrip) return;
    if (date && returnDate && date > returnDate) {
      return;
    }
    let ignore = false;
    const generation = returnGeneration.current;
    const isCurrent = () => !ignore && generation === returnGeneration.current;
    const fetchReturnTrips = async () => {
      setLoadingMoreReturn(false);
      setLoadingReturn(true);
      setErrorReturn('');
      try {
        const response = await fetchTripsByRoute(
          destination,
          origin,
          returnDate,
          1,
          sort,
          query,
          vehicleType,
          timeRange,
          operator,
          {
            fromLocationId: toLocationId,
            toLocationId: fromLocationId,
            fromStationId: toStationId,
            toStationId: fromStationId,
            fromAreaId: toAreaId,
            toAreaId: fromAreaId,
            durationLabels,
          },
        );
        if (!isCurrent()) return;
        setReturnTrips(response.trips);
        setReturnMeta(response.meta);
        setReturnPageState({ searchKey: returnSearchKey, page: 1 });
      } catch (error) {
        if (!isCurrent()) return;
        setReturnTrips([]);
        setReturnMeta(EMPTY_META);
        setErrorReturn(
          error instanceof Error ? error.message : t('loadError'),
        );
      } finally {
        if (isCurrent()) setLoadingReturn(false);
      }
    };
    void fetchReturnTrips();
    return () => {
      ignore = true;
    };
  }, [
    date,
    destination,
    origin,
    returnDate,
    isRoundTrip,
    sort,
    query,
    vehicleType,
    timeRange,
    operator,
    retryCount,
    fromLocationId,
    toLocationId,
    fromStationId,
    toStationId,
    fromAreaId,
    toAreaId,
  ]);

  const effectiveActiveTab = isRoundTrip ? activeTab : 'outbound';
  const isDateOrderInvalid =
    isRoundTrip && Boolean(date && returnDate && date > returnDate);
  const activeTrips =
    effectiveActiveTab === 'outbound'
      ? outboundTrips
      : isDateOrderInvalid
        ? []
        : returnTrips;
  const loading =
    effectiveActiveTab === 'outbound'
      ? loadingOutbound
      : isDateOrderInvalid
        ? false
        : loadingReturn;
  const error =
    effectiveActiveTab === 'outbound'
      ? errorOutbound
      : isDateOrderInvalid
        ? t('errReturnDateBeforeDepart')
        : errorReturn;
  const activeMeta =
    effectiveActiveTab === 'outbound' ? outboundMeta : returnMeta;
  const currentPage =
    effectiveActiveTab === 'outbound' ? outboundPage : returnPage;

  const allPickupPoints = Array.from(
    new Set(
      activeTrips
        .flatMap((t) => [
          t.pickupPoint,
          ...(t.pickupPoints || []).map((p) => p.name),
        ])
        .filter(Boolean) as string[],
    ),
  );

  const allDropoffPoints = Array.from(
    new Set(
      activeTrips
        .flatMap((t) => [
          t.dropoffPoint,
          ...(t.dropoffPoints || []).map((p) => p.name),
        ])
        .filter(Boolean) as string[],
    ),
  );
  const pickupPointOptions = keepSelectedFilterValue(
    allPickupPoints,
    pickupPointFilter,
  );
  const dropoffPointOptions = keepSelectedFilterValue(
    allDropoffPoints,
    dropoffPointFilter,
  );

  const filteredTrips = filterUpcomingTrips(activeTrips).filter((t) => {
    if (pickupPointFilter !== 'all') {
      const match =
        t.pickupPoint === pickupPointFilter ||
        (t.pickupPoints || []).some((p) => p.name === pickupPointFilter);
      if (!match) return false;
    }
    if (dropoffPointFilter !== 'all') {
      const match =
        t.dropoffPoint === dropoffPointFilter ||
        (t.dropoffPoints || []).some((p) => p.name === dropoffPointFilter);
      if (!match) return false;
    }
    return true;
  });

  const isClientPointFiltered =
    pickupPointFilter !== 'all' || dropoffPointFilter !== 'all';
  const totalResults = isClientPointFiltered
    ? filteredTrips.length
    : activeMeta.totalItems;
  const summaryCardStates = getTripSummaryCardStates(effectiveActiveTab);

  function handleSelectOutbound(trip: Trip) {
    setSelectedOutbound(trip);
  }

  function handleSelectReturn(trip: Trip) {
    setSelectedReturn(trip);
  }

  const handleSelect =
    effectiveActiveTab === 'outbound'
      ? handleSelectOutbound
      : handleSelectReturn;
  const selectedForTab =
    effectiveActiveTab === 'outbound' ? selectedOutbound : selectedReturn;

  function handleChoose(trip: Trip) {
    if (!isRoundTrip) {
      router.push(
        buildTripBookingHref({
          currentSearch: searchParams.toString(),
          outboundId: trip.id,
        }),
      );
      return;
    }

    const bookingHref = buildRoundTripBookingHrefAfterSelection({
      currentSearch: searchParams.toString(),
      activeLeg: effectiveActiveTab,
      chosenTripId: trip.id,
      selectedOutboundId: selectedOutbound?.id ?? null,
      selectedReturnId: selectedReturn?.id ?? null,
    });

    if (effectiveActiveTab === 'outbound') setSelectedOutbound(trip);
    else setSelectedReturn(trip);

    if (bookingHref) {
      router.push(bookingHref);
    } else if (effectiveActiveTab === 'outbound') {
      setActiveTab('return');
    } else {
      setActiveTab('outbound');
    }
  }

  const loadingMore =
    effectiveActiveTab === 'outbound' ? loadingMoreOutbound : loadingMoreReturn;
  const hasMore = currentPage < activeMeta.totalPages;

  async function handleLoadMore() {
    if (effectiveActiveTab === 'outbound') {
      if (loadingMoreOutbound || outboundPage >= outboundMeta.totalPages)
        return;
      const nextPage = outboundPage + 1;
      const generation = outboundGeneration.current;
      setLoadingMoreOutbound(true);
      try {
        const response = await fetchTripsByRoute(
          origin,
          destination,
          date,
          nextPage,
          sort,
          query,
          vehicleType,
          timeRange,
          operator,
          {
            fromLocationId,
            toLocationId,
            fromStationId,
            toStationId,
            fromAreaId,
            toAreaId,
            durationLabels,
          },
        );
        if (generation !== outboundGeneration.current) return;
        setOutboundTrips((prev) => [...prev, ...response.trips]);
        setOutboundMeta(response.meta);
        setOutboundPageState({ searchKey: outboundSearchKey, page: nextPage });
      } catch {
        // preserve current trips on error
      } finally {
        if (generation === outboundGeneration.current) setLoadingMoreOutbound(false);
      }
    } else {
      if (loadingMoreReturn || returnPage >= returnMeta.totalPages) return;
      const nextPage = returnPage + 1;
      const generation = returnGeneration.current;
      setLoadingMoreReturn(true);
      try {
        const response = await fetchTripsByRoute(
          destination,
          origin,
          returnDate,
          nextPage,
          sort,
          query,
          vehicleType,
          timeRange,
          operator,
          {
            fromLocationId: toLocationId,
            toLocationId: fromLocationId,
            fromStationId: toStationId,
            toStationId: fromStationId,
            fromAreaId: toAreaId,
            toAreaId: fromAreaId,
            durationLabels,
          },
        );
        if (generation !== returnGeneration.current) return;
        setReturnTrips((prev) => [...prev, ...response.trips]);
        setReturnMeta(response.meta);
        setReturnPageState({ searchKey: returnSearchKey, page: nextPage });
      } catch {
        // preserve current trips on error
      } finally {
        if (generation === returnGeneration.current) setLoadingMoreReturn(false);
      }
    }
  }

  return (
    <div className="bg-[#F8FAFC] min-h-screen pb-12 pt-6">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Top Header Row */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center bg-white rounded-2xl p-5 shadow-sm mb-6 gap-4 border border-slate-200/80">
          <div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              {t('pageTitle')}
            </h1>
            <p className="text-sm text-slate-500 mt-1">{t('pageSubtitle')}</p>
          </div>
          <div className="flex gap-2">
            <div className="bg-[#e8f6f3] text-[#00b14f] px-3.5 py-1.5 rounded-xl text-center border border-[#b2e8d3] min-w-[70px]">
              <p className="font-extrabold text-lg leading-tight">
                {totalResults}
              </p>
              <p className="text-[10px] uppercase font-bold">
                {t('resultsBadge')}
              </p>
            </div>
            <div className="bg-[#fff4e5] text-[#FF5722] px-3.5 py-1.5 rounded-xl text-center border border-[#ffe0b2] min-w-[70px]">
              <p className="font-extrabold text-lg leading-tight">
                {t('seatHoldTime')}
              </p>
              <p className="text-[10px] uppercase font-bold">
                {t('seatHoldBadge')}
              </p>
            </div>
            <div className="border border-slate-200 text-slate-800 px-3.5 py-1.5 rounded-xl text-center bg-white min-w-[70px] shadow-2xs">
              <p className="font-extrabold text-lg leading-tight">
                {t('eTicketIcon')}
              </p>
              <p className="text-[10px] uppercase font-bold">
                {t('eTicketBadge')}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6">
          {/* ===== LEFT SIDEBAR ===== */}
          <div className="space-y-4">
            {/* CHUYẾN ĐI CỦA BẠN */}
            <div className="bg-white rounded-2xl shadow-sm overflow-hidden border border-slate-200/90">
              <div className="px-4 py-3 border-b border-slate-200">
                <h2 className="font-bold text-slate-800 text-[13px] uppercase tracking-wide">
                  {t('yourTrip')}
                </h2>
              </div>

              <div className="space-y-2 p-3">
                <div className="relative">
                  <TripSlot
                    num={1}
                    trip={selectedOutbound}
                    label={outboundLabel}
                    origin={origin}
                    destination={destination}
                    active={summaryCardStates.outbound === 'active'}
                    onActivate={() => setActiveTab('outbound')}
                    notSelectedText={t('notSelected')}
                  />
                  {selectedOutbound && (
                    <button
                      type="button"
                      onClick={() => setSelectedOutbound(null)}
                      className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-white/80 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                      aria-label={t('deselectOutbound')}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
                {isRoundTrip && (
                  <div className="relative">
                    <TripSlot
                      num={2}
                      trip={selectedReturn}
                      label={returnLabel}
                      origin={destination}
                      destination={origin}
                      active={summaryCardStates.return === 'active'}
                      onActivate={() => setActiveTab('return')}
                      notSelectedText={t('notSelected')}
                    />
                    {selectedReturn && (
                      <button
                        type="button"
                        onClick={() => setSelectedReturn(null)}
                        className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-white/80 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                        aria-label={t('deselectReturn')}
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* LỌC CHUYẾN */}
            <div className="bg-white rounded-2xl shadow-sm p-5 border border-slate-200/90">
              <div className="flex justify-between items-center mb-5 pb-4 border-b border-slate-100">
                <h2 className="font-black text-slate-900 flex items-center gap-2 text-[13px] uppercase tracking-wide">
                  <Filter size={16} className="text-[#2563EB]" />
                  {t('filterTitle')}
                </h2>
                <button
                  onClick={() => {
                    setQuery('');
                    setVehicleType('all');
                    setTimeRange('all');
                    setOperator('all');
                    setPickupPointFilter('all');
                    setDropoffPointFilter('all');
                    setFromAreaId(undefined);
                    setToAreaId(undefined);
                  }}
                  className="text-[11px] font-bold text-slate-500 hover:text-[#FF5722] transition-colors cursor-pointer"
                >
                  ↺ {t('resetFilters')}
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="trip-filter-vehicle-type"
                    className="text-[11px] font-bold text-slate-600 block mb-2"
                  >
                    {t('vehicleType')}
                  </label>
                  <DropdownSelect
                    value={vehicleType}
                    onChange={setVehicleType}
                    ariaLabel={t('vehicleType')}
                    options={[
                      { value: 'all', label: t('allVehicleTypes') },
                      { value: 'Limousine', label: t('seatTypeLimousine') },
                      { value: 'Giường', label: t('seatTypeSleeper') },
                      { value: 'Ghế', label: t('seatTypeSeater') },
                    ]}
                  />
                </div>

                <div>
                  <label
                    htmlFor="trip-filter-time-range"
                    className="text-[11px] font-bold text-slate-600 block mb-2"
                  >
                    {t('departureTime')}
                  </label>
                  <DropdownSelect
                    value={timeRange}
                    onChange={setTimeRange}
                    ariaLabel={t('departureTime')}
                    options={[
                      {
                        value: 'all',
                        label: `${t('departureTime')}: ${tCommon('all')}`,
                      },
                      { value: 'early-morning', label: t('timeEarlyMorning') },
                      { value: 'morning', label: t('timeMorning') },
                      { value: 'afternoon', label: t('timeAfternoon') },
                      { value: 'evening', label: t('timeEvening') },
                    ]}
                  />
                </div>

                <div>
                  <label
                    htmlFor="trip-filter-operator"
                    className="text-[11px] font-bold text-slate-600 block mb-2"
                  >
                    {t('operator')}
                  </label>
                  <DropdownSelect
                    value={operator}
                    onChange={setOperator}
                    ariaLabel={t('operator')}
                    options={[
                      { value: 'all', label: t('allOperators') },
                      ...allOperators.map((op) => ({
                        value: op,
                        label: `${t('operatorPrefix')} ${op}`,
                      })),
                    ]}
                  />
                </div>

                {(allPickupPoints.length > 0 || pickupPointFilter !== 'all') && (
                  <div>
                    <label
                      htmlFor="trip-filter-pickup-point"
                      className="text-[11px] font-bold text-slate-600 block mb-2"
                    >
                      {t('pickupPoint')} ({allPickupPoints.length})
                    </label>
                    <DropdownSelect
                      value={pickupPointFilter}
                      onChange={setPickupPointFilter}
                      ariaLabel={t('pickupPoint')}
                      searchable
                      searchPlaceholder={t('searchPickupPlaceholder')}
                      emptySearchText={t('noMatchingPoint')}
                      options={[
                        { value: 'all', label: t('allPickupPoints') },
                        ...pickupPointOptions.map((name) => ({
                          value: name,
                          label: name,
                        })),
                      ]}
                    />
                  </div>
                )}

                {(allDropoffPoints.length > 0 || dropoffPointFilter !== 'all') && (
                  <div>
                    <label
                      htmlFor="trip-filter-dropoff-point"
                      className="text-[11px] font-bold text-slate-600 block mb-2"
                    >
                      {t('dropoffPoint')} ({allDropoffPoints.length})
                    </label>
                    <DropdownSelect
                      value={dropoffPointFilter}
                      onChange={setDropoffPointFilter}
                      ariaLabel={t('dropoffPoint')}
                      searchable
                      searchPlaceholder={t('searchDropoffPlaceholder')}
                      emptySearchText={t('noMatchingPoint')}
                      options={[
                        { value: 'all', label: t('allDropoffPoints') },
                        ...dropoffPointOptions.map((name) => ({
                          value: name,
                          label: name,
                        })),
                      ]}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ===== RIGHT CONTENT ===== */}
          <div className="flex flex-col gap-4">
            {/* Sub-areas chips filter */}
            {((subAreas.from && subAreas.from.length > 0) ||
              (subAreas.to && subAreas.to.length > 0)) && (
              <div className="bg-white rounded-xl p-4 shadow-xs border border-slate-200 space-y-3">
                {subAreas.from && subAreas.from.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                      <span className="size-2 rounded-full bg-[#00b14f]" />
                      {t('pickupPoint')} ({origin || '—'}):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFromAreaId(undefined)}
                        className={`px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                          !fromAreaId
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {tCommon('all')}
                      </button>
                      {subAreas.from.map((area) => (
                        <button
                          key={area.diaDiemId}
                          type="button"
                          onClick={() =>
                            setFromAreaId(
                              fromAreaId === area.diaDiemId
                                ? undefined
                                : area.diaDiemId,
                            )
                          }
                          className={`px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                            fromAreaId === area.diaDiemId
                              ? 'bg-[#00b14f] text-white shadow-2xs'
                              : 'bg-green-50 text-green-800 border border-green-200 hover:bg-green-100'
                          }`}
                        >
                          {area.tenDiaDiem} ({area.tripCount})
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {subAreas.to && subAreas.to.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                      <span className="size-2 rounded-full bg-[#f05123]" />
                      {t('dropoffPoint')} ({destination || '—'}):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setToAreaId(undefined)}
                        className={`px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                          !toAreaId
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {tCommon('all')}
                      </button>
                      {subAreas.to.map((area) => (
                        <button
                          key={area.diaDiemId}
                          type="button"
                          onClick={() =>
                            setToAreaId(
                              toAreaId === area.diaDiemId
                                ? undefined
                                : area.diaDiemId,
                            )
                          }
                          className={`px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                            toAreaId === area.diaDiemId
                              ? 'bg-[#f05123] text-white shadow-2xs'
                              : 'bg-red-50 text-red-800 border border-red-200 hover:bg-red-100'
                          }`}
                        >
                          {area.tenDiaDiem} ({area.tripCount})
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tabs (round-trip only) */}
            {isRoundTrip && (
              <div className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden">
                <div className="grid grid-cols-2">
                  <button
                    onClick={() => setActiveTab('outbound')}
                    className={`py-3.5 text-[13px] font-bold text-center transition-colors ${
                      activeTab === 'outbound'
                        ? 'text-[#f05123] border-b-4 border-[#f05123]'
                        : 'text-slate-500 border-b border-slate-100 hover:text-slate-700'
                    }`}
                  >
                    {t('outboundTrip').toUpperCase()}
                  </button>
                  <button
                    onClick={() => setActiveTab('return')}
                    className={`py-3.5 text-[13px] font-bold text-center transition-colors ${
                      activeTab === 'return'
                        ? 'text-[#f05123] border-b-4 border-[#f05123]'
                        : 'text-slate-500 border-b border-slate-100 hover:text-slate-700'
                    }`}
                  >
                    {t('returnTrip').toUpperCase()}
                  </button>
                </div>
              </div>
            )}

            {/* Toolbar */}
            <div className="flex flex-col gap-3 bg-white p-3 px-4 rounded-xl shadow-sm border border-slate-100 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[13px] font-medium text-slate-600">
                <span className="font-bold text-blue-600">{totalResults}</span>{' '}
                {t('resultsBadge').toLowerCase()}
              </p>
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <span className="shrink-0 text-[13px] text-slate-500">
                  ⇅ {t('sortBy')}:
                </span>
                <div className="min-w-0 flex-1 sm:flex-none">
                  <DropdownSelect
                    compact
                    align="right"
                    value={sort}
                    ariaLabel={t('sortBy')}
                    onChange={(nextSort) => {
                      setSort(nextSort);
                      setOutboundPageState({
                        searchKey: outboundSearchKey,
                        page: 1,
                      });
                      setReturnPageState({
                        searchKey: returnSearchKey,
                        page: 1,
                      });
                    }}
                    options={[
                      { value: 'departure', label: t('sortDepartureAsc') },
                      {
                        value: 'departure-desc',
                        label: t('sortDepartureDesc'),
                      },
                      { value: 'price', label: t('sortPriceAsc') },
                      { value: 'price-desc', label: t('sortPriceDesc') },
                    ]}
                  />
                </div>
              </div>
            </div>

            {/* Trip Cards */}
            <div className="flex flex-col gap-4">
              {loading ? (
                <div className="bg-white rounded-xl p-12 flex flex-col items-center justify-center text-slate-500 border border-slate-100 shadow-sm">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#f05123] mb-4"></div>
                  <p className="font-semibold text-sm">{t('loadingTrips')}</p>
                </div>
              ) : error ? (
                <div className="bg-white rounded-2xl p-8 sm:p-12 text-center border border-rose-100 shadow-sm flex flex-col items-center">
                  <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mb-3">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <p className="font-bold text-sm text-slate-900 mb-1">
                    {t('loadError')}
                  </p>
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#f05123] text-white text-xs font-bold shadow-xs hover:bg-[#d94419] active:scale-95 transition-all cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t('retry')}</span>
                  </button>
                </div>
              ) : filteredTrips.length > 0 ? (
                filteredTrips.map((trip) => (
                  <TripCard
                    key={trip.id}
                    trip={trip}
                    isSelected={selectedForTab?.id === trip.id}
                    onSelect={handleSelect}
                    onChoose={handleChoose}
                  />
                ))
              ) : (
                <div className="bg-white rounded-2xl py-14 px-8 text-center border border-slate-200/80 shadow-2xs">
                  <h3 className="font-bold text-slate-900 text-base mb-1.5">
                    {t('noTripsFound')}
                  </h3>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    {t('noTripsHint')}
                  </p>
                </div>
              )}
            </div>

            {/* Nút Xem thêm chuyến xe (thay thế phân trang 1, 2, 3, 4, 5) */}
            {activeTrips.length > 0 && (
              <div className="flex flex-col items-center justify-center mt-6 gap-2">
                {hasMore ? (
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    disabled={loadingMore}
                    className="group px-8 py-3 rounded-xl border border-slate-200 bg-white hover:bg-orange-50 hover:border-orange-300 hover:text-orange-600 font-extrabold text-sm text-slate-800 shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
                        <span>{t('loadingMore')}</span>
                      </>
                    ) : (
                      <>
                        <span>{t('loadMore')}</span>
                        <ChevronDown className="w-4 h-4 text-slate-400 group-hover:text-orange-500 transition-colors" />
                      </>
                    )}
                  </button>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
