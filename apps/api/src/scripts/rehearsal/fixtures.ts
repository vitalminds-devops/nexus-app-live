// Synthetic rows shaped from docs/audit/inventory/DATABASE.md. They prove the rules, not real data.
// The material types and statuses ("kind-s", "on") are invented on purpose: the real values are an open question.
import type { LegacyMap, Row } from './types.js';

export const map: LegacyMap = {
  materialType: { 'kind-s': 'SERIALIZED', 'kind-r': 'REEL', 'kind-b': 'BULK' },
  materialActive: { on: true, off: false },
  subscriberStatus: { act: 'ACTIVE', ads: 'ADS', pds: 'PDS' },
  mainLocationId: '',
};

export const material = (code: string, type: string, main: number | string, total: number | string, over: Row = {}): Row => ({
  code, type, status: 'on', available_for_request: String(main), system_inventory: String(total), ...over,
});
export const allocation = (id: number, material_code: string, location_id: string, quantity: number | string): Row => ({
  id: String(id), material_code, location_id, quantity: String(quantity),
});
export const serial = (id: number, material_code: string, location: string, status = 'Good', over: Row = {}): Row => ({
  id: String(id), material_code, serial_no: `SN-${id}`, mac_address: '', status, location, ...over,
});
export const reel = (id: number, material_code: string, location: string, total: number | string, remaining: number | string, over: Row = {}): Row => ({
  id: String(id), material_code, reel_no: `R-${id}`, total_meter: String(total), remaining_meter: String(remaining), location, ...over,
});

/** A consistent stock snapshot: one material of each kind, in the main warehouse and at location 7. */
export const stock = () => ({
  materials: [material('SER-01', 'kind-s', 2, 3), material('REEL-01', 'kind-r', 1500, 3500), material('BULK-01', 'Kind-B', 10, 14)],
  locations: [{ id: '7', name: 'Location seven' }, { id: '8', name: 'Location eight' }] as Row[],
  allocations: [
    allocation(1, 'ser-01', '7', 1), allocation(2, 'REEL-01', '7', 2000), allocation(3, 'BULK-01', '7', 4),
    allocation(4, 'SER-01', '8', 0), allocation(5, 'REEL-01', '8', 0), allocation(6, 'BULK-01', '8', 0),
  ],
  serials: [serial(1, 'SER-01', 'main'), serial(2, 'SER-01', 'main'), serial(3, 'SER-01', '7'), serial(4, 'SER-01', 'installed'), serial(5, 'SER-01', 'main', 'Defective')],
  reels: [reel(1, 'REEL-01', 'main', 2000, 1500), reel(2, 'REEL-01', '7', 2000, 2000)],
});
