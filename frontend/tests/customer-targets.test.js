import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { Window } from 'happy-dom';
import { createServer } from 'vite';

test('target-only roles can view or manage ranges without customer creation access', async () => {
  const window = new Window();
  Object.assign(globalThis, {
    window,
    document: window.document,
    localStorage: window.localStorage,
    CustomEvent: window.CustomEvent,
    Event: window.Event,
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

    let rangeSets = [
      {
        id: 1,
        setCode: 'RNG-2026-000001',
        isActive: true,
        status: 'ACTIVE',
        tierCount: 1,
        activeCustomerCount: 5,
        tiers: [
          {
            id: 2,
            rangeCode: 'RANGE_1',
            name: 'Range 1',
            minSpend: 50000,
            displayOrder: 1,
            isActive: true,
            customerCount: 5,
            description: 'Starter monthly tier',
          },
        ],
      },
      {
        id: 2,
        setCode: 'RNG-2026-000002',
        isActive: false,
        status: 'INACTIVE',
        tierCount: 2,
        activeCustomerCount: 0,
        tiers: [
          {
            id: 3,
            rangeCode: 'RANGE_1',
            name: 'Range 1',
            minSpend: 60000,
            displayOrder: 1,
            isActive: false,
            customerCount: 0,
            description: 'Alternate tier 1',
          },
          {
            id: 4,
            rangeCode: 'RANGE_2',
            name: 'Range 2',
            minSpend: 180000,
            displayOrder: 2,
            isActive: false,
            customerCount: 0,
            description: 'Alternate tier 2',
          },
        ],
      },
    ];
    let deletedCall = null;
    const createdSetPayloads = [];
    const updatedSetPayloads = [];
    const activatedIds = [];

    apis.customerMonthlyRangeApi.getRangeSets = async () => ({ data: rangeSets });
    apis.customerMonthlyRangeApi.getAllRanges = async () => {
      const active = rangeSets.find((s) => s.isActive);
      return {
        data: active
          ? [{ id: 1, rangeCode: 'RANGE_0', name: 'Range 0', minSpend: 0, displayOrder: 0, isActive: true }, ...active.tiers]
          : [{ id: 1, rangeCode: 'RANGE_0', name: 'Range 0', minSpend: 0, displayOrder: 0, isActive: true }],
      };
    };
    apis.customerMonthlyRangeApi.createRangeSet = async (payload) => {
      createdSetPayloads.push(payload);
      const nextId = rangeSets.reduce((max, s) => Math.max(max, Number(s.id || 0)), 0) + 1;
      const isDraft = Boolean(payload?.draft);
      const created = {
        id: nextId,
        setCode: `RNG-2026-${String(nextId).padStart(6, '0')}`,
        name: payload?.name || null,
        isActive: false,
        draft: isDraft,
        status: isDraft ? 'DRAFT' : 'INACTIVE',
        tierCount: payload.tiers.length,
        activeCustomerCount: 0,
        tiers: payload.tiers.map((t, idx) => ({
          id: 100 + nextId * 10 + idx,
          rangeCode: `RANGE_${idx + 1}`,
          name: `Range ${idx + 1}`,
          minSpend: t.minSpend,
          displayOrder: idx + 1,
          isActive: false,
          draft: isDraft,
          description: t.description || '',
        })),
      };
      rangeSets = [...rangeSets, created];
      return { data: created };
    };
    apis.customerMonthlyRangeApi.updateRangeSet = async (id, payload) => {
      updatedSetPayloads.push({ id, payload });
      const isDraft = Boolean(payload?.draft);
      let updated = null;
      rangeSets = rangeSets.map((s) => {
        if (s.id !== id) return s;
        const active = !isDraft && Boolean(s.isActive);
        updated = {
          ...s,
          name: payload?.name ?? s.name,
          draft: isDraft,
          isActive: active,
          status: isDraft ? 'DRAFT' : active ? 'ACTIVE' : 'INACTIVE',
          tierCount: payload.tiers.length,
          tiers: payload.tiers.map((t, idx) => ({
            id: 200 + idx,
            rangeCode: `RANGE_${idx + 1}`,
            name: `Range ${idx + 1}`,
            minSpend: t.minSpend,
            displayOrder: idx + 1,
            isActive: active,
            draft: isDraft,
            description: t.description || '',
          })),
        };
        return updated;
      });
      return { data: updated };
    };
    apis.customerMonthlyRangeApi.activateRangeSet = async (id, reason) => {
      activatedIds.push({ id, reason });
      rangeSets = rangeSets.map((s) => ({
        ...s,
        isActive: s.id === id,
        status: s.id === id ? 'ACTIVE' : 'INACTIVE',
        statusReason: s.id === id ? reason : s.statusReason,
      }));
      return { data: rangeSets.find((s) => s.id === id) };
    };
    let deactivatedPayload = null;
    apis.customerMonthlyRangeApi.deactivateRangeSet = async (id, reason) => {
      deactivatedPayload = { id, reason };
      rangeSets = rangeSets.map((s) =>
        s.id === id ? { ...s, isActive: false, status: 'INACTIVE', statusReason: reason } : s
      );
      return { data: rangeSets.find((s) => s.id === id) };
    };
    apis.recycleBinApi.delete = async (type, id, reason) => {
      deletedCall = { type, id, reason };
      rangeSets = rangeSets.filter((s) => s.id !== id);
      return { data: null };
    };

    localStorage.setItem(
      'nbh_token',
      `test.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.sig`
    );
    let permission = 'CUSTOMER_TARGET_VIEW';
    apis.authApi.getMe = async () => ({
      data: { username: 'target-staff', roles: ['ROLE_TARGET'], permissions: [permission] },
    });
    const { default: CustomersHub } = await server.ssrLoadModule('/src/views/CustomersHub.jsx');
    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { customerTargetApi } = await server.ssrLoadModule('/src/api/apiClient.js');

    assert.ok(customerTargetApi, 'customerTargetApi should be exported');
    assert.equal(typeof customerTargetApi.getAll, 'function');
    assert.equal(typeof customerTargetApi.getCustomerProgress, 'function');
    assert.equal(typeof customerTargetApi.create, 'function');
    assert.equal(typeof customerTargetApi.update, 'function');
    assert.equal(typeof customerTargetApi.toggleActive, 'function');

    await act(async () =>
      root.render(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            ToastProvider,
            null,
            React.createElement(CustomersHub, { activeSubTab: 'targets' })
          )
        )
      )
    );
    const button = (label) =>
      [...host.querySelectorAll('button')].find((element) => element.textContent.trim().startsWith(label));
    const rangeTab = host.querySelector('.erp-tab[data-active="true"]');
    assert.ok(rangeTab.textContent.includes('Range & Targets'));
    assert.equal(rangeTab.getAttribute('aria-haspopup'), null, 'Range & Targets is a direct tab without a dropdown');
    assert.equal(button('Customer List'), undefined, 'Target-only role has no customer list tab');
    assert.equal(button('New Customer'), undefined, 'Target-only role has no customer creation button');

    await act(async () => rangeTab.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true })));
    assert.equal(document.querySelector('.customers-range-nav-menu'), null, 'Hovering Range & Targets does not open a dropdown');
    assert.ok(host.querySelector('.range-tiers-toolbar'), 'Range & Targets opens setup directly');
    assert.deepEqual(
      [...host.querySelectorAll('.erp-tabs .erp-tab')].map((t) => t.textContent.trim()),
      ['Range & Targets', 'Customer Range'],
      'Customer Range tab sits directly after Range & Targets in main nav line'
    );
    assert.ok(host.querySelector('.range-tiers-toolbar [aria-label="Print Ranges Report (A4)"]'), 'Toolbar includes Print icon');
    assert.equal(button('Audit Trail'), undefined, 'Audit Trail button is removed from toolbar');
    assert.equal(button('Create Range'), undefined, 'View permission does not grant range creation');

    permission = 'CUSTOMER_TARGET_MANAGE';
    await act(async () => window.dispatchEvent(new window.Event('erp:roles_updated')));
    assert.equal(button('New Customer'), undefined, 'Target management permission still does not expose New Customer');
    assert.ok(button('Create Range'));
    assert.equal(button('Create Range').disabled, false);
    const searchClusterButtons = [
      ...host.querySelectorAll('.range-tiers-toolbar .employee-directory-toolbar-search-container > button'),
    ];
    assert.deepEqual(
      searchClusterButtons.map((b) => b.textContent.trim()),
      ['Create Range'],
      'Only Create Range action button sits beside search'
    );

    // Clicking Create Range opens full-page Create Range builder starting blank
    await act(async () => button('Create Range').click());
    assert.equal(host.querySelector('.customers-page')?.style.padding, '12px', 'Create Range matches Customer workspace padding');
    assert.ok(
      host.querySelector('.supplier-workspace-shell.customer-workspace-shell .allocation-workspace.supplier-editor.supplier-workspace.customer-editor.range-tier-editor'),
      'Create Range uses shared workspace shell and card theme'
    );
    assert.equal(host.querySelector('.modal-backdrop'), null, 'Create Range does not render inside a modal backdrop');
    assert.equal(host.querySelector('.erp-page-header'), null, 'Customers page header hides in Create Range workspace');
    assert.equal(host.querySelector('.erp-tabs'), null, 'Customers tabs hide in Create Range workspace');
    assert.ok(host.querySelector('#range-tier-editor-title').textContent.includes('Create Range'));
    assert.ok(host.querySelector('[data-testid="range-builder-empty"]'), 'Create Range starts blank before clicking +');
    assert.ok(host.querySelector('input[name="name"]'), 'Create Range includes Range Name input');
    assert.equal(host.querySelector('input[name="rangeCode"]'), null, 'Users cannot enter custom tier codes');

    // Add Range 1 and Range 2 with + icon (last added appears first without individual RANGE_1/2 codes), test validation & save as Inactive
    await act(async () => host.querySelector('[aria-label="Add first range"]').click());
    await act(async () => host.querySelector('[aria-label="Add range tier"]').click());
    const createdRows = [...host.querySelectorAll('.range-builder-row')];
    assert.ok(createdRows[0].textContent.includes('Range 2'), 'Last added range (Range 2) appears first');
    assert.ok(createdRows[1].textContent.includes('Range 1'), 'Range 1 appears after Range 2');
    assert.equal(createdRows[0].textContent.includes('RANGE_2'), false, 'Individual tier omits RANGE_2 code');
    assert.equal(createdRows[1].textContent.includes('RANGE_1'), false, 'Individual tier omits RANGE_1 code');
    assert.ok(host.querySelector('.range-summary-fixed'), 'Range summary section stays fixed');
    assert.ok(host.querySelector('.range-builder-list'), 'Range input list has scroll container');
    const setInputValue = (selector, val) => {
      const input = host.querySelector(selector);
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, val);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    };
    await act(async () => {
      setInputValue('input[name="name"]', 'Retail Targets 2026');
      setInputValue('input[name="tiers[0].minSpend"]', '100000');
      setInputValue('input[name="tiers[0].description"]', 'First tier');
      setInputValue('input[name="tiers[1].minSpend"]', '100000');
    });
    await act(async () => host.querySelector('button[type="submit"]').click());
    assert.equal(createdSetPayloads.length, 0, 'Duplicate/non-increasing threshold blocks save');
    assert.ok(host.textContent.includes('higher than Range 1'));

    await act(async () => {
      setInputValue('input[name="tiers[1].minSpend"]', '250000');
      setInputValue('input[name="tiers[1].description"]', 'Second tier');
    });
    await act(async () => host.querySelector('button[type="submit"]').click());
    assert.equal(createdSetPayloads.length, 1);
    assert.deepEqual(createdSetPayloads[0], {
      name: 'Retail Targets 2026',
      draft: false,
      tiers: [
        { minSpend: 100000, description: 'First tier' },
        { minSpend: 250000, description: 'Second tier' },
      ],
    });
    assert.ok(host.querySelector('.range-tiers-toolbar'), 'Saving returns to Range & Targets view');
    const rangeStatusTrigger = host.querySelector('[role="combobox"][aria-label="Range status filter"]');
    assert.ok(rangeStatusTrigger, 'Range status filter combobox renders');
    await act(async () => rangeStatusTrigger.click());
    const rangeStatusListbox = document.querySelector('[role="listbox"][aria-label="Range status filter options"]');
    assert.deepEqual(
      [...rangeStatusListbox.querySelectorAll('[role="option"]')].map((o) => o.getAttribute('data-value')),
      ['ALL', 'ACTIVE', 'INACTIVE', 'DRAFT'],
      'Range & Targets includes Customer List status filter options'
    );
    await act(async () => rangeStatusListbox.querySelector('[role="option"][data-value="ALL"]').click());

    // Verify Customer Group-style cards render active and inactive sets without Customers count on cards
    assert.ok(host.querySelector('.customer-group-cards'), 'Uses Customer Group card grid layout');
    const cards = [...host.querySelectorAll('.customer-group-card')];
    const activeCard = cards.find((c) => c.textContent.includes('RNG-2026-000001'));
    const inactiveCard = cards.find((c) => c.textContent.includes('RNG-2026-000002'));
    assert.ok(activeCard && inactiveCard);
    assert.equal(activeCard.textContent.toLowerCase().includes('customers'), false, 'Customer count is hidden on Range cards');
    assert.ok(activeCard.textContent.includes('View Range Details'));
    assert.ok(activeCard.querySelector('[aria-label="Delete RNG-2026-000001"][data-tone="danger"]'), 'Active range also shows Delete icon on card like Customer List');
    assert.equal(activeCard.querySelector('[aria-label="Deactivate RNG-2026-000001"]'), null, 'Active card omits status change icon');
    assert.equal(inactiveCard.querySelector('[aria-label="Activate RNG-2026-000002"]'), null, 'Inactive card omits status change icon');
    assert.ok(inactiveCard.querySelector('[aria-label="Delete RNG-2026-000002"][data-tone="danger"]'), 'Inactive range includes Delete action');

    // Open active details modal and verify Delete Range button shows there too (matching Customer List popup)
    await act(async () => activeCard.click());
    const activeDetailsPopup = host.querySelector('[role="dialog"][aria-label="Range details"]');
    assert.deepEqual(
      [...activeDetailsPopup.querySelectorAll('.purchase-inspection-detail-actions button')].map((b) => b.getAttribute('aria-label')),
      ['Edit Range', 'Deactivate Range', 'Delete Range'],
      'Active Range popup orders actions: Edit, Status Change, Delete'
    );
    await act(async () => activeDetailsPopup.querySelector('[aria-label="Close range details"]').click());

    // Open details modal (using GRN PurchaseInspectionModal layout) and test Delete -> Back -> Confirm Recycle Bin move
    await act(async () => inactiveCard.click());
    const detailsPopup = host.querySelector('[role="dialog"][aria-label="Range details"]');
    assert.ok(detailsPopup, 'Clicking card opens Range details popup');
    assert.deepEqual(
      [...detailsPopup.querySelectorAll('.purchase-inspection-detail-actions button')].map((b) => b.getAttribute('aria-label')),
      ['Edit Range', 'Activate Range', 'Delete Range'],
      'Inactive Range popup orders actions: Edit, Status Change, Delete'
    );
    assert.ok(detailsPopup.classList.contains('purchase-inspection') && detailsPopup.classList.contains('range-inspection'), 'Range details uses GRN-style PurchaseInspectionModal sizing and theme');
    assert.ok(detailsPopup.querySelector('.purchase-inspection-details-card'), 'Range details renders GRN header details card');
    assert.ok(detailsPopup.querySelector('.purchase-inspection-table-toolbar'), 'Range details renders GRN table toolbar with search & Print');
    assert.ok(detailsPopup.querySelector('.purchase-inspection-table'), 'Range details renders GRN scrollable table');
    const detailItems = [...detailsPopup.querySelectorAll('.purchase-inspection-details > div')];
    assert.deepEqual(
      detailItems.map((el) => el.querySelector('dt')?.textContent.trim()),
      ['Range code', 'Total levels', 'Threshold range', 'Customers (this month)', 'Status change reason'],
      'Range details header places Customers (this month) alongside Status change reason on row 2'
    );
    assert.equal(detailItems[3].classList.contains('purchase-inspection-detail-wide'), false, 'Customers (this month) occupies column 1 of row 2');
    assert.equal(detailItems[4].classList.contains('purchase-inspection-detail-wide'), true, 'Status change reason spans columns 2-3 alongside Customers (this month)');
    assert.equal(detailItems[1].textContent.includes('(+ Range 0)'), true, 'Total levels omits base wording');
    assert.ok(detailsPopup.textContent.includes('Range 0'));
    assert.equal(detailsPopup.querySelector('.purchase-inspection-table')?.textContent.includes('(Base)'), false);
    assert.ok(detailsPopup.textContent.includes('60,000.00'));
    await act(async () => detailsPopup.querySelector('[aria-label="Delete Range"]').click());
    const deleteDialog = host.querySelector('[role="dialog"][aria-label="Delete customer range"]');
    assert.ok(deleteDialog, 'Delete opens confirmation dialog');
    await act(async () => [...deleteDialog.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Back').click());
    assert.ok(host.querySelector('[role="dialog"][aria-label="Range details"]'), 'Cancelling delete keeps details popup open');
    await act(async () => detailsPopup.querySelector('[aria-label="Delete Range"]').click());
    const deleteConfirmDialog = host.querySelector('[role="dialog"][aria-label="Delete customer range"]');
    const reasonInput = deleteConfirmDialog.querySelector('input, textarea');
    await act(async () => {
      const proto = reasonInput.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(reasonInput, 'Set retired');
      reasonInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await act(async () => [...deleteConfirmDialog.querySelectorAll('button')].find((b) => b.textContent.includes('Move to recycle bin')).click());
    assert.deepEqual(deletedCall, { type: 'CUSTOMER_RANGE_SET', id: 2, reason: 'Set retired' });

    // Edit and Activate newly created inactive range set RNG-2026-000003
    const card3 = [...host.querySelectorAll('.customer-group-card')].find((c) => c.textContent.includes('RNG-2026-000003'));
    assert.ok(card3);
    await act(async () => card3.click());
    const details3 = host.querySelector('[role="dialog"][aria-label="Range details"]');
    await act(async () => details3.querySelector('[aria-label="Edit Range"]').click());
    assert.ok(host.querySelector('#range-tier-editor-title').textContent.includes('Edit Range'));
    await act(async () => host.querySelector('[aria-label="Add range tier"]').click());
    assert.ok(host.querySelectorAll('.range-builder-row')[0].textContent.includes('Range 3'), 'Newly added Range 3 renders at the top');
    assert.equal(host.querySelectorAll('.range-builder-row')[0].textContent.includes('RANGE_3'), false, 'Newly added tier omits RANGE_3 code');
    await act(async () => {
      setInputValue('input[name="tiers[2].minSpend"]', '400000');
      setInputValue('input[name="tiers[2].description"]', 'Third tier');
    });
    await act(async () => host.querySelector('button[type="submit"]').click());
    assert.equal(updatedSetPayloads.length, 1);
    assert.equal(updatedSetPayloads[0].payload.tiers.length, 3);

    // Open updated card details and activate via status change popup, verify reason shows in details, then deactivate via status change popup
    const updatedCard3 = [...host.querySelectorAll('.customer-group-card')].find((c) => c.textContent.includes('RNG-2026-000003'));
    await act(async () => updatedCard3.click());
    await act(async () => host.querySelector('[role="dialog"][aria-label="Range details"] [aria-label="Activate Range"]').click());
    const activateDialog = host.querySelector('[role="dialog"][aria-label="Change Customer Range status"]');
    assert.ok(activateDialog, 'Activate opens status change dialog');
    const activateReasonBox = activateDialog.querySelector('textarea[aria-label="Status change reason"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(activateReasonBox, 'Launching Q2 range targets');
      activateReasonBox.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await act(async () => activateDialog.querySelector('button[aria-label="Confirm status change"]').click());
    assert.deepEqual(activatedIds, [{ id: 3, reason: 'Launching Q2 range targets' }]);
    assert.ok(host.querySelector('[role="dialog"][aria-label="Range details"]').textContent.includes('Launching Q2 range targets'), 'Activation reason shows inside Range details popup');

    await act(async () => host.querySelector('[role="dialog"][aria-label="Range details"] [aria-label="Deactivate Range"]').click());
    const statusDialog = host.querySelector('[role="dialog"][aria-label="Change Customer Range status"]');
    assert.ok(statusDialog, 'Deactivate opens status change dialog');
    const statusReasonBox = statusDialog.querySelector('textarea[aria-label="Status change reason"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(statusReasonBox, 'Seasonal target ended');
      statusReasonBox.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await act(async () => statusDialog.querySelector('button[aria-label="Confirm status change"]').click());
    assert.deepEqual(deactivatedPayload, { id: 3, reason: 'Seasonal target ended' });

    const detailsAfterDeactivate = host.querySelector('[role="dialog"][aria-label="Range details"]');
    assert.ok(detailsAfterDeactivate.textContent.includes('Seasonal target ended'), 'Status change reason appears inside Range details popup');
    await act(async () => detailsAfterDeactivate.querySelector('[aria-label="Close range details"]').click());

    // Switching to Customer Range tab works cleanly
    const customerRangeTab = [...host.querySelectorAll('.erp-tabs .erp-tab')].find((b) => b.textContent.trim() === 'Customer Range');
    const rangeTargetsTab = [...host.querySelectorAll('.erp-tabs .erp-tab')].find((b) => b.textContent.trim() === 'Range & Targets');
    await act(async () => customerRangeTab.click());
    assert.ok(host.querySelector('.customer-range-toolbar'));
    await act(async () => rangeTargetsTab.click());
    assert.ok(host.querySelector('.range-tiers-toolbar'));
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'CustomEvent', 'Event', 'IS_REACT_ACT_ENVIRONMENT']) {
      delete globalThis[key];
    }
  }
});
