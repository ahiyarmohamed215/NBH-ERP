import {fillDeletionReason} from './helpers/deletionReason.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';

test('POS opens from invoicing, loads products, adds a priced item and exits',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,localStorage:window.localStorage,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try {
  const apis=await server.ssrLoadModule('/src/api/apiClient.js');
  for(const [name,api] of Object.entries(apis))if(name.endsWith('Api') && api && typeof api==='object')for(const method of Object.keys(api))if(typeof api[method]==='function')api[method]=async()=>({data:[]});
  localStorage.setItem('nbh_token',`test.${Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')}.sig`);
  apis.authApi.getMe=async()=>({data:{username:'cashier',roles:['ROLE_CASHIER'],permissions:['SALES_CREATE']}});
  apis.warehouseApi.getActive=async()=>({data:[{id:1,code:'WH-1',name:'Main'}]});
  apis.customerApi.getPosCustomers=async()=>({data:[{id:1,name:'Walk-in customer',customerCode:'CUST-0001',creditLimit:0,currentBalance:0}]});
  apis.inventoryApi.getBalances=async()=>({data:{content:[{productId:1,warehouseId:1,quantity:10,availableQuantity:10}]}});
  apis.productApi.searchActive=async()=>({data:[{id:1,name:'POS test product',sku:'POS-1',sellingPrice:125,warehouseId:1}]});
  let savedBill=null;
  apis.salesApi.create=async payload=>{savedBill={...payload,id:99,status:'HELD',recordVersion:0,createdBy:'cashier',invoiceNumber:null,heldNumber:'HLD-POS-99',canResume:true,items:payload.items.map(line=>({...line,productSku:'POS-1',productName:'POS test product',totalPrice:line.quantity*line.unitPrice-line.discountAmount}))};return {data:savedBill};};
  apis.salesApi.savePosDraft=async(id,payload)=>{savedBill={...savedBill,...payload,recordVersion:savedBill.recordVersion+1,items:payload.items.map(line=>({...line,productSku:'POS-1',productName:'POS test product',totalPrice:line.quantity*line.unitPrice-line.discountAmount}))};return {data:savedBill};};
  apis.salesApi.getById=async()=>({data:savedBill});
  apis.salesApi.getHeld=async()=>({data:savedBill?.status==='HELD'?[savedBill]:[]});
  apis.salesApi.cancelHeld=async()=>{savedBill.status='CANCELLED';return {data:null};};
  apis.inventoryApi.getBalances=async()=>({data:{content:[{productId:1,warehouseId:1,quantity:10,availableQuantity:10-(savedBill?.status==='HELD'?Number(savedBill.items[0]?.quantity || 0):0)}]}});
  apis.customerMonthlyRangeApi.getCustomerProgress=async()=>({data:{monthlyPurchases:100,currentRangeName:'Range 1',nextRangeName:'Range 2',nextRangeThreshold:500}});
  apis.customerMonthlyRangeApi.getAllRanges=async()=>({data:[{id:1,name:'Range 1',minSpend:0},{id:2,name:'Range 2',minSpend:500}]});
  apis.salesApi.getPosProgress=async()=>{const bill=savedBill?.status==='HELD'?savedBill.items.reduce((sum,line)=>sum+line.totalPrice,0):0;const next={name:'Range 2',goal:500,completedAmount:100,projectedAmount:100+bill,completedPercent:20,billPercent:bill/5,remaining:400-bill,state:'IN_PROGRESS',reward:''};return {data:{currentRangeName:'Range 1',nextRangeName:'Range 2',highestRange:false,monthlyPurchases:100,currentBillAmount:bill,projectedMonthlyPurchases:100+bill,periodStart:'2026-10-01',periodEnd:'2026-10-31',nextRange:next,ranges:[next],targets:[]}};};
  apis.salesApi.getHeldWorkspace=async({scope})=>({data:{bills:scope==='mine'&&savedBill?.status==='HELD'?[savedBill]:[],periodStart:'2026-10-01',periodEnd:'2026-10-31',mineCount:1,mineAmount:250,othersCount:0,othersAmount:0,visibleAmount:250}});

  const {AuthProvider}=await server.ssrLoadModule('/src/context/AuthContext.jsx');const {ToastProvider}=await server.ssrLoadModule('/src/context/ToastContext.jsx');const {default:Hub}=await server.ssrLoadModule('/src/views/InvoicingHub.jsx');
  await act(async()=>root.render(React.createElement(AuthProvider,null,React.createElement(ToastProvider,null,React.createElement(Hub)))));
  await act(async()=>[...host.querySelectorAll('button')].find(button=>button.textContent.includes('Open POS')).click());
  assert.ok(host.querySelector('[title="Exit POS Mode (Esc)"]'));
  const search=host.querySelector('input[placeholder^="Search product code"]');assert.ok(search);
  await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(search,'POS-1');search.dispatchEvent(new window.Event('input',{bubbles:true}));});
  await act(async()=>host.querySelector('[aria-label="Select POS test product"]').click());
  await act(async()=>[...host.querySelectorAll('button')].find(button=>button.textContent.includes('Add Product') || button.textContent.includes('Add to Table')).click());
  const row=[...host.querySelectorAll('tbody tr')].find(row=>row.textContent.includes('POS test product'));assert.ok(row);assert.match(row.textContent,/125\.00/);
  assert.equal(savedBill,null,'Adding products keeps the bill in memory until submission');
  assert.equal(localStorage.getItem('nbh_pos_working_bill_cashier'),null);
  assert.equal(row.querySelector('input'),null,'Quantity is edited through the line editor');
  assert.match(host.textContent,/Stock \(9\)/);
  assert.ok(host.querySelector('[role="combobox"][aria-label="Brand"]'));assert.ok(host.querySelector('[role="combobox"][aria-label="Category"]'));
  await act(async()=>host.querySelector('[aria-label="Edit POS test product"]').click());
  const quantity=host.querySelector('[aria-labelledby="pos-line-title"] input[type="number"]');
  await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(quantity,'2');quantity.dispatchEvent(new window.Event('input',{bubbles:true}));});
  await act(async()=>host.querySelector('[aria-labelledby="pos-line-title"]').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));
  assert.equal(savedBill,null);assert.match(host.querySelector('.pos-cart-table tbody').textContent,/250.00/);
  await act(async()=>host.querySelector('[title="Exit POS Mode (Esc)"]').click());
  await fillDeletionReason(window);await act(async()=>document.querySelector('.purchase-remove-confirm').click());
  assert.ok([...host.querySelectorAll('button')].some(button=>button.textContent.includes('Open POS')));
  await act(async()=>[...host.querySelectorAll('button')].find(button=>button.textContent.includes('Open POS')).click());
  assert.match(host.querySelector('.pos-cart-table tbody').textContent,/Bill is currently empty/);
  assert.equal(host.querySelector('[placeholder="Select Customer (F1)..."]').value,'');
 } finally {await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const name of ['window','document','localStorage','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[name];}
});
