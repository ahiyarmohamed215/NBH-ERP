import test from 'node:test';import assert from 'node:assert/strict';import React,{act} from 'react';import {createServer} from 'vite';import {Window} from 'happy-dom';import {onholdReviewMaximum} from '../src/utils/onholdReviewMaximum.js';
test('review maximum uses allocation, warehouse availability and other approved rows without double counting',()=>{
 const a={id:1,productId:1,warehouseId:1,approvedQuantity:'2'};const review={limits:[{productId:1,warehouseId:null,remainingQuantity:5}],stock:[{productId:1,warehouseId:1,availableForBill:8,otherReserved:2},{productId:1,warehouseId:2,availableForBill:10,otherReserved:0}]};
 assert.equal(onholdReviewMaximum(a,[a],review),5);const b={...a,id:2,warehouseId:2};assert.equal(onholdReviewMaximum(a,[a,b],review),3);
 assert.equal(onholdReviewMaximum(a,[a],{...review,limits:[]}),8);
});
test('office editor permits increasing up to allocation and warehouse stock, and blocks an over-limit save',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{const {salesApi}=await server.ssrLoadModule('/src/api/apiClient.js');const {default:Editor}=await server.ssrLoadModule('/src/views/OnholdBillEditor.jsx');let saved;
 salesApi.getHeldReviewLimits=async()=>({data:{limits:[{productId:1,warehouseId:1,remainingQuantity:5}],stock:[{productId:1,warehouseId:1,availableForBill:4,otherReserved:0}]}});
 salesApi.reviewHeld=async(id,payload)=>{saved=payload;return {data:{id}};};
 const bill={id:1,heldNumber:'HLD-1',recordVersion:1,status:'SENT_TO_WAREHOUSE',items:[{id:1,productId:1,warehouseId:1,productSku:'SKU',productName:'Product',quantity:2,unitPrice:10}]};
 await act(async()=>root.render(React.createElement(Editor,{bill,user:{permissions:['SALES_EDIT','INVENTORY_ADJUST']},onBack:()=>{},onSaved:()=>{}})));
 const saveButton=()=>[...host.querySelectorAll('button')].find(button=>button.textContent==='Save review');
 const fill=async(input,value)=>act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new window.Event('input',{bubbles:true}));});
 assert.equal(host.querySelector('[aria-label="Review warehouse filter"]'),null);assert.ok(host.querySelector('[aria-label="Close warehouse review"]'));
 assert.match(host.querySelector('.onhold-review-identity').textContent,/HLD-1/);assert.equal(host.querySelector('[aria-label="Box count 1"]'),null);
 const quantity=host.querySelector('[aria-label="Approved quantity SKU"]');assert.equal(quantity.dataset.max,'4');
 const qtyHint=host.querySelector('[aria-label="Available stock for SKU"]');assert.match(qtyHint.textContent,/Avail: 2 · Max: 4/);
 await fill(quantity,'5');assert.equal(quantity.value,'4','Approved qty clamps to available maximum');assert.match(qtyHint.textContent,/Avail: 0 · Max: 4/);assert.ok(saveButton().disabled);await fill(quantity,'4');assert.equal(saveButton().disabled,true,'A valid product still needs review');
 const discRate=host.querySelector('[aria-label="Discount percentage SKU"]'),discAmt=host.querySelector('[aria-label="Discount amount SKU"]');
 await fill(discRate,'25');assert.equal(discRate.value,'20','Discount percentage clamps to 20%');
 await fill(discRate,'0');await fill(discAmt,'99');assert.equal(discAmt.value,'8','Discount Rs. clamps to 20% of line gross');
 await fill(discRate,'10');await fill(discAmt,'2');
 assert.match(host.querySelector('.onhold-editor-total').textContent,/34.00/);
 await fill(discRate,'20');assert.ok(saveButton().disabled);await fill(discRate,'10');
 await act(async()=>quantity.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true})));assert.equal(saveButton().disabled,false);
 await act(async()=>saveButton().click());assert.equal(saved,undefined,'Packing must be confirmed before saving');
 const modal=()=>document.querySelector('[role="dialog"]');const confirm=()=>modal().querySelector('[type="submit"]');
 assert.ok(modal());await act(async()=>confirm().click());assert.match(modal().textContent,/Required/);assert.equal(saved,undefined);
 await fill(modal().querySelector('[aria-label="Box count 1"]'),'2');
 assert.equal(modal().querySelector('[aria-label="Bag count 1"]').value,'');
 await act(async()=>confirm().click());assert.deepEqual(saved.warehousePacking,{'1':{boxes:2,bags:0,pBags:0,others:0}});
 assert.equal(saved.items[0].approvedQuantity,4);assert.equal(saved.items[0].discountRate,10);assert.equal(saved.items[0].discountAmount,2);assert.equal('physicalStock' in saved.items[0],false);

 }finally{await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
test('warehouse review shows staff allocated available stock after subtracting other billed qty and enforces cap',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{const {salesApi}=await server.ssrLoadModule('/src/api/apiClient.js');const {default:Editor}=await server.ssrLoadModule('/src/views/OnholdBillEditor.jsx');
 salesApi.getHeldReviewLimits=async()=>({data:{limits:[{productId:1,warehouseId:1,remainingQuantity:250}],stock:[{productId:1,warehouseId:1,availableForBill:1000,otherReserved:0}]}});
 const bill={id:10,heldNumber:'HLD-300',recordVersion:1,status:'SENT_TO_WAREHOUSE',items:[{id:1,productId:1,warehouseId:1,productSku:'ALLOC-1',productName:'Allocated Item',quantity:20,unitPrice:100}]};
 await act(async()=>root.render(React.createElement(Editor,{bill,user:{permissions:['SALES_EDIT']},onBack:()=>{},onSaved:()=>{}})));
 const qty=host.querySelector('[aria-label="Approved quantity ALLOC-1"]');
 const hint=host.querySelector('[aria-label="Available stock for ALLOC-1"]');
 assert.equal(hint.textContent,'Avail: 230 · Max: 250');
 await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(qty,'300');qty.dispatchEvent(new window.Event('input',{bubbles:true}));});
 assert.equal(qty.value,'250','Cannot increase beyond remaining staff allocation');
 assert.equal(hint.textContent,'Avail: 0 · Max: 250');
 }finally{await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
