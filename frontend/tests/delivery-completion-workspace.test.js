import test from 'node:test';import assert from 'node:assert/strict';import React,{act} from 'react';import {createServer} from 'vite';import {Window} from 'happy-dom';
test('completion has payment entry only and requires review of every invoice before posting collections',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
  const {default:Workspace}=await server.ssrLoadModule('/src/components/DeliveryCompletionWorkspace.jsx');let submitted,closed=false;
  const invoice=id=>({id,recordVersion:4,invoiceNumber:`INV-${id}`,customerId:id,customerName:`Customer ${id}`,customerAddress:'Main Street',subtotal:100,discountAmount:0,cashDiscountAmount:5,taxRate:0,netTotal:95,balanceAmount:95,returnedAmount:0,items:[{id:id*10,productSku:`SKU-${id}`,productName:`Part ${id}`,quantity:10,unitPrice:10,totalPrice:100}]});
  const preview={trip:{id:1,deliveryNumber:'DEL-1',departureTime:'2026-01-01T10:00:00',startOdometer:100,rejectedReturns:[{id:300,returnNumber:'SR-HAND-BACK',customerName:'Customer 1',invoiceNumber:'INV-OLDER',invoiceDate:'2026-01-01',items:[{id:301,productName:'Rejected part',quantity:2,reason:'Not accepted'}]}]},invoices:[{invoice:invoice(1),returnable:{10:8}},{invoice:invoice(2),returnable:{20:10}}],returnDrafts:[],salesReturns:[{id:90,invoiceId:1,returnNumber:'SR-90',totalAmount:19,reason:'Wrong part',items:[]},{id:91,invoiceId:99,customerId:1,invoiceNumber:'INV-OLDER',customerName:'Customer 1',status:'REJECTED',returnNumber:'SR-OLDER',totalAmount:0,items:[{id:910,productName:'Old item',quantity:1,conditionType:'REJECTED'}]}]};
  const props={preview,user:{roles:['ROLE_ADMIN']},onSubmit:value=>{submitted=value;},onClose:()=>{closed=true;}};
  await act(async()=>root.render(React.createElement(Workspace,props)));
  const button=text=>[...host.querySelectorAll('button')].find(node=>node.textContent.trim()===text);
  const fill=async(label,value)=>act(async()=>{const input=host.querySelector(`[aria-label="${label}"]`);const prototype=input.tagName==='SELECT'?window.HTMLSelectElement.prototype:window.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(prototype,'value').set.call(input,value);input.dispatchEvent(new window.Event(input.tagName==='SELECT'?'change':'input',{bubbles:true}));});
  assert.ok(button('Submit & Mark Delivered').disabled);
  assert.doesNotMatch(host.textContent,/SR-90|SR-OLDER|Customer Sales Returns/);assert.equal(button('Add Sales Return'),undefined);
  await act(async()=>button('Add Payment').click());await fill('Payment amount 1','30');
  assert.match(host.querySelector('.completion-summary').textContent,/LKR 30.00.*LKR 65.00/s);await act(async()=>button('Confirm Invoice').click());
  assert.equal(host.querySelector('.completion-invoice-heading h2').textContent,'INV-2');assert.ok(button('Submit & Mark Delivered').disabled);
  await act(async()=>button('Add Payment').click());await fill('Payment method 1','CHEQUE');await fill('Payment amount 1','40');assert.ok(button('Confirm Invoice').disabled);await fill('Payment reference 1','CH-100');
  assert.match(host.querySelector('.completion-cash-note').textContent,/Cash discount removed/);await act(async()=>button('Confirm Invoice').click());assert.equal(button('Submit & Mark Delivered').disabled,true,'Rejected goods need hand-back confirmation');await act(async()=>host.querySelector('input[type=checkbox]').click());assert.equal(button('Submit & Mark Delivered').disabled,false);
  await fill('Trip end odometer','90');assert.ok(button('Submit & Mark Delivered').disabled);await fill('Trip end odometer','120');
  await act(async()=>button('Submit & Mark Delivered').click());assert.equal(submitted.reconciliation.length,2);assert.deepEqual(submitted.reconciliation[0].returns,[],'Already created returns are never submitted a second time');assert.equal(submitted.reconciliation[1].payments[0].method,'CHEQUE');assert.equal(submitted.reconciliation[1].payments[0].reference,'CH-100');assert.equal(submitted.endOdometer,120);assert.equal(submitted.rejectedGoodsConfirmed,true);
  await fill('Payment amount 1','30');assert.ok(button('Submit & Mark Delivered').disabled,'Editing an invoice requires confirmation again');
  await act(async()=>root.render(React.createElement(Workspace,{...props,busy:true,error:'Unable to save'})));assert.ok(button('Saving…').disabled);assert.match(host.textContent,/Unable to save/);
  await act(async()=>root.render(React.createElement(Workspace,props)));await act(async()=>document.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true})));assert.equal(closed,true);
 }finally{await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});

test('Complete Delivery action loads reconciliation and posts the reviewed invoice payload',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,localStorage:window.localStorage,IS_REACT_ACT_ENVIRONMENT:true});const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
  const apis=await server.ssrLoadModule('/src/api/apiClient.js');for(const [name,api] of Object.entries(apis))if(name.endsWith('Api') && api && typeof api==='object')for(const key of Object.keys(api))if(typeof api[key]==='function')api[key]=async()=>({data:[]});
  apis.setAccessToken(`test.${Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')}.sig`);apis.authApi.getMe=async()=>({data:{username:'admin',roles:['ROLE_ADMIN'],permissions:['DELIVERY_VIEW','DELIVERY_MANAGE']}});
  const invoice={id:10,recordVersion:7,invoiceNumber:'INV-10',customerName:'Auto House',customerAddress:'Main Street',netTotal:100,balanceAmount:100,subtotal:100,items:[{id:20,productName:'Part',productSku:'PART',quantity:10,unitPrice:10,totalPrice:100}]};
  let trip={id:1,deliveryNumber:'DEL-10',status:'IN_TRANSIT',routeName:'Colombo',vehicleNumber:'CAB-1234',departureTime:'2026-01-01T10:00:00',scheduledDate:'2026-01-01',totalInvoicesCount:1,totalAmount:100,invoices:[invoice]},payload,previewCalls=0;
  apis.deliveryApi.search=async()=>({data:[trip]});apis.deliveryApi.getById=async()=>({data:trip});apis.deliveryApi.getReconciliation=async()=>{previewCalls++;return {data:{trip,invoices:[{invoice,returnable:{20:10}}]}};};
  apis.deliveryApi.complete=async(id,request)=>{assert.equal(id,1);payload=request;trip={...trip,status:'DELIVERED',invoices:[{...invoice,deliveryStatus:'DELIVERED'}]};return {data:trip};};
  const {AuthProvider}=await server.ssrLoadModule('/src/context/AuthContext.jsx');const {ToastProvider}=await server.ssrLoadModule('/src/context/ToastContext.jsx');const {default:Hub}=await server.ssrLoadModule('/src/views/DeliveryHub.jsx');
  await act(async()=>root.render(React.createElement(AuthProvider,null,React.createElement(ToastProvider,null,React.createElement(Hub,{activeSubTab:'deliveries'})))));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,150)));
  assert.equal(host.querySelector('.delivery-change-status'),null);
  await act(async()=>host.querySelector('tbody tr').click());const button=text=>[...host.querySelectorAll('button')].find(node=>node.textContent.trim()===text);
  await act(async()=>host.querySelector('.purchase-inspection-table tbody tr').click());
  assert.ok(host.querySelector('[aria-label="Invoice Details"]'));assert.match(host.querySelector('[aria-label="Invoice Details"]').textContent,/Part/);assert.match(host.querySelector('[aria-label="Invoice Details"]').textContent,/PART/);
  await act(async()=>host.querySelector('[aria-label="Close invoice details"]').click());
  assert.equal(host.querySelector('.purchase-inspection-detail-actions')?.textContent.includes('Complete Delivery') || false,false);
  await act(async()=>host.querySelector('[aria-label="Close Delivery details"]').click());
  await act(async()=>button('Dispatch Delivery').click());
  assert.ok(host.querySelector('[aria-label="Deliveries to dispatch"]'));assert.equal(host.querySelectorAll('tbody tr[title]').length,0,'In-transit deliveries cannot be dispatched');
  await act(async()=>button('Back to deliveries').click());
  await act(async()=>button('Complete Delivery').click());assert.equal(previewCalls,0,'Opening the queue does not select a delivery');
  assert.ok(host.querySelector('[aria-label="Deliveries to complete"]'));assert.match(host.textContent,/DEL-10/);
  await act(async()=>host.querySelector('tbody tr').click());assert.equal(previewCalls,1);assert.ok(host.querySelector('.delivery-completion'));
  assert.ok(host.querySelector('.completion-submit button').disabled);await act(async()=>button('Confirm Invoice').click());await act(async()=>host.querySelector('.completion-submit button').click());
  assert.deepEqual(payload.reconciliation,[{invoiceId:10,expectedVersion:7,returnReason:'',returns:[],payments:[]}]);assert.equal(host.querySelector('.delivery-completion'),null);assert.equal(trip.status,'DELIVERED');
 }finally{await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','localStorage','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
