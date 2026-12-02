import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';

test('invoice preview carries page settings and applies only manually selected returns',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
  const {default:Dialog}=await server.ssrLoadModule('/src/components/HeldInvoiceDialog.jsx');
  const packing={boxes:7,bags:4,pBags:3,others:2};let submitted;
  const props={preview:{customerName:'Test customer',sourceBills:['HLD-1','HLD-2'],date:'2026-11-14',totalAmount:100,cashDiscountBase:100,taxRate:0,invoiceDiscountPercent:10,cashDiscountPercent:5,packing,items:[],returnCredits:[{id:10,number:'CR-10',available:60},{id:11,number:'CR-11',available:50}]},onClose:()=>{},onConfirm:(counts,options)=>{submitted={counts,options};}};
  await act(async()=>root.render(React.createElement(Dialog,props)));
  const form=document.querySelector('[role="dialog"]');
  assert.ok(form.classList.contains('invoice-details-popup'));
  assert.ok(form.querySelector('.invoice-letterhead-brand'));
  assert.ok(form.querySelector('[aria-label="Onhold Bills"]'));
  assert.ok(form.querySelector('.held-return-heading'));
  assert.equal(form.querySelector('input[type="number"]'),null,'Packing is already set on the previous page');
  assert.equal(form.querySelector('[aria-label="Cash discount percentage"]'),null,'Discount is already set on the previous page');
  assert.match(form.querySelector('.held-grand-total').textContent,/85.50/);
  const submit=()=>act(async()=>form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));
  await submit();
  assert.deepEqual(submitted,{counts:packing,options:{cashDiscount:true,cashDiscountPercent:5,discountAmount:10,discountPercent:10,returnCredits:{}}});
  const add=[...form.querySelectorAll('button')].find(b=>b.textContent.includes('Add Sales Returns'));
  await act(async()=>add.click());
  assert.equal(form.querySelector('[aria-label="Use return credit CR-10"]').checked,false);
  await act(async()=>form.querySelector('[aria-label="Use return credit CR-10"]').click());
  await act(async()=>form.querySelector('[aria-label="Use return credit CR-11"]').click());
  await submit();assert.deepEqual(submitted.options.returnCredits,{10:60,11:50});
  assert.match(form.querySelector('.held-confirm-due').textContent,/0.00/);
  assert.match(form.querySelector('.held-confirm-pending-return').textContent,/24.50/);
  await act(async()=>form.querySelector('[aria-label="Use return credit CR-10"]').click());
  await submit();assert.deepEqual(submitted.options.returnCredits,{11:50});
  await act(async()=>root.render(React.createElement(Dialog,{...props,busy:true})));
  assert.equal(document.querySelector('[type="submit"]').disabled,true);
  assert.equal(add.disabled,true);
  await act(async()=>root.render(React.createElement(Dialog,{...props,key:'page-selected',preview:{...props.preview,selectedReturnCreditIds:['11']}})));
  await act(async()=>document.querySelector('[role="dialog"]').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));
  assert.deepEqual(submitted.options.returnCredits,{11:50},'Only returns manually chosen on the create page carry into confirmation');
 }finally{await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
