import test from 'node:test';import assert from 'node:assert/strict';import React,{act} from 'react';import {createServer} from 'vite';import {Window} from 'happy-dom';
test('trip payments and customer returns are recorded before the trip is completed', async () => {
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=await import('react-dom/client');
 const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try {
  const {deliveryApi,salesReturnApi}=await server.ssrLoadModule('/src/api/apiClient.js');
  const {default:Workspace}=await server.ssrLoadModule('/src/components/DeliveryCompletionWorkspace.jsx');
  const trip={id:5,recordVersion:3,deliveryNumber:'DEL-5',status:'IN_TRANSIT',departureTime:'2026-01-01T08:00:00',rejectedReturns:[{id:300,returnNumber:'SR-HAND-BACK',customerName:'Customer 1',items:[]}]};
  const invoices=[100,100,12500000].map((total,index)=>{
   const id=index+1;
   return {invoice:{id,customerId:id,invoiceNumber:'INV-'+id,customerName:'Customer '+id,recordVersion:4,netTotal:total,subtotal:total,balanceAmount:total,items:[{id:id*10,productName:'Part '+id,quantity:2,totalPrice:total}]}};
  });
  const collections=[],returnDrafts=[],recordedReturns=[],outcomes=[];
  let canRecord=true;
  const snapshot=()=>({trip:{...trip},invoices,collections:[...collections],returnDrafts:[...returnDrafts],recordedReturns:[...recordedReturns],outcomes:[...outcomes],canRecord});
  deliveryApi.getReconciliation=async()=>({data:snapshot()});
  deliveryApi.recordCollection=async (tripId,invoiceId,data,key)=>{
   assert.equal(tripId,5);assert.ok(key);
   const record={...data,id:collections.length+1,invoiceId};
   collections.push(record);
   return {data:record};
  };
  deliveryApi.recordOutcome=async (tripId,invoiceId,data)=>{
   assert.equal(tripId,5);
   assert.equal(data.expectedVersion,null);
   assert.equal(data.reason,data.outcome==='NOT_DELIVERED'?'Customer was unavailable':undefined);
   const outcome={invoiceId,outcome:data.outcome,reason:data.reason,version:0};
   outcomes.push(outcome);
   return {data:outcome};
  };
  salesReturnApi.getReasons=async()=>({data:[{id:1,name:'Wrong item'}]});
  salesReturnApi.searchProducts=async()=>({data:[]});
  salesReturnApi.eligibleLines=async params=>{
   assert.equal(params.deliveryId,5);assert.equal(Number(params.customerId),2);
   return {data:[{invoiceId:9,invoiceItemId:91,invoiceNumber:'INV-9',invoiceDate:'2026-01-01',deliveryStatus:'DELIVERED',productId:19,productName:'Widget',availableQuantity:4,unitPrice:10,netUnitAmount:10}]};
  };
  salesReturnApi.saveDeliveryDraft=async (tripId,customerId,data)=>{
   assert.equal(tripId,5);assert.equal(customerId,2);assert.equal(data.invoiceId,2);
   assert.equal(data.lines[0].invoiceItemId,91);assert.equal(data.lines[0].quantity,2);
   const draft={id:99,deliveryId:5,customerId:2,invoiceId:2,deliveryNumber:'DEL-5',invoiceNumber:'INV-2',customerName:'Customer 2',recordVersion:0,lines:data.lines.map(l=>({...l,productName:'Widget'}))};
   returnDrafts.splice(0,returnDrafts.length,draft);
   return {data:draft};
  };
  let submitted,viewedInvoice;
  deliveryApi.recordArrival=async (tripId,data)=>{
   assert.equal(tripId,5);assert.equal(data.expectedVersion,3);
   Object.assign(trip,{recordVersion:4,reportedArrivalTime:data.arrivalTime,arrivalRemarks:data.remarks});
   return {data:{...trip}};
  };
  const render=async user=>act(async()=>root.render(React.createElement(Workspace,{key:user.roles?.join(',') || user.permissions.join(','),preview:snapshot(),user,onViewInvoice:invoice=>{viewedInvoice=invoice;},onClose:()=>{},onSubmit:value=>{submitted=value;}})));
  const button=(name,scope=host)=>[...scope.querySelectorAll('button')].find(node=>node.textContent.trim()===name || node.getAttribute('aria-label')===name);
  const click=async node=>act(async()=>node.click());
  const fill=async (node,value)=>act(async()=>{
   Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node),'value').set.call(node,value);
   node.dispatchEvent(new window.Event(node.tagName==='SELECT'?'change':'input',{bubbles:true}));
  });
  await render({roles:['ROLE_ADMIN']});
  const search=host.querySelector('[aria-label="Search trip invoices"]');
  assert.ok(search.closest('.erp-search-group'));
  const toolbar=search.closest('.trip-invoice-toolbar');
  assert.ok(toolbar.classList.contains('employee-directory-toolbar'));
  assert.equal(toolbar.querySelector('[aria-label="Trip activity totals"]'),null);
  const footer=host.querySelector('.trip-activity-footer');
  assert.ok(footer.querySelector('[aria-label="Trip activity totals"]'));
  const closeButton=button('Close',footer);
  assert.ok(closeButton);
  assert.equal(closeButton.querySelector('svg'),null);
  assert.doesNotMatch(footer.textContent,/needs? a delivery decision/);
  assert.equal(toolbar.querySelector('button[aria-label="Refresh trip activity"]'),null);
  const statusFilter=button('Invoice status filter',toolbar);
  assert.ok(statusFilter.previousElementSibling.contains(search));
  const chooseStatus=async value=>{
   await click(statusFilter);
   await click(document.querySelector(`[aria-label="Invoice status filter options"] [data-value="${value}"]`));
  };
  await chooseStatus('IN_TRANSIT');
  await fill(search,'Customer 2');
  assert.equal(host.querySelectorAll('.trip-invoice-row').length,1);
  await chooseStatus('ALL');
  await fill(search,'Unmatched invoice');
  assert.match(host.querySelector('.sales-table-empty-row').textContent,/No invoices match your search/);
  await click(host.querySelector('[aria-label="Clear search text"]'));
  const table=host.querySelector('table.erp-table[aria-label="Delivery invoices"]');
  assert.deepEqual([...table.querySelectorAll('th[scope="col"]')].map(cell=>cell.textContent),
    ['Invoice number','Customer','Invoice total','Previous balance','Total bill to pay','Status','Remarks']);
  const rows=table.querySelectorAll('tbody .trip-invoice-row');
  assert.equal(rows.length,3);
  assert.doesNotMatch(rows[0].textContent,/Needs decision/);
  assert.equal(rows[0].querySelector('.trip-invoice-name').textContent,'Customer 1');
  assert.equal(rows[0].querySelector('.trip-invoice-status-column .erp-status-badge').textContent,'On Delivery');
  assert.deepEqual([...rows[2].querySelectorAll('td.trip-invoice-amount')].map(value=>value.textContent),['LKR 12,500,000.00','LKR 0.00','LKR 12,500,000.00']);
  assert.equal(button('Complete Delivery').disabled,true);
  assert.equal(button('Add Payment',rows[0]),undefined);
  await click(rows[1].querySelector('.trip-invoice-number'));
  assert.equal(viewedInvoice.id,2);
  assert.ok(!host.querySelector('.trip-invoice-dialog[open]'),'The invoice number opens only the Sales Invoice popup');
  for (const [index,method,amount] of [[0,'CASH','30'],[1,'BANK_TRANSFER','40']]) {
   assert.equal(button('Delivered',rows[index]),undefined);
   assert.equal(button('Not Delivered',rows[index]),undefined);
   await click(rows[index]);
   const choiceModal=host.querySelector('.trip-choice-dialog[open]');
   assert.ok(choiceModal,'Clicking a pending row opens the Delivered / Not Delivered choice popup');
   assert.ok(choiceModal.querySelector('table[aria-label="Outstanding invoices breakdown"]'),'Choice popup shows the settlement table');
   assert.ok(button('Delivered',choiceModal).classList.contains('trip-delivered-button'));
   assert.ok(button('Not Delivered',choiceModal).classList.contains('trip-sales-return-button'));
   await click(button('Delivered',choiceModal));
   const modal=host.querySelector('.trip-invoice-dialog[open]');
   assert.match(modal.textContent,new RegExp('INV-'+(index+1)));
   assert.equal(modal.querySelector('.trip-invoice-items'),null);
   assert.equal(button('Back to Invoices',modal),undefined);
   assert.ok(button('Add Payment',modal),'Add Payment button opens payment popup');
   assert.ok(button('Add Sales Return',modal).classList.contains('trip-sales-return-button'));
   assert.doesNotMatch(modal.textContent,/Payments and sales returns/);
   assert.equal(button('Mark Not Delivered',modal),undefined,'Not Delivered button is removed from Delivered review popup');
   assert.ok(button('Mark Delivered',modal).classList.contains('erp-button-primary'));
   assert.ok(button('Mark Delivered',modal).classList.contains('trip-delivered-button'));
   assert.equal(button('Mark Delivered',modal).disabled,false,'Mark Delivered is optional of payment and sales return and starts enabled');
   assert.doesNotMatch(modal.textContent,/Record payment or terms for/);
   const invoiceAmounts=modal.querySelector('[aria-label="Invoice amounts"]').textContent;
   assert.match(invoiceAmounts,new RegExp(`^Invoice numberINV-${index+1}Total bill amountLKR `));
   assert.doesNotMatch(invoiceAmounts,/Invoice total|Total amount to pay|Remaining balance/);
   const minAlert=modal.querySelector('.trip-min-payment-alert');
   assert.ok(minAlert,'Minimum collection banner always shows above the table');
   assert.match(minAlert.textContent,/No previous outstanding due\. Ready to mark Delivered\./);
   const settlementTable=modal.querySelector('[aria-label="Outstanding invoices breakdown"]');
   assert.equal(minAlert.nextElementSibling,modal.querySelector('.trip-outstanding-breakdown'));
   assert.ok(settlementTable,'Settlement table always renders in the Delivered popup even without prior outstanding or advance');
   assert.match(settlementTable.textContent,new RegExp(`INV-${index+1}.*LKR 100\\.00.*LKR 0\\.00.*LKR 100\\.00.*Unpaid`));
   assert.equal(modal.querySelector('.trip-payment-dialog'),null,'Payment form is in a separate popup rather than inline');
   await click(button('Add Payment',modal));
   assert.equal(host.querySelector('.trip-invoice-dialog[open]'),null,'Opening Add Payment closes the Delivered popup behind it');
   let paymentModal=host.querySelector('.trip-payment-dialog[open]');
   assert.ok(paymentModal,'Clicking Add Payment opens the payment popup');
   if (index===0) {
    await click(button('Close payment',paymentModal));
    assert.equal(host.querySelector('.trip-payment-dialog[open]'),null,'Close payment closes the payment popup');
    const reopenedModal=host.querySelector('.trip-invoice-dialog[open]');
    assert.ok(reopenedModal,'Closing payment brings back the Delivered popup');
    await click(button('Add Payment',reopenedModal));
    assert.equal(host.querySelector('.trip-invoice-dialog[open]'),null);
    paymentModal=host.querySelector('.trip-payment-dialog[open]');
   }
   assert.ok(paymentModal.querySelector('[aria-label="Payment amount summary"]'));
   const methodCombo=paymentModal.querySelector('button[role="combobox"][aria-label="Payment method"]');
   assert.ok(methodCombo?.classList.contains('modern-filter-trigger'),'Payment method uses the GRN FilterSelect dropdown theme');
   await click(methodCombo);
   await click(paymentModal.querySelector(`[aria-label="Payment method options"] [data-value="${method}"]`));
   const amountInput=paymentModal.querySelector('input[inputmode=decimal]');
   await fill(amountInput,'abc');
   assert.equal(amountInput.value,'','Amount collected rejects non-numeric text');
   await fill(amountInput,'-10');
   assert.equal(amountInput.value,'','Amount collected rejects negative values');
   await fill(amountInput,amount);
   await fill(amountInput,`${amount}.999`);
   assert.equal(amountInput.value,amount,'Amount collected rejects more than 2 decimal places');
   if (method==='BANK_TRANSFER') {
    assert.equal(button('Record Payment',paymentModal).disabled,true);
    await fill(paymentModal.querySelector('input[maxlength]'),'CH-100');
   }
   await click(button('Record Payment',paymentModal));
   assert.equal(host.querySelector('.trip-payment-dialog[open]'),null,'Saving closes payment popup');
   const updatedModal=host.querySelector('.trip-invoice-dialog[open]');
   assert.ok(updatedModal,'Saving a payment brings back the invoice popup');
   assert.ok(button('View Payment',updatedModal));
   assert.match(updatedModal.querySelector('[aria-label="Invoice amounts"]').textContent,new RegExp(`PaidLKR ${amount}\\.00Sales return products0`));
   assert.match(updatedModal.querySelector('[aria-label="Outstanding invoices breakdown"]').textContent,new RegExp(`INV-${index+1}.*LKR 100\\.00.*LKR ${amount}\\.00.*Partial`));
   await click(button('Close',updatedModal.querySelector('footer')));
   const reopenedChoice=host.querySelector('.trip-choice-dialog[open]');
   assert.match(reopenedChoice.textContent,new RegExp(`Delivery Status · INV-${index+1}`));
   assert.ok(!host.querySelector('.trip-invoice-dialog[open]'));
   await click(button('Close delivery status choice',reopenedChoice));
  }
  const totals=()=>footer.querySelector('[aria-label="Trip activity totals"]').textContent;
  assert.match(totals(),/Invoice valueLKR 12,500,200\.00Payments collectedLKR 70\.00/);
  assert.equal(footer.querySelector('[title="Cash in vehicle LKR 30.00"]')?.textContent,'LKR 70.00');
  for (const [index,method,balance] of [[0,'CREDIT','70.00'],[1,'BILL_TO_BILL','60.00']]) {
   await click(rows[index]);
   await click(button('Delivered',host.querySelector('.trip-choice-dialog[open]')));
   await click(button('View Payment',host.querySelector('.trip-invoice-dialog[open]')));
   const paymentModal=host.querySelector('.trip-payment-dialog[open]');
   await click(button('Edit Payment',paymentModal));
   await fill(paymentModal.querySelector('select'),method);
   assert.equal(paymentModal.querySelector('input[inputmode=decimal]').value,balance);
   await click(button('Record Payment Terms',paymentModal));
   await click(button('Close invoice',host.querySelector('.trip-invoice-dialog[open]')));
   await click(button('Close delivery status choice',host.querySelector('.trip-choice-dialog[open]')));
  }
  assert.match(totals(),/Payments collectedLKR 70.00/,'Unpaid terms do not count as money collected');
  await click(rows[1]);
  await click(button('Delivered',host.querySelector('.trip-choice-dialog[open]')));
  await click(button('Add Sales Return',host.querySelector('.trip-invoice-dialog[open]')));
  assert.equal(host.querySelector('.trip-invoice-dialog[open]'),null,'Opening Add Sales Return closes the Delivered popup behind it');
  await click(button('Cancel',host.querySelector('.trip-return-dialog[open]')));
  assert.equal(host.querySelector('.trip-return-dialog[open]'),null,'Cancelling sales return closes return popup');
  const returnedChoiceModal=host.querySelector('.trip-invoice-dialog[open]');
  assert.ok(returnedChoiceModal,'Cancelling sales return brings back the Delivered popup');
  await click(button('Add Sales Return',returnedChoiceModal));
  assert.equal(host.querySelector('.trip-invoice-dialog[open]'),null);
  const returnModal=host.querySelector('.trip-return-dialog[open]');
  assert.equal(returnModal.querySelector('input[readonly]').value,'Customer 2');
  assert.equal(returnModal.querySelector('[aria-label="Delivery balance context"]'),null);
  assert.equal(returnModal.querySelector('label[for="sales-return-trip-customer"]')?.textContent,'Customer');
  await act(async()=>returnModal.querySelector('[aria-label="Search returned product"]').focus());
  await click([...returnModal.querySelectorAll('[role="option"]')].find(option=>option.textContent.includes('Widget')));
  await fill(returnModal.querySelector('[aria-label="Return quantity"]'),'2');
  await click(returnModal.querySelector('[aria-label="Sales return reason"]'));
  await click(returnModal.querySelector('[role="option"][data-value="Wrong item"]'));
  await click(button('Add Product',returnModal));
  await click(button('Send to Sales Return Review',returnModal));
  assert.doesNotMatch(totals(),/Sales returns/);
  assert.equal(submitted,undefined,'Entry saves do not complete the delivery');
  const reopenedAfterReturn=host.querySelector('.trip-invoice-dialog[open]');
  assert.ok(reopenedAfterReturn,'Saving a return brings back the invoice popup');
  assert.ok(button('View Sales Return',reopenedAfterReturn));
  assert.match(reopenedAfterReturn.querySelector('[aria-label="Invoice amounts"]').textContent,/PaidLKR 40\.00Sales return products1/);
  await click(button('Mark Delivered',reopenedAfterReturn));
  const confirmDeliveredModal=host.querySelector('.trip-confirm-delivered-dialog[open]');
  assert.ok(confirmDeliveredModal,'Clicking Mark Delivered opens confirmation popup');
  await click(button('Confirm Delivered',confirmDeliveredModal));
  assert.equal(host.querySelector('.trip-invoice-dialog[open]'),null,'Confirming Delivered closes the popup and returns to the delivery invoice table');
  assert.equal(rows[1].querySelector('.erp-status-badge').dataset.status,'DELIVERED');
  await click(rows[1]);
  const lockedModal=host.querySelector('.trip-invoice-dialog[open]');
  assert.equal(button('Add Payment',lockedModal),undefined);
  assert.equal(button('Add Sales Return',lockedModal),undefined);
  const editDeliveryBtn=button('Edit Delivery',lockedModal);
  assert.ok(editDeliveryBtn,'Clicking a delivered row opens the popup with Edit Delivery button to unlock edits');
  assert.ok(editDeliveryBtn.classList.contains('erp-button-primary'));
  assert.ok(editDeliveryBtn.classList.contains('trip-edit-delivery-button'));
  await click(button('Close invoice',lockedModal));

  await click(rows[0]);
  await click(button('Delivered',host.querySelector('.trip-choice-dialog[open]')));
  await click(button('Mark Delivered'));
  await click(button('Confirm Delivered',host.querySelector('.trip-confirm-delivered-dialog[open]')));
  assert.equal(host.querySelector('.trip-invoice-dialog[open]'),null);
  await click(rows[2].querySelector('.trip-invoice-name'));
  const choiceForMissed=host.querySelector('.trip-choice-dialog[open]');
  assert.ok(choiceForMissed,'Clicking row 3 opens Delivered / Not Delivered choice first');
  await click(button('Not Delivered',choiceForMissed));
  await click(button('Back',host.querySelector('.trip-not-delivered-dialog[open]')));
  assert.ok(host.querySelector('.trip-choice-dialog[open]'),'Back returns to the Delivered / Not Delivered choice popup');
  assert.ok(!host.querySelector('.trip-not-delivered-dialog[open]'),'Back closes the Not Delivered confirmation');
  await click(button('Not Delivered',host.querySelector('.trip-choice-dialog[open]')));
  const notDeliveredDialog=host.querySelector('dialog.supplier-status-dialog.supplier-status-deactivate[aria-labelledby="trip-not-delivered-title"][open]');
  assert.match(notDeliveredDialog.textContent,/scheduled on another trip/);
  assert.ok(button('Back',notDeliveredDialog));
  const confirmNotDeliveredBtn=button('Return to Pending',notDeliveredDialog);
  assert.ok(confirmNotDeliveredBtn.classList.contains('supplier-status-confirm'));
  assert.equal(confirmNotDeliveredBtn.disabled,true,'Return to Pending is disabled until a reason is entered');
  assert.doesNotMatch(notDeliveredDialog.textContent,/optional/i);
  await fill(notDeliveredDialog.querySelector('textarea'),'   ');
  assert.equal(confirmNotDeliveredBtn.disabled,true,'Whitespace-only reason keeps Return to Pending disabled');
  await fill(notDeliveredDialog.querySelector('textarea'),'  Customer was unavailable  ');
  assert.equal(confirmNotDeliveredBtn.disabled,false);
  assert.equal(outcomes.length,2,'Opening the confirmation does not save the outcome');
  await click(button('Return to Pending'));
  assert.ok(!host.querySelector('.trip-invoice-dialog[open]'),'Returning to Pending closes the delivery popup');
  assert.match(rows[2].textContent,/Returned to Pending/);
  assert.match(rows[2].textContent,/Reason Customer was unavailable/);
  assert.equal(rows[2].querySelector('.erp-status-badge').dataset.status,'NOT_DELIVERED');
  assert.equal(button('Add Payment'),undefined);
  const tripTotals=totals();
  await chooseStatus('DELIVERED');
  assert.equal(table.querySelectorAll('.trip-invoice-row').length,2);
  await fill(search,'Customer 3');
  assert.match(table.querySelector('.sales-table-empty-row').textContent,/No invoices match your filters/);
  await chooseStatus('NOT_DELIVERED');
  assert.match(table.querySelector('.trip-invoice-row').textContent,/Reason Customer was unavailable/);
  assert.equal(table.querySelectorAll('.trip-invoice-row').length,1);
  await click(host.querySelector('[aria-label="Clear search text"]'));
  await chooseStatus('IN_TRANSIT');
  assert.equal(table.querySelectorAll('.trip-invoice-row').length,0);
  await chooseStatus('ALL');
  assert.equal(table.querySelectorAll('.trip-invoice-row').length,3);
  assert.equal(totals(),tripTotals);

  await render({permissions:['DELIVERY_VIEW','PAYMENT_CREATE']});
  assert.match(host.querySelectorAll('.trip-invoice-row')[2].textContent,/Reason Customer was unavailable/);
  assert.equal(host.querySelector('[aria-label="Actual arrival date and time"]'),null);
  await click(button('Complete Delivery'));
  const arrivalModal=host.querySelector('dialog[open]');
  assert.ok(arrivalModal.querySelector('textarea'));
  assert.equal(button('Submit & Mark Delivered',arrivalModal),undefined);
  const arrival=arrivalModal.querySelector('[aria-label="Actual arrival date and time"]');
  await fill(arrival,'2026-01-01T07:59');
  assert.equal(button('Save Arrival',arrivalModal).disabled,true);
  await fill(arrival,'2026-01-01T14:00');
  await fill(arrivalModal.querySelector('textarea'),'Arrived at the rear entrance\nReceipts checked.');
  await click(button('Save Arrival',arrivalModal));
  assert.match(host.textContent,/Arrival reported.*2026-01-01 14:00/);
  assert.equal(submitted,undefined);

  await render({roles:['ROLE_ADMIN']});
  await click(button('Complete Delivery'));
  assert.equal(button('Submit & Mark Delivered').disabled,true);
  await click(host.querySelector('input[type=checkbox]'));
  assert.equal(host.querySelector('dialog textarea').value,'Arrived at the rear entrance\nReceipts checked.');
  await click(button('Submit & Mark Delivered'));
  assert.equal(submitted.notes,'Arrived at the rear entrance\nReceipts checked.');
  assert.equal(submitted.returnTime,'2026-01-01T14:00:00');
  assert.equal(submitted.expectedTripVersion,4);
  assert.deepEqual(submitted.reviewedCollectionIds,[1,2,3,4]);
  assert.deepEqual(submitted.reviewedReturnVersions,{});
  assert.deepEqual(submitted.reviewedOutcomeVersions,{'1':0,'2':0,'3':0});
  assert.ok(submitted.reconciliation.every(row=>row.payments.length===0 && row.returns.length===0));
  assert.equal('endOdometer' in submitted,false);

  canRecord=false;
  await render({permissions:['DELIVERY_VIEW']});
  assert.match(totals(),/Payments collectedLKR 70.00/);
  assert.equal(button('Submit & Mark Delivered'),undefined);
  assert.equal(button('Complete Delivery'),undefined);
  assert.equal(button('Add Sales Return'),undefined);
 } finally {
  await act(async()=>root.unmount());await server.close();await window.happyDOM.close();
  for(const key of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];
 }
});

test('Dispatch and Complete Delivery save planned and actual arrival times',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,localStorage:window.localStorage,IS_REACT_ACT_ENVIRONMENT:true});const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
  const apis=await server.ssrLoadModule('/src/api/apiClient.js');for(const [name,api] of Object.entries(apis))if(name.endsWith('Api') && api && typeof api==='object')for(const key of Object.keys(api))if(typeof api[key]==='function')api[key]=async()=>({data:[]});
  apis.setAccessToken(`test.${Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')}.sig`);apis.authApi.getMe=async()=>({data:{username:'admin',roles:['ROLE_ADMIN'],permissions:['DELIVERY_VIEW','DELIVERY_MANAGE']}});
  const invoice={id:10,recordVersion:7,invoiceNumber:'INV-10',customerName:'Auto House',customerAddress:'Main Street',netTotal:100,balanceAmount:100,subtotal:100,deliveryStatus:'OUT_FOR_DELIVERY',items:[{id:20,productName:'Part',productSku:'PART',quantity:10,unitPrice:10,totalPrice:100}]};
  apis.salesApi.getById=async id=>{
   assert.equal(Number(id),10);
   return {data:{...invoice,items:[{...invoice.items[0],productName:'Detailed Part'}]}};
  };
  let trip={id:1,deliveryNumber:'DEL-10',status:'IN_TRANSIT',routeName:'Colombo',vehicleNumber:'CAB-1234',departureTime:'2026-01-01T10:00:00',scheduledDate:'2026-01-01',totalInvoicesCount:1,totalAmount:100,invoices:[invoice]},payload,previewCalls=0;
  apis.deliveryApi.search=async()=>({data:[trip]});apis.deliveryApi.getById=async()=>({data:trip});apis.deliveryApi.getReconciliation=async()=>{previewCalls++;return {data:{trip,invoices:[{invoice,returnable:{20:10}}],collections:[{id:1,invoiceId:10,method:'CREDIT',amount:100}],outcomes:[{invoiceId:10,version:0,outcome:'DELIVERED'}]}};};
  let dispatchPayload;
  apis.deliveryApi.dispatch=async(id,request)=>{
   assert.equal(id,1);
   dispatchPayload=request;
   trip={...trip,...request,status:'IN_TRANSIT'};
   return {data:{data:trip}};
  };
  apis.deliveryApi.complete=async(id,request)=>{assert.equal(id,1);payload=request;trip={...trip,status:'DELIVERED',returnTime:request.returnTime,invoices:[{...invoice,deliveryStatus:'DELIVERED'}]};return {data:trip};};
  const {AuthProvider}=await server.ssrLoadModule('/src/context/AuthContext.jsx');const {ToastProvider}=await server.ssrLoadModule('/src/context/ToastContext.jsx');const {default:Hub}=await server.ssrLoadModule('/src/views/DeliveryHub.jsx');
  await act(async()=>root.render(React.createElement(AuthProvider,null,React.createElement(ToastProvider,null,React.createElement(Hub,{activeSubTab:'deliveries'})))));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,150)));
  assert.equal(host.querySelector('.delivery-change-status'),null);
  await act(async()=>host.querySelector('tbody tr').click());const button=text=>[...host.querySelectorAll('button')].find(node=>node.textContent.trim()===text || node.getAttribute('aria-label')===text);
  const chooseDepartureDate=async (type,value)=>{
   const trigger=button(`${type} date range`);
   await act(async()=>trigger.click());
   const picker=document.querySelector(`[aria-label="Choose ${type} date range"]`);
   const selected=new Date(`${value}T12:00:00`);
   const shown=new Date(`1 ${picker.querySelector('.date-range-month strong').textContent}`);
   const delta=(selected.getFullYear()-shown.getFullYear())*12+selected.getMonth()-shown.getMonth();
   const navigation=picker.querySelector(`[aria-label="${delta<0?'Previous':'Next'} month"]`);
   for(let i=0;i<Math.abs(delta);i++) await act(async()=>navigation.click());
   const label=selected.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
   const day=picker.querySelector(`button[aria-label="${label}"]`);
   await act(async()=>day.click());
   await act(async()=>day.click());
  };
  assert.equal(host.querySelector('.purchase-inspection-table tbody [data-status]').textContent.trim(),'On Delivery');
  await act(async()=>host.querySelector('.purchase-inspection-table tbody tr').click());
  assert.ok(host.querySelector('[aria-label="Invoice Details"]'));assert.match(host.querySelector('[aria-label="Invoice Details"]').textContent,/Part/);assert.match(host.querySelector('[aria-label="Invoice Details"]').textContent,/PART/);
  await act(async()=>host.querySelector('[aria-label="Close invoice details"]').click());
  assert.equal(host.querySelector('.purchase-inspection-detail-actions')?.textContent.includes('Complete Delivery') || false,false);
  assert.equal(button('Trip Activity'),undefined);
  await act(async()=>host.querySelector('[aria-label="Close Delivery details"]').click());
  await act(async()=>button('Dispatch Delivery').click());
  assert.equal(host.querySelector('.delivery-theme')?.getAttribute('data-focused'),'true','Dispatch Delivery enters full-page Warehouse Review focus mode');
  assert.equal(host.querySelector('.erp-page-header'),null,'Dispatch Delivery hides page header in full-page mode');
  assert.equal(host.querySelector('.erp-tabs'),null,'Dispatch Delivery hides module tabs in full-page mode');
  assert.ok(host.querySelector('.delivery-workflow-queue .onhold-review-header'),'Dispatch Delivery uses Onhold Warehouse Review header shell');
  assert.ok(host.querySelector('[aria-label="Deliveries to dispatch"]'));assert.equal(host.querySelectorAll('tbody tr[title]').length,0,'In-transit deliveries cannot be dispatched');
  const dispatchSearch=host.querySelector('[aria-label="Search Deliveries to dispatch"]');
  assert.ok(dispatchSearch.closest('.erp-search-group').nextElementSibling===button('Planned departure date range'));
  trip={...trip,status:'SCHEDULED',departureTime:null,plannedDeparture:'2025-12-31T08:00:00',plannedArrival:'2026-01-01T13:00:00'};
  await act(async()=>host.querySelector('[aria-label="Refresh Deliveries to dispatch"]').click());
  await chooseDepartureDate('Planned departure','2026-01-01');
  assert.equal(host.querySelectorAll('tbody tr[title]').length,0,'Dispatch filters by planned departure');
  await chooseDepartureDate('Planned departure','2025-12-31');
  assert.equal(host.querySelectorAll('tbody tr[title]').length,1);
  await act(async()=>host.querySelector('tbody tr[title]').click());
  const fillInput=async(label,value)=>act(async()=>{
   const input=host.querySelector(`input[aria-label="${label}"]`);
   Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,value);
   input.dispatchEvent(new window.Event('input',{bubbles:true}));
  });
  assert.equal(host.querySelector('input[aria-label="Planned arrival date and time"]').value,'2026-01-01T13:00');
  await fillInput('Departure time','2026-01-01T10:00');
  await fillInput('Planned arrival date and time','2026-01-01T09:00');
  const dispatchConfirm=host.querySelector('[aria-label="Dispatch delivery"] .supplier-status-confirm');
  assert.equal(dispatchConfirm.disabled,true);
  await fillInput('Planned arrival date and time','2026-01-01T14:00');
  await act(async()=>dispatchConfirm.click());
  assert.equal(dispatchPayload.plannedArrival,'2026-01-01T14:00:00');
  assert.equal(dispatchPayload.departureTime,'2026-01-01T10:00:00');
  assert.equal(host.querySelectorAll('tbody tr[title]').length,0,'Confirmed dispatch leaves the dispatch queue');
  await act(async()=>host.querySelector('[aria-label="Close dispatch delivery list"]').click());
  await act(async()=>button('Complete Delivery').click());assert.equal(previewCalls,0,'Opening the queue does not select a delivery');
  assert.equal(host.querySelector('.delivery-theme')?.getAttribute('data-focused'),'true','Complete Delivery enters full-page Warehouse Review focus mode');
  assert.equal(host.querySelector('.erp-page-header'),null,'Complete Delivery hides page header in full-page mode');
  assert.ok(host.querySelector('.delivery-workflow-queue .onhold-review-header'),'Complete Delivery uses Onhold Warehouse Review header shell');
  assert.ok(host.querySelector('[aria-label="Deliveries to complete"]'));assert.match(host.textContent,/DEL-10/);
  const completeSearch=host.querySelector('[aria-label="Search Deliveries to complete"]');
  assert.ok(completeSearch.closest('.erp-search-group').nextElementSibling===button('Actual departure date range'));
  assert.equal(button('Actual departure date range').classList.contains('has-range'),false);
  await chooseDepartureDate('Actual departure','2026-01-01');
  assert.equal(host.querySelectorAll('tbody tr[title]').length,1,'Complete Delivery filters by actual departure');
  assert.match(host.querySelector('.delivery-trip-departure.erp-table-cell').textContent,/2026-01-01/);
  await fillInput('Search Deliveries to complete','DEL-10');
  await act(async()=>host.querySelector('tbody tr').click());
  assert.equal(previewCalls,1);
  const workspace=host.querySelector('.delivery-theme > .delivery-workflow-page.delivery-completion');
  assert.ok(workspace.querySelector('.onhold-review-header'));
  assert.doesNotMatch(workspace.querySelector('.trip-invoice-row').textContent,/View Invoice/);
  assert.equal(workspace.querySelector('.trip-activity-body').nextElementSibling,workspace.querySelector('.trip-activity-footer'));
  assert.equal(workspace.getAttribute('aria-modal'),null);
  assert.equal(host.querySelector('[aria-label="Deliveries to complete"]'),null);
  assert.equal(document.activeElement.id,'delivery-completion-title');

  await fillInput('Search trip invoices','INV-10');
  await act(async()=>workspace.querySelector('.trip-invoice-number').click());
  const invoiceView=host.querySelector('.invoice-details-popup[aria-label="Invoice Details"]');
  assert.match(invoiceView.textContent,/Sales Invoice/);
  assert.match(invoiceView.textContent,/INV-10/);
  assert.match(invoiceView.textContent,/Detailed Part/);
  assert.ok(!host.querySelector('.trip-invoice-dialog[open]'),'The invoice link opens only the Sales Invoice popup');
  await act(async()=>invoiceView.querySelector('[aria-label="Close invoice details"]').click());
  assert.equal(workspace.querySelector('[aria-label="Search trip invoices"]').value,'INV-10');
  await act(async()=>workspace.querySelector('.trip-invoice-row').click());
  const review=workspace.querySelector('.trip-invoice-dialog[open]');
  assert.match(review.textContent,/INV-10/);
  await act(async()=>review.querySelector('[aria-label="Close invoice"]').click());

  await act(async()=>workspace.querySelector('[aria-label="Back to Complete Delivery list"]').click());
  assert.equal(document.activeElement.id,'delivery-workflow-title');
  assert.equal(host.querySelector('[aria-label="Search Deliveries to complete"]').value,'DEL-10');
  assert.ok(button('Actual departure date range').classList.contains('has-range'));
  await act(async()=>host.querySelector('tbody tr').click());
  assert.equal(previewCalls,2);
  await act(async()=>button('Complete Delivery').click());
  assert.equal(host.querySelector('input[aria-label="Actual arrival date and time"]').value,'2026-01-01T14:00','Arrival popup defaults to planned arrival date/time instead of current date');
  await fillInput('Actual arrival date and time','2026-01-01T09:30');
  assert.equal(button('Submit & Mark Delivered').disabled,true);
  await fillInput('Actual arrival date and time','2026-01-01T14:30');
  await act(async()=>button('Submit & Mark Delivered').click());
  assert.equal(payload.returnTime,'2026-01-01T14:30:00');
  assert.deepEqual(payload.reconciliation,[{invoiceId:10,expectedVersion:7,returnReason:'',returns:[],payments:[]}]);assert.equal(host.querySelector('.delivery-completion'),null);assert.equal(trip.status,'DELIVERED');
  assert.ok(host.querySelector('[aria-label="Deliveries to complete"]'));
  assert.equal(host.querySelectorAll('tbody tr[title]').length,0);
 }finally{await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','localStorage','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});

test('Invoice delivery dialog displays previous outstanding and FIFO settlement breakdown',async()=>{
 const window=new Window();
 Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=await import('react-dom/client');
 const host=document.createElement('div');
 document.body.append(host);
 const root=createRoot(host);
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try {
  const apis=await server.ssrLoadModule('/src/api/apiClient.js');
  const recordedPayloads=[];
  let collections=[];
  apis.deliveryApi.getReconciliation=async()=>({data:{
   trip:{id:99,deliveryNumber:'DEL-99',status:'IN_TRANSIT',recordVersion:1,routeName:'North',vehicleNumber:'CAR-1',departureTime:'2026-01-01T08:00:00'},
   invoices:[{
    invoice:{
     id:202,invoiceNumber:'INV-CUR-2',customerId:10,customerName:'Delta Mart',
     netTotal:370.5,balanceAmount:370.5,previousOutstandingBalance:200,totalAmountToPay:570.5,
     customerAdvanceBalance:0,previousAdvanceBalance:0,items:[],
    },
    returnable:{},hasNonCashPayment:false,
    outstandingInvoices:[{invoiceId:101,invoiceNumber:'INV-OLD-1',invoiceDate:'2026-01-01',netTotal:200,balanceAmount:200}],
   }],
   collections,recordedReturns:[],outcomes:[],canRecord:true,
  }});
  apis.deliveryApi.recordCollection=async(_tripId,_invoiceId,payload)=>{
   recordedPayloads.push(payload);
   const created={id:collections.length+1,invoiceId:202,...payload};
   collections=[...collections,created];
   return {data:created};
  };
  const {default:Workspace}=await server.ssrLoadModule('/src/components/DeliveryCompletionWorkspace.jsx');
  const preview=await apis.deliveryApi.getReconciliation(99);
  await act(async()=>root.render(React.createElement(Workspace,{preview:preview.data,user:{roles:['ROLE_ADMIN']},onViewInvoice:()=>{},onClose:()=>{},onSubmit:()=>{}})));
  await act(async()=>host.querySelector('.trip-invoice-row').click());
  await act(async()=>[...host.querySelectorAll('.trip-choice-dialog button')].find(b=>b.textContent.trim()==='Delivered').click());
  const modal=host.querySelector('.trip-invoice-dialog[open]');
  const amounts=modal.querySelector('[aria-label="Invoice amounts"]').textContent;
  assert.match(amounts,/^Invoice numberINV-CUR-2Total bill amountLKR 570\.50$/);
  assert.match(modal.querySelector('.trip-min-payment-alert').textContent,/Collect at least LKR 200\.00.*before marking Delivered/);
  const markDelivered=[...modal.querySelectorAll('button')].find(b=>b.textContent.trim()==='Mark Delivered');
  assert.equal(markDelivered.disabled,true,'Mark Delivered stays disabled until previous outstanding is cleared');
  const breakdown=modal.querySelector('[aria-label="Outstanding invoices breakdown"]').textContent;
  assert.match(breakdown,/INV-OLD-1.*LKR 200\.00/);

  const fill=async (node,value)=>act(async()=>{
   Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node),'value').set.call(node,value);
   node.dispatchEvent(new window.Event(node.tagName==='SELECT'?'change':'input',{bubbles:true}));
  });
  await act(async()=>[...modal.querySelectorAll('button')].find(b=>b.textContent.trim()==='Add Payment').click());
  const firstPaymentModal=host.querySelector('.trip-payment-dialog[open]');
  const paymentSummary=dialog=>Object.fromEntries([...dialog.querySelectorAll('[aria-label="Payment amount summary"] > div')]
   .map(row=>[row.querySelector('dt').textContent,row.querySelector('dd').textContent]));
  assert.deepEqual(paymentSummary(firstPaymentModal),{
   'Remaining to collect':'LKR 570.50',
   'This invoice balance':'LKR 370.50',
   'Previous invoice balance':'LKR 200.00',
  });
  assert.doesNotMatch(firstPaymentModal.textContent,/Payment allocation|Balance details|Use minimum|Cancel Payment|Save Payment/);
  assert.match(firstPaymentModal.querySelector('.trip-min-payment-alert').textContent,
   /Collect at least LKR 200\.00 \(LKR 200\.00 more needed\) to clear previous outstanding before marking Delivered\./);
  await fill(firstPaymentModal.querySelector('select'),'CASH');
  await fill(firstPaymentModal.querySelector('input[inputmode=decimal]'),'300');
  assert.equal(firstPaymentModal.querySelectorAll('button[type="submit"]').length,1);
  await act(async()=>firstPaymentModal.querySelector('button[type="submit"]').click());
  const refreshedFirst=host.querySelector('.trip-invoice-dialog[open]');
  assert.equal(recordedPayloads[0].settlePreviousOutstanding,true);
  assert.match(refreshedFirst.querySelector('[aria-label="Outstanding invoices breakdown"]').textContent,/INV-OLD-1.*LKR 200\.00.*LKR 200\.00.*LKR 0\.00.*Paid/);
  assert.match(refreshedFirst.querySelector('[aria-label="Invoice amounts"]').textContent,/Invoice numberINV-CUR-2Total bill amountLKR 570\.50/);

  await act(async()=>[...refreshedFirst.querySelectorAll('button')].find(b=>b.textContent.trim()==='View Payment').click());
  const secondPaymentModal=host.querySelector('.trip-payment-dialog[open]');
  assert.deepEqual(paymentSummary(secondPaymentModal),{
   'Remaining to collect':'LKR 270.50',
   'Total bill':'LKR 570.50',
   'Paid':'LKR 300.00',
  });
  assert.ok(secondPaymentModal.querySelector('.trip-min-payment-alert.is-clear'));
  assert.match(secondPaymentModal.querySelector('.trip-min-payment-alert.is-clear').textContent,/Previous outstanding of LKR 200\.00 has already been collected\. Ready to mark Delivered\./);
  await act(async()=>[...secondPaymentModal.querySelectorAll('button')].find(b=>b.textContent.trim()==='Edit Payment').click());
  await fill(secondPaymentModal.querySelector('select'),'CASH');
  await fill(secondPaymentModal.querySelector('input[inputmode=decimal]'),'350');
  await act(async()=>secondPaymentModal.querySelector('button[type="submit"]').click());
  const refreshedSecond=host.querySelector('.trip-invoice-dialog[open]');
  assert.match(refreshedSecond.querySelector('[aria-label="Outstanding invoices breakdown"]').textContent,/INV-CUR-2.*\+LKR 79\.50 extra.*LKR 0\.00.*Overpaid/);
  assert.equal([...refreshedSecond.querySelectorAll('button')].find(b=>b.textContent.trim()==='Mark Delivered').disabled,false,'Mark Delivered unlocks once previous outstanding and balance are settled');
 } finally {
  await act(async()=>root.unmount());await server.close();await window.happyDOM.close();
  for(const key of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];
 }
});
