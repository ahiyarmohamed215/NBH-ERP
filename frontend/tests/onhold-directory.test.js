import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';

test('onhold directory uses GRN filters, date ranges, row details and adjusted-only selection',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
  const {default:Table}=await server.ssrLoadModule('/src/components/OnholdBillsTable.jsx');
  const today=new Date(),date=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
  const base={customerId:1,customerName:'Customer',createdBy:'cashier',canResume:true,netTotal:50,items:[{id:1}]};
  const bills=[{...base,id:1,heldNumber:'HLD-1',status:'YET_TO_PRINT',createdAt:date+'T10:00:00'},
   {...base,id:2,heldNumber:'HLD-2',status:'STOCK_ADJUSTED',createdAt:'2020-01-01T10:00:00'},
   {...base,id:3,heldNumber:'WORKING',status:'HELD',createdAt:date+'T10:00:00'},
   {...base,id:4,heldNumber:'COPY',status:'SENT_TO_WAREHOUSE',originalCopy:true,createdAt:date+'T10:00:00'},
   {...base,id:5,heldNumber:'COPY-INVOICED',status:'INVOICE_CREATED',originalCopy:true,createdAt:date+'T10:00:00'},
   {...base,id:6,heldNumber:'COPY-VOIDED',status:'INVOICE_CANCELLED',originalCopy:true,createdAt:date+'T10:00:00'}];
  let viewed=null,printed=null,cancelled=null,edited=null;
  function Harness({archive=false}){const[status,setStatus]=useState('ALL'),[selected,setSelected]=useState([]),[view,setView]=useState('POS_ONHOLD');return React.createElement(Table,{bills,archive:archive && view==='POS_ONHOLD',history:archive,historyView:view,onHistoryViewChange:archive?setView:undefined,scope:'mine',query:'',status,onStatusChange:setStatus,onScopeChange:()=>{},onQueryChange:()=>{},user:{username:'cashier',permissions:['SALES_CREATE','SALES_EDIT']},onRefresh:()=>{},onView:b=>{viewed=b.id;},onPrint:b=>{printed=b.id;},onCancel:b=>{cancelled=b.id;},onEdit:b=>{edited=b.id;},selected,onSelect:setSelected,onMerge:()=>{}});}
  await act(async()=>root.render(React.createElement(Harness)));
  assert.deepEqual([...host.querySelectorAll('thead th')].map(th=>th.textContent.trim()),['Onhold bill number','Customer','Values','Products','Date','Status','Actions']);
  assert.equal(host.querySelector('.onhold-directory-help'),null);
  assert.equal(host.querySelectorAll('tbody tr').length,2);assert.ok(!host.textContent.includes('WORKING'));assert.ok(!host.textContent.includes('COPY'));
  await act(async()=>host.querySelector('[aria-label="Onhold bill status"]').click());
  for(const value of ['SENT_TO_WAREHOUSE','STOCK_ADJUSTED'])assert.ok(document.querySelector(`[role="option"][data-value="${value}"]`));
  await act(async()=>document.querySelector('[role="option"][data-value="ALL"]').click());
  assert.ok(host.querySelector('[aria-label="Adjust HLD-2"]'));await act(async()=>host.querySelector('[aria-label="Adjust HLD-2"]').click());assert.equal(edited,2);
  assert.equal(host.querySelector('[aria-label="Select HLD-2"]'),null);
  assert.equal(host.querySelectorAll('[aria-label="View HLD-1"]').length,0);
  await act(async()=>host.querySelector('tbody tr').click());assert.equal(viewed,1);
  await act(async()=>host.querySelector('[aria-label="Print HLD-1"]').click());assert.equal(printed,1);
  assert.equal(host.querySelector('[aria-label="Cancel HLD-1"]'),null,'Cancel action icon must be removed from table row');
  const {default:Details}=await server.ssrLoadModule('/src/components/HeldBillDetails.jsx');
  await act(async()=>root.render(React.createElement(Details,{bill:bills[0],user:{username:'cashier',permissions:['SALES_CREATE','SALES_EDIT']},onClose:()=>{},onCancel:b=>{cancelled=b.id;}})));
  const cancelBtn=[...host.querySelectorAll('button')].find(b=>b.textContent.includes('Cancel Onhold Bill'));
  assert.ok(cancelBtn,'Cancel button must be kept in popup view');
  await act(async()=>cancelBtn.click());assert.equal(cancelled,1);
  await act(async()=>root.render(React.createElement(Harness)));
  await act(async()=>host.querySelector('[aria-label="Onhold bill status"]').click());
  await act(async()=>document.querySelector('[role="option"][data-value="STOCK_ADJUSTED"]').click());assert.match(host.querySelector('tbody').textContent,/HLD-2/);assert.ok(!host.querySelector('tbody').textContent.includes('HLD-1'));
  await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Reset').click());
  await act(async()=>host.querySelector('[aria-label="Onhold bills date range"]').click());
  const label=today.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
  await act(async()=>document.querySelector(`[aria-label="${label}"]`).click());
  await act(async()=>document.querySelector(`[aria-label="${label}"]`).click());
  assert.match(host.querySelector('tbody').textContent,/HLD-1/);assert.ok(!host.querySelector('tbody').textContent.includes('HLD-2'));
  await act(async()=>root.render(React.createElement(Harness,{key:'archive',archive:true})));
  assert.match(host.querySelector('tbody').textContent,/COPY/);assert.equal(host.querySelector('input[type="checkbox"]'),null);assert.equal(host.querySelector('[aria-label="Cancel COPY-INVOICED"]'),null);assert.equal(host.querySelector('[aria-label="Cancel COPY-VOIDED"]'),null);
  await act(async()=>host.querySelector('[aria-label="Onhold bill status"]').click());
  await act(async()=>document.querySelector('[role="option"][data-value="CANCELLED"]').click());
  assert.equal(host.querySelectorAll('tbody tr').length,1);assert.match(host.querySelector('tbody').textContent,/COPY-VOIDED/);
  await act(async()=>host.querySelector('[aria-label="Onhold bill status"]').click());
  await act(async()=>document.querySelector('[role="option"][data-value="BILLED"]').click());
  assert.ok(!host.querySelector('tbody').textContent.includes('COPY-VOIDED'));
  const cancelledBill={...base,id:7,heldNumber:'HLD-CANCELLED',status:'CANCELLED',canResume:false};
  await act(async()=>root.render(React.createElement(Table,{bills:[cancelledBill],scope:'mine',status:'ALL',query:'',user:{},onView:()=>{},onPrint:b=>{printed=b.id;}})));
  const cancelledPrint=host.querySelector('[aria-label="Print HLD-CANCELLED"]');
  assert.ok(cancelledPrint,'Cancelled onhold bills keep their Print action');
  assert.equal(cancelledPrint.disabled,false);
  await act(async()=>cancelledPrint.click());
  assert.equal(printed,7);
  let normalizedScope=null;
  await act(async()=>root.render(React.createElement(Table,{bills:[bills[0]],scope:'all',status:'ALL',query:'',user:{},onScopeChange:next=>{normalizedScope=next;},onStatusChange:()=>{},onQueryChange:()=>{},onView:()=>{},onPrint:()=>{}})));
  assert.match(host.querySelector('[aria-label="Onhold bill owner"]').textContent,/My Bills/);
  assert.doesNotMatch(host.querySelector('[aria-label="Onhold bill owner"]').textContent,/Select filter/);
  assert.equal(normalizedScope,'mine','Directory mode normalizes leftover non-directory scope back to mine');
  assert.equal([...host.querySelectorAll('thead th')].some(th=>th.textContent.trim()==='Staff'),false);
  const {salesApi}=await server.ssrLoadModule('/src/api/apiClient.js');
  salesApi.previewHeldMerge=async ids=>{assert.deepEqual(ids,[2]);return {data:{returnCredits:[{id:10,number:'CR-10',available:30}],salesReturns:[{returnId:1,returnNumber:'SR-1',id:10,number:'CR-10',available:30},{returnId:2,returnNumber:'SR-2',available:0,unavailableReason:'No unused credit for another invoice'}]}};};
  let mergeOptions;
  function CreateHarness(){const [ids,setIds]=useState([2]);return React.createElement(Table,{key:'create',initialSelection:true,bills:[bills[1]],scope:'all',status:'ALL',query:'',user:{permissions:['SALES_EDIT']},selected:ids,onSelect:setIds,onMerge:options=>{mergeOptions=options;},onScopeChange:()=>{},onStatusChange:()=>{},onQueryChange:()=>{},onView:()=>{}});}
  await act(async()=>root.render(React.createElement(CreateHarness)));
  const section=host.querySelector('[aria-label="Selected Onhold Bills"]');
  assert.ok(section.querySelector('.onhold-selected-packing'),'Packing counts appear below the selected bills table');
  const returnBtn=host.querySelector('.onhold-add-return-btn');
  assert.ok(returnBtn,'Sales Return button with + icon is present in the heading');
  await act(async()=>[...host.querySelectorAll('button')].find(button=>button.textContent==='Create Invoice').click());
  assert.equal(mergeOptions?.selectedReturnCreditIds,undefined,'Clicking Create Invoice directly creates the invoice without popup when no returns are added');
  await act(async()=>returnBtn.click());
  const onholdTableCss=await import('node:fs').then(fs=>fs.readFileSync(new URL('../src/components/OnholdBillsTable.css',import.meta.url),'utf8'));
  assert.match(onholdTableCss,/\.onhold-return-dialog\.glass-modal\{[^}]*1\.2in/, 'Sales Return dialog increases popup height by 1.2 inches');
  assert.match(onholdTableCss,/\.onhold-return-table-frame\{[^}]*1\.2in/, 'Sales Return table frame increases max-height by 1.2 inches');
  assert.match(document.querySelector('[role="dialog"]').textContent,/SR-1/);
  assert.doesNotMatch(document.querySelector('[role="dialog"]').textContent,/SR-2/,'Only credit available status SRs are shown');
  const addBtn = document.querySelector('[role="dialog"] .onhold-return-action-add');
  assert.ok(addBtn, 'Add button in row must be present');
  assert.match(addBtn.textContent, /Add to Invoice/);
  await act(async()=>addBtn.click());
  assert.match(document.querySelector('[role="dialog"] footer').textContent,/1 selected.*30.00/);
  await act(async()=>[...document.querySelectorAll('[role="dialog"] button')].find(button=>button.textContent.includes('Apply & Close')).click());
  assert.equal(document.querySelector('[role="dialog"]'),null,'Popup closes and preserves selected return');
  assert.match(host.querySelector('.onhold-sales-return-badges').textContent,/1 Return.*Deduction.*30.00/);
  await act(async()=>[...host.querySelectorAll('button')].find(button=>button.textContent==='Create Invoice').click());
  assert.deepEqual(mergeOptions.selectedReturnCreditIds,['10']);

 }finally{await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const name of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[name];}
});
