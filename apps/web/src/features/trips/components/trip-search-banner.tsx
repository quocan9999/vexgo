'use client';

import { useState, useEffect } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { HeroSection } from '@/features/home/components/hero-section';
import { deriveHomeSearchState } from '@/features/home/services/home-search-state';

export function TripSearchBanner() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const todayStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date());

  const [activeSearchTab, setActiveSearchTab] = useState<'BUY' | 'RENT'>('BUY');
  const homeSearchState = deriveHomeSearchState(searchParams, false, todayStr);
  const [fromEndpoint, setFromEndpoint] = useState(homeSearchState.originEndpoint);
  const [toEndpoint, setToEndpoint] = useState(homeSearchState.destinationEndpoint);
  const selectedProvince = fromEndpoint.label;
  const selectedDistrict = toEndpoint.label;
  const setSelectedProvince = (label: string) => setFromEndpoint({ label });
  const setSelectedDistrict = (label: string) => setToEndpoint({ label });
  const [selectedType, setSelectedType] = useState('');
  const [selectedPrice, setSelectedPrice] = useState(
    searchParams.get('departureDate') ||
      searchParams.get('date') ||
      searchParams.get('price') ||
      todayStr,
  );
  const [tripType, setTripType] = useState<'one-way' | 'round-trip'>(
    searchParams.get('tripType') === 'round-trip' || !!searchParams.get('returnDate')
      ? 'round-trip'
      : 'one-way',
  );
  const [returnDate, setReturnDate] = useState(
    searchParams.get('returnDate') || '',
  );

  // Sync state if URL changes
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const next = deriveHomeSearchState(searchParams, false, todayStr);
      setFromEndpoint(next.originEndpoint);
      setToEndpoint(next.destinationEndpoint);
      setSelectedPrice(
        searchParams.get('departureDate') ||
          searchParams.get('date') ||
          searchParams.get('price') ||
          todayStr,
      );
      setTripType(
        searchParams.get('tripType') === 'round-trip' || !!searchParams.get('returnDate')
          ? 'round-trip'
          : 'one-way',
      );
      setReturnDate(searchParams.get('returnDate') || '');
    });
    return () => {
      active = false;
    };
  }, [searchParams]);

  return (
    <HeroSection
      fromEndpoint={fromEndpoint}
      setFromEndpoint={setFromEndpoint}
      toEndpoint={toEndpoint}
      setToEndpoint={setToEndpoint}
      headingAs="h2"
      activeSearchTab={activeSearchTab}
      setActiveSearchTab={setActiveSearchTab}
      selectedProvince={selectedProvince}
      setSelectedProvince={setSelectedProvince}
      selectedDistrict={selectedDistrict}
      setSelectedDistrict={setSelectedDistrict}
      selectedType={selectedType}
      setSelectedType={setSelectedType}
      selectedPrice={selectedPrice}
      setSelectedPrice={setSelectedPrice}
      tripType={tripType}
      setTripType={setTripType}
      returnDate={returnDate}
      setReturnDate={setReturnDate}
      onSearch={({
        tripType,
        departureDate,
        returnDate,
        fromLocationId,
        toLocationId,
        fromStationId,
        toStationId,
      }) => {
        const query = new URLSearchParams({
          from: selectedProvince,
          to: selectedDistrict,
          departureDate: departureDate || '',
          tripType,
        });
        if (fromStationId) query.set('fromStationId', String(fromStationId));
        else if (fromLocationId)
          query.set('fromLocationId', String(fromLocationId));
        if (toStationId) query.set('toStationId', String(toStationId));
        else if (toLocationId) query.set('toLocationId', String(toLocationId));
        if (returnDate) query.set('returnDate', returnDate);
        router.push(`/trips?${query.toString()}`);
      }}
    />
  );
}
