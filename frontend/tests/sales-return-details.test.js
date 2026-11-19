import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {Window} from 'happy-dom';
import {createServer} from 'vite';

test('SR popup uses compact GRN details and per-product condition, status, and permitted Edit icons',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
  const {default:Modal,salesReturnItemState}=await server.ssrLoadModule('/src/components/SalesReturnDetailsModal.jsx');
  const {salesReturnApi}=await server.ssrLoadModule('/src/api/apiClient.js');
  let edited;
  const item={id:10,productId:9,productName:'Widget',productSku:'W9',quantity:1,conditionType:'RESTOCKABLE',reason:'Wrong item',totalAmount:3000};
  const draft={id:1,returnNumber:'SR-1',status:'DRAFT',customerId:1,customerName:'Auto house',returnDate:'2026-11-15',totalAmount:3000,items:[item]};
  const render=async(record,props={})=>act(async()=>root.render(React.createElement(Modal,{record,canManage:true,onClose:()=>{},onEdit:()=>{},onCancel:()=>{},onEditProduct:item=>{edited=item;},...props})));
  await render(draft);
  const summary=host.querySelector('[aria-label="Sales Return details"]');assert.equal(summary.querySelectorAll('dt').length,3);
  assert.doesNotMatch(summary.textContent,/Settlement|Discounts|Condition|Status|Original invoice|Delivery|Credit note|Available credit|Recorded at/);
  const headers=[...host.querySelectorAll('th')].map(node=>node.textContent);
  assert.deepEqual(headers,['Product','Qty','Discount','Return amount','Reason','Condition','Status','Action']);
  const row=host.querySelector('tbody tr');assert.match(row.textContent,/Good Return.*Draft/);
  const edit=row.querySelector('[aria-label="Edit return product Widget"]');assert.ok(edit.querySelector('svg'));
  await act(async()=>edit.click());assert.equal(edited.productId,9);
  const editDraft=[...host.querySelectorAll('.purchase-inspection-detail-actions button')].find(button=>button.textContent.includes('Edit Draft'));assert.ok(editDraft.querySelector('svg'));
  const cancel=[...host.querySelectorAll('.purchase-inspection-detail-actions button')].find(button=>button.textContent.includes('Cancel Draft'));assert.ok(cancel.classList.contains('purchase-inspection-danger'));assert.ok(cancel.querySelector('svg'));
  assert.ok(host.querySelector('.purchase-inspection-table-print svg'));assert.ok(host.querySelector('.purchase-inspection-close svg'));
  const deducted={...draft,status:'GOOD_RETURN',settlementStatus:'DEDUCTED_IN_INVOICE',originalInvoiceDeduction:1274,totalAmount:1274,items:[{...item,invoiceId:4,invoiceItemId:22,invoiceNumber:'INV-4',invoiceDate:'2026-11-06',totalAmount:1274}]};
  await render(deducted);
  assert.match(host.querySelector('tbody tr').textContent,/INV-4.*Good Return.*Deducted in Invoice/);
  assert.equal(host.querySelector('[aria-label="Edit return product Widget"]'),null);
  assert.equal([...host.querySelectorAll('th')].some(node=>node.textContent==='Action'),false);
  assert.doesNotMatch(host.querySelector('.purchase-inspection-detail-actions').textContent,/Edit Return/);
  assert.doesNotMatch(host.querySelector('[aria-label="Sales Return details"]').textContent,/Deducted from invoice/);
  assert.doesNotMatch(host.textContent,/No carry-forward credit|5%|original invoice is not discounted again/);
  let invoiceAttempts=0;
  salesReturnApi.invoiceDetails=async(deliveryId,customerId,id)=>{
   assert.equal(deliveryId,null);assert.equal(customerId,1);assert.equal(id,4);invoiceAttempts++;
   if(invoiceAttempts===1)throw new Error('Invoice temporarily unavailable');
   return {data:{id:4,invoiceNumber:'INV-4',invoiceDate:'2026-11-06',customerId:1,customerName:'Auto house',status:'COMPLETED',netTotal:1274,balanceAmount:0,items:[{productName:'Widget',quantity:1,unitPrice:1274,totalPrice:1274}]}};
  };
  await act(async()=>host.querySelector('[aria-label="View invoice INV-4"]').click());
  assert.match(host.querySelector('[role="alert"]').textContent,/Invoice temporarily unavailable/);
  assert.equal(host.querySelector('[aria-label="View invoice INV-4"]').disabled,false);
  await act(async()=>host.querySelector('[aria-label="View invoice INV-4"]').click());
  const invoicePopup=document.querySelector('[aria-label="Invoice Details"]');assert.ok(invoicePopup.classList.contains('invoice-details-popup'));assert.ok(invoicePopup.querySelector('.invoice-letterhead-brand'));assert.match(invoicePopup.textContent,/INV-4/);
  await act(async()=>document.querySelector('[aria-label="Close invoice details"]').click());
  assert.equal(document.querySelector('[aria-label="Invoice Details"]'),null);assert.ok(host.querySelector('.sales-return-inspection'));
  const priced={...deducted,items:[{...deducted.items[0],quantity:3,originalUnitPrice:100,grossAmount:300,posPercentageDiscount:30,posAmountDiscount:6,invoiceDiscount:10,cashDiscount:5,taxAmount:0,totalAmount:249}]};
  await render(priced);
  assert.equal(host.querySelector('.sales-return-product-cell strong').textContent,'Widget');
  assert.equal(host.querySelector('.sales-return-product-cell small').textContent,'W9');
  const discountIndex=[...host.querySelectorAll('th')].findIndex(node=>node.textContent==='Discount');
  assert.match(host.querySelector('tbody tr').children[discountIndex].textContent,/51.00/);
  assert.doesNotMatch(host.textContent,/Return calculation|Invoice unit price × return quantity/);

  const rejected={id:11,productId:8,productName:'Uninvoiced part',quantity:1,conditionType:'REJECTED',totalAmount:0};
  const parts=[{...deducted,items:deducted.items},{...draft,status:'REJECTED',items:[rejected]}];
  const mixed={...deducted,status:'MIXED',items:[...deducted.items,rejected],documents:parts};
  await render(mixed);
  assert.match(host.querySelectorAll('tbody tr')[1].textContent,/Rejected.*Not Added to Delivery/);
  assert.equal(salesReturnItemState(mixed,rejected).editable,false);
  await render({...deducted,originalInvoiceDeduction:0,settlementStatus:'CREDIT_AVAILABLE',availableCredit:3000});
  assert.ok(host.querySelector('[aria-label="Edit return product Widget"]'));
  assert.equal([...host.querySelectorAll('th')].some(node=>node.textContent==='Action'),true);
  await render(draft,{canManage:false});assert.equal(host.querySelector('[aria-label="Edit return product Widget"]'),null);
  const {default:Directory}=await server.ssrLoadModule('/src/components/DeliveryDirectory.jsx');
  const {canEditSalesReturn}=await server.ssrLoadModule('/src/utils/salesReturnStatus.js');
  const created={...draft,id:2,returnNumber:'SR-2',status:'GOOD_RETURN',settlementStatus:'CREDIT_AVAILABLE'};
  const locked={...created,id:3,returnNumber:'SR-3',appliedCredit:1};
  const edits=[],prints=[],views=[];
  await act(async()=>root.render(React.createElement(Directory,{className:'sales-return-directory',title:'Sales Returns',rows:[draft,created,locked],columns:[{label:'Return number',value:row=>row.returnNumber}],query:'',onQuery:()=>{},onRefresh:()=>{},onView:row=>views.push(row.id),canEdit:canEditSalesReturn,onEdit:row=>edits.push(row.id),onPrint:row=>prints.push(row.id)})));
  const rows=host.querySelectorAll('tbody tr');
  for(const row of [rows[0],rows[1]]){
   const actions=row.querySelector('.allocation-list-row-actions');assert.equal(actions.querySelectorAll('button').length,2);
   const edit=actions.querySelector('[aria-label="Edit Sales Returns"]'),print=actions.querySelector('[aria-label="Print Sales Returns record"]');
   assert.notEqual(edit,print);assert.equal(edit.querySelectorAll('svg').length,1);assert.equal(print.querySelectorAll('svg').length,1);
   await act(async()=>edit.click());await act(async()=>print.click());
  }
  assert.deepEqual(edits,[1,2]);assert.deepEqual(prints,[1,2]);assert.deepEqual(views,[]);
  assert.equal(rows[2].querySelector('[aria-label="Edit Sales Returns"]'),null);assert.equal(rows[2].querySelectorAll('.allocation-list-row-actions button').length,1);

 }finally{await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
