import { dateError } from './purchasingValidation';

export const BUSINESS_TIME_ZONE = 'Asia/Colombo';

export function currentBusinessDateTime(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}`;
}

export function addMinutesToScheduleDateTime(value, minutes = 1) {
  const norm = normalizeScheduleDateTime(value);
  if (!norm) return '';
  const [datePart, timePart] = norm.split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  const [hh, mm] = timePart.split(':').map(Number);
  const totalMinutes = Date.UTC(y, m - 1, d, hh, mm) + minutes * 60000;
  const next = new Date(totalMinutes);
  const pad = n => String(n).padStart(2, '0');
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}T${pad(next.getUTCHours())}:${pad(next.getUTCMinutes())}`;
}

export function normalizeScheduleDateTime(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return dateError(raw, 'Date') ? '' : `${raw}T00:00`;
  }
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::\d{2})?$/);
  if (!match) return '';
  const [, datePart, hh, mm] = match;
  if (dateError(datePart, 'Date')) return '';
  const hour = Number(hh);
  const minute = Number(mm);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return '';
  return `${datePart}T${hh}:${mm}`;
}

export function scheduleDateTimeError(value, label = 'Date', { required = false } = {}) {
  const raw = String(value || '').trim();
  if (!raw) return required ? 'Required' : '';
  return normalizeScheduleDateTime(raw) ? '' : `Select a valid ${label.toLowerCase()}.`;
}

export function tripPlannedStart(trip) {
  if (!trip) return '';
  return (
    normalizeScheduleDateTime(trip.plannedDeparture) ||
    (trip.rescheduledDate ? normalizeScheduleDateTime(`${trip.rescheduledDate}T00:00`) : '') ||
    (trip.scheduledDate ? normalizeScheduleDateTime(`${trip.scheduledDate}T00:00`) : '')
  );
}

export function tripPlannedEnd(trip) {
  return normalizeScheduleDateTime(trip?.plannedArrival);
}

export function effectiveVehicleStatus(vehicle, now) {
  const serviceEnd = normalizeScheduleDateTime(vehicle.serviceEndsAt);
  if (vehicle.status === 'IN_SERVICE' && serviceEnd && serviceEnd <= now) {
    return vehicle.deliveryAssigned ? 'ON_DELIVERY' : 'AVAILABLE';
  }
  return vehicle.status;
}

export function deliveryWindowsOverlap(aStartRaw, aEndRaw, bStartRaw, bEndRaw) {
  const aStart = normalizeScheduleDateTime(aStartRaw);
  const bStart = normalizeScheduleDateTime(bStartRaw);
  if (!aStart || !bStart) return true;
  const aEnd = normalizeScheduleDateTime(aEndRaw);
  const bEnd = normalizeScheduleDateTime(bEndRaw);
  const aBeforeBEnd = !bEnd || aStart < bEnd;
  const bBeforeAEnd = !aEnd || bStart < aEnd;
  return aBeforeBEnd && bBeforeAEnd;
}

export function isPlannedDeparturePassed(trip, nowStr = currentBusinessDateTime()) {
  const plannedStart = tripPlannedStart(trip);
  if (!plannedStart) return true;
  return plannedStart <= nowStr;
}

export function isActiveScheduledTrip(trip, excludeId = null) {
  if (!trip || trip.deliveryType === 'PICKUP') return false;
  if (!['SCHEDULED', 'RESCHEDULED', 'IN_TRANSIT'].includes(trip.status)) return false;
  if (excludeId != null && String(trip.id) === String(excludeId)) return false;
  return true;
}

export function hasOverlappingTripForVehicle(deliveries, vehicleId, windowStart, windowEnd, excludeId = null) {
  if (!vehicleId || !Array.isArray(deliveries)) return false;
  return deliveries.some(
    trip =>
      isActiveScheduledTrip(trip, excludeId) &&
      String(trip.vehicleId) === String(vehicleId) &&
      deliveryWindowsOverlap(tripPlannedStart(trip), tripPlannedEnd(trip), windowStart, windowEnd)
  );
}

export function hasOverlappingTripForStaff(deliveries, staffId, windowStart, windowEnd, excludeId = null) {
  if (!staffId || !Array.isArray(deliveries)) return false;
  return deliveries.some(
    trip =>
      isActiveScheduledTrip(trip, excludeId) &&
      (String(trip.driverId) === String(staffId) || String(trip.assistantStaffId) === String(staffId)) &&
      deliveryWindowsOverlap(tripPlannedStart(trip), tripPlannedEnd(trip), windowStart, windowEnd)
  );
}
