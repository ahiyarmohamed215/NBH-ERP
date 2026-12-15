import StatusBadge from './StatusBadge';
import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Truck, X, CheckCircle, Zap, Trash2 } from 'lucide-react';
import FilterSelect from './FilterSelect';
import SearchableSelect from './SearchableSelect';
import DatePicker from './DatePicker';
import StaffSearch from './StaffSearch';
import { invoiceAccountSummary } from '../utils/invoiceAccountSummary';
import {
  addMinutesToScheduleDateTime,
  currentBusinessDateTime,
  deliveryWindowsOverlap,
  effectiveVehicleStatus,
  hasOverlappingTripForStaff,
  isActiveScheduledTrip,
  normalizeScheduleDateTime,
  scheduleDateTimeError,
  tripPlannedEnd,
  tripPlannedStart,
} from '../utils/deliverySchedule';
import {pickupErrors} from '../utils/pickupValidation';
import PickupDetailsFields from './PickupDetailsFields';
import InvoiceViewModal from './InvoiceViewModal';
import DeliveryInvoicePicker, { PickerSearchAddBar } from './DeliveryInvoicePicker';
import { RejectedReturnModal, rejectedReturnValue, usePendingRejectedReturns } from './RejectedReturnPicker';
import SalesTableEmptyState from './SalesTableEmptyState';
import { salesApi } from '../api/apiClient';
import '../views/GrnView.css';
import '../views/DeliveryTheme.css';
import '../views/InvoicePresentation.css';
import './PurchaseProductSearch.css';

const availabilityDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC',
});

function compactAvailabilityTime(value) {
  const [date, time] = value.split('T');
  return `${availabilityDate.format(new Date(date))} · ${time}`;
}

function deliveryReturnDetails(trips) {
  const arrivals = trips.map(tripPlannedEnd);
  const arrival = arrivals.length && arrivals.every(Boolean) ? arrivals.sort().at(-1) : '';
  return {
    status: 'ON_DELIVERY',
    label: 'On Delivery',
    description: arrival ? `ETA ${compactAvailabilityTime(arrival)}` : 'ETA pending',
    descriptionTitle: arrival ? `Planned arrival ${arrival.replace('T', ' ')}` : 'Arrival time pending',
  };
}

export default function DeliveryWorkspace({
  form,
  setForm,
  warehouses = [],
  routes = [],
  vehicles = [],
  employees = [],
  customers = [],
  invoices = [],
  deliveries = [],
  busy = false,
  onClose,
  onSave
}) {
  const [errors, setErrors] = useState({});
  const pickup = form.deliveryType === 'PICKUP';
  const routeLocked = !pickup && (form.selectedInvoiceIds || []).length > 0;

  // Invoice popup view modal state
  const [viewingInvoice, setViewingInvoice] = useState(null);

  // Special invoice & rejected sales return modal states
  const [specialInvoiceIds, setSpecialInvoiceIds] = useState(
    () => new Set((form?.specialInvoiceIds || []).map(String))
  );
  const [showSpecialModal, setShowSpecialModal] = useState(false);
  const [showRejectedModal, setShowRejectedModal] = useState(false);

  const editing = Boolean(form?.id);
  const editingScheduled = editing && form?.status !== 'DRAFT';
  const [initialDeparture] = useState(() => normalizeScheduleDateTime(form?.plannedDeparture));
  const [initialArrival] = useState(() => normalizeScheduleDateTime(form?.plannedArrival));
  const nowBusiness = currentBusinessDateTime();
  const depNormForMin = normalizeScheduleDateTime(form.plannedDeparture);
  const minArrivalDateTime = depNormForMin && depNormForMin > nowBusiness
    ? addMinutesToScheduleDateTime(depNormForMin, 1)
    : addMinutesToScheduleDateTime(nowBusiness, 1);

  const change = useCallback((key, value) => {
    setForm(previous => ({ ...previous, [key]: value }));
    setErrors(previous => {
      const next = { ...previous, [key]: '' };
      if (key === 'plannedDeparture' || key === 'plannedArrival') {
        const dep = normalizeScheduleDateTime(key === 'plannedDeparture' ? value : form?.plannedDeparture);
        const arr = normalizeScheduleDateTime(key === 'plannedArrival' ? value : form?.plannedArrival);
        const now = currentBusinessDateTime();
        if (dep && (!editingScheduled || dep !== initialDeparture) && dep < now) {
          next.plannedDeparture = 'Cannot be in the past.';
        } else if (key === 'plannedDeparture') {
          next.plannedDeparture = '';
        }
        if (arr && (!editingScheduled || arr !== initialArrival) && arr < now) {
          next.plannedArrival = 'Cannot be in the past.';
        } else if (dep && arr && arr <= dep) {
          next.plannedArrival = 'Must be after planned departure.';
        } else {
          next.plannedArrival = '';
        }
      }
      return next;
    });
  }, [setForm, form?.plannedDeparture, form?.plannedArrival, editingScheduled, initialDeparture, initialArrival]);

  const handleRejectedIdsChange = useCallback(ids => change('rejectedReturnIds', ids), [change]);
  const rejectedEligibilityInvoiceIds = useMemo(
    () => (pickup
      ? []
      : Array.from(new Set([...(form.selectedInvoiceIds || []), ...Array.from(specialInvoiceIds)].map(Number))).filter(n => n > 0)),
    [pickup, form.selectedInvoiceIds, specialInvoiceIds]
  );
  const rejectedReturnState = usePendingRejectedReturns(
    rejectedEligibilityInvoiceIds,
    form.rejectedReturnIds || [],
    handleRejectedIdsChange,
    form?.id || null
  );

  useEffect(() => {
    if (form?.specialInvoiceIds) {
      setSpecialInvoiceIds(new Set(form.specialInvoiceIds.map(String)));
    }
  }, [form?.specialInvoiceIds]);

  const windowStart = form.plannedDeparture || (form.scheduledDate ? `${form.scheduledDate}T00:00` : '');
  const windowEnd = form.plannedArrival || '';
  const availableRoutes=routes.filter(row=>row.isActive!==false && row.active!==false && !row.isDeleted && !row.deleted && (!row.status || row.status==='ACTIVE'));
  const departure = normalizeScheduleDateTime(windowStart);
  const activeTrips = deliveries.filter(trip => isActiveScheduledTrip(trip, form.id));
  const overlappingTrips = activeTrips.filter(trip =>
    deliveryWindowsOverlap(tripPlannedStart(trip), tripPlannedEnd(trip), windowStart, windowEnd));
  const vehicleOptions = vehicles.flatMap(vehicle => {
    if (vehicle.isActive === false || vehicle.active === false || vehicle.isDeleted || vehicle.deleted) return [];
    const status = effectiveVehicleStatus(vehicle, nowBusiness);
    const trips = activeTrips.filter(trip => String(trip.vehicleId) === String(vehicle.id));
    const conflicts = overlappingTrips.filter(trip => String(trip.vehicleId) === String(vehicle.id));
    const isCurrentAssignment = editingScheduled && String(vehicle.id) === String(form.vehicleId);
    if (!isCurrentAssignment && !['AVAILABLE', 'ON_DELIVERY', 'IN_SERVICE'].includes(status)) return [];
    if (!isCurrentAssignment && vehicle.deliveryAssigned && !trips.length && status === 'AVAILABLE') return [];
    const onDelivery = trips.length > 0 || (!isCurrentAssignment && status === 'ON_DELIVERY');
    const inService = status === 'IN_SERVICE';

    const details = [];
    let error = '';
    if (inService) {
      const serviceEnd = normalizeScheduleDateTime(vehicle.serviceEndsAt);
      if (!serviceEnd || !departure || departure < serviceEnd) {
        error = serviceEnd ? 'Choose a departure at or after service completion.' : 'Service completion time is pending.';
        details.push({
          status: 'IN_SERVICE',
          label: 'In Service',
          description: serviceEnd ? `Due ${compactAvailabilityTime(serviceEnd)}` : 'Time pending',
          descriptionTitle: serviceEnd ? `Expected service completion ${serviceEnd.replace('T', ' ')}` : 'Service completion time pending',
        });
      }
    }
    if (onDelivery && (conflicts.length || !trips.length)) {
      details.push(deliveryReturnDetails(conflicts));
      error ||= 'Vehicle busy in this window.';
    }
    if (!details.length) {
      if (!['AVAILABLE', 'ON_DELIVERY', 'IN_SERVICE'].includes(status)) {
        error = 'Vehicle is unavailable.';
      }
      details.push(error ? { status } : { status: 'AVAILABLE', label: 'Available' });
    }
    return [{
      value: vehicle.id,
      label: vehicle.vehicleNumber,
      subLabel: vehicle.model,
      details,
      disabled: Boolean(error),
      error,
    }];
  }).sort((a, b) => Number(a.disabled) - Number(b.disabled));
  const selectedVehicle = vehicleOptions.find(option => String(option.value) === String(form.vehicleId));
  const getStaffConflict = member => {
    const id = String(member.id);
    const conflicts = overlappingTrips.filter(trip => String(trip.driverId) === id || String(trip.assistantStaffId) === id);
    return conflicts.length ? deliveryReturnDetails(conflicts) : null;
  };
  const selectedRoute = useMemo(
    () => availableRoutes.find(r => String(r.id) === String(form.routeId)),
    [routes, form.routeId]
  );

  const { routeCustomerIds, routeCustomerCodes } = useMemo(() => {
    if (!selectedRoute) return { routeCustomerIds: new Set(), routeCustomerCodes: new Set() };
    const idSet = new Set((selectedRoute.customerIds || []).map(String));
    const codeSet = new Set();
    const routeNameLower = String(selectedRoute.name || '').trim().toLowerCase();
    (customers || []).forEach(c => {
      const custRouteId = c.customerDeliveryRouteId ?? c.deliveryRouteId ?? c.routeId;
      const custRouteName = String(c.customerDeliveryRouteName || c.deliveryRouteName || '').trim().toLowerCase();
      const isLinked =
        idSet.has(String(c.id)) ||
        (custRouteId != null && String(custRouteId) === String(selectedRoute.id)) ||
        (routeNameLower && custRouteName === routeNameLower);
      if (isLinked) {
        idSet.add(String(c.id));
        if (c.customerCode || c.code) codeSet.add(String(c.customerCode || c.code).toLowerCase());
        if (c.name || c.customerName) codeSet.add(String(c.name || c.customerName).toLowerCase());
      }
    });
    return { routeCustomerIds: idSet, routeCustomerCodes: codeSet };
  }, [selectedRoute, customers]);

  const isInvoiceOnSelectedRoute = useCallback(inv => {
    if (!form.routeId || !inv) return false;
    const routeMatchId = inv.customerDeliveryRouteId ?? inv.deliveryRouteId ?? inv.routeId ?? inv.customer?.deliveryRouteId ?? inv.customer?.routeId;
    const routeNameLower = String(selectedRoute?.name || '').trim().toLowerCase();
    const invRouteName = String(inv.customerDeliveryRouteName || inv.deliveryRouteName || inv.routeName || '').trim().toLowerCase();
    return (
      routeCustomerIds.has(String(inv.customerId)) ||
      (inv.customerCode && routeCustomerCodes.has(String(inv.customerCode).toLowerCase())) ||
      (inv.customerName && routeCustomerCodes.has(String(inv.customerName).toLowerCase())) ||
      (routeMatchId != null && String(routeMatchId) === String(form.routeId)) ||
      (routeNameLower && invRouteName === routeNameLower)
    );
  }, [form.routeId, selectedRoute, routeCustomerIds, routeCustomerCodes]);

  // Main delivery search only exposes eligible pending invoices for the selected route
  const availableInvoices = useMemo(() => {
    if (pickup) return invoices || [];
    if (!form.routeId) return [];
    return (invoices || []).filter(inv => isInvoiceOnSelectedRoute(inv) && !specialInvoiceIds.has(String(inv.id)));
  }, [invoices, form.routeId, isInvoiceOnSelectedRoute, specialInvoiceIds, pickup]);

  // Main New Delivery table holds selected-route invoices only (never urgent invoices or rejected returns)
  const picked = useMemo(
    () => (invoices || []).filter(invoice =>
      (form?.selectedInvoiceIds || []).some(id => String(id) === String(invoice.id))
      && (pickup || (!specialInvoiceIds.has(String(invoice.id)) && (!form.routeId || isInvoiceOnSelectedRoute(invoice))))
    ),
    [invoices, form?.selectedInvoiceIds, pickup, specialInvoiceIds, form.routeId, isInvoiceOnSelectedRoute]
  );

  // Urgent invoices popup only exposes off-route invoices not already added as urgent
  const urgentCandidateInvoices = useMemo(
    () => (invoices || []).filter(inv => !isInvoiceOnSelectedRoute(inv) && !specialInvoiceIds.has(String(inv.id))),
    [invoices, isInvoiceOnSelectedRoute, specialInvoiceIds]
  );

  const urgentAddedInvoices = useMemo(
    () => (invoices || []).filter(inv => specialInvoiceIds.has(String(inv.id))),
    [invoices, specialInvoiceIds]
  );

  const invoicePrevOut = (inv) => {
    const direct = Number(inv?.previousOutstandingBalance || 0);
    if (direct > 0) return direct;
    return (inv?.carriedOutstandings || []).reduce((sum, entry) => sum + Number(entry?.amount ?? entry?.currentRemaining ?? 0), 0);
  };

  const invoicePrevAdv = (inv) => {
    const direct = Number(inv?.previousAdvanceBalance || 0) || Number(inv?.advanceAppliedAmount || 0);
    if (direct > 0) return direct;
    return (inv?.carriedAdvances || []).reduce((sum, entry) => sum + Number(entry?.amount ?? entry?.currentRemaining ?? 0), 0);
  };

  const invoicePayable = (inv) => {
    const prevOut = invoicePrevOut(inv);
    const prevAdv = invoicePrevAdv(inv);
    const net = Number(inv?.netTotal || 0);
    const apiTotalToPay = Number(inv?.totalAmountToPay ?? 0);
    if (prevOut <= 0 && prevAdv <= 0 && (inv?.totalAmountToPay == null || apiTotalToPay === net)) return net;
    if (inv?.totalAmountToPay != null && prevOut <= 0 && prevAdv <= 0) return apiTotalToPay;
    return invoiceAccountSummary({
      ...inv,
      previousOutstandingBalance: prevOut || inv?.previousOutstandingBalance,
      previousAdvanceBalance: Number(inv?.previousAdvanceBalance || 0) || prevAdv,
    }).totalToPay;
  };

  const urgentTotalValue = useMemo(
    () => urgentAddedInvoices.reduce((sum, inv) => sum + invoicePayable(inv), 0),
    [urgentAddedInvoices]
  );

  const selectedRejectedRecords = useMemo(
    () => rejectedReturnState.records.filter(r => (form.rejectedReturnIds || []).some(id => String(id) === String(r.id))),
    [rejectedReturnState.records, form.rejectedReturnIds]
  );

  const rejectedReturnTotalValue = useMemo(
    () => selectedRejectedRecords.reduce((sum, r) => sum + rejectedReturnValue(r), 0),
    [selectedRejectedRecords]
  );

  const handleAddSpecialInvoice = (inv) => {
    const idStr = String(inv.id);
    const nextSet = new Set([...specialInvoiceIds, idStr]);
    setSpecialInvoiceIds(nextSet);
    setForm(previous => ({
      ...previous,
      specialInvoiceIds: Array.from(nextSet).map(Number),
    }));
    setErrors(previous => ({ ...previous, invoices: '' }));
  };

  const handleRemoveSpecialInvoice = (id) => {
    const idStr = String(id);
    const nextSet = new Set(specialInvoiceIds);
    nextSet.delete(idStr);
    setSpecialInvoiceIds(nextSet);
    setForm(previous => ({
      ...previous,
      specialInvoiceIds: Array.from(nextSet).map(Number),
    }));
  };

  const totalSelectedAmount = useMemo(
    () => picked.reduce((sum, invoice) => sum + invoicePayable(invoice), 0),
    [picked]
  );
  const totalTripInvoiceCount = picked.length + (pickup ? 0 : urgentAddedInvoices.length);
  const totalTripAmount = totalSelectedAmount + (pickup ? 0 : urgentTotalValue);

  const handleViewInvoice = async (invoice, event) => {
    if (event && event.stopPropagation) event.stopPropagation();
    try {
      const res = await salesApi.getById(invoice.publicId || invoice.id);
      setViewingInvoice({ ...invoice, ...(res.data?.data || res.data) });
    } catch {
      setViewingInvoice(invoice);
    }
  };

  const handleRemoveInvoiceFromPickup = (id) => {
    change(
      'selectedInvoiceIds',
      (form.selectedInvoiceIds || []).filter(existingId => String(existingId) !== String(id))
    );
  };

  const submit = event => {
    event.preventDefault();
    if (busy) return;
    if (pickup) {
      const next = pickupErrors(form);
      setErrors(next);
      if (!Object.keys(next).length) onSave(event, {isDraft:false,specialInvoiceIds:[]});
      return;
    }
    const next = {};
    for (const key of ['routeId', 'vehicleId', 'driverId', 'assistantStaffId']) {
      if (!form[key]) next[key] = 'Required';
    }
    if (form.driverId && String(form.driverId) === String(form.assistantStaffId)) {
      next.assistantStaffId = 'Choose a different staff member.';
    }
    const nowLimit = currentBusinessDateTime();
    const plannedDepErr = scheduleDateTimeError(form.plannedDeparture, 'Planned departure', { required: true });
    if (plannedDepErr) next.plannedDeparture = plannedDepErr;
    const plannedArrErr = scheduleDateTimeError(form.plannedArrival, 'Planned arrival');
    if (plannedArrErr) next.plannedArrival = plannedArrErr;
    const normalizedDep = normalizeScheduleDateTime(form.plannedDeparture);
    const normalizedArr = normalizeScheduleDateTime(form.plannedArrival);
    if (!next.plannedDeparture && normalizedDep && (!editingScheduled || normalizedDep !== initialDeparture) && normalizedDep < nowLimit) {
      next.plannedDeparture = 'Cannot be in the past.';
    }
    if (!next.plannedArrival && normalizedArr && (!editingScheduled || normalizedArr !== initialArrival) && normalizedArr < nowLimit) {
      next.plannedArrival = 'Cannot be in the past.';
    } else if (!next.plannedDeparture && !next.plannedArrival && normalizedDep && normalizedArr && normalizedArr <= normalizedDep) {
      next.plannedArrival = 'Must be after planned departure.';
    }
    if (!next.plannedDeparture && form.vehicleId && (!selectedVehicle || selectedVehicle.disabled)) {
      next.vehicleId = selectedVehicle?.error || 'Vehicle is unavailable.';
    }
    if (!next.plannedDeparture && form.driverId && hasOverlappingTripForStaff(deliveries, form.driverId, normalizedDep, normalizedArr, form?.id)) {
      next.driverId = 'Staff busy in this window.';
    }
    if (!next.plannedDeparture && form.assistantStaffId && hasOverlappingTripForStaff(deliveries, form.assistantStaffId, normalizedDep, normalizedArr, form?.id)) {
      next.assistantStaffId = 'Staff busy in this window.';
    }
    if (!form.selectedInvoiceIds.length && specialInvoiceIds.size === 0) {
      next.invoices = 'Select at least one invoice.';
    }
    setErrors(next);
    if (!Object.keys(next).length) onSave(event, { isDraft: false, specialInvoiceIds: Array.from(specialInvoiceIds).map(Number) });
  };

  const submitDraft = event => {
    if (event) event.preventDefault();
    if (busy) return;
    if (pickup) {
      const next = pickupErrors(form, true);
      if (!form.pickupName?.trim() && !form.pickupNic?.trim() && !form.pickupVehicleNumber?.trim() && !form.notes?.trim() && !form.selectedInvoiceIds?.length) next.notes = 'Fill at least one pickup detail before saving a draft.';
      setErrors(next);
      if (!Object.keys(next).length) onSave(event, {isDraft:true,specialInvoiceIds:[]});
      return;
    }
    if(form.driverId && String(form.driverId)===String(form.assistantStaffId)){
      setErrors({assistantStaffId:'Choose a different staff member.'});return;
    }
    const draftDep = normalizeScheduleDateTime(form.plannedDeparture);
    const draftArr = normalizeScheduleDateTime(form.plannedArrival);
    if (draftDep && draftArr && draftArr <= draftDep) {
      setErrors({ plannedArrival: 'Must be after planned departure.' });
      return;
    }
    if (form.vehicleId && (!selectedVehicle || (selectedVehicle.disabled && selectedVehicle.error !== 'Vehicle busy in this window.'))) {
      setErrors({ vehicleId: selectedVehicle?.error || 'Vehicle is unavailable.' });
      return;
    }
    const hasAnyField = Boolean(
      form.pickupName?.trim() || form.pickupNic?.trim() || form.pickupVehicleNumber?.trim() ||
      form.routeId ||
      form.vehicleId ||
      form.driverId ||
      form.assistantStaffId ||
      form.plannedDeparture ||
      form.plannedArrival ||
      form.scheduledDate ||
      (form.notes && form.notes.trim()) ||
      (form.selectedInvoiceIds && form.selectedInvoiceIds.length > 0) ||
      specialInvoiceIds.size > 0 ||
      (form.rejectedReturnIds && form.rejectedReturnIds.length > 0)
    );
    if (!hasAnyField) {
      setErrors({ notes: 'Please fill at least one field to save a delivery draft.' });
      return;
    }
    setErrors({});
    onSave(event, { isDraft: true, specialInvoiceIds: Array.from(specialInvoiceIds).map(Number) });
  };

  return (
    <form
      className="grn-page grn-form delivery-workspace delivery-grn-workspace"
      aria-label={editing ? (pickup ? 'Edit pickup' : 'Edit delivery') : (pickup ? 'New pickup' : 'New delivery')}
      noValidate
      onSubmit={submit}
      style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, height: '100%', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' }}
    >
      {/* GRN-Style Workstation Header */}
      <div
        className="delivery-workspace-header"
        style={{
          padding: '12px 20px',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: '#ffffff',
          flexShrink: 0,
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              backgroundColor: '#e0f2fe',
              color: '#0284c7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Truck size={20} />
          </div>
          <div>
            <h2 className="erp-dialog-title" style={{ color: '#0f172a', margin: 0, fontSize: 'var(--erp-text-section)', fontWeight: 700 }}>
              {editing
                ? `${pickup ? 'Edit Pickup' : 'Edit Delivery'}${form.deliveryNumber ? ` · ${form.deliveryNumber}` : ''}`
                : (pickup ? 'Customer Pickup' : 'New Delivery')}
            </h2>
            <p style={{ fontSize: 'var(--erp-text-small)', color: '#64748b', margin: '1px 0 0 0' }}>
              {pickup ? 'Record the person collecting the order and select their invoices.' : 'Dispatch workstation — assign route, vehicle, delivery crew & load pending invoices'}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close delivery editor"
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#64748b',
            }}
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* GRN-Style Workstation Body */}
      <div className="grn-form-body delivery-form-body" style={{ padding: '12px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <div className="grn-form-content" style={{ display: 'flex', flex: 1, minHeight: 0, gap: '12px' }}>
          <div
            className="grn-workspace delivery-workspace-grid"
            style={{
              display: 'grid',
              gap: '12px',
              flex: 1,
              minHeight: 0,
            }}
          >
            {/* Left Workstation Column: Configuration & Assignment Card */}
            <div
              className="grn-entry delivery-entry"
              style={{
                padding: '10px 12px',
                borderRadius: '10px',
                background: '#f5f9ff',
                border: '1px solid #dbeafe',
                boxShadow: 'none',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                overflowY: 'visible',
              }}
            >
              {pickup && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', borderBottom: '1px solid #dbeafe', paddingBottom: '6px' }}>
                  <span style={{ fontSize: 'var(--erp-text-body)', fontWeight: 700, color: '#1e3a8a' }}>
                    Pickup details
                  </span>
                </div>
              )}

              {pickup ? <PickupDetailsFields form={form} errors={errors} busy={busy} onChange={change}/> : <>
              {/* Line 1: Delivery route in one row */}
              <div className="delivery-assignment-field">
                <SearchableSelect
                  label="Delivery route *"
                  ariaLabel="Delivery route"
                  placeholder="Search route"
                  value={form.routeId}
                  disabled={busy || routeLocked}
                  required
                  fieldError={errors.routeId}
                  title={routeLocked ? 'Remove added invoices to change route' : 'Delivery route'}
                  emptyMessage="No active delivery routes found."
                  options={availableRoutes.map(row => ({
                    value: row.id,
                    label: row.routeName,
                    subLabel: row.area || '',
                  }))}
                  onChange={value => change('routeId', value)}
                />
                {routeLocked && <small className="delivery-route-locked-note" style={{ color: '#0369a1', fontSize: '10px', lineHeight: 1.2, fontWeight: 500, display: 'block', marginTop: '1px' }}>Remove added invoices to change route.</small>}
              </div>

              {/* Line 2: Planned departure and planned arrival in one line */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: 'var(--erp-text-caption)', fontWeight: 600, color: '#475569' }}>
                  <span className="delivery-field-label-row">
                    <span>Planned departure *</span>
                    {errors.plannedDeparture && <small className="delivery-field-inline-error" role="alert">{errors.plannedDeparture}</small>}
                  </span>
                  <DatePicker ariaLabel="Planned departure" dialogTitle="Planned departure" timeLabel="Planned departure time" value={form.plannedDeparture} onChange={value=>change('plannedDeparture',value)} disabled={busy} required includeTime shortYear minDateTime={nowBusiness} placeholder="Select date and time"/>
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: 'var(--erp-text-caption)', fontWeight: 600, color: '#475569' }}>
                  <span className="delivery-field-label-row">
                    <span>Planned arrival</span>
                    {errors.plannedArrival && <small className="delivery-field-inline-error" role="alert">{errors.plannedArrival}</small>}
                  </span>
                  <DatePicker ariaLabel="Planned arrival" dialogTitle="Planned arrival" timeLabel="Planned arrival time" value={form.plannedArrival} onChange={value=>change('plannedArrival',value)} disabled={busy} includeTime shortYear minDateTime={minArrivalDateTime} referenceDateTime={depNormForMin} placeholder="Select date and time"/>
                </label>
              </div>

              {/* Line 3: Vehicle in one row */}
              <div className="delivery-assignment-field">
                <SearchableSelect
                  label="Vehicle *"
                  ariaLabel="Vehicle"
                  placeholder="Search vehicle"
                  value={form.vehicleId}
                  disabled={busy}
                  required
                  fieldError={errors.vehicleId}
                  emptyMessage="No matching vehicles found."
                  options={vehicleOptions}
                  onChange={value => change('vehicleId', value)}
                />
              </div>

              {/* Line 4 & 5: Driver and delivery assistant each on a separate full-width row */}
              <div className="delivery-assignment-field">
                <StaffSearch portal codePosition="below" staff={employees.filter(staff=>String(staff.id)!==String(form.assistantStaffId))} getConflict={getStaffConflict} value={form.driverId} onChange={value=>change('driverId',value)} disabled={busy} label="Driver *" ariaLabel="Driver" showDetails={false} placeholder="Search driver" fieldError={errors.driverId}/>
              </div>
              <div className="delivery-assignment-field">
                <StaffSearch portal codePosition="below" staff={employees.filter(staff=>String(staff.id)!==String(form.driverId))} getConflict={getStaffConflict} value={form.assistantStaffId} onChange={value=>change('assistantStaffId',value)} disabled={busy} label="Delivery assistant *" ariaLabel="Delivery assistant" showDetails={false} placeholder="Search delivery assistant" fieldError={errors.assistantStaffId}/>
              </div>

              {/* Line 6: Remarks / notes in one row */}
              <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: 'var(--erp-text-caption)', fontWeight: 600, color: '#475569' }}>
                <span className="delivery-field-label-row">
                  <span>Remarks / notes</span>
                  {errors.notes && <small className="delivery-field-inline-error" role="alert">{errors.notes}</small>}
                </span>
                <textarea
                  className="erp-field"
                  aria-label="Delivery notes"
                  name="notes"
                  maxLength={5000}
                  rows={2}
                  value={form.notes}
                  disabled={busy}
                  onChange={event => change('notes', event.target.value)}
                  style={{ height: '1.8cm', minHeight: '1.8cm', padding: '6px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', resize: 'none' }}
                />
              </label>
              </>}
            </div>

            {/* Right Workstation Column: Invoices to Load Table */}
            <div
              className="grn-items delivery-items"
              style={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}
            >
              <DeliveryInvoicePicker
                specialInvoiceIds={form.specialInvoiceIds || []}
                invoices={availableInvoices}
                picked={picked}
                busy={busy}
                pickup={pickup}
                onUrgent={() => setShowSpecialModal(true)}
                onRejectedReturns={!pickup ? () => setShowRejectedModal(true) : undefined}
                rejectedReturnCount={selectedRejectedRecords.length}
                rejectedReturnValue={rejectedReturnTotalValue}
                availableRejectedCount={rejectedReturnState.records.length}
                urgentCount={urgentAddedInvoices.length}
                urgentValue={urgentTotalValue}
                onView={handleViewInvoice}
                onAdd={invoice => {
                  if (!pickup && (!isInvoiceOnSelectedRoute(invoice) || specialInvoiceIds.has(String(invoice.id)))) return;
                  if (!(form.selectedInvoiceIds || []).some(id => String(id) === String(invoice.id))) {
                    change('selectedInvoiceIds', [...(form.selectedInvoiceIds || []), invoice.id]);
                  }
                }}
                onRemove={id => handleRemoveInvoiceFromPickup(id)}
              />
              {errors.invoices && <small style={{ color: '#e11d48', fontSize: 'var(--erp-text-caption)', marginTop: '4px' }}>{errors.invoices}</small>}


            </div>

            {/* Bottom Pinned Action Bar */}
            <div
              className="grn-form-actions"
              style={{
                padding: '10px 16px',
                borderTop: '1px solid #e2e8f0',
                backgroundColor: '#ffffff',
                display: 'flex',
                justifyContent: 'flex-end',
                alignItems: 'center',
                flexShrink: 0,
                flexWrap: 'wrap',
                gap: '12px',
                borderRadius: '0 0 10px 10px',
              }}
            >
              <div style={{ fontSize: 'var(--erp-text-small)', color: '#475569' }}>
                <span>
                  <strong>{totalTripInvoiceCount}</strong> invoice{totalTripInvoiceCount === 1 ? '' : 's'} selected
                  {!pickup && urgentAddedInvoices.length > 0 ? ` (${picked.length} route + ${urgentAddedInvoices.length} urgent)` : ''}
                  {' '}· Total: <strong style={{ color: '#0284c7' }}>LKR {totalTripAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                </span>
              </div>
              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  className="erp-button"
                  type="button"
                  disabled={busy}
                  onClick={onClose}
                  style={{
                    padding: '8px 16px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#475569',
                    cursor: 'pointer',
                    borderRadius: '6px',
                  }}
                >
                  Cancel
                </button>
                {!editingScheduled && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={submitDraft}
                  style={{
                    padding: '8px 18px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    background: '#f8fafc',
                    color: '#334155',
                    fontSize: 'var(--erp-text-button)',
                    fontWeight: 600,
                    cursor: busy ? 'not-allowed' : 'pointer',
                    boxShadow: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    transition: 'all 0.15s ease',
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#f1f5f9'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = '#f8fafc'; }}
                >
                  Save as Draft
                </button>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  style={{
                    padding: '8px 20px',
                    borderRadius: '6px',
                    border: 'none',
                    background: '#0284c7',
                    color: '#ffffff',
                    fontSize: 'var(--erp-text-button)',
                    fontWeight: 700,
                    cursor: busy ? 'not-allowed' : 'pointer',
                    boxShadow: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <CheckCircle size={16} />
                  {busy ? 'Saving...' : pickup ? (editingScheduled ? 'Save Changes' : 'Confirm Pickup') : editingScheduled ? 'Save Changes' : editing ? 'Schedule Delivery' : 'Create Delivery'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Urgent Invoices Modal */}
      {showSpecialModal && (
        <div
          className="modal-backdrop delivery-dialog delivery-picker-modal-backdrop"
          onClick={() => !busy && setShowSpecialModal(false)}
        >
          <section
            className="glass-modal delivery-picker-modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Add Urgent Invoices Modal"
            onClick={e => e.stopPropagation()}
            onKeyDown={e => {
              if (e.key === 'Escape' && !busy) {
                e.stopPropagation();
                setShowSpecialModal(false);
              }
            }}
          >
            <header className="delivery-picker-modal-header">
              <div className="delivery-picker-modal-title-group">
                <div className="delivery-picker-modal-icon tone-amber" aria-hidden="true">
                  <Zap size={18} />
                </div>
                <div>
                  <div className="delivery-picker-modal-heading-row">
                    <h2 className="erp-dialog-title">Urgent Invoices</h2>
                    <StatusBadge status="URGENT" label="Priority / Off-Route" />
                  </div>
                  <p>Search off-route customer invoices, select one from the dropdown, and click Add.</p>
                </div>
              </div>
              <button
                type="button"
                className="purchase-inspection-close"
                aria-label="Close urgent invoice modal"
                disabled={busy}
                onClick={() => setShowSpecialModal(false)}
              >
                <X size={18} />
              </button>
            </header>

            <div className="delivery-picker-modal-search">
              <PickerSearchAddBar
                items={urgentCandidateInvoices}
                matchesItem={(inv, text) => [inv.invoiceNumber, inv.customerName, inv.customerCode, inv.customerAddress, inv.address]
                  .some(v => String(v || '').toLowerCase().includes(text.trim().toLowerCase()))}
                formatSelected={inv => [inv.invoiceNumber, inv.customerName].filter(Boolean).join(' — ')}
                renderLeft={inv => (
                  <>
                    <strong className="delivery-picker-result-code">{inv.invoiceNumber}</strong>
                    <small>{inv.invoiceDate || '—'}</small>
                  </>
                )}
                renderRight={inv => (
                  <>
                    <strong>{inv.customerName || '—'}</strong>
                    <small>{inv.customerAddress || inv.address || '—'}</small>
                  </>
                )}
                onAddItem={inv => handleAddSpecialInvoice(inv)}
                placeholder="Search urgent invoice"
                ariaLabel="Search urgent invoices"
                listboxAriaLabel="Urgent invoice search results"
                addAriaLabel="Add urgent invoice to table"
                emptyText={form.routeId ? 'No matching other-route invoices available.' : 'No matching pending invoices available.'}
                disabled={busy}
                autoFocus
              />
            </div>

            <div className="erp-table-frame erp-table-scroll delivery-picker-modal-table-wrap">
              <table className={`glass-table erp-table delivery-picker-modal-table${!urgentAddedInvoices.length ? ' sales-table-is-empty' : ''}`} style={{ margin: 0, minWidth: '600px', width: '100%' }}>
                <thead>
                  <tr>
                    <th className="erp-table-heading">Invoice Number</th>
                    <th className="erp-table-heading">Customer / Address</th>
                    <th className="erp-table-heading">Date</th>
                    <th className="grn-number erp-table-heading">Total to Pay (LKR)</th>
                    <th className="grn-number erp-table-heading erp-table-actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {urgentAddedInvoices.map(inv => {
                    const prevOut = invoicePrevOut(inv);
                    const prevAdv = invoicePrevAdv(inv);
                    const payable = invoicePayable(inv);
                    const fmt = v => v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                    return (
                    <tr key={inv.id}>
                      <td className="erp-table-cell" style={{ whiteSpace: 'nowrap' }}>
                        <strong className="grn-product-code">{inv.invoiceNumber}</strong>
                      </td>
                      <td className="erp-table-cell">
                        <strong className="allocation-list-name">{inv.customerName || '—'}</strong>
                        <small>{[inv.customerCode, inv.customerAddress || inv.address].filter(Boolean).join(' · ') || '—'}</small>
                      </td>
                      <td className="erp-table-cell erp-table-date" style={{ whiteSpace: 'nowrap' }}>
                        {inv.invoiceDate || '—'}
                      </td>
                      <td className="grn-number erp-table-cell">
                        <div>{fmt(payable)}</div>
                        {prevOut > 0 && (
                          <small style={{ display: 'block', fontSize: '11px', fontWeight: 500, color: '#b45309' }}>
                            + Outst: LKR {fmt(prevOut)}
                          </small>
                        )}
                        {prevAdv > 0 && (
                          <small style={{ display: 'block', fontSize: '11px', fontWeight: 500, color: '#15803d' }}>
                            − Adv: LKR {fmt(prevAdv)}
                          </small>
                        )}
                      </td>
                      <td className="grn-number erp-table-cell erp-table-actions">
                        <div className="grn-row-actions">
                          <button
                            type="button"
                            className="erp-table-icon-action"
                            data-tone="danger"
                            aria-label={`Remove urgent invoice ${inv.invoiceNumber}`}
                            disabled={busy}
                            onClick={() => handleRemoveSpecialInvoice(inv.id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                  {urgentAddedInvoices.length === 0 && (
                    <SalesTableEmptyState
                      colSpan={5}
                      title="No urgent invoices added"
                      description="Search other-route invoices above, select from the dropdown, and click Add."
                    />
                  )}
                </tbody>
              </table>
            </div>

            <footer className="delivery-picker-modal-footer">
              <span className="delivery-picker-modal-footer-total">
                Total: <strong>LKR {urgentTotalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
              </span>
              <div className="delivery-picker-modal-footer-actions">
                <button
                  type="button"
                  className="erp-button erp-button-primary"
                  onClick={() => setShowSpecialModal(false)}
                >
                  Done
                </button>
              </div>
            </footer>
          </section>
        </div>
      )}

      {/* Rejected Sales Returns Modal */}
      {!pickup && (
        <RejectedReturnModal
          open={showRejectedModal}
          records={rejectedReturnState.records}
          selectedIds={form.rejectedReturnIds || []}
          loading={rejectedReturnState.loading}
          error={rejectedReturnState.error}
          hasInvoices={rejectedReturnState.hasInvoices}
          disabled={busy}
          onRetry={rejectedReturnState.retry}
          onToggle={id => {
            const currentIds = form.rejectedReturnIds || [];
            const exists = currentIds.some(v => String(v) === String(id));
            handleRejectedIdsChange(
              exists ? currentIds.filter(v => String(v) !== String(id)) : [...currentIds, id]
            );
          }}
          onClear={() => handleRejectedIdsChange([])}
          onClose={() => setShowRejectedModal(false)}
        />
      )}
      {viewingInvoice && (
        <InvoiceViewModal
          invoice={viewingInvoice}
          onClose={() => setViewingInvoice(null)}
        />
      )}
    </form>
  );
}
