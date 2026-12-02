import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('new delivery schedule window unlocks same vehicle and staff after planned arrival and gates dispatch until planned departure passes', async () => {
  const window = new Window();
  Object.assign(globalThis, {
    window,
    document: window.document,
    localStorage: window.localStorage,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);

  const server = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  });

  try {
    const apis = await server.ssrLoadModule('/src/api/apiClient.js');
    for (const [name, api] of Object.entries(apis)) {
      if (name.endsWith('Api') && api && typeof api === 'object') {
        for (const method of Object.keys(api)) {
          if (typeof api[method] === 'function') api[method] = async () => ({ data: [] });
        }
      }
    }

    localStorage.setItem(
      'nbh_token',
      `test.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.sig`
    );
    apis.authApi.getMe = async () => ({
      data: { username: 'dispatcher', roles: ['ROLE_ADMIN'], permissions: ['DELIVERY_VIEW', 'DELIVERY_MANAGE'] },
    });

    const route = { id: 1, routeCode: 'R-01', routeName: 'Colombo North', isActive: true, status: 'ACTIVE', customerIds: [10] };
    const vehicle = { id: 5, vehicleNumber: 'WP-CAA-1001', model: 'Isuzu Truck', isActive: true, status: 'ON_DELIVERY', deliveryAssigned: true };
    const driver = { id: 11, fullName: 'Kasun Driver', employeeCode: 'EMP-11', isActive: true, approvalStatus: 'APPROVED' };
    const assistant = { id: 12, fullName: 'Nimal Helper', employeeCode: 'EMP-12', isActive: true, approvalStatus: 'APPROVED' };
    const pendingInvoice = { id: 201, invoiceNumber: 'INV-201', customerId: 10, customerName: 'North Customer', routeId: 1, netTotal: 1500 };

    const trips = [
      {
        id: 1,
        deliveryNumber: 'DEL-FUTURE-01',
        deliveryType: 'DELIVERY',
        routeId: 1,
        routeName: 'Colombo North',
        vehicleId: 5,
        vehicleNumber: 'WP-CAA-1001',
        driverId: 11,
        driverName: 'Kasun Driver',
        assistantStaffId: 12,
        assistantStaffName: 'Nimal Helper',
        scheduledDate: '2099-12-01',
        plannedDeparture: '2099-12-01T08:00:00',
        plannedArrival: '2099-12-01T14:00:00',
        status: 'SCHEDULED',
        invoices: [],
        totalAmount: 1000,
        totalInvoicesCount: 1,
      },
      {
        id: 2,
        deliveryNumber: 'DEL-PAST-02',
        deliveryType: 'DELIVERY',
        routeId: 1,
        routeName: 'Colombo North',
        vehicleId: 6,
        vehicleNumber: 'WP-CAA-1002',
        driverId: 13,
        driverName: 'Past Driver',
        assistantStaffId: 14,
        assistantStaffName: 'Past Helper',
        scheduledDate: '2026-10-10',
        plannedDeparture: '2026-10-10T08:00:00',
        plannedArrival: '2026-10-10T14:00:00',
        status: 'SCHEDULED',
        notes: 'Initial note',
        invoices: [],
        totalAmount: 1200,
        totalInvoicesCount: 1,
      },
    ];

    let createdPayload = null;
    let dispatchedCall = null;

    apis.default.get = async url => {
      if (url === '/users/lookup') return { data: [driver, assistant] };
      if (url === '/customers') return { data: [{ id: 10, customerCode: 'C-10', name: 'North Customer', routeId: 1, deliveryRouteId: 1 }] };
      return { data: [] };
    };
    apis.deliveryApi.search = async () => ({ data: trips });
    apis.deliveryApi.getPendingInvoices = async () => ({ data: [pendingInvoice] });
    apis.deliveryApi.create = async payload => {
      createdPayload = payload;
      return { data: { id: 3, deliveryNumber: 'DEL-NEW-03', ...payload, status: 'SCHEDULED', invoices: [pendingInvoice] } };
    };
    apis.deliveryApi.dispatch = async (id, payload) => {
      dispatchedCall = { id, payload };
      return { data: { ...trips.find(t => t.id === id), status: 'IN_TRANSIT', ...payload } };
    };
    apis.deliveryRouteApi.getAll = async () => ({ data: [route] });
    apis.vehicleApi.getAll = async () => ({ data: [vehicle] });

    const { default: DeliveryHub } = await server.ssrLoadModule('/src/views/DeliveryHub.jsx');
    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');

    await act(async () =>
      root.render(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(ToastProvider, null, React.createElement(DeliveryHub))
        )
      )
    );

    const button = text => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text);
    const setDateTimePicker = async (pickerLabel, targetTime) => {
      await act(async () => host.querySelector(`[aria-label="${pickerLabel}"]`).click());
      const year2099Btn = [...document.querySelectorAll('.date-range-popover .date-range-day:not(.outside-month)')];
      // First click Today to initialize date, or directly set hidden input if testing future month
      const container = host.querySelector(`[aria-label="${pickerLabel}"]`).parentElement;
      const hidden = container.querySelector('input[tabindex="-1"]');
      await act(async () => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(hidden, targetTime);
        hidden.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
      if (document.querySelector('.date-range-popover')) {
        await act(async () => document.querySelector('[aria-label="Close date picker"]').click());
      }
      assert.ok(year2099Btn !== undefined);
    };

    // 1. Open New Delivery, verify past days disabled on calendar, check duplicate labels removed, and verify overlap logic
    await act(async () => button('New Delivery').click());
    assert.ok(host.querySelector('[aria-label="Planned departure"]'));
    assert.ok(host.querySelector('[aria-label="Planned arrival"]'));
    assert.equal(host.querySelectorAll('.date-picker-container label').length, 0, 'DatePicker does not render duplicate labels inside DeliveryWorkspace');
    const entryEl = host.querySelector('.delivery-entry');
    assert.doesNotMatch(entryEl.textContent, /Trip Assignment/, 'Trip Assignment heading is removed for New Delivery');
    assert.equal(window.getComputedStyle(entryEl).overflowY, 'visible', 'Trip assignment panel has no vertical scrollbar');
    assert.equal(host.querySelector('textarea[aria-label="Delivery notes"]').style.height, '1.8cm', 'Remarks textarea height is 1.8cm');
    const entryChildren = [...host.querySelectorAll('.delivery-entry > *')];
    assert.ok(entryChildren[0].querySelector('[aria-label="Delivery route"]') && !entryChildren[0].querySelector('[aria-label="Vehicle"]'), 'Row 1: Delivery route alone');
    assert.ok(entryChildren[1].querySelector('[aria-label="Planned departure"]') && entryChildren[1].querySelector('[aria-label="Planned arrival"]'), 'Row 2: Planned departure & arrival together');
    assert.ok(entryChildren[2].querySelector('[aria-label="Vehicle"]') && !entryChildren[2].querySelector('[aria-label="Delivery route"]'), 'Row 3: Vehicle alone');
    assert.ok(entryChildren[3].querySelector('[aria-label="Driver"]') && !entryChildren[3].querySelector('[aria-label="Delivery assistant"]'), 'Row 4: Driver on separate row');
    assert.ok(entryChildren[4].querySelector('[aria-label="Delivery assistant"]') && !entryChildren[4].querySelector('[aria-label="Driver"]'), 'Row 5: Delivery assistant on separate row');
    assert.ok(entryChildren[5].querySelector('[aria-label="Delivery notes"]'), 'Row 6: Remarks / notes alone');

    // Old dates before today are disabled on Planned departure calendar, and 06:00 AM preset renders
    await act(async () => host.querySelector('[aria-label="Planned departure"]').click());
    assert.ok(
      [...document.querySelectorAll('[aria-label="Planned departure quick times"] button')].some(b => b.textContent === '06:00 AM'),
      'Planned departure includes 06:00 AM quick preset'
    );
    const pastDaysInDeparture = [...document.querySelectorAll('.date-range-popover .date-range-day:not(.outside-month)')]
      .filter(btn => btn.disabled);
    const todayDayBtn = document.querySelector('.date-range-popover .date-range-day[data-today="true"]');
    if (todayDayBtn && [...document.querySelectorAll('.date-range-popover .date-range-day:not(.outside-month)')].indexOf(todayDayBtn) > 0) {
      assert.ok(pastDaysInDeparture.length > 0, 'Past dates before today are disabled on Planned departure calendar');
    }
    await act(async () => document.querySelector('[aria-label="Close date picker"]').click());

    // Direct entry of a past planned departure is blocked with "Cannot be in the past."
    await setDateTimePicker('Planned departure', '2020-01-01T08:00');
    await act(async () => host.querySelector('[aria-label="Delivery route"]').click());
    await act(async () => [...document.querySelectorAll('[role="option"]')].find(el => el.textContent.includes('Colombo North')).click());
    await act(async () => host.querySelector('input[aria-label="Search delivery invoices"]').click());
    await act(async () => [...document.querySelectorAll('[aria-label="Invoice search results"] [role="option"]')].find(el => el.textContent.includes('INV-201')).click());
    await act(async () => host.querySelector('button[aria-label="Add to table"]').click());
    await act(async () => button('Create Delivery').click());
    assert.equal(createdPayload, null, 'Old planned departure cannot be submitted');
    assert.match(host.textContent, /Cannot be in the past\./);

    // Clicking Planned arrival opens at Planned departure's month, disables Today, supports Hour/Min/AM-PM & +2h preset, and blocks earlier times
    await setDateTimePicker('Planned departure', '2099-12-01T15:00');
    await act(async () => host.querySelector('[aria-label="Planned arrival"]').click());
    assert.equal(
      [...document.querySelectorAll('.date-range-popover footer button')].find(b => b.textContent.trim() === 'Today')?.disabled,
      true,
      'Today is disabled on Planned arrival when Planned departure is on a future date'
    );
    await act(async () => document.querySelector('.date-range-popover .date-range-day:not(.outside-month)').click());
    const arrivalHourBtn = document.querySelector('button[role="combobox"][aria-label="Planned arrival hour"]');
    const arrivalMinBtn = document.querySelector('button[role="combobox"][aria-label="Planned arrival minute"]');
    assert.ok(arrivalHourBtn, 'Filter-themed Hour dropdown renders for easy time selection');
    assert.ok(arrivalMinBtn, 'Filter-themed Minute dropdown renders for easy time selection');
    assert.ok(document.querySelector('[aria-label="Planned arrival AM/PM"]'), 'AM/PM toggle renders for easy time selection');
    await act(async () => arrivalHourBtn.click());
    assert.ok(document.querySelector('.date-picker-time-popup[style*="z-index: 2700"]'), 'Filter-themed hour options popup renders above DatePicker');
    await act(async () => [...document.querySelectorAll('[aria-label="Planned arrival hour options"] [role="option"]')].find(o => o.textContent.includes('06 PM')).click());
    assert.match(host.querySelector('[aria-label="Planned arrival"]').textContent, /06:00 PM|06:01 PM/, 'Selecting 06 PM via ERP FilterSelect updates Planned arrival');
    const arrivalPlus2hBtn = [...document.querySelectorAll('[aria-label="Planned arrival quick times"] button')].find(b => b.textContent === '+2h');
    assert.ok(arrivalPlus2hBtn, '+2h quick-offset preset renders on Planned arrival when departure is set');
    await act(async () => arrivalPlus2hBtn.click());
    assert.match(host.querySelector('[aria-label="Planned departure"]').textContent, /1 Dec 99 · 03:00 PM/, 'Planned departure displays 2-digit year and AM/PM time');
    assert.match(host.querySelector('[aria-label="Planned arrival"]').textContent, /1 Dec 99 · 05:00 PM/, '+2h preset sets Planned arrival to 05:00 PM with 2-digit year');
    const arrivalTimeInput = document.querySelector('[aria-label="Planned arrival time"]');
    assert.equal(arrivalTimeInput.min, '15:01');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(arrivalTimeInput, '13:00');
      arrivalTimeInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    assert.match(host.querySelector('[aria-label="Planned arrival"]').textContent, /03:01 PM/, 'Picker blocks arrival time <= planned departure');
    await act(async () => document.querySelector('[aria-label="Close date picker"]').click());

    // Overlapping departure (2099-12-01T11:00) keeps active trip's vehicle & staff unavailable
    await setDateTimePicker('Planned departure', '2099-12-01T11:00');
    await act(async () => host.querySelector('[aria-label="Vehicle"]').click());
    const busyVehicle = [...document.querySelectorAll('[role="option"]')].find(el => el.textContent.includes('WP-CAA-1001'));
    assert.ok(busyVehicle.disabled, 'The overlapping vehicle stays visible and cannot be selected');
    const [vehicleIdentity, vehicleAvailability] = busyVehicle.children;
    assert.equal(vehicleIdentity.querySelector('.purchase-result-name').textContent, 'WP-CAA-1001');
    assert.equal(vehicleIdentity.querySelector('small').textContent, 'Isuzu Truck');
    assert.equal(vehicleAvailability.querySelector('.erp-status-badge[data-status="ON_DELIVERY"]').textContent, 'On Delivery');
    assert.equal(vehicleAvailability.querySelector('small').textContent, 'ETA 1 Dec 99 · 14:00');
    assert.equal(vehicleAvailability.querySelector('small').title, 'Planned arrival 2099-12-01 14:00');
    await act(async () => host.querySelector('[aria-label="Driver"]').focus());
    const staffOption = name => [...document.querySelectorAll('[aria-label="Staff search results"] [role="option"]')]
      .find(option => option.textContent.includes(name));
    for (const name of ['Kasun Driver', 'Nimal Helper']) {
      const busyStaff = staffOption(name);
      assert.equal(busyStaff.disabled, true);
      assert.ok(busyStaff.querySelector('.erp-status-badge[data-status="ON_DELIVERY"]'));
      assert.match(busyStaff.textContent, /ETA 1 Dec 99 · 14:00/);
    }
    const driverField = host.querySelector('[aria-label="Driver"]');
    await act(async () => driverField.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    assert.equal(driverField.value, '', 'Enter cannot select a busy staff member');

    // Non-overlapping departure AFTER 2099-12-01T14:00 arrival makes same vehicle & crew available
    await setDateTimePicker('Planned departure', '2099-12-01T15:00');
    await setDateTimePicker('Planned arrival', '2099-12-01T13:00');

    // Select vehicle and crew and verify Planned arrival <= Planned departure is blocked
    await act(async () => host.querySelector('[aria-label="Vehicle"]').click());
    const availableVehicle = [...document.querySelectorAll('[role="option"]')].find(el => el.textContent.includes('WP-CAA-1001'));
    assert.equal(availableVehicle.disabled, false);
    assert.ok(availableVehicle.querySelector('.erp-status-badge[data-status="AVAILABLE"]'));
    assert.doesNotMatch(availableVehicle.textContent, /ETA|On Delivery/);
    await act(async () => availableVehicle.click());

    await act(async () => host.querySelector('[aria-label="Driver"]').focus());
    const availableDriver = staffOption('Kasun Driver');
    assert.equal(availableDriver.disabled, false);
    assert.ok(availableDriver.querySelector('.erp-status-badge[data-status="AVAILABLE"]'));
    assert.doesNotMatch(availableDriver.textContent, /ETA/);
    await act(async () => availableDriver.click());
    await act(async () => host.querySelector('[aria-label="Delivery assistant"]').focus());
    const availableAssistant = staffOption('Nimal Helper');
    assert.equal(availableAssistant.disabled, false);
    assert.ok(availableAssistant.querySelector('.erp-status-badge[data-status="AVAILABLE"]'));
    assert.doesNotMatch(availableAssistant.textContent, /ETA/);
    await act(async () => availableAssistant.click());

    await act(async () => button('Create Delivery').click());
    assert.equal(createdPayload, null, 'Planned arrival before planned departure is blocked');
    assert.match(host.textContent, /Must be after planned departure\./);

    // Fix planned arrival after planned departure and save
    await setDateTimePicker('Planned arrival', '2099-12-01T18:30');
    await act(async () => button('Create Delivery').click());
    assert.ok(createdPayload, 'Delivery creates cleanly for same vehicle and staff after earlier planned arrival');
    assert.equal(createdPayload.vehicleId, 5);
    assert.equal(createdPayload.driverId, 11);
    assert.equal(createdPayload.assistantStaffId, 12);
    assert.equal(createdPayload.plannedDeparture, '2099-12-01T15:00:00');
    assert.equal(createdPayload.plannedArrival, '2099-12-01T18:30:00');

    // 2. Open Dispatch Delivery workflow: future trip cannot dispatch, past trip dispatches with actual time & remarks
    await act(async () => button('Dispatch Delivery').click());
    const dispatchTable = host.querySelector('.delivery-dispatch-directory table[aria-label="Deliveries to dispatch"]');
    assert.ok(dispatchTable.closest('.erp-table-scroll')?.closest('.erp-table-frame'));
    assert.deepEqual([...dispatchTable.querySelectorAll('th')].map(header => header.textContent), [
      'Delivery number', 'Route', 'Vehicle', 'Driver / assistant', 'Departure date', 'Status', 'Remarks', 'Actions',
    ]);
    const rowByCode = code => [...host.querySelectorAll('tbody tr')].find(tr => tr.textContent.includes(code));
    const futureRow = rowByCode('DEL-FUTURE-01');
    assert.equal(futureRow.querySelector('.delivery-trip-contact > span').textContent, 'Kasun Driver');
    assert.equal(futureRow.querySelector('.delivery-trip-contact > small').textContent, 'Nimal Helper');
    assert.equal(futureRow.querySelector('.delivery-trip-departure > span').textContent, '2099-12-01');
    assert.match(futureRow.querySelector('.delivery-trip-departure > small').textContent, /08:00|8:00/);
    assert.equal(rowByCode('DEL-PAST-02').querySelector('.delivery-dispatch-remarks').title, 'Initial note');

    await act(async () => rowByCode('DEL-FUTURE-01').click());
    assert.equal(host.querySelector('[role="dialog"][aria-label="Dispatch delivery"]'), null, 'Dispatch dialog does not open before planned departure passes');
    assert.equal(dispatchedCall, null);

    await act(async () => rowByCode('DEL-PAST-02').click());
    const dispatchDialog = host.querySelector('[role="dialog"][aria-label="Dispatch delivery"]');
    assert.ok(dispatchDialog, 'Dispatch dialog opens once planned departure has passed');
    assert.ok(dispatchDialog.classList.contains('delivery-dispatch-dialog'));
    const transition = dispatchDialog.querySelector('[aria-label="Status transition"]');
    assert.deepEqual([...transition.querySelectorAll('small')].map(label => label.textContent), ['Current status', 'New status']);
    assert.equal(transition.querySelector(':scope > div:last-child > span').textContent, 'IN TRANSIT');
    assert.equal(transition.querySelector(':scope > div:last-child > .erp-status-badge').dataset.status, 'IN_TRANSIT');
    assert.equal(dispatchDialog.querySelector('.supplier-status-confirm').className, 'supplier-status-confirm');
    const actualDepInput = dispatchDialog.querySelector('input[aria-label="Departure time"]');
    const plannedArrivalInput = dispatchDialog.querySelector('input[aria-label="Planned arrival date and time"]');
    const remarksInput = dispatchDialog.querySelector('textarea[aria-label="Delivery status notes"]');
    assert.equal(remarksInput.closest('label').querySelector('span').textContent, 'Remarks');
    assert.equal(actualDepInput.value, '2026-10-10T08:00', 'Dispatch starts with the saved planned departure');
    assert.equal(plannedArrivalInput.value, '2026-10-10T14:00');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(actualDepInput, '2026-11-29T13:15');
      actualDepInput.dispatchEvent(new window.Event('input', { bubbles: true }));
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(plannedArrivalInput, '2026-11-29T16:00');
      plannedArrivalInput.dispatchEvent(new window.Event('input', { bubbles: true }));
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(remarksInput, 'Loaded and left depot');
      remarksInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await act(async () => dispatchDialog.querySelector('.supplier-status-confirm').click());
    assert.equal(dispatchedCall?.id, 2);
    assert.equal(dispatchedCall?.payload?.departureTime, '2026-11-29T13:15:00');
    assert.equal(Object.hasOwn(dispatchedCall.payload, 'plannedDeparture'), false);
    assert.equal(dispatchedCall?.payload?.plannedArrival, '2026-11-29T16:00:00');
    assert.equal(dispatchedCall?.payload?.notes, 'Loaded and left depot');
  } finally {
    await act(async () => new Promise(resolve => setTimeout(resolve, 5100)));
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});
