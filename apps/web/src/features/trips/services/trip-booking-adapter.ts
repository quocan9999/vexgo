import type { Post } from '@/features/posts/types/post';
import type { ApiTrip } from './trips.api';

function formatDeparture(iso: string): string {
  const value = new Date(iso);
  if (Number.isNaN(value.getTime())) return iso;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(value);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('day')}/${get('month')}/${get('year')}, ${hour}:${get('minute')}`;
}

export function mapTripToBookingPost(trip: ApiTrip): Post {
  const fare =
    trip.price === null
      ? undefined
      : new Intl.NumberFormat('vi-VN').format(trip.price);

  return {
    id: String(trip.id),
    title: `${trip.route.origin} - ${trip.route.destination}`,
    needType: 'BUY',
    propertyType: trip.vehicle.type,
    price: fare ? `${fare} đ` : 'Liên hệ',
    minPriceNum: trip.price ?? undefined,
    maxPriceNum: trip.price ?? undefined,
    area: '',
    location: `${trip.route.origin} - ${trip.route.destination}`,
    province: trip.route.origin,
    district: trip.route.destination,
    description: '',
    timeAgo: formatDeparture(trip.departureTime),
    createdAt: trip.departureTime,
    authorName: trip.busCompany.name,
    authorCode: trip.code,
    authorPhone: '',
    isVerified: true,
    ...(trip.pickupPoints ? { pickupPoints: trip.pickupPoints } : {}),
    ...(trip.dropoffPoints ? { dropoffPoints: trip.dropoffPoints } : {}),
  };
}
