import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';

test('customer pickup validates identity, collects selected invoices and shows pickup details',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,localStorage:window.localStorage,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
  const apis=await server.ssrLoadModule('/src/api/apiClient.js');
  for(const [name,api] of Object.entries(apis))if(name.endsWith('Api') && api && typeof api==='object')for(const method of Object.keys(api))if(typeof api[method]==='function')api[method]=async()=>({data:[]});
  apis.setAccessToken(`test.${Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')}.sig`);
  const user={username:'pickup-manager',roles:[],permissions:['DELIVERY_VIEW','DELIVERY_MANAGE']};
  apis.authApi.getMe=async()=>({data:user});apis.default.get=async()=>({data:[]});
  const invoice={id:31,invoiceNumber:'INV-PICK-31',customerId:2,customerName:'Pickup customer',customerCode:'C-2',netTotal:250};
  let trips=[],created,createCalls=0;
  apis.deliveryApi.search=async()=>({data:trips});
  apis.deliveryApi.getPendingInvoices=async()=>({data:created ? [] : [invoice]});
  apis.deliveryApi.getById=async()=>({data:trips[0]});
  apis.deliveryApi.create=async payload=>{
   createCalls++;created=payload;
   const record={...payload,id:12,deliveryNumber:'DEL-PICKUP-001',vehicleNumber:payload.pickupVehicleNumber,status:payload.isDraft?'DRAFT':'DELIVERED',pickupCollectedAt:'2026-10-30T10:00:00',scheduledDate:'2026-10-30',invoices:[invoice],totalAmount:250,totalInvoicesCount:1};
   trips=[record];return {data:record};
  };
  let printed='';window.open=()=>({focus(){},print(){},document:{readyState:'complete',querySelectorAll(){return[];},open(){},write(html){printed=html;},close(){}}});
  const {default:DeliveryHub}=await server.ssrLoadModule('/src/views/DeliveryHub.jsx');
  const {AuthProvider}=await server.ssrLoadModule('/src/context/AuthContext.jsx');const {ToastProvider}=await server.ssrLoadModule('/src/context/ToastContext.jsx');
  const render=()=>root.render(React.createElement(AuthProvider,null,React.createElement(ToastProvider,null,React.createElement(DeliveryHub))));
  await act(async()=>render());
  const button=text=>[...host.querySelectorAll('button')].find(node=>node.textContent.trim()===text);
  const enter=async(label,value)=>act(async()=>{const input=host.querySelector(`[aria-label="${label}"]`);const prototype=input.tagName==='TEXTAREA'?window.HTMLTextAreaElement.prototype:window.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(prototype,'value').set.call(input,value);input.dispatchEvent(new window.Event('input',{bubbles:true}));});
  assert.ok(button('New Delivery'));assert.ok(button('Pickup'));
  const table=host.querySelector('[aria-label="Delivery Trips"]');
  const headings=[...table.querySelectorAll('th')].map(node=>node.textContent.trim());
  assert.ok(!headings.includes('Payment Method'));assert.ok(!headings.includes('Method'));assert.ok(!headings.includes('Invoices'));
  assert.ok(table.closest('.delivery-trips-directory'));

  await act(async()=>button('Pickup').click());
  assert.ok(host.querySelector('[aria-label="New pickup"]'));
  assert.ok(host.querySelector('[aria-label="Pickup person name"]'));assert.ok(host.querySelector('[aria-label="Pickup NIC"]'));assert.ok(host.querySelector('[aria-label="Pickup vehicle number"]'));assert.ok(host.querySelector('[aria-label="Pickup remarks / notes"]'));
  assert.equal(host.querySelector('[aria-label="Delivery route"]'),null);assert.equal(host.querySelector('[aria-label="Delivery driver"]'),null);
  await act(async()=>host.querySelector('[aria-label="Search invoice for pickup"]').focus());
  assert.ok(host.textContent.includes('INV-PICK-31'),'Pickup lists invoices without requiring a route');
  await act(async()=>button('Confirm Pickup').click());assert.equal(createCalls,0);assert.ok(host.querySelectorAll('[role="alert"]').length>=3);
  assert.equal([...host.querySelectorAll('[role="alert"]')].filter(node=>node.textContent==='Required').length,3);
  await enter('Pickup person name','  Nimal Silva  ');await enter('Pickup NIC','invalid');await enter('Pickup vehicle number',' wp-cab-1234 ');await enter('Pickup remarks / notes','Collected from counter');
  await act(async()=>host.querySelector('[role="option"]').click());
  await act(async()=>button('Confirm Pickup').click());assert.equal(createCalls,0,'Invalid NIC prevents collection');
  await enter('Pickup NIC','901234567v');await act(async()=>button('Confirm Pickup').click());
  assert.equal(createCalls,1);assert.equal(created.deliveryType,'PICKUP');assert.equal(created.pickupName,'Nimal Silva');assert.equal(created.pickupNic,'901234567V');assert.equal(created.pickupVehicleNumber,'WP-CAB-1234');assert.equal(created.notes,'Collected from counter');assert.deepEqual(created.invoiceIds,[31]);
  for(const field of ['routeId','vehicleId','driverId','assistantStaffId','scheduledDate'])assert.equal(created[field],null);
  assert.equal(host.querySelector('[aria-label="New pickup"]'),null);assert.match(host.querySelector('tbody tr').textContent,/Nimal Silva.*Pickup/);assert.equal(host.querySelector('tbody tr .delivery-change-status'),null,'Completed pickups have no delivery status actions');
  assert.equal(host.querySelector('tbody tr [data-status="DELIVERED"]').textContent,'Pickup');
  await act(async()=>host.querySelector('[aria-label="Delivery status"]').click());
  const pickupOption=Array.from(document.querySelectorAll('[role="option"]')).find(option=>option.textContent.trim()==='Pickup');
  assert.ok(pickupOption);await act(async()=>pickupOption.click());
  assert.match(host.querySelector('tbody tr').textContent,/Nimal Silva/);
  await act(async()=>host.querySelector('[aria-label="Delivery status"]').click());
  await act(async()=>Array.from(document.querySelectorAll('[role="option"]')).find(option=>option.textContent.trim()==='All Statuses').click());
  await act(async()=>host.querySelector('tbody tr').click());
  const details=host.querySelector('[role="dialog"]');assert.match(details.textContent,/Nimal Silva/);assert.match(details.textContent,/901234567V/);assert.match(details.textContent,/WP-CAB-1234/);assert.equal(button('Dispatch Delivery'),undefined);
  await act(async()=>host.querySelector('[aria-label="Print Delivery"]').click());assert.match(printed,/Pickup Receipt/);assert.match(printed,/901234567V/);
  await act(async()=>host.querySelector('[aria-label="Close Delivery details"]').click());
  await act(async()=>button('New Delivery').click());assert.ok(host.querySelector('[aria-label="New delivery"]'));
  await act(async()=>button('Create Delivery').click());
  assert.equal([...host.querySelectorAll('[role="alert"]')].filter(node=>node.textContent==='Required').length,4);
  await act(async()=>host.querySelector('[aria-label="Scheduled date"]').click());
  assert.ok(document.querySelector('.date-range-popover'));
  await act(async()=>document.querySelector('.date-range-day:not(.outside-month)').click());
  assert.equal(document.querySelector('.date-range-popover'),null);
  await act(async()=>host.querySelector('[aria-label="Planned departure"]').click());
  await act(async()=>document.querySelector('.date-range-day:not(.outside-month)').click());
  const time=document.querySelector('[aria-label="Planned departure time"]');
  await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(time,'14:30');time.dispatchEvent(new window.Event('input',{bubbles:true}));});
  await act(async()=>Array.from(document.querySelectorAll('.date-range-popover button')).find(node=>node.textContent==='Done').click());
  assert.match(host.querySelector('[aria-label="Planned departure"]').textContent,/14:30/);
  for(const label of ['Driver','Delivery assistant']) {
   const field=host.querySelector(`[aria-label="${label}"]`);
   assert.equal(field.tagName,'INPUT');assert.equal(field.getAttribute('role'),'combobox');
  }
  assert.match(host.querySelector('.grn-form-actions').textContent,/0 invoices selected.*Total:.*LKR 0.00/);
  assert.doesNotMatch(host.textContent,/Total Cargo Value:|Destinations:/);
  assert.ok(host.querySelector('[aria-label="Urgent Invoices"]'));assert.doesNotMatch(host.textContent,/Special Invoice/);
  assert.equal(host.querySelector('[aria-label="Delivery method"]'),null);
  await act(async()=>host.querySelector('[aria-label="Close delivery editor"]').click());
  await act(async()=>button('Pickup').click());assert.ok(host.querySelector('[aria-label="New pickup"]'));assert.equal(host.querySelector('[aria-label="Urgent Invoices"]'),null);
  await act(async()=>button('Save as Draft').click());assert.equal(createCalls,1,'Empty pickup drafts cannot be saved using hidden delivery defaults');
  await enter('Pickup person name','Draft collector');await act(async()=>button('Save as Draft').click());
  assert.equal(createCalls,2);assert.equal(created.isDraft,true);assert.equal(created.pickupName,'Draft collector');
  user.permissions=['DELIVERY_VIEW'];await act(async()=>root.render(null));await act(async()=>render());assert.equal(button('Pickup').disabled,true);
 }finally{
  await act(async()=>new Promise(resolve=>setTimeout(resolve,5500)));await act(async()=>root.unmount());await server.close();await window.happyDOM.close();await new Promise(r=>setTimeout(r,150));
  for(const key of ['window','document','localStorage','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];
 }
});
