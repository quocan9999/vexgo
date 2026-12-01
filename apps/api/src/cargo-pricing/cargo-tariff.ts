export const CARGO_TARIFF_TYPES = [
  'KIEN_HANG', 'XE_DAP', 'XE_MAY_SO', 'XE_MAY_TAY_GA', 'XE_MAY_LON',
] as const;
export type CargoTariffType = typeof CARGO_TARIFF_TYPES[number];

export function resolveCargoTariffType(item: {
  tariffType?: string | null;
  physicalType?: string;
  vehicleModel?: string;
}): CargoTariffType | undefined {
  if (CARGO_TARIFF_TYPES.some(value => value === item.tariffType)) {
    return item.tariffType as CargoTariffType;
  }
  if (!item.physicalType?.trim()) return undefined;
  const physical = item.physicalType.trim().toLocaleUpperCase('vi-VN');
  if (physical.includes('XE ĐẠP') || physical.includes('BICYCLE')) return 'XE_DAP';
  if (physical.includes('XE MÁY') || physical.includes('MOTORCYCLE')) {
    const model = (item.vehicleModel ?? '').toLocaleUpperCase('vi-VN');
    if (/TAY GA LỚN|\bSH\b|CÔN TAY|PHÂN KHỐI LỚN|PKL|MÔ TÔ|MOTO|BIG/.test(model)) return 'XE_MAY_LON';
    if (/TAY GA|SCOOTER|VESPA|AIRBLADE|VISION|LEAD|LIBERTY/.test(model)) return 'XE_MAY_TAY_GA';
    return 'XE_MAY_SO';
  }
  return 'KIEN_HANG';
}

export function physicalTypeForTariff(type: CargoTariffType | undefined): string | undefined {
  if (type === 'XE_DAP') return 'Xe đạp';
  if (type?.startsWith('XE_MAY_')) return 'Xe máy';
  return undefined;
}
