import test from 'node:test';import assert from 'node:assert/strict';import React,{act} from 'react';import {createServer} from 'vite';import {Window} from 'happy-dom';
test('merged invoice shows warehouse bill sections, discounts, per-bill packing and one combined packing total',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
  const {default:SalesReturns}=await server.ssrLoadModule('/src/components/InvoiceSalesReturns.jsx');
  const {default:Breakdown}=await server.ssrLoadModule('/src/components/InvoiceWarehouseBreakdown.jsx');let viewed;
  const {salesApi}=await server.ssrLoadModule('/src/api/apiClient.js');salesApi.getById=async()=>({data:{data:{invoiceDate:'2026-10-28'}}});
  const section=(warehouse,id,total,boxes)=>({warehouseId:warehouse,warehouseName:`Warehouse ${warehouse}`,warehouseCode:`WH-${warehouse}`,billId:id,billNumber:`HLD-${id}`,billDate:'2026-10-29',createdAt:'2026-10-29T14:30:00',subtotal:total+1,billDiscount:1,taxAmount:0,total,packing:{boxes,bags:0,pBags:0,others:0},items:[{id:warehouse*10+id,productName:`Part ${warehouse}-${id}`,productSku:`SKU-${id}`,quantity:2,unitPrice:10,discountRate:10,discountAmount:0,totalPrice:18}]});
  await act(async()=>root.render(React.createElement(Breakdown,{invoice:{warehouseSections:[section(1,1,16,2),section(1,2,8,3),section(2,1,8,1)],packing:{boxes:6,bags:0,pBags:0,others:0},overallDiscountAmount:3,cashDiscountAmount:1.45,netTotal:27.55},onView:bill=>{viewed=bill.id;}})));
  const firstSummary=host.querySelector('.invoice-source-bill .invoice-source-totals');assert.match(firstSummary.textContent,/SubtotalLKR 20.00Line DiscountLKR 2.00.*Net Onhold Bill TotalLKR 16.00/s);
  assert.match(host.querySelector('.invoice-source-heading').textContent,/Billed Date: 2026-10-29 · 02:30 PM/);assert.equal(host.querySelector('thead th:nth-child(4)').textContent,'Line Subtotal');assert.equal(host.querySelector('tbody tr td:nth-child(4)').textContent,'LKR 20.00');
  const warehouses=host.querySelectorAll('.invoice-source-warehouse');assert.equal(warehouses.length,2);assert.equal(warehouses[0].querySelectorAll('article').length,2);assert.equal(warehouses[1].querySelectorAll('article').length,1);
  assert.match(warehouses[0].textContent,/Warehouse 1.*HLD-1.*10%.*LKR 2.00.*HLD-2/s);assert.equal(host.querySelectorAll('.invoice-source-bill .invoice-source-packing').length,3);
  assert.match(host.querySelector('.invoice-summary-card').textContent,/Overall Invoice Discount \([\d.]+%\)LKR 3.00.*Cash Discount \([\d.]+%\)LKR 1.45.*Net Invoice TotalLKR 27.55/s);
  const packing=host.querySelector('.invoice-packing-summary');assert.equal(packing.querySelectorAll('tbody tr').length,0,'Only overall packing totals are shown');assert.equal(packing.querySelector('tfoot td').textContent,'6');assert.ok(!packing.textContent.includes('HLD-1'));

  await act(async()=>warehouses[0].querySelector('button').click());assert.equal(viewed,1);
  await act(async()=>root.render(React.createElement(Breakdown,{invoice:{warehouseSections:[section(1,1,16,2)],packing:{boxes:2},netTotal:16}})));
  assert.match(host.querySelector('.invoice-merged-totals').textContent,/Overall Invoice Discount \([\d.]+%\)LKR 0.00.*Cash Discount \([\d.]+%\)LKR 0.00/s);
  const legacy=section(1,1,16,2);delete legacy.billDate;delete legacy.createdAt;
  await act(async()=>root.render(React.createElement(Breakdown,{invoice:{id:99,warehouseSections:[legacy],packing:{boxes:2},netTotal:16}})));
  assert.match(host.querySelector('.invoice-source-heading').textContent,/Billed Date: 2026-10-28/,'Missing bill date loads from its source bill');
  const row=host.querySelector('.invoice-bill-summary-row');assert.ok(row.querySelector('.invoice-source-totals'));assert.ok(host.querySelector('.invoice-source-identity time'),'Billed date sits beneath the bill number');
  await act(async()=>root.render(React.createElement(SalesReturns,{invoice:{netTotal:100}})));
  assert.match(host.textContent,/No sales returns applied to this invoice/);assert.match(host.textContent,/Sales Return DeductionLKR 0.00/);
  await act(async()=>root.render(React.createElement(SalesReturns,{invoice:{netTotal:100,appliedSalesReturns:[{returnNumber:'SR-1',creditNoteNumber:'CN-1',amount:25}]}})));
  assert.match(host.textContent,/SR-1Credit Note: CN-1.*LKR 25.00/s);assert.match(host.textContent,/Return TotalLKR 25.00/);assert.ok(!host.textContent.includes('No sales returns applied'));
  const item={productName:'Returned Part',quantity:2,unitPrice:50,grossAmount:100,posPercentageDiscount:10,posAmountDiscount:2,invoiceDiscount:3,cashDiscount:1,taxAmount:1,totalAmount:85};
  await act(async()=>root.render(React.createElement(Breakdown,{invoice:{warehouseSections:[section(1,1,200,2)],netTotal:200,appliedSalesReturns:[{returnNumber:'SR-2',creditNoteNumber:'CN-2',amount:40,totalAmount:85,items:[item]}]}})));
  assert.match(host.querySelector('.invoice-summary-card').textContent,/Invoice Total Before ReturnsLKR 200.00.*Sales Return Deduction- LKR 40.00.*Net Invoice TotalLKR 160.00/s);
  const returnSection=host.querySelector('.invoice-sales-returns');assert.match(returnSection.textContent,/Returned Part.*LKR 16.00.*LKR 1.00.*LKR 85.00/s);
  assert.ok(returnSection.compareDocumentPosition(host.querySelector('.invoice-merged-totals')) & 4);




 }finally{await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
