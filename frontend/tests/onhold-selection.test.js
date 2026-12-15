import test from 'node:test';import assert from 'node:assert/strict';import React,{act,useState} from 'react';import {createServer} from 'vite';import {Window} from 'happy-dom';
const available=host=>[...host.querySelectorAll('.onhold-invoice-bill-option')];
const availableText=host=>host.querySelector('[aria-label="Available Reviewed Bills"]')?.textContent || '';

test('Select mode filters reviewed bills by customer and date and merges only selected visible bills',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
 const {deliveryRouteApi}=await server.ssrLoadModule('/src/api/apiClient.js');deliveryRouteApi.getActive=async()=>({data:[]});
 const {default:Table}=await server.ssrLoadModule('/src/components/OnholdBillsTable.jsx');const today=new Date(),date=today.toLocaleDateString('en-CA');
 const base={packing:{boxes:2,bags:1,pBags:0,others:1},createdBy:'cashier-a',createdByName:'Sam Sales',createdByEmployeeCode:'EMP-A',customerAddress:'15 Main Street',createdAt:date+'T10:00:00',canResume:true,netTotal:50,items:[]};
 const bills=[{...base,id:1,heldNumber:'HLD-SENT',customerId:1,customerName:'Alpha',status:'SENT_TO_WAREHOUSE'},{...base,id:2,heldNumber:'HLD-A',customerId:1,customerName:'Alpha',status:'STOCK_ADJUSTED',customerDeliveryRouteId:10,customerDeliveryRouteName:'North',customerDeliveryRouteCode:'DR-N'},{...base,id:3,heldNumber:'HLD-OLD',customerId:1,customerName:'Alpha',createdAt:'2020-01-01T10:00:00',status:'STOCK_ADJUSTED',customerDeliveryRouteId:10,customerDeliveryRouteName:'North',customerDeliveryRouteCode:'DR-N'},{...base,id:4,heldNumber:'HLD-B',customerId:2,customerName:'Beta',createdBy:'cashier-b',createdByName:'Alex Sales',createdByEmployeeCode:'EMP-B',status:'STOCK_ADJUSTED',customerDeliveryRouteId:20,customerDeliveryRouteName:'South',customerDeliveryRouteCode:'DR-S'}];let merged,viewed,mergeOptions;
 function Harness(){const [status,setStatus]=useState('ALL'),[scope,setScope]=useState('mine'),[selected,setSelected]=useState([]),[query,setQuery]=useState('');return React.createElement(Table,{bills:[...bills].reverse(),user:{permissions:['SALES_EDIT']},scope,onScopeChange:value=>{setScope(value);setSelected([]);},status,onStatusChange:setStatus,query,onQueryChange:setQuery,onRefresh:()=>{},onView:bill=>{viewed=bill.id;},onPrint:()=>{},selected,onSelect:setSelected,onMerge:options=>{merged=selected;mergeOptions=options;}});}
 await act(async()=>root.render(React.createElement(Harness)));
 assert.equal([...host.querySelectorAll('button')].find(button=>button.textContent.includes('Sort By Customer')),undefined);assert.match(host.querySelector('.onhold-customer-address').textContent,/15 Main Street/);
 assert.equal(host.querySelector('[aria-label="Onhold bill route"]'),null);assert.match(host.querySelector('[aria-label="Onhold bill owner"]').textContent,/My Bills/);
 const button=text=>[...host.querySelectorAll('button')].find(button=>button.textContent.trim()===text);
 await act(async()=>button('New Invoice').click());assert.equal(available(host).length,3);assert.ok(!availableText(host).includes('HLD-SENT'));assert.ok(button('Create Invoice').disabled);assert.ok(host.querySelector('.onhold-invoice-workspace'));assert.ok(host.querySelector('.onhold-invoice-grid .onhold-invoice-inputs'));assert.equal(host.querySelector('.onhold-selection'),null);
 assert.equal(button('Sort By Customer'),undefined);
 assert.deepEqual(available(host).map(node=>node.dataset.customerName),['Beta','Alpha','Alpha'],'Bills remain newest first instead of sorting by customer');
 assert.equal(host.querySelector('[aria-label="Onhold bill owner"]'),null);assert.equal(host.querySelector('[aria-label="Onhold bill status"]'),null);
 assert.equal(host.querySelector('[aria-label="Sort onhold bills"]'),null);
 assert.equal(host.querySelector('[aria-sort]'),null);
 assert.equal(host.querySelectorAll('.onhold-invoice-available input[type="checkbox"]').length,0);
 assert.equal(host.querySelector('.onhold-invoice-selectors').children.length,2);assert.equal(host.querySelector('[aria-label="Onhold bill route"]').tagName,'INPUT');
 await act(async()=>host.querySelector('[aria-label="Onhold bill route"]').focus());await act(async()=>document.querySelector('[role="option"][data-value="10"]').click());
 assert.equal(available(host).length,2);assert.ok(!availableText(host).includes('HLD-B'));
 await act(async()=>host.querySelector('[aria-label="Onhold bill customer"]').focus());await act(async()=>document.querySelector('[aria-label="Customer search results"] [data-value="1"]').click());
 await act(async()=>host.querySelector('[aria-label="Select HLD-A"]').click());assert.equal(host.querySelector('[aria-label="Select HLD-A"]').getAttribute('aria-pressed'),'true');assert.equal(available(host).length,2);assert.equal(host.querySelector('[aria-label="Select HLD-B"]'),null,'First selected bill restricts the customer');
 await act(async()=>host.querySelector('[aria-label="View Selected HLD-A"]').click());assert.equal(viewed,2);assert.equal(host.querySelector('[aria-label="Select HLD-A"]').getAttribute('aria-pressed'),'true','Viewing a selected bill keeps it selected');
 assert.equal(host.querySelectorAll('.onhold-selected-table button[title="View Onhold Bill"]').length,0);
 viewed=undefined;await act(async()=>host.querySelector('[aria-label="View Selected HLD-A"]').dispatchEvent(new window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true})));assert.equal(viewed,2,'Enter opens selected bill details');

 await act(async()=>host.querySelector('[aria-label="Select HLD-OLD"]').click());await act(async()=>button('Create Invoice').click());assert.deepEqual(merged,[2,3]);
 assert.ok(host.querySelector('.onhold-invoice-filter-row .onhold-invoice-reset'),'Reset stays alongside the filters');
 assert.ok(!host.querySelector('.onhold-invoice-footer').textContent.includes('No bills selected'));
 const discountInput=host.querySelector('[aria-label="Invoice discount percentage"]');
 const setDiscount=async value=>act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(discountInput,value);discountInput.dispatchEvent(new window.Event('input',{bubbles:true}));});
 await setDiscount('21');assert.equal(discountInput.value,'20','Overall discount clamps to 20%');await setDiscount('100');assert.equal(discountInput.value,'20');
 const setCash=async value=>act(async()=>{const input=host.querySelector('[aria-label="Invoice cash discount percentage"]');Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new window.Event('input',{bubbles:true}));});
 await setDiscount('10');await setCash('6');assert.equal(host.querySelector('[aria-label="Invoice cash discount percentage"]').value,'5','Cash discount clamps to 5%');await setCash('5');
 assert.equal(host.querySelector('.onhold-invoice-net-total strong').textContent,'LKR 85.50');
 await act(async()=>button('Create Invoice').click());assert.deepEqual(mergeOptions,{discountPercent:10,cashDiscountPercent:5});
 await setCash('2.5');assert.equal(host.querySelector('.onhold-invoice-net-total strong').textContent,'LKR 87.75');await setDiscount('');await setCash('');
 assert.equal(host.querySelectorAll('.onhold-selected-table tbody tr').length,2);assert.equal(host.querySelector('[aria-label="Print selected onhold bills"]'),null);assert.equal(host.querySelector('[aria-label="Refresh onhold bills"]'),null);assert.match(host.querySelector('[aria-label="Selected Bills Packing Counts"]').textContent,/Box 4.*Bag 2.*P. Bag 0.*Others 2/);
 const search=host.querySelector('[aria-label="Search onhold bills"]');await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(search,'HLD-A');search.dispatchEvent(new window.Event('input',{bubbles:true}));});assert.equal(available(host).length,1);assert.equal(host.querySelectorAll('.onhold-selected-table tbody tr').length,2,'Searching available bills keeps selected bills');
 await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(search,'');search.dispatchEvent(new window.Event('input',{bubbles:true}));});
 viewed=undefined;await act(async()=>host.querySelector('[aria-label="Remove HLD-OLD"]').click());
 assert.equal(host.querySelectorAll('.onhold-selected-table tbody tr').length,2,'Removal waits for confirmation');
 const removeDialog=()=>document.querySelector('[role="alertdialog"]');assert.ok(removeDialog());
 await act(async()=>removeDialog().querySelector('footer button').click());assert.equal(host.querySelectorAll('.onhold-selected-table tbody tr').length,2,'Cancel preserves selection');
 await act(async()=>host.querySelector('[aria-label="Remove HLD-OLD"]').click());await act(async()=>removeDialog().querySelector('.purchase-remove-confirm').click());
assert.equal(viewed,undefined,'Remove must not open details');assert.equal(host.querySelector('[aria-label="Select HLD-OLD"]').getAttribute('aria-pressed'),'false');assert.match(host.querySelector('[aria-label="Selected Bills Packing Counts"]').textContent,/Box 2.*Bag 1.*Others 1/);await act(async()=>host.querySelector('[aria-label="Select HLD-OLD"]').click());

 await act(async()=>host.querySelector('[aria-label="Onhold bills date range"]').click());const label=today.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});await act(async()=>document.querySelector(`[aria-label="${label}"]`).click());await act(async()=>document.querySelector(`[aria-label="${label}"]`).click());
 assert.equal(available(host).length,1);assert.match(availableText(host),/HLD-A/);assert.ok(button('Create Invoice').disabled,'Changing date range clears prior hidden selections');
 await act(async()=>host.querySelector('[aria-label="Select HLD-A"]').click());await act(async()=>button('Create Invoice').click());assert.deepEqual(merged,[2]);
 assert.ok(host.querySelector('.onhold-invoice-selectors [aria-label="Onhold bill customer"]'));
 await act(async()=>button('Reset').click());assert.ok(button('Create Invoice').disabled);
 await act(async()=>host.querySelector('[aria-label="Select HLD-B"]').click());await act(async()=>button('Create Invoice').click());assert.deepEqual(merged,[4]);
 await act(async()=>host.querySelector('[aria-label="Remove HLD-B"]').click());await act(async()=>document.querySelector('.purchase-remove-confirm').click());
 assert.equal(host.querySelector('[aria-label="Onhold bill customer"]').value,'','Removing the final selected bill clears the automatic customer filter');assert.equal(available(host).length,3);
 await act(async()=>host.querySelector('[aria-label="Select HLD-B"]').click());assert.equal(available(host).length,1);
 await act(async()=>host.querySelector('[aria-label="Select HLD-B"]').click());assert.equal(available(host).length,3,'Deselecting the last reviewed row also clears the automatic filter');

 assert.equal(button('Cancel'),undefined);await act(async()=>host.querySelector('[aria-label="Close create invoice"]').click());assert.equal(host.querySelector('[aria-label="Select HLD-A"]'),null);assert.ok(host.querySelector('tbody').textContent.includes('HLD-SENT'));assert.equal(host.querySelector('[aria-label="Onhold bill route"]'),null);
 }finally{await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});

test('customer dropdown distinguishes matching names by address without reordering the table',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
 const {deliveryRouteApi}=await server.ssrLoadModule('/src/api/apiClient.js');deliveryRouteApi.getActive=async()=>({data:[]});const {default:Table}=await server.ssrLoadModule('/src/components/OnholdBillsTable.jsx');
 const make=(id,customerId,name,address)=>({id,customerId,customerName:name,customerAddress:address,customerCode:`CUS-${customerId}`,heldNumber:`HLD-${id}`,status:'STOCK_ADJUSTED',createdAt:'2026-11-01T10:00:00',netTotal:10,items:[]});
 const bills=[make(1,1,'Auto House','20 Main Street'),make(4,3,'Bajaj House','1 Hill Road'),make(2,2,'Auto House','5 Main Street'),make(3,1,'Auto House','20 Main Street')];
 function Harness(){const [status,setStatus]=useState('ALL'),[selected,setSelected]=useState([]);return React.createElement(Table,{bills,user:{permissions:['SALES_EDIT']},scope:'all',onScopeChange:()=>{},query:'',onQueryChange:()=>{},status,onStatusChange:setStatus,selected,onSelect:setSelected,onMerge:()=>{},onView:()=>{},onPrint:()=>{},onRefresh:()=>{}});}
 await act(async()=>root.render(React.createElement(Harness)));
 const button=text=>[...host.querySelectorAll('button')].find(button=>button.textContent.trim()===text);
 await act(async()=>button('New Invoice').click());assert.equal(button('Sort By Customer'),undefined);
 assert.deepEqual(available(host).map(node=>node.dataset.customerAddress),['1 Hill Road','20 Main Street','5 Main Street','20 Main Street']);
 assert.deepEqual(available(host).map(node=>node.dataset.customerName),['Bajaj House','Auto House','Auto House','Auto House']);
 const customerInput=host.querySelector('[aria-label="Onhold bill customer"]');await act(async()=>{customerInput.focus();Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(customerInput,'5 Main Street');customerInput.dispatchEvent(new window.Event('input',{bubbles:true}));});
 assert.match(document.querySelector('[aria-label="Customer search results"]').textContent,/5 Main Street/);assert.equal(document.querySelector('[aria-label="Customer search results"] .purchase-result-stock'),null,'Customer options show only name and address');assert.equal(document.querySelector('[aria-label="Customer search results"] .purchase-result-name').textContent,'Auto House');assert.equal(document.querySelector('[aria-label="Customer search results"] .purchase-result-address').textContent,'5 Main Street');await act(async()=>document.querySelector('[aria-label="Customer search results"] [data-value="2"]').click());
 await act(async()=>host.querySelector('[aria-label="Select HLD-2"]').click());assert.equal(available(host).length,1,'Same name with a different customer ID and address must not join the invoice');assert.match(availableText(host),/5 Main Street/);
 }finally{await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});

test('route filters customers across all bill creators and clears dependent searches',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
 const {deliveryRouteApi}=await server.ssrLoadModule('/src/api/apiClient.js');deliveryRouteApi.getActive=async()=>({data:{data:[{id:10,routeName:'North',routeCode:'DR-10',customerIds:['1',2,3]},{id:20,routeName:'South',routeCode:'DR-20',customerIds:[4,'5']},{id:30,routeName:'Empty',routeCode:'DR-30',customerIds:[]}]}});const {default:Table}=await server.ssrLoadModule('/src/components/OnholdBillsTable.jsx');
 const bill=(id,customerId,customerName,routeId,staff)=>({id,customerId,customerName,customerAddress:`${customerName} Street`,customerDeliveryRouteId:routeId,customerDeliveryRouteName:routeId===10?'North':'South',customerDeliveryRouteCode:`DR-${routeId}`,createdBy:staff,createdByName:staff,heldNumber:`HLD-${id}`,status:'STOCK_ADJUSTED',createdAt:'2026-11-01T10:00:00',netTotal:10,items:[]});
 const bills=[bill(1,1,'Alpha',10,'Sam'),bill(2,2,'Beta',10,'Alex'),bill(3,3,'Shared',10,'Sam'),bill(4,3,'Shared',10,'Alex'),bill(5,4,'Gamma',20,'Sam'),bill(6,5,'Delta',20,'Chris'),{...bill(7,6,'Unreviewed',10,'Other'),status:'SENT_TO_WAREHOUSE'}];

 // Legacy responses have no route fields; moved customers can carry stale bill metadata.
 delete bills[0].customerDeliveryRouteId;delete bills[5].customerDeliveryRouteId;bills[1].customerDeliveryRouteId=20;
 function Harness(){const[status,setStatus]=useState('ALL'),[selected,setSelected]=useState([]);return React.createElement(Table,{bills,user:{permissions:['SALES_EDIT']},scope:'all',onScopeChange:()=>{},query:'',onQueryChange:()=>{},status,onStatusChange:setStatus,selected,onSelect:setSelected,onMerge:()=>{},onView:()=>{},onPrint:()=>{},onRefresh:()=>{}});}
 await act(async()=>root.render(React.createElement(Harness)));const create=()=>[...host.querySelectorAll('button')].find(node=>['New Invoice','Create Invoice'].includes(node.textContent.trim()));await act(async()=>create().click());
 const input=kind=>host.querySelector(`[aria-label="Onhold bill ${kind}"]`);
 const open=async kind=>act(async()=>{input(kind).blur();input(kind).focus();});
 const choose=async(kind,value)=>{await open(kind);await act(async()=>document.querySelector(`[aria-label="${kind[0].toUpperCase()+kind.slice(1)} search results"] [data-value="${value}"]`).click());};
 const text=kind=>document.querySelector(`[aria-label="${kind[0].toUpperCase()+kind.slice(1)} search results"]`).textContent;
 const fill=async(kind,value)=>act(async()=>{input(kind).focus();Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input(kind),value);input(kind).dispatchEvent(new window.Event('input',{bubbles:true}));});
 assert.equal(input('staff'),null,'Staff search is removed');
 const summary=()=>host.querySelector('.onhold-invoice-available-summary')?.textContent || '';
 assert.equal(summary(),'6 Bills · LKR 60.00','All reviewed bills count and total show by default');
 await choose('route','30');assert.equal(available(host).length,0,'An empty route must not show other customer bills');assert.equal(summary(),'0 Bills · LKR 0.00');
 await choose('route','10');assert.equal(available(host).length,4,'Current membership includes legacy bills and moved customers');assert.equal(summary(),'4 Bills · LKR 40.00');
 await open('customer');assert.match(text('customer'),/Alpha/);assert.match(text('customer'),/Beta/);assert.ok(!text('customer').includes('Gamma'));
 await choose('customer','3');assert.equal(available(host).length,2,'Customer bills from both staff members remain available');assert.equal(summary(),'2 Bills · LKR 20.00');assert.match(availableText(host),/HLD-3/);assert.match(availableText(host),/HLD-4/);
 await act(async()=>host.querySelector('[aria-label="Select HLD-3"]').click());assert.equal(create().disabled,false);
 await choose('route','20');assert.equal(input('customer').value,'');assert.equal(create().disabled,true);assert.equal(available(host).length,2);assert.equal(summary(),'2 Bills · LKR 20.00');
 await open('customer');assert.match(text('customer'),/Delta/);assert.match(text('customer'),/Gamma/);assert.ok(!text('customer').includes('Shared'));
 await choose('customer','5');assert.equal(available(host).length,1);assert.equal(summary(),'1 Bill · LKR 10.00');assert.match(availableText(host),/HLD-6/);
 await fill('customer','No Match');await choose('route','10');assert.equal(input('customer').value,'','Changing route clears old customer search text');assert.equal(available(host).length,4);
 }finally{await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
