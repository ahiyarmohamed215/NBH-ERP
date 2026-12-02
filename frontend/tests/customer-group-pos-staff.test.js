import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';
import {readFile} from 'node:fs/promises';

test('customer group uses POS staff and excludes customers owned by other staff',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,localStorage:window.localStorage,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
  const theme = document.createElement('style');
  theme.textContent = (await Promise.all([
    'components/ErpDesignSystem.css',
    'components/ErpTables.css',
    'components/PurchaseInspectionModal.css',
    'views/CustomersHub.css',
  ].map(path => readFile(new URL('../src/' + path, import.meta.url), 'utf8')))).join('\n');
  document.head.append(theme);
  const apis=await server.ssrLoadModule('/src/api/apiClient.js');for(const [name,api] of Object.entries(apis))if(name.endsWith('Api') && api && typeof api==='object')for(const key of Object.keys(api))if(typeof api[key]==='function')api[key]=async()=>({data:[]});
  apis.setAccessToken(`test.${Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')}.sig`);
  apis.authApi.getMe=async()=>({data:{username:'admin',roles:['ROLE_ADMIN']}});
  let posReads=0,otherReads=0;apis.salesmanApi.getPosStaff=async()=>{posReads++;return {data:[{id:7,username:'cashier',fullName:'Assigned POS staff',employeeCode:'EMP-0007',isActive:true}]};};
  apis.salesmanApi.getAll=apis.userApi.getStaffLookup=async()=>{otherReads++;return {data:[{id:8,fullName:'Staff without POS access'}]};};
  apis.customerApi.getAll=async()=>({data:[{id:101,name:'Available customer',isActive:true},{id:102,name:'Other owner customer',isActive:true},{id:103,name:'Same owner customer',isActive:true}]});
  let groups = [{id:201,groupName:'Other group',assignedStaffId:9,customerIds:[102],isActive:false},{id:202,groupName:'Same staff group',assignedStaffId:7,customerIds:[103],isActive:true}];
  let holdGroupRefresh = false, releaseGroupRefresh, latestRefreshConfig;
  apis.customerGroupApi.getAll = async (includeInactive, config = {}) => {
    assert.equal(includeInactive, true);
    if (config.force) {
      latestRefreshConfig = config;
      if (holdGroupRefresh) return new Promise(resolve => { releaseGroupRefresh = () => resolve({data:groups}); });
    }
    return {data:groups};
  };
  let statusPayload, deletionPayload;
  apis.customerGroupApi.changeStatus = async (id, status, reason) => {
    statusPayload={id,status,reason};
    groups=groups.map(group=>group.id===id?{...group,isActive:status==='ACTIVE',statusReason:reason}:group);
    return {data:groups.find(group=>group.id===id)};
  };
  apis.recycleBinApi.delete = async (type,id,reason) => {
    deletionPayload={type,id,reason};groups=groups.filter(group=>group.id!==id);return {data:{}};
  };
  let createdGroupPayload;
  apis.customerGroupApi.create = async payload => {
    createdGroupPayload = payload;
    const created = {id:203, ...payload, status: payload.isDraft ? 'DRAFT' : 'ACTIVE', isDraft: Boolean(payload.isDraft)};
    groups = [...groups, created];
    return {data:created};
  };
  const {AuthProvider}=await server.ssrLoadModule('/src/context/AuthContext.jsx');const {ToastProvider}=await server.ssrLoadModule('/src/context/ToastContext.jsx');const {default:Customers}=await server.ssrLoadModule('/src/views/CustomersHub.jsx');
  await act(async()=>root.render(React.createElement(AuthProvider,null,React.createElement(ToastProvider,null,React.createElement(Customers,{activeSubTab:'groups'})))));
  const create=[...host.querySelectorAll('button')].find(button=>button.textContent.includes('Create Customer Group'));assert.ok(create);
  assert.ok(create.closest('.customer-groups-toolbar').querySelector('[aria-label="Search customer groups"]'), 'Create button shares the search toolbar');
  assert.equal(host.querySelector('.erp-page-header h1').textContent.trim(), 'Customer Management');
  assert.ok(host.querySelector('.erp-page-description').textContent.includes('Create and manage customer records, credit limits, and customer groups.'));
  assert.ok(create.closest('.employee-directory-toolbar'), 'Group toolbar uses the employee toolbar design');
  assert.ok(!host.textContent.includes('Organize customers into groups and assign a dedicated staff member'), 'Group heading description is removed');
  const refreshGroups = host.querySelector('[aria-label="Refresh customer groups"]');
  holdGroupRefresh = true;
  await act(async () => refreshGroups.click());
  assert.equal(refreshGroups.disabled, true, 'Refresh disables while loading');
  assert.ok(refreshGroups.querySelector('svg').classList.contains('animate-spin'), 'Refresh icon spins');
  assert.equal(host.querySelector('[aria-label="Customer groups"]').getAttribute('aria-busy'), 'true');
  assert.match(host.querySelector('.route-directory-loading').textContent, /Loading customer groups/);
  assert.deepEqual(latestRefreshConfig, {force:true,skipCache:true,skipDedupe:true});
  groups = groups.map(group => ({...group, groupCode: group.id === 201 ? 'GRP-FRESH-201' : 'GRP-FRESH-202', description:'Freshly loaded group details'}));
  holdGroupRefresh = false;
  await act(async () => {releaseGroupRefresh(); await new Promise(resolve => setTimeout(resolve, 320));});
  assert.equal(refreshGroups.disabled, false);
  const groupCard = host.querySelector('.customer-group-card');
  assert.equal(groupCard.tagName, 'ARTICLE', 'Group cards use semantic article element like employee role cards');
  assert.equal(window.getComputedStyle(groupCard).minHeight, '140px', 'Group card uses role card 140px min-height');
  assert.equal(window.getComputedStyle(groupCard).padding, '16px 18px', 'Group card uses role card padding');
  assert.equal(window.getComputedStyle(groupCard.parentElement).gridTemplateColumns, 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))', 'Group card grid matches role card track sizing');
  assert.equal(groupCard.querySelector('.customer-group-card-description'), null, 'Group card omits description paragraph to match employee role card height and details');
  assert.match(groupCard.textContent, /GRP-FRESH-/, 'Refresh renders fresh response data');
  assert.ok(groupCard.querySelector('.erp-status-badge'), 'Group cards use the same status badge as delivery routes');
  assert.ok(groupCard.querySelector('.grn-style-actions .erp-table-icon-action'), 'Card action buttons match delivery routes');
  assert.equal(groupCard.querySelector('.lucide-eye'), null, 'Card view link matches delivery routes without a separate eye icon');
  const statusCard=Array.from(host.querySelectorAll('.customer-group-card')).find(card=>card.textContent.includes('Same staff group'));
  const cardActions = Array.from(statusCard.querySelectorAll('.grn-style-actions .erp-table-icon-action'));
  assert.equal(cardActions.length, 3, 'Group card renders edit, print and delete actions');
  assert.equal(cardActions[0].getAttribute('aria-label'), 'Edit customer group Same staff group', 'Edit icon appears first on the card');
  assert.equal(cardActions[0].style.border, '', 'Edit button shares ErpTables icon action styling without inline override');
  assert.equal(cardActions[1].getAttribute('title'), 'Print Customer Group (A4)', 'Print icon appears after Edit icon on the card');
  assert.equal(cardActions[1].style.border, '', 'Print button shares ErpTables icon action styling without inline override');
  assert.equal(cardActions[2].getAttribute('aria-label'), 'Delete customer group Same staff group', 'Delete icon appears after Print icon on the card');
  assert.ok(statusCard.querySelector('[aria-label="Edit customer group Same staff group"]'), 'Group card includes edit icon');
  assert.ok(statusCard.querySelector('[aria-label="Delete customer group Same staff group"]'), 'Group card includes delete icon');
  await act(async () => cardActions[0].click());
  const editGroupWorkspace = host.querySelector('.customer-group-create-workspace');
  assert.ok(editGroupWorkspace, 'Clicking card edit icon opens the full-page Customer Group edit workspace');
  assert.equal(Array.from(editGroupWorkspace.querySelectorAll('button')).find(b => b.textContent.includes('Back to View')), undefined, 'Back to View button is removed from Update Customer Group page');
  const assignedRowRemoveBtn = host.querySelector('.customer-group-create-workspace [aria-label="Remove customer from group"]');
  assert.ok(assignedRowRemoveBtn, 'Assigned customer row shows remove icon in Action column');
  await act(async () => assignedRowRemoveBtn.click());
  const removeConfirmDialog = document.querySelector('[role="alertdialog"]');
  assert.ok(removeConfirmDialog, 'Clicking remove icon opens shared RemovalDialog confirmation popup');
  assert.match(removeConfirmDialog.textContent, /Remove customer from group\?/);
  assert.match(removeConfirmDialog.textContent, /Same owner customer/);
  await act(async () => [...removeConfirmDialog.querySelectorAll('button')].find(b => b.textContent.trim() === 'Cancel').click());
  assert.equal(document.querySelector('[role="alertdialog"]'), null, 'Cancelling keeps customer in the assigned table');
  assert.ok(host.querySelector('.customer-group-create-workspace tbody').textContent.includes('Same owner customer'));
  await act(async () => host.querySelector('.customer-group-create-workspace [aria-label="Remove customer from group"]').click());
  await act(async () => document.querySelector('[role="alertdialog"] .purchase-remove-confirm').click());
  assert.equal(document.querySelector('[role="alertdialog"]'), null, 'Confirming closes the confirmation popup');
  assert.ok(!host.querySelector('.customer-group-create-workspace tbody').textContent.includes('Same owner customer'), 'Confirming deletes customer from the table');
  assert.match(host.querySelector('.customer-group-edit-footer .customer-group-members-summary').textContent, /Customer Members:\s*0 Assigned/);
  await act(async () => host.querySelector('.customer-group-create-workspace .purchase-inspection-close').click());
  assert.equal(host.querySelector('.customer-group-create-workspace'), null, 'Closing edit workspace returns to group cards');
  const cardStatusBadge = Array.from(host.querySelectorAll('.customer-group-card')).find(card=>card.textContent.includes('Same staff group')).querySelector('.erp-status-badge');
  assert.equal(cardStatusBadge.tagName, 'SPAN', 'Customer group card status label is display only');
  await act(async()=>cardStatusBadge.click());
  assert.equal(host.querySelector('[aria-label="Change Customer Group status"]'), null, 'Clicking group card status label does not open status dialog');
  let groupDetails=host.querySelector('.customer-group-dialog');
  assert.ok(groupDetails, 'Clicking card status label opens group details instead of toggling status');
  assert.ok(groupDetails.classList.contains('purchase-inspection') && groupDetails.classList.contains('allocation-inspection'), 'Customer group popup uses Inventory Allocation popup view layout and theme');
  assert.notEqual(window.getComputedStyle(groupDetails).height, 'auto', 'Customer group popup does not fall back to height:auto');
  assert.equal(window.getComputedStyle(groupDetails).overflow, 'hidden', 'Customer group popup matches GRN overflow-hidden container');
  assert.ok(!theme.textContent.includes('[aria-label="Customer Group Details"]'), 'CustomersHub.css does not override Customer Group Details height');
  assert.ok(groupDetails.querySelector('.grn-inspection-symbol'), 'Popup header renders Inventory Allocation-style icon badge');
  assert.equal(groupDetails.querySelector('.purchase-inspection-caption').textContent.trim(), 'Customer group');
  assert.equal(groupDetails.querySelector('.purchase-inspection-close').getAttribute('aria-label'), 'Close customer group details');
  assert.equal(window.getComputedStyle(groupDetails).scrollbarWidth, 'none', 'Group details popup hides its outer scrollbar');
  assert.equal(window.getComputedStyle(groupDetails.querySelector('.purchase-inspection-table')).scrollbarWidth, 'none', 'Assigned customers table hides its scrollbar inside the popup');
  assert.equal(window.getComputedStyle(groupDetails.querySelector('.purchase-inspection-details')).scrollbarWidth, 'none', 'Details grid hides scrollbars inside the popup');
  assert.equal(groupDetails.querySelector('.erp-status-badge').tagName, 'SPAN', 'Group details header status label is display only');
  assert.ok(groupDetails.querySelector('.purchase-inspection-details-card'), 'Popup uses gradient details card matching Inventory Allocation');
  const popupSearch = groupDetails.querySelector('.purchase-inspection-table-toolbar .purchase-inspection-table-search input');
  assert.ok(popupSearch, 'Popup includes table search bar matching Inventory Allocation');
  assert.ok(groupDetails.querySelector('.purchase-inspection-table-toolbar .purchase-inspection-table-print'), 'Popup includes table Print button matching Inventory Allocation');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(popupSearch, 'no matching customer');
    popupSearch.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  assert.ok(groupDetails.querySelector('table.sales-table-is-empty .sales-table-empty'), 'Empty popup table renders shared Customer List empty state');
  assert.equal(groupDetails.querySelector('.sales-table-empty strong').textContent, 'No Customers Match Your Filters');
  assert.equal(groupDetails.querySelector('.sales-table-empty p').textContent, 'Try a different search or clear the search to see more customers.');
  assert.equal(groupDetails.textContent.includes('This document currently has no items listed.'), false, 'Generic document items empty description is replaced with Customer List style');
  await act(async () => groupDetails.querySelector('[aria-label="Clear table search"]').click());
  const detailActions = groupDetails.querySelector('.purchase-inspection-detail-actions');
  assert.ok(detailActions, 'Action buttons live inside details card matching Inventory Allocation');
  const editGroupBtn = [...detailActions.querySelectorAll('button')].find(b => b.textContent.trim() === 'Edit Customer Group');
  const deactivateGroupBtn = detailActions.querySelector('[aria-label="Deactivate Customer Group"]');
  const deleteGroupBtn = detailActions.querySelector('[aria-label="Delete Customer Group"]');
  assert.ok(editGroupBtn && deactivateGroupBtn && deleteGroupBtn, 'Edit, Deactivate, and Delete buttons exist inside details card');
  assert.equal(editGroupBtn.classList.contains('btn-glass'), true);
  assert.ok(['#0284c7', 'rgb(2, 132, 199)'].includes(window.getComputedStyle(editGroupBtn).color), 'Edit button uses accent blue color like Allocation');
  assert.equal(deactivateGroupBtn.classList.contains('purchase-inspection-warning'), true);
  assert.ok(['#fffbeb', 'rgb(255, 251, 235)'].includes(window.getComputedStyle(deactivateGroupBtn).backgroundColor), 'Deactivate button uses amber warning theme like Allocation');
  assert.equal(deleteGroupBtn.classList.contains('purchase-inspection-danger'), true);
  assert.ok(['#fff1f2', 'rgb(255, 241, 242)'].includes(window.getComputedStyle(deleteGroupBtn).backgroundColor), 'Delete button uses red danger theme like Allocation');
  await act(async()=>groupDetails.querySelector('[aria-label="Deactivate Customer Group"]').click());
  const statusDialog=host.querySelector('[aria-label="Change Customer Group status"]');
  assert.ok(statusDialog.classList.contains('supplier-status-dialog'));
  assert.equal(statusDialog.querySelector('[aria-label="Confirm status change"]').disabled,true);
  await act(async()=>{
    const input=statusDialog.querySelector('[aria-label="Status change reason"]');
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set.call(input,'Review group assignment');
    input.dispatchEvent(new window.Event('input',{bubbles:true}));
  });
  await act(async()=>statusDialog.querySelector('[aria-label="Confirm status change"]').click());
  assert.deepEqual(statusPayload,{id:202,status:'INACTIVE',reason:'Review group assignment'});
  assert.ok(host.querySelector('.customer-group-dialog').textContent.includes('Review group assignment'),'Saved status reason appears in popup');
  await act(async()=>host.querySelector('[aria-label="Close customer group details"]').click());
  await act(async()=>Array.from(host.querySelectorAll('.customer-group-card')).find(card=>card.textContent.includes('Same staff group')).click());
  assert.ok(host.querySelector('.customer-group-dialog').textContent.includes('Review group assignment'),'Reason persists after reopening');
  await act(async()=>host.querySelector('[aria-label="Close customer group details"]').click());
  const getGroups = apis.customerGroupApi.getAll;
  apis.customerGroupApi.getAll = async () => ({data: []});
  await act(async () => { host.querySelector('[aria-label="Refresh customer groups"]').click(); await new Promise(resolve => setTimeout(resolve, 320)); });
  assert.ok(host.querySelector('.customer-groups-empty-state .sales-table-is-empty'), 'Empty groups share the customer list empty state');
  assert.match(host.querySelector('.customer-groups-empty-state').textContent, /No Customer Groups Found/);
  apis.customerGroupApi.getAll = getGroups;
  await act(async () => { host.querySelector('[aria-label="Refresh customer groups"]').click(); await new Promise(resolve => setTimeout(resolve, 320)); });
  const groupSearch = host.querySelector('[aria-label="Search customer groups"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(groupSearch, 'no matching group');
    groupSearch.dispatchEvent(new window.Event('input', {bubbles:true}));
  });
  assert.match(host.querySelector('.customer-groups-empty-state').textContent, /No Customer Groups Match Your Filters/);
  await act(async () => host.querySelector('[aria-label="Clear search text"]').click());
  await act(async()=>[...host.querySelectorAll('button')].find(button=>button.textContent.includes('Create Customer Group')).click());
  const focusedPage = host.querySelector('.erp-page.customers-page');
  assert.ok(focusedPage.classList.contains('inventory-allocation-focus'), 'Create group applies focused workspace padding like New Employee');
  assert.equal(focusedPage.getAttribute('data-focused'), 'true');
  assert.equal(focusedPage.style.padding, '12px', 'Create group uses 12px outer page padding like New Employee');
  let groupWorkspace = host.querySelector('.customer-group-create-shell .customer-group-create-workspace');
  assert.ok(groupWorkspace, 'New customer group opens as an inline GRN-style workspace');
  const groupCloseButton = groupWorkspace.querySelector('button[aria-label="Close create customer group"]');
  assert.ok(groupCloseButton, 'Create group close button has accessible label');
  assert.ok(groupCloseButton.classList.contains('purchase-inspection-close'), 'Create group close button uses bordered cross icon style like Customer List');
  assert.equal(groupCloseButton.style.border, '', 'Create group close button has no inline border:none override');
  assert.equal(window.getComputedStyle(groupCloseButton).borderWidth, '1px', 'Close button renders with 1px border from PurchaseInspectionModal.css');
  assert.equal(window.getComputedStyle(groupCloseButton).width, '32px', 'Close button renders 32px square like Customer List');
  assert.equal(host.querySelector('.modal-backdrop'), null, 'Create group has no popup backdrop');
  assert.equal(host.querySelector('.erp-page-header'), null, 'Directory heading is hidden while creating');
  assert.equal(host.querySelector('.customer-groups-toolbar'), null, 'Directory toolbar is hidden while creating');
  assert.equal(host.querySelector('[placeholder="Filter assigned members below..."]'), null, 'Assigned members filter is removed from new group page');
  const remarksInput = groupWorkspace.querySelector('textarea.customer-group-remarks-input');
  assert.ok(remarksInput, 'Remarks textarea uses customer-group-remarks-input class');
  assert.equal(remarksInput.id, 'customer-group-description');
  assert.equal(window.getComputedStyle(remarksInput).height, 'calc(76px + 96px)', 'Remarks textarea height is increased by 1 inch');
  assert.equal(window.getComputedStyle(remarksInput).minHeight, 'calc(76px + 96px)', 'Remarks textarea min-height is increased by 1 inch');
  const formCol = groupWorkspace.querySelector('.customer-group-edit-form-col');
  const formCard = groupWorkspace.querySelector('.customer-group-edit-form-card');
  assert.ok(formCol && formCard, 'Left user input column and card expose layout classes');
  assert.equal(window.getComputedStyle(formCol).height, '100%', 'Left user input column stretches to match the table column height');
  assert.equal(window.getComputedStyle(formCard).flexGrow, '1', 'Left user input card stretches to align its bottom edge with the table below');
  const groupFooter = groupWorkspace.querySelector('.customer-group-edit-footer');
  assert.ok(groupFooter, 'Edit mode footer uses customer-group-edit-footer');
  assert.equal(window.getComputedStyle(groupFooter).display, 'grid', 'Footer mirrors the 2-column body grid');
  assert.equal(window.getComputedStyle(groupFooter).gridTemplateColumns, window.getComputedStyle(groupWorkspace.querySelector('.customer-group-dialog-body')).gridTemplateColumns, 'Footer columns match the body columns so Customer Members starts where the table starts');
  assert.equal(window.getComputedStyle(groupFooter).gridTemplateColumns, 'minmax(260px, .85fr) minmax(0, 1.5fr)');
  const footerMain = groupFooter.querySelector('.customer-group-footer-main');
  assert.ok(footerMain, 'Footer main row sits inside column 2');
  assert.equal(window.getComputedStyle(footerMain).gridColumn, '2', 'Footer main row aligns with table column 2');
  const membersSummary = footerMain.querySelector('.customer-group-members-summary');
  assert.ok(membersSummary, 'Customer Members summary is at the left edge of the table column on the Cancel button line');
  assert.match(membersSummary.textContent, /Customer Members:\s*0 Assigned/);
  const cancelGroupBtn = [...footerMain.querySelectorAll('button')].find(b => b.textContent.trim() === 'Cancel');
  const draftGroupBtn = [...footerMain.querySelectorAll('button')].find(b => b.textContent.trim() === 'Save as Draft');
  const saveGroupBtn = [...footerMain.querySelectorAll('button')].find(b => b.textContent.trim() === 'Save New Customer Group');
  assert.ok(cancelGroupBtn && draftGroupBtn && saveGroupBtn, 'Cancel, Save as Draft, and Save buttons are in the same footer row');
  for (const btn of [cancelGroupBtn, draftGroupBtn, saveGroupBtn]) {
    assert.ok(btn.classList.contains('erp-button'), `${btn.textContent.trim()} uses erp-button sizing`);
    const cs = window.getComputedStyle(btn);
    assert.equal(cs.minHeight, '38px', `${btn.textContent.trim()} matches New Customer 38px minHeight`);
    assert.equal(cs.padding, '8px 16px', `${btn.textContent.trim()} matches New Customer 8px 16px padding`);
    assert.equal(cs.fontSize, '14.08px', `${btn.textContent.trim()} matches New Customer 0.88rem font size`);
    assert.equal(cs.borderWidth, '1px', `${btn.textContent.trim()} matches New Customer 1px border`);
    assert.equal(cs.borderRadius, '6px', `${btn.textContent.trim()} matches New Customer 6px radius`);
  }
  assert.equal(groupWorkspace.querySelector('.customer-group-dialog-body .customer-group-members-summary'), null, 'Customer Members summary is removed from above the search bar');
  assert.ok(groupWorkspace.querySelector('table.erp-table.sales-table-is-empty .sales-table-empty'), 'Empty assigned customers table uses shared SalesTableEmptyState matching Customer List');
  assert.match(groupWorkspace.querySelector('.sales-table-empty').textContent, /No customers assigned yet.*Search for customers above to add them to this group\./s);
  assert.equal(saveGroupBtn.querySelector('svg'), null, 'Save button has a text-only label');
  await act(async () => Array.from(groupWorkspace.querySelectorAll('button')).find(button => button.textContent.trim() === 'Cancel').click());
  assert.equal(host.querySelector('.customer-group-create-workspace'), null);
  assert.ok(host.querySelector('.erp-page-header'), 'Cancel restores the directory');
  await act(async () => host.querySelector('button[aria-label="Create Customer Group"]').click());

  const search=host.querySelector('[placeholder="Search staff by name, code, role..."]');assert.ok(search);await act(async()=>search.focus());
  assert.ok(posReads>0);assert.equal(otherReads,0);assert.match(host.textContent,/Assigned POS staff/);assert.match(host.textContent,/EMP-0007/);assert.doesNotMatch(host.textContent,/Staff without POS access/);
  const staffOption=[...host.querySelectorAll('div')].find(element=>element.textContent==='Assigned POS staff');assert.ok(staffOption);await act(async()=>staffOption.click());
  const customerSearch=host.querySelector('[placeholder="Search customer by name, code, phone to add to group..."]');assert.ok(customerSearch);await act(async()=>customerSearch.focus());
  const dropdown = host.querySelector('[aria-label="Customer search results"]') || customerSearch.parentElement.parentElement;assert.match(dropdown.textContent,/Available customer/);assert.match(dropdown.textContent,/Same owner customer/);assert.doesNotMatch(dropdown.textContent,/Other owner customer/);
  const customerOption = Array.from(host.querySelectorAll('[role="option"]')).find(option => option.textContent.includes('Available customer'));
  assert.ok(customerOption);
  await act(async () => customerOption.click());
  const groupName = host.querySelector('input[placeholder="e.g. Wholesale Tier A, Corporate Accounts"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(groupName, 'New wholesale group');
    groupName.dispatchEvent(new window.Event('input', {bubbles:true}));
  });
  groupWorkspace = host.querySelector('.customer-group-create-workspace');
  assert.match(groupWorkspace.querySelector('.customer-group-edit-footer .customer-group-members-summary').textContent, /Customer Members:\s*1 Assigned/, 'Footer members count updates when a customer is added');
  await act(async () => Array.from(groupWorkspace.querySelectorAll('button')).find(button => button.textContent.trim() === 'Save New Customer Group').click());
  assert.equal(createdGroupPayload.groupName, 'New wholesale group');
  assert.equal(createdGroupPayload.assignedStaffId, 7);
  assert.deepEqual(createdGroupPayload.customerIds, [101]);
  assert.equal(host.querySelector('.customer-group-create-workspace'), null, 'Saving closes the create workspace');
  assert.equal(host.querySelector('.customer-group-dialog'), null, 'Group popup is closed and returns to the customer groups directory after creation');
  const createdGroupCard = Array.from(host.querySelectorAll('.customer-group-card')).find(card => card.textContent.includes('New wholesale group'));
  assert.ok(createdGroupCard, 'Newly created customer group appears in the main directory');
  await act(async () => createdGroupCard.click());
  assert.ok(host.querySelector('.customer-group-dialog').textContent.includes('New wholesale group'), 'Saved group details are displayed');
  await act(async()=>host.querySelector('[aria-label="Delete Customer Group"]').click());
  const deletion=host.querySelector('[aria-label="Delete customer group"]');
  assert.ok(deletion.classList.contains('supplier-status-dialog'),'Group delete uses the customer list deletion popup');
  const reasonInput=deletion.querySelector('textarea');
  await act(async()=>{
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set.call(reasonInput,'Duplicate customer group');
    reasonInput.dispatchEvent(new window.Event('input',{bubbles:true}));
  });
  await act(async()=>Array.from(deletion.querySelectorAll('button')).find(button=>button.classList.contains('supplier-status-confirm')).click());
  assert.deepEqual(deletionPayload,{type:'CUSTOMER_GROUP',id:203,reason:'Duplicate customer group'});
  assert.equal(host.querySelector('.customer-group-dialog'),null);

  let draftCreatedPayload, draftUpdatedPayload;
  apis.customerGroupApi.create = async payload => {
    draftCreatedPayload = payload;
    const isDraft = Boolean(payload.isDraft || payload.draft || payload.status === 'DRAFT');
    const saved = {
      id: 204,
      groupCode: payload.groupCode || 'GRP-0204',
      groupName: payload.groupName,
      description: payload.description || '',
      assignedStaffId: payload.assignedStaffId || null,
      customerIds: payload.customerIds || [],
      isActive: isDraft ? false : payload.isActive !== false,
      status: isDraft ? 'DRAFT' : (payload.isActive === false ? 'INACTIVE' : 'ACTIVE'),
      isDraft,
    };
    groups = [...groups, saved];
    return {data: saved};
  };
  apis.customerGroupApi.update = async (id, payload) => {
    draftUpdatedPayload = {id, ...payload};
    const isDraft = Boolean(payload.isDraft || payload.draft || payload.status === 'DRAFT');
    const existing = groups.find(group => group.id === id) || {};
    const saved = {
      ...existing,
      ...payload,
      id,
      groupName: payload.groupName ?? existing.groupName,
      groupCode: payload.groupCode ?? existing.groupCode,
      description: payload.description ?? existing.description,
      customerIds: payload.customerIds ?? existing.customerIds ?? [],
      isActive: isDraft ? false : payload.isActive !== false,
      status: isDraft ? 'DRAFT' : (payload.isActive === false ? 'INACTIVE' : 'ACTIVE'),
      isDraft,
    };
    groups = groups.map(group => group.id === id ? saved : group);
    return {data: saved};
  };

  await act(async () => host.querySelector('button[aria-label="Create Customer Group"]').click());
  let draftWorkspace = host.querySelector('.customer-group-create-workspace');
  const draftNameInput = draftWorkspace.querySelector('input[placeholder="e.g. Wholesale Tier A, Corporate Accounts"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(draftNameInput, 'Draft wholesale group');
    draftNameInput.dispatchEvent(new window.Event('input', {bubbles: true}));
  });
  await act(async () => Array.from(draftWorkspace.querySelectorAll('button')).find(button => button.textContent.trim() === 'Save as Draft').click());

  assert.equal(draftCreatedPayload.groupName, 'Draft wholesale group');
  assert.equal(draftCreatedPayload.isDraft, true);
  assert.equal(draftCreatedPayload.draft, true);
  assert.equal(draftCreatedPayload.status, 'DRAFT');
  assert.equal(draftCreatedPayload.isActive, false);
  assert.equal(host.querySelector('.customer-group-create-workspace'), null, 'Saving draft closes create workspace');
  assert.equal(host.querySelector('.customer-group-dialog'), null, 'Saving draft returns to the customer groups directory instead of opening popup view');

  const draftCard = Array.from(host.querySelectorAll('.customer-group-card')).find(card => card.textContent.includes('Draft wholesale group'));
  assert.ok(draftCard, 'Saved draft appears in Customer Groups directory');
  const draftCardBadge = draftCard.querySelector('.erp-status-badge');
  assert.equal(draftCardBadge.getAttribute('data-status'), 'DRAFT', 'Draft card badge uses DRAFT status');
  assert.equal(draftCardBadge.getAttribute('title'), 'Status: DRAFT');
  assert.equal(draftCardBadge.textContent.trim(), 'DRAFT', 'Draft card renders uppercase DRAFT like Customer List');

  await act(async () => draftCard.click());
  let draftPopup = host.querySelector('.customer-group-dialog');
  assert.ok(draftPopup, 'Clicking draft card opens customer group details');
  assert.ok(draftPopup.querySelector('[data-status="DRAFT"]'), 'Draft group popup displays DRAFT status instead of Inactive');
  assert.equal(draftPopup.querySelector('[data-status="DRAFT"]').textContent.trim(), 'DRAFT', 'Draft group popup renders uppercase DRAFT like Customer List');
  assert.equal(draftPopup.querySelector('[data-status="INACTIVE"]'), null, 'Draft group popup does not show Inactive status');
  assert.equal(draftPopup.querySelector('[aria-label="Deactivate Customer Group"]'), null, 'Draft group cannot be deactivated before activation');
  assert.equal(draftPopup.querySelector('[aria-label="Activate Customer Group"]'), null, 'Draft group uses Edit flow before activation');
  await act(async () => draftPopup.querySelector('[aria-label="Close customer group details"]').click());

  const selectGroupStatus = async (val) => {
    await act(async () => host.querySelector('[aria-label="Group status filter"]').click());
    const opt = document.querySelector(`[role="option"][data-value="${val}"]`);
    assert.ok(opt, `FilterSelect option ${val} exists`);
    await act(async () => opt.click());
  };
  await selectGroupStatus('draft');
  assert.ok(host.textContent.includes('Draft wholesale group'), 'Draft filter shows draft customer group');
  assert.ok(!host.textContent.includes('Same staff group'), 'Draft filter hides non-draft groups');
  await selectGroupStatus('inactive');
  assert.ok(!host.textContent.includes('Draft wholesale group'), 'Inactive filter excludes draft customer group');
  await selectGroupStatus('all');

  await act(async () => Array.from(host.querySelectorAll('.customer-group-card')).find(card => card.textContent.includes('Draft wholesale group')).click());
  await act(async () => [...host.querySelectorAll('.customer-group-dialog button')].find(button => button.textContent.trim() === 'Edit Customer Group').click());
  assert.ok(host.querySelector('.customer-group-create-shell .customer-group-create-workspace'), 'Edit customer group opens in the full-page workspace like New Customer Group');
  assert.equal(host.querySelector('.modal-backdrop'), null, 'Edit customer group does not use a modal popup backdrop');
  assert.equal(host.querySelector('.erp-page-header'), null, 'Directory heading is hidden while editing customer group');
  assert.ok(host.querySelector('.erp-page.customers-page').classList.contains('inventory-allocation-focus'), 'Edit customer group applies focused full-page workspace layout');
  const editDraftFooterButtons = Array.from(host.querySelectorAll('.customer-group-edit-footer button')).map(button => button.textContent.trim());
  assert.ok(editDraftFooterButtons.includes('Save as Draft'), 'Editing a draft keeps Save as Draft available');
  assert.ok(editDraftFooterButtons.includes('Activate Customer Group'), 'Editing a draft offers Activate Customer Group action');

  await act(async () => Array.from(host.querySelectorAll('.customer-group-edit-footer button')).find(button => button.textContent.trim() === 'Save as Draft').click());
  assert.equal(draftUpdatedPayload.id, 204);
  assert.equal(draftUpdatedPayload.isDraft, true);
  assert.equal(draftUpdatedPayload.status, 'DRAFT');
  assert.equal(draftUpdatedPayload.isActive, false);
  assert.ok(host.querySelector('.customer-group-dialog [data-status="DRAFT"]'), 'Re-saving draft keeps DRAFT status');

  await act(async () => [...host.querySelectorAll('.customer-group-dialog button')].find(button => button.textContent.trim() === 'Edit Customer Group').click());
  await act(async () => Array.from(host.querySelectorAll('.customer-group-edit-footer button')).find(button => button.textContent.trim() === 'Activate Customer Group').click());
  assert.equal(draftUpdatedPayload.id, 204);
  assert.equal(draftUpdatedPayload.isDraft, false);
  assert.equal(draftUpdatedPayload.draft, false);
  assert.equal(draftUpdatedPayload.status, 'ACTIVE');
  assert.equal(draftUpdatedPayload.isActive, true);
  assert.ok(host.querySelector('.customer-group-dialog [data-status="ACTIVE"]'), 'Publishing draft activates customer group');
  await act(async () => host.querySelector('[aria-label="Close customer group details"]').click());
  const activatedCard = Array.from(host.querySelectorAll('.customer-group-card')).find(card => card.textContent.includes('Draft wholesale group'));
  assert.equal(activatedCard.querySelector('.erp-status-badge').getAttribute('data-status'), 'ACTIVE');
  assert.equal(activatedCard.querySelector('.erp-status-badge').textContent.trim(), 'ACTIVE');

  const {default:CustomerGroupDetailsView}=await server.ssrLoadModule('/src/components/CustomerGroupDetailsView.jsx');
  await act(async()=>root.render(React.createElement(CustomerGroupDetailsView,{group:{id:300,groupName:'Empty Group',groupCode:'GRP-300'},customers:[],canManage:true,onClose:()=>{}})));
  const emptyPopup=host.querySelector('.customer-group-dialog');
  assert.ok(emptyPopup.querySelector('table.sales-table-is-empty .sales-table-empty'), 'Empty CustomerGroupDetailsView renders shared Customer List empty state');
  assert.equal(emptyPopup.querySelector('.sales-table-empty strong').textContent, 'No Customers Found');
  assert.equal(emptyPopup.querySelector('.sales-table-empty p').textContent, 'Click Edit Customer Group to assign customers to this group.');
  assert.equal(emptyPopup.textContent.includes('This document currently has no items listed.'), false);

 }finally{await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','localStorage','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
