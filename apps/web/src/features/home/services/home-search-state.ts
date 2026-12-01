export type HomeTripType = 'one-way' | 'round-trip';

export interface SearchEndpoint {
  label: string;
  locationId?: number;
  stationId?: number;
}

interface SearchParamsReader {
  get(name: string): string | null;
}

export interface HomeSearchState {
  originEndpoint: SearchEndpoint;
  destinationEndpoint: SearchEndpoint;
  selectedProvince: string;
  selectedDistrict: string;
  selectedPrice: string;
  tripType: HomeTripType;
  returnDate: string;
  hasSearched: boolean;
  shouldScroll: boolean;
}

function positiveId(value: string | number | null | undefined): number | undefined {
  if (value === null || value === undefined || !/^\d+$/.test(String(value))) return undefined;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

export function deriveSearchEndpoint(params: SearchParamsReader, side: 'from' | 'to', label: string): SearchEndpoint {
  if (!label) return { label };
  const stationId = positiveId(params.get(`${side}StationId`));
  const locationId = positiveId(params.get(`${side}LocationId`));
  return { label, ...(stationId ? { stationId } : locationId ? { locationId } : {}) };
}

interface HomeSearchQueryInput {
  tripType: HomeTripType;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate: string;
  fromLocationId?: number;
  toLocationId?: number;
  fromStationId?: number;
  toStationId?: number;
}

export function buildHomeSearchQuery(input: HomeSearchQueryInput): string {
  const query = new URLSearchParams({
    tripType: input.tripType,
    origin: input.origin,
    destination: input.destination,
    date: input.departureDate,
  });

  if (positiveId(input.fromStationId)) {
    query.set('fromStationId', String(input.fromStationId));
  } else if (positiveId(input.fromLocationId)) {
    query.set('fromLocationId', String(input.fromLocationId));
  }

  if (positiveId(input.toStationId)) {
    query.set('toStationId', String(input.toStationId));
  } else if (positiveId(input.toLocationId)) {
    query.set('toLocationId', String(input.toLocationId));
  }

  if (input.tripType === 'round-trip' && input.returnDate) {
    query.set('returnDate', input.returnDate);
  }

  return query.toString();
}

export function deriveHomeSearchState(
  searchParams: SearchParamsReader,
  initialHasSearched: boolean,
  today: string,
): HomeSearchState {
  const selectedProvince =
    searchParams.get('from') ?? searchParams.get('origin') ?? '';
  const selectedDistrict =
    searchParams.get('to') ?? searchParams.get('destination') ?? '';
  const departureDate =
    searchParams.get('departureDate') ?? searchParams.get('date') ?? '';
  const tripType: HomeTripType =
    searchParams.get('tripType') === 'round-trip' ? 'round-trip' : 'one-way';
  const hasSearchCriteria = Boolean(
    selectedProvince || selectedDistrict || departureDate,
  );

  return {
    originEndpoint: deriveSearchEndpoint(searchParams, 'from', selectedProvince),
    destinationEndpoint: deriveSearchEndpoint(searchParams, 'to', selectedDistrict),
    selectedProvince,
    selectedDistrict,
    selectedPrice: departureDate || today,
    tripType,
    returnDate:
      tripType === 'round-trip' ? (searchParams.get('returnDate') ?? '') : '',
    hasSearched: initialHasSearched || hasSearchCriteria,
    shouldScroll: hasSearchCriteria,
  };
}
