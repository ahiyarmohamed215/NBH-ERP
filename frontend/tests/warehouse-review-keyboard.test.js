import test from 'node:test';import assert from 'node:assert/strict';import React,{act} from 'react';import {createServer} from 'vite';import {Window} from 'happy-dom';
test('18-product review supports keyboard navigation, changed values, and packing before saving',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
 const {ToastProvider}=await server.ssrLoadModule('/src/context/ToastContext.jsx');
 const {salesApi}=await server.ssrLoadModule('/src/api/apiClient.js');const {default:Editor}=await server.ssrLoadModule('/src/views/OnholdBillEditor.jsx');
 const items=Array.from({length:18},(_,index)=>({id:index+1,productId:index+1,warehouseId:1,warehouseName:'Main',productSku:`SKU-${index+1}`,productName:`Product ${index+1}`,quantity:2,unitPrice:10}));
 salesApi.getHeldReviewLimits=async()=>({data:{limits:[],stock:items.map(item=>({productId:item.productId,warehouseId:1,availableForBill:4,otherReserved:0}))}});
 let payload;salesApi.reviewHeld=async(id,data)=>{payload=data;return {data:{id}};};
 await act(async()=>root.render(React.createElement(ToastProvider,null,React.createElement(Editor,{bill:{id:1,heldNumber:'HLD-18',customerName:'Test customer',createdAt:'2026-11-01T10:00:00',createdByName:'Test staff',createdByEmployeeCode:'EMP-01',notes:'Handle carefully',netTotal:360,status:'STOCK_ADJUSTED',recordVersion:1,items},onBack:()=>{},onSaved:()=>{}}))));
 const saveButton=()=>[...host.querySelectorAll('button')].find(button=>button.textContent==='Save review');
 const quantity=index=>host.querySelector(`[aria-label="Approved quantity SKU-${index}"]`);
 const key=async(node,options={})=>act(async()=>node.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true,...options})));
 const fill=async(node,value)=>act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(node,value);node.dispatchEvent(new window.Event('input',{bubbles:true}));});
 assert.ok(![...host.querySelectorAll('thead th')].some(cell=>cell.textContent==='Warehouse'));
 const details=host.querySelector('[aria-label="Onhold bill details"]');for(const value of ['Main','Test customer','2026-11-01','Test staff','EMP-01','Handle carefully','360.00'])assert.ok(details.textContent.includes(value));
 assert.ok(saveButton().disabled);
 assert.equal(host.querySelectorAll('tbody tr').length,18);assert.equal(document.activeElement,quantity(1));assert.equal(quantity(1).selectionStart,0);assert.equal(quantity(1).selectionEnd,1);
 await fill(quantity(1),'3');assert.equal(quantity(1).dataset.changed,'true');assert.match(quantity(1).closest('tr').textContent,/Edited/);
 await key(quantity(1));assert.equal(quantity(1).closest('tr').dataset.reviewed,'true');assert.match(quantity(1).closest('tr').textContent,/Reviewed/);assert.equal(document.activeElement,quantity(2));assert.match(host.querySelector('[role="status"]').textContent,/Product 2 of 18/);
 await key(quantity(2),{shiftKey:true});assert.equal(document.activeElement,quantity(1));
 await fill(quantity(1),'5');assert.equal(quantity(1).closest('tr').dataset.reviewed,'false');await key(quantity(1));assert.equal(quantity(1).closest('tr').dataset.reviewed,'false');assert.equal(document.activeElement,quantity(1));
 await key(quantity(1),{ctrlKey:true});assert.equal(document.querySelector('[role="dialog"]'),null);
 await fill(quantity(1),'3');await key(quantity(1),{ctrlKey:true});assert.equal(document.querySelector('[role="dialog"]'),null,'Unreviewed valid products must block packing');assert.match(document.querySelector('.erp-toast-message').textContent,/Review all products.*18 products still need review.*Press Enter/);assert.ok(saveButton().disabled);
 for(let index=1;index<18;index++)await key(quantity(index));assert.equal(document.activeElement,quantity(18));
 await key(quantity(18));assert.equal(host.querySelectorAll('tr[data-reviewed="true"]').length,18);assert.match(host.querySelector('[role="status"]').textContent,/18 reviewed/);assert.equal(document.activeElement,quantity(18));assert.equal(payload,undefined);assert.equal(saveButton().disabled,false);
 await fill(quantity(18),'3');assert.ok(saveButton().disabled,'Editing a reviewed product blocks saving again');await key(quantity(18));assert.equal(saveButton().disabled,false);
 await key(quantity(18),{ctrlKey:true});const dialog=document.querySelector('[role="dialog"]');assert.ok(dialog);assert.equal(payload,undefined);
 const box=dialog.querySelector('[aria-label="Box count Main"]');await fill(box,'2');await key(box);assert.equal(document.activeElement,dialog.querySelector('[aria-label="Bag count Main"]'));assert.equal(payload,undefined,'Entering packing must not accidentally save');
 await fill(dialog.querySelector('[aria-label="Others details Main"]'),'Wrapped in foam');
 await act(async()=>dialog.querySelector('[type="submit"]').click());assert.equal(payload.items.length,18);assert.equal(payload.items[0].approvedQuantity,3);assert.deepEqual(payload.warehousePacking,{'1':{boxes:2,bags:0,pBags:0,others:0,othersText:'Wrapped in foam'}});
 }finally{await act(async()=>new Promise(resolve=>setTimeout(resolve,4200)));await act(async()=>root.unmount());await server.close();await new Promise(resolve=>setTimeout(resolve,300));await window.happyDOM.close();for(const key of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
