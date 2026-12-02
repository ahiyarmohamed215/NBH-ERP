import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';

test('Warehouse Review shows all sent bills and returns to the pending queue after reviewing',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,localStorage:window.localStorage,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
  const apis=await server.ssrLoadModule('/src/api/apiClient.js');
  for(const [name,api] of Object.entries(apis))if(name.endsWith('Api') && api && typeof api==='object')for(const key of Object.keys(api))if(typeof api[key]==='function')api[key]=async()=>({data:[]});
  apis.setAccessToken(`test.${Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')}.sig`);
  apis.authApi.getMe=async()=>({data:{username:'admin',roles:['ROLE_ADMIN'],permissions:['SALES_VIEW','SALES_EDIT']}});
  const base={customerId:1,customerName:'Auto House',customerAddress:'Main Street',createdAt:'2026-11-01T10:00:00',warehouseId:11,warehouseName:'Main Warehouse',createdBy:'admin',status:'SENT_TO_WAREHOUSE',canResume:true,recordVersion:1,netTotal:10,subtotal:10,items:[{id:1,productId:1,productName:'Part',warehouseId:11,warehouseName:'Main Warehouse',quantity:1,unitPrice:10,totalPrice:10}]};
  const bills=[{...base,id:1,heldNumber:'HLD-MINE'},{...base,id:2,heldNumber:'HLD-OTHER',createdBy:'staff'}, {...base,id:3,heldNumber:'HLD-REVIEWED',status:'STOCK_ADJUSTED'},{...base,id:4,heldNumber:'HLD-COPY',originalCopy:true},{...base,id:5,heldNumber:'HLD-UNPRINTED',status:'YET_TO_PRINT'}];
  const calls=[];let opened;
  apis.salesApi.getHeldWorkspace=async params=>{calls.push(params);return {data:{bills:bills.filter(b=>(params.scope==='all' || b.createdBy==='admin') && (!params.query || b.heldNumber.includes(params.query)))}};};
  apis.salesApi.getById=async id=>{opened=id;return {data:bills.find(b=>b.id===id)};};
  const {AuthProvider}=await server.ssrLoadModule('/src/context/AuthContext.jsx');const {ToastProvider}=await server.ssrLoadModule('/src/context/ToastContext.jsx');const {default:Hub}=await server.ssrLoadModule('/src/views/InvoicingHub.jsx');
  await act(async()=>root.render(React.createElement(AuthProvider,null,React.createElement(ToastProvider,null,React.createElement(Hub,{activeSubTab:'hold-bills'})))));
  const settle=()=>act(async()=>new Promise(resolve=>setTimeout(resolve,260)));
  const button=text=>[...host.querySelectorAll('button')].find(b=>b.textContent.trim()===text);
  await settle();assert.ok(button('Warehouse Review'));assert.ok(button('New Invoice'));
  const toolbarActions=host.querySelector('.onhold-directory-actions');assert.ok(toolbarActions.previousElementSibling.querySelector('input[aria-label="Search onhold bills"]'));assert.deepEqual([...toolbarActions.querySelectorAll('button')].map(button=>button.textContent.trim()),['New Invoice','Warehouse Review']);
  await act(async()=>button('Warehouse Review').click());await settle();
  assert.equal(host.querySelector('#warehouse-queue-title').textContent,'Warehouse Review');assert.equal(host.querySelector('.onhold-invoice-focus').getAttribute('data-focused'),'true');assert.equal(calls.at(-1).scope,'all');
  assert.equal(host.querySelectorAll('tbody tr').length,2);assert.match(host.querySelector('tbody').textContent,/HLD-MINE/);assert.match(host.querySelector('tbody').textContent,/HLD-OTHER/);
  assert.equal(host.querySelectorAll('[aria-label="Onhold bill owner"],[aria-label="Onhold bill status"]').length,0);
  const search=host.querySelector('[aria-label="Search onhold bills"]');
  await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(search,'OTHER');search.dispatchEvent(new window.Event('input',{bubbles:true}));});await settle();assert.equal(host.querySelectorAll('tbody tr').length,1);
  await act(async()=>button('Reset').click());await settle();assert.equal(calls.at(-1).scope,'all');assert.equal(host.querySelectorAll('tbody tr').length,2);
  assert.equal(host.querySelectorAll('.onhold-warehouse-queue button[title="View Onhold Bill"],.onhold-warehouse-queue button[title="Print warehouse sheets"]').length,0);
  await act(async()=>host.querySelector('[aria-label="View onhold bill HLD-OTHER"]').click());
  assert.ok(document.querySelector('[aria-label="Onhold bill HLD-OTHER"]'));assert.equal(host.querySelectorAll('#onhold-editor-title').length,0,'Row click shows the popup without opening the editor');
  await act(async()=>document.querySelector('[aria-label="Close held bill"]').click());
  await act(async()=>host.querySelector('[aria-label="Review HLD-OTHER"]').click());assert.equal(opened,2);assert.ok(host.querySelector('#onhold-editor-title'));
  // Returning after the API marks a bill reviewed removes it from the pending queue.
  bills[1]={...bills[1],status:'STOCK_ADJUSTED'};
  await act(async()=>host.querySelector('[aria-label="Close warehouse review"]').click());await settle();
  assert.ok(host.querySelector('#warehouse-queue-title'));assert.equal(host.querySelectorAll('tbody tr').length,1);assert.match(host.querySelector('tbody').textContent,/HLD-MINE/);
  await act(async()=>host.querySelector('[aria-label="View onhold bill HLD-MINE"]').dispatchEvent(new window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true})));assert.ok(document.querySelector('[aria-label="Onhold bill HLD-MINE"]'));
  await act(async()=>document.querySelector('[aria-label="Close held bill"]').click());
  await act(async()=>host.querySelector('[aria-label="Review HLD-MINE"]').click());assert.equal(opened,1);assert.ok(host.querySelector('#onhold-editor-title'));
  await act(async()=>host.querySelector('[aria-label="Close warehouse review"]').click());await settle();
  await act(async()=>host.querySelector('[aria-label="Close warehouse review list"]').click());await settle();
  assert.equal(host.querySelectorAll('#warehouse-queue-title').length,0);assert.equal(calls.at(-1).scope,'mine');assert.ok(button('New Invoice'));assert.ok(button('Warehouse Review'));
  apis.salesApi.getHeldWorkspace=async()=>({data:{bills:[]}});await act(async()=>host.querySelector('[aria-label="Refresh onhold bills"]').click());
  assert.match(host.querySelector('.sales-table-empty').textContent,/No Onhold Bills Found.*Open POS/s);assert.ok(host.querySelector('table.sales-table-is-empty'));

 }finally{await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','localStorage','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});

test('Onhold Bills keeps My Bills as default after creating an invoice and switching tabs',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,localStorage:window.localStorage,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
  const apis=await server.ssrLoadModule('/src/api/apiClient.js');
  for(const [name,api] of Object.entries(apis))if(name.endsWith('Api') && api && typeof api==='object')for(const key of Object.keys(api))if(typeof api[key]==='function')api[key]=async()=>({data:[]});
  apis.setAccessToken(`test.${Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')}.sig`);
  apis.authApi.getMe=async()=>({data:{username:'admin',roles:['ROLE_ADMIN'],permissions:['SALES_VIEW','SALES_CREATE','SALES_EDIT']}});
  const reviewedBill={id:10,heldNumber:'HLD-REV-1',customerId:1,customerName:'Auto House',customerAddress:'Main Street',createdAt:'2026-11-01T10:00:00',warehouseId:11,warehouseName:'Main Warehouse',createdBy:'admin',status:'STOCK_ADJUSTED',canResume:true,recordVersion:1,netTotal:100,subtotal:100,items:[{id:1,productId:1,productName:'Part',warehouseId:11,warehouseName:'Main Warehouse',quantity:1,unitPrice:100,totalPrice:100}]};
  const calls=[];
  apis.salesApi.getHeldWorkspace=async params=>{calls.push(params);return {data:{bills:[reviewedBill]}};};
  apis.salesApi.previewHeldMerge=async ids=>({data:{sourceBillIds:ids,expectedVersions:{[ids[0]]:1},packing:{},returnCredits:[],salesReturns:[]}});
  apis.salesApi.completeHeld=async()=>({data:[{id:501,invoiceNumber:'INV-501',customerName:'Auto House',netTotal:100}]});
  apis.salesApi.search=async()=>({data:{content:[]}});
  const {AuthProvider}=await server.ssrLoadModule('/src/context/AuthContext.jsx');
  const {ToastProvider}=await server.ssrLoadModule('/src/context/ToastContext.jsx');
  const {default:Hub}=await server.ssrLoadModule('/src/views/InvoicingHub.jsx');
  function AppHarness(){
    const [tab,setTab]=React.useState('sales');
    return React.createElement(AuthProvider,null,React.createElement(ToastProvider,null,React.createElement(Hub,{activeSubTab:tab,onSubTabChange:setTab})));
  }
  await act(async()=>root.render(React.createElement(AppHarness)));
  const settle=()=>act(async()=>new Promise(resolve=>setTimeout(resolve,260)));
  const button=text=>[...host.querySelectorAll('button')].find(b=>b.textContent.trim()===text);
  const tabButton=id=>host.querySelector(`.erp-tab[data-tab="${id}"]`) || [...host.querySelectorAll('.erp-tab')].find(b=>b.textContent.includes(id==='hold-bills'?'Onhold Bills':'Sales Invoices'));
  await settle();

  // 1. Start Create Invoice from Sales tab -> complete invoice -> return to Onhold Bills
  await act(async()=>button('New Invoice').click());
  await settle();
  assert.equal(calls.at(-1).scope,'all');
  assert.equal(host.querySelector('#onhold-invoice-title').textContent,'Create Invoice');
  await act(async()=>host.querySelector('[aria-label="Select HLD-REV-1"]').click());
  await act(async()=>button('Create Invoice').click());
  await settle();
  assert.equal(host.querySelector('#onhold-invoice-title'),null);

  await act(async()=>tabButton('hold-bills').click());
  await settle();
  assert.equal(calls.at(-1).scope,'mine','Returning to Onhold Bills after creating invoice reloads My Bills scope');
  assert.match(host.querySelector('[aria-label="Onhold bill owner"]').textContent,/My Bills/);
  assert.doesNotMatch(host.querySelector('[aria-label="Onhold bill owner"]').textContent,/Select filter/);

  // 2. Switch to Other Bills, start Create Invoice from Onhold Bills, create invoice, and return
  await act(async()=>host.querySelector('[aria-label="Onhold bill owner"]').click());
  await act(async()=>document.querySelector('[role="option"][data-value="others"]').click());
  await settle();
  assert.equal(calls.at(-1).scope,'others');

  await act(async()=>button('New Invoice').click());
  await settle();
  assert.equal(calls.at(-1).scope,'all');
  await act(async()=>host.querySelector('[aria-label="Select HLD-REV-1"]').click());
  await act(async()=>button('Create Invoice').click());
  await settle();

  await act(async()=>tabButton('hold-bills').click());
  await settle();
  assert.equal(calls.at(-1).scope,'mine','Returning after creating invoice from Onhold Bills keeps My Bills default');
  assert.match(host.querySelector('[aria-label="Onhold bill owner"]').textContent,/My Bills/);
  assert.doesNotMatch(host.querySelector('[aria-label="Onhold bill owner"]').textContent,/Select filter/);

  // 3. Switching away while Other Bills is active also resets back to My Bills default when returning
  await act(async()=>host.querySelector('[aria-label="Onhold bill owner"]').click());
  await act(async()=>document.querySelector('[role="option"][data-value="others"]').click());
  await settle();
  await act(async()=>tabButton('sales').click());
  await act(async()=>tabButton('hold-bills').click());
  await settle();
  assert.equal(calls.at(-1).scope,'mine','Returning to Onhold Bills tab resets owner filter back to My Bills');
  assert.match(host.querySelector('[aria-label="Onhold bill owner"]').textContent,/My Bills/);
 }finally{await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','localStorage','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
