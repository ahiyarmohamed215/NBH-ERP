import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('CustomerMonthlyRangeHub and customerMonthlyRangeApi test suite', async () => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  });

  try {
    const { customerMonthlyRangeApi } = await server.ssrLoadModule('/src/api/apiClient.js');
    const { default: CustomerMonthlyRangeHub } = await server.ssrLoadModule('/src/views/CustomerMonthlyRangeHub.jsx');
    const { default: CustomersHub } = await server.ssrLoadModule('/src/views/CustomersHub.jsx');
    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');

    // 1. Check all API methods are properly exported
    assert.ok(customerMonthlyRangeApi, 'customerMonthlyRangeApi should be exported');
    assert.equal(typeof customerMonthlyRangeApi.getAllRanges, 'function');
    assert.equal(typeof customerMonthlyRangeApi.getRangeSets, 'function');
    assert.equal(typeof customerMonthlyRangeApi.getRangeSet, 'function');
    assert.equal(typeof customerMonthlyRangeApi.createRangeSet, 'function');
    assert.equal(typeof customerMonthlyRangeApi.updateRangeSet, 'function');
    assert.equal(typeof customerMonthlyRangeApi.activateRangeSet, 'function');
    assert.equal(typeof customerMonthlyRangeApi.deactivateRangeSet, 'function');
    assert.equal(typeof customerMonthlyRangeApi.createRange, 'function');
    assert.equal(typeof customerMonthlyRangeApi.updateRange, 'function');
    assert.equal(customerMonthlyRangeApi.toggleStatus, undefined, 'toggleStatus endpoint helper is removed');
    assert.equal(typeof customerMonthlyRangeApi.getAuditTrail, 'function');
    assert.equal(typeof customerMonthlyRangeApi.getCustomerProgress, 'function');
    assert.equal(typeof customerMonthlyRangeApi.getCustomerHistory, 'function');
    assert.equal(typeof customerMonthlyRangeApi.getMyTargets, 'function');
    assert.equal(typeof customerMonthlyRangeApi.getNearTargets, 'function');
    assert.equal(typeof customerMonthlyRangeApi.getManagerDashboard, 'function');
    assert.equal(typeof customerMonthlyRangeApi.getStaffPerformance, 'function');
    assert.equal(typeof customerMonthlyRangeApi.assignStaff, 'function');
    assert.equal(typeof customerMonthlyRangeApi.syncMonth, 'function');

    // 2. Render CustomerMonthlyRangeHub dashboard
    const hubHtml = renderToString(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          ToastProvider,
          null,
          React.createElement(CustomerMonthlyRangeHub, {
            customers: [{ id: 1, name: 'Kamal Perera', customerCode: 'CUST-001' }],
            salesmen: [{ id: 10, username: 'saman', fullName: 'Saman Silva' }],
            canEdit: true,
          })
        )
      )
    );

    assert.equal(hubHtml.includes('Calculation Period'), false, 'Calculation Period banner should be removed');
    assert.equal(hubHtml.includes('RANGE &amp; TARGETS'), false, 'RANGE & TARGETS badge strip should be removed');
    assert.equal(hubHtml.includes('Spend milestones'), false, 'Spend milestones strip should be removed');
    assert.equal(hubHtml.includes('Auto-syncs POS'), false, 'Auto-syncs POS indicator should be removed');
    assert.equal(hubHtml.includes('Qualifying Sales'), false, 'Top KPI card should be removed');
    assert.equal(hubHtml.includes('Staff Performance'), false, 'Staff Performance section should be removed');
    assert.equal(hubHtml.includes('Promotional Targets'), false, 'Promotional Targets section should be removed');
    assert.ok(hubHtml.includes('employee-directory-toolbar'), 'Customer Range uses Customer List-style EmployeeDirectoryToolbar');
    assert.ok(hubHtml.includes('erp-month-filter') && hubHtml.includes('Customer range month') && hubHtml.includes('>Date Range<'), 'Toolbar shows Date Range button backed by MonthFilter');
    assert.equal(hubHtml.includes('All Statuses'), false, 'Customer Range toolbar omits All Statuses filter');
    assert.ok(hubHtml.includes('>CUSTOMER<') && hubHtml.includes('>ASSIGNED STAFF<') && hubHtml.includes('>BILLED AMOUNT<') && hubHtml.includes('>TARGET LEFT<') && hubHtml.includes('>CURRENT RANGE<') && hubHtml.includes('>ACTIONS<'), 'Customer Range table has requested columns');
    assert.ok(hubHtml.includes('Print Customer Range Report (A4)'), 'Toolbar includes Print action icon');
    assert.equal(hubHtml.includes('>Range Tiers<'), false, 'Customer Range toolbar omits duplicate Range Tiers button');

    // 3. Render Range & Targets setup view and verify Create Range button & Range Sets columns
    const setupHtml = renderToString(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          ToastProvider,
          null,
          React.createElement(CustomerMonthlyRangeHub, {
            customers: [{ id: 1, name: 'Kamal Perera', customerCode: 'CUST-001' }],
            salesmen: [{ id: 10, username: 'saman', fullName: 'Saman Silva' }],
            canEdit: true,
            activeView: 'setup',
          })
        )
      )
    );

    assert.ok(setupHtml.includes('range-tiers-toolbar'), 'Range & Targets renders shared Customer List-style toolbar');
    assert.ok(setupHtml.includes('Create Range'), 'Range & Targets shows Create Range button when editable');
    assert.equal(setupHtml.includes('Range tier status filter'), false, 'Range & Targets toolbar omits status filter');
    assert.ok(setupHtml.includes('customer-group-cards') && setupHtml.includes('aria-label="Customer ranges"'), 'Range & Targets renders Customer Group-style cards container');
    assert.ok(setupHtml.includes('Print Ranges Report (A4)'), 'Range & Targets toolbar includes Print action icon');

    // 4. Render through CustomersHub
    const customersHubHtml = renderToString(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          ToastProvider,
          null,
          React.createElement(CustomersHub, { activeSubTab: 'targets' })
        )
      )
    );

    assert.ok(customersHubHtml.includes('Customer Management'), 'CustomersHub should render');
    assert.equal(customersHubHtml.includes('customers-nav-chevron'), false, 'CustomersHub should not render Range & Targets dropdown chevron');
    assert.equal(customersHubHtml.includes('Audit Trail'), false, 'CustomersHub Range & Targets omits Audit Trail button');
  } finally {
    await server.close();
  }
});

test('Create Range page adds ranges via + with auto code/range and only threshold + description, saves inactive, and activates one at a time', async () => {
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
    const { customerMonthlyRangeApi: api } = await server.ssrLoadModule('/src/api/apiClient.js');
    const { default: CustomerMonthlyRangeHub } = await server.ssrLoadModule('/src/views/CustomerMonthlyRangeHub.jsx');

    let storedSets = [
      {
        id: 1,
        setCode: 'RNG-2026-000001',
        isActive: true,
        status: 'ACTIVE',
        tierCount: 1,
        activeCustomerCount: 2,
        tiers: [{ id: 11, rangeCode: 'RANGE_1', name: 'Range 1', minSpend: 50000, displayOrder: 1, description: 'Initial' }],
      },
    ];
    let createdPayload = null;
    let activatedId = null;

    api.getRangeSets = async () => ({ data: { data: storedSets } });
    api.getAllRanges = async () => ({ data: { data: storedSets.find((s) => s.isActive)?.tiers || [] } });
    api.createRangeSet = async (payload) => {
      createdPayload = payload;
      const nextId = storedSets.reduce((max, s) => Math.max(max, Number(s.id || 0)), 0) + 1;
      const isDraft = Boolean(payload?.draft);
      const newSet = {
        id: nextId,
        setCode: `RNG-2026-${String(nextId).padStart(6, '0')}`,
        name: payload?.name || null,
        isActive: false,
        draft: isDraft,
        status: isDraft ? 'DRAFT' : 'INACTIVE',
        tierCount: payload.tiers.length,
        activeCustomerCount: 0,
        tiers: payload.tiers.map((t, i) => ({
          id: nextId * 10 + i,
          rangeCode: `RANGE_${i + 1}`,
          name: `Range ${i + 1}`,
          minSpend: t.minSpend,
          displayOrder: i + 1,
          description: t.description,
        })),
      };
      storedSets = [...storedSets, newSet];
      return { data: { data: newSet } };
    };
    api.updateRangeSet = async (id, payload) => {
      const isDraft = Boolean(payload?.draft);
      let updated = null;
      storedSets = storedSets.map((s) => {
        if (s.id !== id) return s;
        const active = !isDraft && Boolean(s.isActive);
        updated = {
          ...s,
          name: payload?.name ?? s.name,
          draft: isDraft,
          isActive: active,
          status: isDraft ? 'DRAFT' : active ? 'ACTIVE' : 'INACTIVE',
          tierCount: payload.tiers.length,
          tiers: payload.tiers.map((t, i) => ({
            id: id * 100 + i,
            rangeCode: `RANGE_${i + 1}`,
            name: `Range ${i + 1}`,
            minSpend: t.minSpend,
            displayOrder: i + 1,
            description: t.description,
          })),
        };
        return updated;
      });
      return { data: { data: updated } };
    };
    let activatedCall = null;
    api.activateRangeSet = async (id, reason) => {
      activatedCall = { id, reason };
      storedSets = storedSets.map((s) => ({
        ...s,
        isActive: s.id === id,
        status: s.id === id ? 'ACTIVE' : 'INACTIVE',
        statusReason: s.id === id ? reason : s.statusReason,
      }));
      return { data: { data: storedSets.find((s) => s.id === id) } };
    };

    const editorStates = [];
    await act(async () => {
      root.render(
        React.createElement(CustomerMonthlyRangeHub, {
          activeView: 'setup',
          canEdit: true,
          onEditorOpenChange: (open) => editorStates.push(open),
        })
      );
    });

    assert.ok(host.textContent.includes('RNG-2026-000001'));
    assert.ok(host.textContent.includes('ACTIVE'));

    // Open Create Range page
    const createBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Create Range'));
    assert.ok(createBtn, 'Create Range button is present');
    await act(async () => createBtn.click());

    assert.equal(editorStates.at(-1), true, 'Opening Create Range toggles workspace focus');
    assert.ok(host.querySelector('[data-testid="range-builder-empty"]'), 'Create Range page starts blank');
    assert.ok(host.querySelector('input[name="name"]'), 'Range Name input exists on Create Range page');
    assert.equal(host.querySelector('input[name="rangeCode"]'), null, 'No custom rangeCode input exists');

    // Click + to add Range 1, Range 2, and Range 3 (last added renders first, without individual RANGE_1/2/3 codes)
    await act(async () => host.querySelector('[aria-label="Add first range"]').click());
    await act(async () => host.querySelector('[aria-label="Add range tier"]').click());
    await act(async () => host.querySelector('[aria-label="Add range tier"]').click());

    const renderedRows = [...host.querySelectorAll('.range-builder-row')];
    assert.equal(renderedRows.length, 3);
    assert.ok(renderedRows[0].textContent.includes('Range 3'), 'Last added range (Range 3) renders first');
    assert.ok(renderedRows[1].textContent.includes('Range 2'), 'Range 2 renders second');
    assert.ok(renderedRows[2].textContent.includes('Range 1'), 'Range 1 renders last');
    assert.equal(renderedRows[0].textContent.includes('RANGE_3'), false, 'Individual tier omits RANGE_3 code');
    assert.equal(renderedRows[1].textContent.includes('RANGE_2'), false, 'Individual tier omits RANGE_2 code');
    assert.equal(renderedRows[2].textContent.includes('RANGE_1'), false, 'Individual tier omits RANGE_1 code');
    assert.equal(renderedRows[0].querySelector('.range-builder-auto-label'), null, 'Tier row omits Range label');
    assert.equal(renderedRows[0].querySelector('.range-builder-auto-meta'), null, 'Tier row omits wrapper box around badge');
    assert.ok(renderedRows[0].querySelector('.range-builder-auto > .customer-range-badge')?.textContent.includes('Range 3'), 'Tier row shows only the badge');
    assert.equal(renderedRows[0].querySelector('.range-builder-remove')?.getAttribute('data-tone'), 'danger', 'Row delete icon uses danger theme like Range cards');
    assert.ok(host.querySelector('.range-summary-fixed'), 'Range summary section stays fixed');
    assert.ok(host.querySelector('.range-builder-list'), 'Range input rows render in scrollable list');
    const ladderItems = [...host.querySelectorAll('.range-summary-ladder-item')];
    assert.ok(ladderItems[0].textContent.includes('Range 3'), 'Summary ladder lists newest range first');
    assert.equal(ladderItems[0].textContent.includes('RANGE_3'), false, 'Summary ladder omits individual tier code');
    assert.ok(ladderItems[3].textContent.includes('Range 0'), 'Summary ladder puts Range 0 at bottom');
    assert.equal(ladderItems[3].textContent.includes('(Base)'), false, 'Range 0 omits (Base) suffix');
    assert.ok(ladderItems[3].querySelector('.customer-range-badge'), 'Range 0 renders with CustomerRangeBadge pill');
    assert.equal(ladderItems[3].textContent.includes('RANGE_0'), false, 'Summary ladder omits RANGE_0 code');

    // Remove middle row (Range 2) -> remaining 2 rows auto-renumber to Range 1 & Range 2
    const setInputValue = (selector, val) => {
      const input = host.querySelector(selector);
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, val);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    };

    await act(async () => {
      setInputValue('input[name="tiers[0].minSpend"]', '40000');
      setInputValue('input[name="tiers[0].description"]', 'Tier one');
      setInputValue('input[name="tiers[1].minSpend"]', '90000');
      setInputValue('input[name="tiers[2].minSpend"]', '120000');
      setInputValue('input[name="tiers[2].description"]', 'Tier two');
    });

    await act(async () => host.querySelector('[aria-label="Remove Range 2"]').click());
    assert.equal(host.querySelectorAll('.range-builder-row').length, 2, 'Two rows remain after removing middle row');
    assert.equal(host.querySelector('input[name="tiers[1].minSpend"]').value, '120000', 'Third row became Range 2');
    assert.equal(host.textContent.includes('RANGE_3'), false, 'RANGE_3 auto-renumbered down to RANGE_2');

    // Validate non-increasing threshold error (make Range 2 <= Range 1)
    await act(async () => setInputValue('input[name="tiers[1].minSpend"]', '30000'));
    await act(async () => host.querySelector('button[type="submit"]').click());
    assert.equal(createdPayload, null, 'Save blocked when Range 2 threshold is not higher than Range 1');
    assert.ok(
      [...host.querySelectorAll('[role="alert"]')].some((el) => el.textContent.includes('higher than Range 1')),
      'Threshold error alert displays'
    );

    // Fix threshold and save -> requires Range Name, saves Inactive with name & tiers
    await act(async () => setInputValue('input[name="tiers[1].minSpend"]', '120000'));
    await act(async () => host.querySelector('button[type="submit"]').click());
    assert.equal(createdPayload, null, 'Save blocked when Range Name is blank');

    await act(async () => setInputValue('input[name="name"]', 'Retail Monthly Scheme'));
    await act(async () => host.querySelector('button[type="submit"]').click());

    assert.deepEqual(createdPayload, {
      name: 'Retail Monthly Scheme',
      draft: false,
      tiers: [
        { minSpend: 40000, description: 'Tier one' },
        { minSpend: 120000, description: 'Tier two' },
      ],
    });
    assert.ok(host.textContent.includes('Retail Monthly Scheme'));
    assert.ok(host.textContent.includes('RNG-2026-000002'));
    assert.ok(host.textContent.includes('INACTIVE'));

    const card2Obj = [...host.querySelectorAll('.customer-group-card')].find((c) => c.textContent.includes('RNG-2026-000002'));
    assert.equal(card2Obj.querySelector('.customer-group-card-identity h3')?.textContent, 'Retail Monthly Scheme', 'Card shows Range Name in bold heading');
    assert.equal(card2Obj.querySelector('.customer-group-card-code')?.textContent.trim(), 'RNG-2026-000002', 'Card code chip shows only range code without tier count');
    assert.equal(card2Obj.querySelector('.customer-group-card-code')?.textContent.includes('Ranges'), false, 'Card code chip omits tier count suffix');
    assert.equal(card2Obj.querySelector('.customer-group-card-counts'), null, 'Card omits Range 1 -> Range 2 level summary chip');
    assert.equal(card2Obj.textContent.includes('Range 1'), false, 'Card does not list individual range names');

    // Status change icons are omitted from cards; activate RNG-2026-000002 via Range details popup -> status reason dialog
    assert.equal(host.querySelector('[aria-label="Activate RNG-2026-000002"]'), null, 'Inactive card omits Activate icon');
    assert.equal(host.querySelector('[aria-label="Deactivate RNG-2026-000001"]'), null, 'Active card omits Deactivate icon');
    const card2BeforeActivate = [...host.querySelectorAll('.customer-group-card')].find((c) => c.textContent.includes('RNG-2026-000002'));
    await act(async () => card2BeforeActivate.click());
    const activateDialog = host.querySelector('[role="dialog"][aria-label="Range details"]');
    await act(async () => activateDialog.querySelector('[aria-label="Activate Range"]').click());
    const activateStatusDialog = host.querySelector('[role="dialog"][aria-label="Change Customer Range status"]');
    assert.ok(activateStatusDialog, 'Activate opens status change reason popup');
    const activateReasonBox = activateStatusDialog.querySelector('textarea[aria-label="Status change reason"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(activateReasonBox, 'Launching 2026 retail targets');
      activateReasonBox.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await act(async () => activateStatusDialog.querySelector('button[aria-label="Confirm status change"]').click());
    assert.deepEqual(activatedCall, { id: 2, reason: 'Launching 2026 retail targets' });
    assert.ok(host.querySelector('[role="dialog"][aria-label="Range details"]').textContent.includes('Launching 2026 retail targets'), 'Activation reason shows inside Range details popup');
    await act(async () => host.querySelector('[role="dialog"][aria-label="Range details"] [aria-label="Close range details"]').click());
    const cards = [...host.querySelectorAll('.customer-group-card')];
    const card1Text = cards.find((c) => c.textContent.includes('RNG-2026-000001')).textContent;
    const card2Text = cards.find((c) => c.textContent.includes('RNG-2026-000002')).textContent;
    assert.ok(card1Text.includes('INACTIVE'), 'Previously active range switched to INACTIVE');
    assert.ok(card2Text.includes('ACTIVE'), 'Activated range became ACTIVE');

    // Create a Draft range with partial threshold via Save Draft button (matching Customer List new page)
    const createBtn2 = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Create Range'));
    await act(async () => createBtn2.click());
    await act(async () => host.querySelector('[aria-label="Add first range"]').click());
    await act(async () => host.querySelector('[aria-label="Add range tier"]').click());
    await act(async () => {
      setInputValue('input[name="name"]', 'VIP Draft Range');
      setInputValue('input[name="tiers[0].minSpend"]', '70000');
      setInputValue('input[name="tiers[1].description"]', 'Pending VIP threshold');
    });
    const saveDraftBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Save Draft');
    assert.ok(saveDraftBtn && !saveDraftBtn.disabled, 'Save Draft button is enabled with partial tiers');
    await act(async () => saveDraftBtn.click());
    assert.deepEqual(createdPayload, {
      name: 'VIP Draft Range',
      draft: true,
      tiers: [
        { minSpend: 70000, description: '' },
        { minSpend: null, description: 'Pending VIP threshold' },
      ],
    });

    const draftCard = [...host.querySelectorAll('.customer-group-card')].find((c) => c.textContent.includes('RNG-2026-000003'));
    assert.ok(draftCard, 'Saved Draft range card appears');
    assert.equal(draftCard.querySelector('.erp-status-badge')?.textContent.trim(), 'DRAFT', 'Draft badge displays uppercase DRAFT');
    assert.equal(draftCard.querySelector('[aria-label="Activate RNG-2026-000003"]'), null, 'Draft card cannot be directly activated before completing');

    // Filter cards by status: ALL -> DRAFT -> INACTIVE -> ACTIVE -> Reset
    const statusFilterTrigger = host.querySelector('[role="combobox"][aria-label="Range status filter"]');
    assert.ok(statusFilterTrigger, 'Range status filter combobox is rendered');
    const selectStatusOption = async (val) => {
      await act(async () => statusFilterTrigger.click());
      const listbox = document.querySelector('[role="listbox"][aria-label="Range status filter options"]');
      assert.ok(listbox, 'Status filter listbox opens');
      const optionButtons = [...listbox.querySelectorAll('[role="option"]')];
      assert.deepEqual(
        optionButtons.map((o) => [o.getAttribute('data-value'), o.textContent]),
        [['ALL', 'All Statuses'], ['ACTIVE', 'Active'], ['INACTIVE', 'Inactive'], ['DRAFT', 'Draft']]
      );
      await act(async () => listbox.querySelector(`[role="option"][data-value="${val}"]`).click());
    };

    await selectStatusOption('DRAFT');
    assert.deepEqual(
      [...host.querySelectorAll('.customer-group-card h3')].map((h) => h.textContent),
      ['VIP Draft Range']
    );
    await selectStatusOption('ACTIVE');
    assert.deepEqual(
      [...host.querySelectorAll('.customer-group-card h3')].map((h) => h.textContent),
      ['Retail Monthly Scheme']
    );
    await selectStatusOption('INACTIVE');
    assert.deepEqual(
      [...host.querySelectorAll('.customer-group-card h3')].map((h) => h.textContent),
      ['Monthly Range']
    );
    assert.equal(host.querySelector('.customer-group-card-code')?.textContent.trim(), 'RNG-2026-000001');
    await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Reset')).click());
    assert.equal(host.querySelectorAll('.customer-group-card').length, 3, 'Reset returns to All Statuses');

    // Open Draft details -> Continue Draft -> complete threshold -> Save Range turns Draft to INACTIVE
    const draftCardAfterReset = [...host.querySelectorAll('.customer-group-card')].find((c) => c.textContent.includes('RNG-2026-000003'));
    await act(async () => draftCardAfterReset.click());
    const draftPopup = host.querySelector('[role="dialog"][aria-label="Range details"]');
    assert.equal(draftPopup.querySelector('.erp-status-badge')?.textContent.trim(), 'DRAFT', 'Draft details modal displays uppercase DRAFT badge');
    assert.ok(draftPopup.textContent.includes('VIP Draft Range'), 'Draft details modal shows Range Name');
    assert.equal(draftPopup.querySelector('.purchase-inspection-table').textContent.includes('RANGE_1'), false, 'Details table omits individual RANGE_1 code');
    const firstPopupRowBadge = draftPopup.querySelector('.purchase-inspection-table tbody tr .customer-range-badge');
    assert.equal(firstPopupRowBadge?.textContent.trim(), 'Range 0', 'Popup table gives Range 0 a clean badge pill');
    assert.ok(draftPopup.textContent.includes('Continue Draft'), 'Draft details modal offers Continue Draft action');
    assert.equal(draftPopup.querySelector('[aria-label="Activate Range"]'), null, 'Draft details modal omits Activate action');
    await act(async () => draftPopup.querySelector('[aria-label="Edit Range"]').click());
    assert.equal(host.querySelector('.range-summary-fixed .erp-status-badge')?.textContent.trim(), 'DRAFT', 'Edit Range summary displays uppercase DRAFT badge');
    await act(async () => setInputValue('input[name="tiers[1].minSpend"]', '180000'));
    await act(async () => host.querySelector('button[type="submit"]').click());
    const completedCard = [...host.querySelectorAll('.customer-group-card')].find((c) => c.textContent.includes('RNG-2026-000003'));
    assert.ok(completedCard.textContent.includes('INACTIVE'), 'Completed Draft transitions to INACTIVE');
    assert.equal(completedCard.querySelector('[aria-label="Activate RNG-2026-000003"]'), null, 'Completed card keeps status actions inside details popup');
    await act(async () => completedCard.click());
    assert.ok(host.querySelector('[role="dialog"][aria-label="Range details"] [aria-label="Activate Range"]'), 'Completed range exposes Activate action in details popup');
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'CustomEvent', 'Event', 'IS_REACT_ACT_ENVIRONMENT']) {
      delete globalThis[key];
    }
  }
});
