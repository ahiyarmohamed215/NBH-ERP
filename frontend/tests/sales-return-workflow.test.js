import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';

async function setup(run){
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
  const {customerApi,salesReturnApi}=await server.ssrLoadModule('/src/api/apiClient.js');
  customerApi.getAll=async()=>({data:[{id:1,name:'Customer One',address:'Main Road'}]});
  salesReturnApi.getReasons=async()=>({data:[{id:1,name:'Wrong item'}]});
  salesReturnApi.deliveryOptions=async()=>assert.fail('Customer returns must not load deliveries');
  salesReturnApi.getDeliveryDraft=async()=>assert.fail('Customer returns must not load delivery drafts');
  salesReturnApi.eligibleLines=async params=>{assert.equal(params.deliveryId,undefined);return {data:[{invoiceId:2,invoiceItemId:22,invoiceNumber:'INV-NEW',invoiceDate:'2026-11-02',deliveryStatus:'OUT_FOR_DELIVERY',productId:9,productName:'Widget',productSku:'W9',availableQuantity:2,unitPrice:100,netUnitAmount:90},{invoiceId:1,invoiceItemId:11,invoiceNumber:'INV-OLD',invoiceDate:'2026-11-01',deliveryStatus:'DELIVERED',productId:9,productName:'Widget',productSku:'W9',availableQuantity:4,unitPrice:100,netUnitAmount:100},{invoiceId:3,invoiceItemId:33,invoiceNumber:'INV-PKP',invoiceDate:'2026-11-02',deliveryStatus:'PICKUP',productId:10,productName:'Pickup Gadget',productSku:'G10',availableQuantity:2,unitPrice:50,netUnitAmount:50},{invoiceId:4,invoiceItemId:44,invoiceNumber:'INV-SCH',invoiceDate:'2026-11-02',deliveryStatus:'SCHEDULED',productId:99,productName:'Scheduled Part',productSku:'P99',availableQuantity:5,unitPrice:100,netUnitAmount:100}]};};
  salesReturnApi.searchProducts=async()=>({data:[{id:999,name:'Uninvoiced part',sku:'P999'}]});
  const {default:Workspace}=await server.ssrLoadModule('/src/components/SalesReturnWorkspace.jsx');
  const get=label=>document.querySelector(`[aria-label="${label}"]`);
  const fill=async(label,value)=>act(async()=>{const input=get(label);Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new window.Event('input',{bubbles:true}));});
  const button=text=>[...host.querySelectorAll('button')].find(node=>node.textContent.trim()===text);
  const choose=async(label,value)=>{await act(async()=>get(label).click());await act(async()=>document.querySelector(`[role="option"][data-value="${value}"]`).click());};
  const render=async(props={})=>act(async()=>root.render(React.createElement(Workspace,{initialCustomerId:1,onClose:()=>{},onSaved:()=>{},...props})));
  await run({window,host,root,Workspace,salesReturnApi,get,fill,button,choose,render});
 }finally{await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
}

test('customer-first returns show only On Delivery, Delivered, and Pickup invoice products and submit them cleanly',async()=>setup(async({window,host,salesReturnApi,get,fill,button,choose,render})=>{
 let submitted,saved;const keys=[];
 salesReturnApi.createCustomer=async(payload,key)=>{submitted=payload;keys.push(key);if(keys.length===1)throw new Error('Temporary save failure');return {data:[{id:1,returnNumber:'SR-1'}]};};
 await render({onSaved:value=>saved=value});
 assert.equal(get('Return quantity').value,'');
 assert.equal(host.querySelector('.sales-return-actions').parentElement,host.querySelector('.sales-return-items'),'Total and actions share the bottom row of the right-hand pane');
 assert.equal(host.querySelector('.grn-table-scroll .sales-return-actions'),null,'Actions stay outside the scrollable table');
 assert.ok(host.querySelector('.sales-return-items .sales-return-footer-total'));
 assert.match(host.querySelector('.sales-return-items').textContent,/Return Total/);
 assert.match(host.querySelector('.sales-return-actions').textContent,/Return Total.*Cancel.*Create Sales Return/);
 assert.equal(get('Sales return delivery'),null);assert.ok(button('Save Draft').disabled);assert.ok(get('Sales return customer'));
 const reasonHeading=host.querySelector('.sales-return-reason-heading');
 assert.ok(reasonHeading?.querySelector('label[for="sales-return-product-reason"]'));
 assert.equal(get('Add return reason')?.parentElement,reasonHeading,'Add Reason button sits beside the Reason label');
 await act(async()=>get('Search returned product').focus());
 const optionsText=[...document.querySelectorAll('#return-product-results [role="option"]')].map(node=>node.textContent).join(' | ');
 assert.match(optionsText,/Widget/);
 assert.match(optionsText,/Pickup Gadget/);
 assert.doesNotMatch(optionsText,/Scheduled Part/);
 assert.doesNotMatch(optionsText,/Uninvoiced part/);
 await act(async()=>[...document.querySelectorAll('[role="option"]')].find(node=>node.textContent.includes('Widget')).click());
 salesReturnApi.invoiceDetails=async(deliveryId,customerId,invoiceId)=>{assert.equal(deliveryId,null);assert.equal(Number(customerId),1);assert.equal(invoiceId,2);return {data:{id:2,invoiceNumber:'INV-NEW',invoiceDate:'2026-11-02',customerId:1,customerName:'Customer One',status:'COMPLETED',netTotal:200,balanceAmount:200,items:[{productName:'Widget',productSku:'W9',quantity:2,unitPrice:100,totalPrice:200}]}};};
 await act(async()=>get('View source invoice INV-NEW').click());
 const invoicePopup=document.querySelector('[aria-label="Invoice Details"]');
 assert.ok(invoicePopup.classList.contains('invoice-details-popup'),'Source invoices use the shared Invoice page popup');
 assert.ok(invoicePopup.querySelector('.invoice-letterhead-brand'));assert.match(invoicePopup.textContent,/Customer One/);assert.match(invoicePopup.textContent,/Widget/);
 await act(async()=>get('Close invoice details').click());
 assert.equal(document.querySelector('[aria-label="Invoice Details"]'),null);
 await fill('Return quantity','3');await choose('Sales return reason','Wrong item');
 await act(async()=>button('Add Product').click());assert.equal(host.querySelectorAll('.sales-return-items tbody tr').length,2);assert.equal(get('Return quantity').value,'');

 await act(async()=>get('Search returned product').focus());
 await act(async()=>[...document.querySelectorAll('[role="option"]')].find(node=>node.textContent.includes('Pickup Gadget')).click());
 await fill('Return quantity','1');await choose('Sales return reason','Wrong item');
 await choose('Returned product condition','REJECTED');
 await act(async()=>button('Add Product').click());

 const submit=()=>act(async()=>host.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));
 await submit();assert.match(host.textContent,/Temporary save failure/);assert.equal(saved,undefined);await submit();
 assert.ok(saved);assert.equal(submitted.customerId,1);assert.equal(submitted.deliveryId,undefined);
 assert.deepEqual(submitted.expectedAllocations,[{invoiceItemId:22,quantity:2},{invoiceItemId:11,quantity:1}]);
 assert.deepEqual(submitted.items.map(item=>[item.productId,item.conditionType]),[[9,'RESTOCKABLE'],[10,'REJECTED']]);
 assert.equal(keys[0],keys[1],'Retry keeps the idempotency key');
}));

test('customer products with invoices can be damaged and require a reason',async()=>setup(async({host,get,fill,button,choose,render})=>{
 await render();await act(async()=>get('Search returned product').focus());await act(async()=>[...document.querySelectorAll('[role="option"]')].find(node=>node.textContent.includes('Widget')).click());
 await fill('Return quantity','7');
 const warning=host.querySelector('#sales-return-quantity-warning');assert.match(warning.textContent,/Only 6 units are available to return/);assert.equal(warning.getAttribute('role'),'alert');
 assert.equal(warning.nextElementSibling,host.querySelector('.sales-return-source-preview'),'Warning is above the scrolling invoice preview');
 assert.equal(get('Return quantity').getAttribute('aria-invalid'),'true');
 await fill('Return quantity','1');assert.equal(host.querySelector('#sales-return-quantity-warning'),null);
 await choose('Returned product condition','DAMAGED');await act(async()=>button('Add Product').click());assert.match(host.textContent,/Choose a return reason/);
 await choose('Sales return reason','Wrong item');await act(async()=>button('Add Product').click());assert.match(host.textContent,/Widget/);
}));

test('failed invoice lookup cannot silently turn an invoiced product into a rejected product',async()=>setup(async({host,salesReturnApi,get,render})=>{
 salesReturnApi.eligibleLines=async()=>{throw new Error('Invoice lookup failed');};await render();
 assert.ok(get('Search returned product').disabled);assert.match(host.textContent,/Could not load customer invoices/);assert.doesNotMatch(host.textContent,/No invoice found/);
}));

test('a user can save a draft after adding one product and retry without duplicating it',async()=>setup(async({host,salesReturnApi,get,fill,button,choose,render})=>{
 let saved,payload;const keys=[];
 salesReturnApi.saveCustomerDraft=async(id,data,key)=>{assert.equal(id,null);payload=data;keys.push(key);if(keys.length===1)throw new Error('Temporary draft failure');return {data:{id:44,status:'DRAFT',items:data.items}};};
 salesReturnApi.createCustomer=async()=>assert.fail('Saving a draft must not create a return');
 await render({onDraftSaved:record=>{saved=record;}});assert.ok(button('Save Draft').disabled);
 await act(async()=>get('Search returned product').focus());await act(async()=>[...document.querySelectorAll('[role="option"]')].find(node=>node.textContent.includes('Widget')).click());
 await fill('Return quantity','1');await choose('Sales return reason','Wrong item');await act(async()=>button('Add Product').click());
 assert.equal(button('Save Draft').disabled,false);
 await act(async()=>button('Save Draft').click());assert.match(host.textContent,/Temporary draft failure/);assert.equal(saved,undefined);
 await act(async()=>button('Save Draft').click());assert.equal(saved.status,'DRAFT');assert.equal(payload.items.length,1);assert.equal(payload.items[0].quantity,1);assert.equal(keys[0],keys[1]);
}));

test('reopened draft uses current eligible quantities and submits through the draft endpoint',async()=>setup(async({host,salesReturnApi,button,render,window})=>{
 let submitted,updated;
 salesReturnApi.update=async()=>assert.fail('Draft must not use posted-return edit accounting');
 salesReturnApi.submitCustomerDraft=async(id,data)=>{assert.equal(id,44);submitted=data;return {data:[{id:44,status:'DAMAGED'}]};};
 salesReturnApi.saveCustomerDraft=async(id,data)=>{assert.equal(id,44);updated=data;return {data:{id,status:'DRAFT'}};};
 const initialReturn={id:44,status:'DRAFT',customerId:1,returnDate:'2026-11-02',reason:'Wrong item',items:[{productId:9,productName:'Widget',productSku:'W9',quantity:3,conditionType:'DAMAGED',reason:'Wrong item',unitPrice:90,totalAmount:270}]};
 await render({initialReturn});assert.ok(button('Save Draft'));assert.ok(button('Create Sales Return'));
 await act(async()=>button('Save Draft').click());assert.equal(updated.items[0].conditionType,'DAMAGED');
 await act(async()=>host.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));
 assert.deepEqual(submitted.expectedAllocations,[{invoiceItemId:22,quantity:2},{invoiceItemId:11,quantity:1}]);assert.equal(submitted.items[0].quantity,3);
}));

test('editing a created SR groups the same product across source invoices without losing quantity',async()=>setup(async({host,salesReturnApi,button,render,window})=>{
 let submitted;
 salesReturnApi.update=async(id,data)=>{assert.equal(id,46);submitted=data;return {data:{id,status:'GOOD_RETURN'}};};
 const initialReturn={id:46,status:'GOOD_RETURN',customerId:1,returnDate:'2026-11-02',reason:'Wrong item',items:[{invoiceItemId:22,invoiceNumber:'INV-NEW',productId:9,productName:'Widget',quantity:2,conditionType:'RESTOCKABLE',reason:'Wrong item',totalAmount:180},{invoiceItemId:11,invoiceNumber:'INV-OLD',productId:9,productName:'Widget',quantity:1,conditionType:'RESTOCKABLE',reason:'Wrong item',totalAmount:100}]};
 await render({initialReturn});
 assert.match(host.querySelector('.sales-return-table-heading').textContent,/Return Products \(1\).*Total units: 3/);
 assert.equal(host.querySelectorAll('.sales-return-product-table tbody tr').length,2);
 assert.equal(button('Save Draft'),undefined);assert.ok(button('Update Return'));
 await act(async()=>host.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));
 assert.deepEqual(submitted.lines.map(line=>[line.invoiceItemId,line.quantity]),[[22,2],[11,1]]);
}));

test('popup product Edit opens the workspace with that product selected for editing',async()=>setup(async({get,button,render})=>{
 const initialReturn={id:47,status:'DRAFT',returnNumber:'SR-47',customerId:1,reason:'Wrong item',items:[{productId:9,productName:'Widget',productSku:'W9',quantity:2,conditionType:'DAMAGED',reason:'Wrong item',totalAmount:180}]};
 await render({initialReturn,initialEditProductId:9});
 assert.equal(get('Return quantity').value,'2');assert.match(get('Search returned product').value,/Widget/);assert.ok(button('Update Product'));
 assert.equal(document.activeElement,get('Return quantity'));
}));

test('editing a product SR cannot merge a different product into that SR',async()=>setup(async({host,get,fill,button,render})=>{
 const initialReturn={id:48,status:'GOOD_RETURN',customerId:1,returnNumber:'SR-48',reason:'Wrong item',items:[{invoiceItemId:22,invoiceNumber:'INV-NEW',productId:9,productName:'Widget',quantity:1,conditionType:'RESTOCKABLE',reason:'Wrong item',totalAmount:90}]};
 await render({initialReturn});
 await act(async()=>get('Search returned product').focus());await act(async()=>[...document.querySelectorAll('[role="option"]')].find(node=>node.textContent.includes('Pickup Gadget')).click());
 await fill('Return quantity','1');await act(async()=>button('Add Product').click());
 assert.match(host.textContent,/This SR belongs to one product/);assert.match(host.querySelector('.sales-return-table-heading').textContent,/Return Products \(1\)/);
}));

test('customer with only pending invoices shows no returnable products and blocks uninvoiced returns',async()=>setup(async({host,salesReturnApi,get,render})=>{
 salesReturnApi.eligibleLines=async()=>({data:[{invoiceId:77,invoiceItemId:771,invoiceNumber:'INV-PENDING',invoiceDate:'2026-11-05',deliveryStatus:'PENDING',productId:9,productName:'Widget',productSku:'W9',availableQuantity:3,unitPrice:100,netUnitAmount:100}]});
 await render();
 assert.match(host.querySelector('.sales-return-invoice-placeholder').textContent,/No On Delivery, Delivered, or Pickup invoices with returnable products found/);
 await act(async()=>get('Search returned product').focus());
 assert.equal(document.querySelectorAll('#return-product-results [role="option"]').length,0);
 assert.match(host.textContent,/No On Delivery, Delivered, or Pickup invoices with returnable products found for this customer/);
}));

test('customer with On Delivery, Delivered, or Pickup invoice can choose Good Return, Damaged, or Rejected',async()=>setup(async({host,salesReturnApi,get,render})=>{
 salesReturnApi.eligibleLines=async()=>({data:[{invoiceId:88,invoiceItemId:881,invoiceNumber:'INV-DELIV',invoiceDate:'2026-11-05',deliveryStatus:'OUT_FOR_DELIVERY',productId:9,productName:'Widget',productSku:'W9',availableQuantity:3,unitPrice:100,netUnitAmount:100}]});
 await render();
 await act(async()=>get('Search returned product').focus());
 await act(async()=>[...document.querySelectorAll('[role="option"]')].find(node=>node.textContent.includes('Widget')).click());
 assert.match(host.querySelector('.sales-return-source-preview').textContent,/INV-DELIV/);
 await act(async()=>get('Returned product condition').click());
 assert.equal(document.querySelector('[role="option"][data-value="RESTOCKABLE"]').disabled,false);
 assert.equal(document.querySelector('[role="option"][data-value="DAMAGED"]').disabled,false);
 assert.equal(document.querySelector('[role="option"][data-value="REJECTED"]').disabled,false);
}));
