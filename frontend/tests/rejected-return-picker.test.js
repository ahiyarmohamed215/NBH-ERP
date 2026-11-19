import test from 'node:test';import assert from 'node:assert/strict';import React,{act} from 'react';import {createServer} from 'vite';import {Window} from 'happy-dom';
test('rejected return picker shows eligible count, product details, and clears selection when invoice customers change',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
  const {deliveryApi}=await server.ssrLoadModule('/src/api/apiClient.js');const calls=[];
  deliveryApi.getPendingRejectedReturns=async ids=>{calls.push(ids);return {data:{data:ids.includes(1)?[{id:9,returnNumber:'SR-009',customerName:'Sun Stores',customerCode:'C-1',invoiceNumber:'INV-001',invoiceDate:'2026-11-01',invoiceCreatedAt:'2026-11-01T10:30:00',returnDate:'2026-11-02',items:[{id:1,productName:'Bottle',productSku:'B-1',quantity:2,reason:'Not accepted'}]}]:[]}};};
  const {default:Picker}=await server.ssrLoadModule('/src/components/RejectedReturnPicker.jsx');let selected=[];
  const render=async ids=>act(async()=>root.render(React.createElement(Picker,{invoiceIds:ids,selectedIds:selected,onChange:next=>{selected=next;}})));
  await render([1]);assert.match(host.querySelector('.rejected-return-count').textContent,/1/);
  await act(async()=>host.querySelector('[aria-expanded]').click());assert.match(host.textContent,/Sun Stores.*INV-001.*10:30.*Bottle.*Not accepted/s);
  await act(async()=>host.querySelector('[aria-label="Add SR-009"]').click());assert.deepEqual(selected,[9]);await render([1]);assert.match(host.textContent,/1 sales return added for hand-back/);
  await render([2]);assert.deepEqual(selected,[]);assert.match(host.textContent,/No pending rejected returns/);assert.deepEqual(calls,[[1],[2]]);
 }finally{await act(async()=>root.unmount());await server.close();window.happyDOM.abort();}
});
