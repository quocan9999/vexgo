import type { ApiTripStopPoint } from '@/features/trips/services/trips.api';

export interface StopPointSelectionResolution {
  pointId: number | null;
  mode: 'station' | 'transfer';
  missingRequestedStation: boolean;
}

export function resolveInitialStopPointSelection(
  points: ApiTripStopPoint[],
  requestedStationId?: number,
): StopPointSelectionResolution {
  if (points.length === 0) {
    return {
      pointId: null,
      mode: 'station',
      missingRequestedStation: false,
    };
  }

  if (
    typeof requestedStationId === 'number' &&
    Number.isSafeInteger(requestedStationId) &&
    requestedStationId > 0
  ) {
    const matched = points.find(
      (p) =>
        typeof p.stationId === 'number' &&
        p.stationId === requestedStationId &&
        typeof p.diemDonTraChuyenXeId === 'number',
    );
    if (matched && typeof matched.diemDonTraChuyenXeId === 'number') {
      return {
        pointId: matched.diemDonTraChuyenXeId,
        mode: matched.type === 'transfer' ? 'transfer' : 'station',
        missingRequestedStation: false,
      };
    }

    return {
      pointId: null,
      mode: points.some((p) => p.type !== 'transfer') ? 'station' : 'transfer',
      missingRequestedStation: true,
    };
  }

  const stations = points.filter((p) => p.type !== 'transfer');
  const transfers = points.filter((p) => p.type === 'transfer');
  const defaultPoint =
    stations.find((p) => p.isDefault) || stations[0] || transfers[0];

  return {
    pointId: defaultPoint?.diemDonTraChuyenXeId ?? null,
    mode: defaultPoint?.type === 'transfer' ? 'transfer' : 'station',
    missingRequestedStation: false,
  };
}
