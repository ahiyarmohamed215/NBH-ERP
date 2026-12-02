import React from 'react';
import { Truck, X, CheckCircle, AlertTriangle, CalendarClock, ArrowRight } from 'lucide-react';
import { numberError } from '../utils/purchasingValidation';
import {
  addMinutesToScheduleDateTime,
  currentBusinessDateTime,
  isPlannedDeparturePassed,
  normalizeScheduleDateTime,
  tripPlannedStart,
} from '../utils/deliverySchedule';
import DatePicker from './DatePicker';
import StatusBadge from './StatusBadge';
import './SupplierStatusDialog.css';

export default function DeliveryActionDialog({ mode, trip, form, setForm, busy, onClose, onConfirm }) {
  const isPickup = trip?.deliveryType === 'PICKUP';
  const cancel = mode === 'cancel';
  const complete = mode === 'complete';
  const reschedule = mode === 'reschedule';
  const dispatch = !cancel && !complete && !reschedule;
  const dispatchBlocked = dispatch && !isPlannedDeparturePassed(trip);
  const plannedDepartureDisplay = tripPlannedStart(trip).replace('T', ' ');
  const nowBusiness = currentBusinessDateTime();
  const dispatchArrivalInvalid = Boolean(
    dispatch && form.plannedArrival && form.departureTime && form.plannedArrival <= form.departureTime
  );
  const dispatchArrivalRequired = dispatch && Boolean(trip.plannedArrival);
  const reschedDepNorm = normalizeScheduleDateTime(form.newPlannedDeparture || (form.newScheduledDate ? `${form.newScheduledDate}T00:00` : ''));
  const reschedArrNorm = normalizeScheduleDateTime(form.newPlannedArrival);
  const minReschedArrival = reschedDepNorm && reschedDepNorm > nowBusiness
    ? addMinutesToScheduleDateTime(reschedDepNorm, 1)
    : addMinutesToScheduleDateTime(nowBusiness, 1);
  const reschedDepInvalid = !reschedDepNorm || reschedDepNorm < nowBusiness;
  const reschedArrInvalid = Boolean(reschedArrNorm && (reschedArrNorm < nowBusiness || (reschedDepNorm && reschedArrNorm <= reschedDepNorm)));

  const title = reschedule
    ? 'Reschedule delivery'
    : cancel
    ? (isPickup ? 'Cancel pickup' : 'Cancel delivery')
    : complete
    ? 'Complete delivery'
    : 'Dispatch delivery';

  const date = complete ? 'returnTime' : 'departureTime';
  const odo = complete ? 'endOdometer' : 'startOdometer';
  const numeric = complete && form[odo] ? numberError(form[odo], 'Odometer', { decimals: 1 }) : '';

  const invalid = reschedule
    ? reschedDepInvalid || reschedArrInvalid || !form.reason?.trim()
    : cancel
    ? !form.cancellationReason?.trim()
    : complete
    ? !form[date] || Boolean(numeric) || (form[odo] && Number(form[odo]) < Number(trip.startOdometer || 0))
    : !form[date] || dispatchBlocked || dispatchArrivalInvalid || (dispatchArrivalRequired && !form.plannedArrival);

  const targetStatus = reschedule
    ? 'RESCHEDULED'
    : cancel
    ? 'CANCELLED'
    : complete
    ? 'DELIVERED'
    : 'IN_TRANSIT';

  const formatDialogStatus = status => (status === 'IN_TRANSIT' || status === 'OUT_FOR_DELIVERY')
    ? 'On Delivery'
    : String(status || '').replaceAll('_', ' ');

  const currentStatus = isPickup && trip.status === 'DELIVERED' ? 'PICKUP' : trip.status;

  const description = reschedule
    ? 'Set the new planned departure and arrival date & time and enter the reason why the trip could not depart.'
    : cancel
    ? 'Assigned invoices will be restored to pending. Enter a cancellation reason.'
    : complete
    ? 'Record the return time and final odometer reading.'
    : dispatchBlocked
    ? `Delivery cannot be moved to On Delivery until planned departure (${plannedDepartureDisplay}) has passed.`
    : 'Confirm the actual departure and review the planned arrival.';

  const dialogToneClass = reschedule
    ? 'supplier-status-reschedule'
    : cancel
    ? 'supplier-status-deactivate'
    : complete
    ? 'supplier-status-activate'
    : 'delivery-dispatch-dialog';

  return (
    <div className="modal-backdrop purchasing-no-shadows purchasing-status-backdrop" style={{ padding: 12, zIndex: 2000 }}>
      <div
        className={`glass-modal supplier-status-dialog ${dialogToneClass}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header>
          <div className="purchasing-status-symbol">
            {reschedule ? (
              <CalendarClock size={19} />
            ) : cancel ? (
              <AlertTriangle size={19} />
            ) : complete ? (
              <CheckCircle size={19} />
            ) : (
              <Truck size={19} />
            )}
          </div>
          <h3>{title}</h3>
          <button type="button" aria-label="Close delivery status change" disabled={busy} onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div className="purchasing-status-body">
          <div className="supplier-status-summary">
            <div className="purchasing-status-record">
              <small>{isPickup ? 'Pickup number' : 'Delivery number'}</small>
              <strong>{trip.deliveryNumber}</strong>
            </div>
            <div className="purchasing-status-transition" role="group" aria-label="Status transition">
              <div>
                <small>Current status</small>
                {dispatch ? <StatusBadge status={currentStatus}/> : <span>{formatDialogStatus(currentStatus)}</span>}
              </div>
              <ArrowRight size={16} aria-hidden="true"/>
              <div>
                <small>New status</small>
                {dispatch ? <StatusBadge status={targetStatus}/> : <span>{formatDialogStatus(targetStatus)}</span>}
              </div>
            </div>
          </div>

          <p className="purchasing-status-description">{description}</p>

          {/* Reschedule Planned Departure & Arrival Date/Time Fields */}
          {reschedule && (
            <div className="delivery-action-fields" style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: 'var(--erp-text-small)', color: '#475569' }}>
                <span>New planned departure *</span>
                <DatePicker
                  ariaLabel="New planned departure"
                  dialogTitle="New planned departure"
                  timeLabel="Departure time"
                  value={form.newPlannedDeparture || ''}
                  onChange={value => setForm(prev => ({
                    ...prev,
                    newPlannedDeparture: value,
                    newScheduledDate: value ? value.slice(0, 10) : '',
                  }))}
                  disabled={busy}
                  required
                  includeTime
                  shortYear
                  minDateTime={nowBusiness}
                  placeholder="Select date and time"
                />
                {form.newPlannedDeparture && reschedDepInvalid && (
                  <small className="allocation-field-error">Cannot be in the past.</small>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: 'var(--erp-text-small)', color: '#475569' }}>
                <span>New planned arrival</span>
                <DatePicker
                  ariaLabel="New planned arrival"
                  dialogTitle="New planned arrival"
                  timeLabel="Arrival time"
                  value={form.newPlannedArrival || ''}
                  onChange={value => setForm(prev => ({ ...prev, newPlannedArrival: value }))}
                  disabled={busy}
                  includeTime
                  shortYear
                  minDateTime={minReschedArrival}
                  referenceDateTime={reschedDepNorm}
                  placeholder="Select date and time"
                />
                {form.newPlannedArrival && reschedArrInvalid && (
                  <small className="allocation-field-error">Must be after planned departure.</small>
                )}
              </div>
            </div>
          )}

          {dispatch && (
            <div className="delivery-action-fields">
              <label>
                Actual departure date &amp; time *
                <input
                  className="erp-field"
                  type="datetime-local"
                  aria-label="Departure time"
                  value={form[date] || ''}
                  disabled={busy || dispatchBlocked}
                  onChange={(event) => setForm(prev => ({ ...prev, [date]: event.target.value }))}
                />
              </label>
              <label>
                Planned arrival date &amp; time{dispatchArrivalRequired ? ' *' : ''}
                <input
                  className="erp-field"
                  type="datetime-local"
                  aria-label="Planned arrival date and time"
                  value={form.plannedArrival || ''}
                  min={addMinutesToScheduleDateTime(form.departureTime) || undefined}
                  required={dispatchArrivalRequired}
                  disabled={busy || dispatchBlocked}
                  onChange={event => setForm(prev => ({ ...prev, plannedArrival: event.target.value }))}
                />
                {dispatchArrivalInvalid && (
                  <small className="allocation-field-error" role="alert">Planned arrival must be after actual departure.</small>
                )}
              </label>
              {dispatchBlocked && (
                <small className="allocation-field-error" role="alert">
                  Wait until planned departure ({plannedDepartureDisplay}) passes before dispatching.
                </small>
              )}
            </div>
          )}

          {/* Complete Fields (Return time + optional Odometer) */}
          {complete && (
            <div className="delivery-action-fields">
              <label>
                Return time *
                <input
                  className="erp-field"
                  type="datetime-local"
                  aria-label="Return time"
                  value={form[date] || ''}
                  disabled={busy}
                  onChange={(event) => setForm(prev => ({ ...prev, [date]: event.target.value }))}
                />
              </label>
              <label>
                Odometer (km)
                <input
                  className="erp-field"
                  type="text"
                  inputMode="decimal"
                  aria-label="Odometer"
                  value={form[odo] || ''}
                  disabled={busy}
                  onChange={(event) => setForm(prev => ({ ...prev, [odo]: event.target.value }))}
                />
                {numeric && <small className="allocation-field-error">{numeric}</small>}
                {form[odo] && Number(form[odo]) < Number(trip.startOdometer || 0) && (
                  <small className="allocation-field-error">Must be at least {trip.startOdometer} km.</small>
                )}
              </label>
            </div>
          )}

          {/* Reschedule Reason */}
          {reschedule && (
            <label className="purchasing-status-reason">
              <span>Reason for rescheduling *</span>
              <textarea
                className="erp-field"
                aria-label="Reschedule reason"
                placeholder="Explain why the driver or assistant could not go..."
                maxLength={1000}
                rows={3}
                value={form.reason || ''}
                disabled={busy}
                onChange={(event) => setForm(prev => ({ ...prev, reason: event.target.value }))}
              />
            </label>
          )}

          {/* Cancellation Reason */}
          {cancel && (
            <label className="purchasing-status-reason">
              <span>Cancellation reason *</span>
              <textarea
                className="erp-field"
                aria-label="Cancellation reason"
                placeholder="Enter cancellation reason..."
                maxLength={1000}
                rows={3}
                value={form.cancellationReason || ''}
                disabled={busy}
                onChange={(event) => setForm(prev => ({ ...prev, cancellationReason: event.target.value }))}
              />
            </label>
          )}

          {/* Dispatch or Complete Notes */}
          {(dispatch || complete) && (
            <label className="purchasing-status-reason">
              <span>{dispatch ? 'Remarks' : 'Remarks / notes'}</span>
              <textarea
                className="erp-field"
                aria-label="Delivery status notes"
                placeholder={dispatch ? 'Departure notes, instructions...' : 'Trip completion remarks...'}
                maxLength={1000}
                rows={3}
                value={form.notes || ''}
                disabled={busy}
                onChange={(event) => setForm(prev => ({ ...prev, notes: event.target.value }))}
              />
            </label>
          )}
        </div>

        <footer>
          <button type="button" className="btn btn-glass erp-button" disabled={busy} onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="supplier-status-confirm"
            disabled={busy || invalid}
            onClick={onConfirm}
          >
            {busy
              ? 'Updating...'
              : reschedule
              ? 'Reschedule Delivery'
              : cancel
              ? 'Confirm Cancellation'
              : complete
              ? 'Complete Delivery'
              : 'Dispatch Delivery'}
          </button>
        </footer>
      </div>
    </div>
  );
}
