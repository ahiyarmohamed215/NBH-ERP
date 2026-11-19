import test from 'node:test';import assert from 'node:assert/strict';import React,{act} from 'react';import {createServer} from 'vite';import {Window} from 'happy-dom';
test('invoice cancellation stays on the invoice and invoiced onhold bills have no cancellation action',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,localStorage:window.localStorage,IS_REACT_ACT_ENVIRONMENT:true});const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
 const apis=await server.ssrLoadModule('/src/api/apiClient.js');for(const [name,api] of Object.entries(apis))if(name.endsWith('Api') && api && typeof api==='object')for(const key of Object.keys(api))if(typeof api[key]==='function')api[key]=async()=>({data:[]});
 apis.setAccessToken(`test.${Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')}.sig`);
 apis.authApi.getMe=async()=>({data:{username:'admin',roles:['ROLE_ADMIN'],permissions:['SALES_VIEW','SALES_EDIT','SALES_VOID']}});
 const bill={id:11,heldNumber:'HLD-11',status:'INVOICE_CREATED',mergedInvoiceId:101,customerName:'Customer',createdBy:'admin',netTotal:20,items:[]};
 const invoice={id:101,invoiceNumber:'INV-101',customerName:'Customer',invoiceDate:'2026-11-01',status:'COMPLETED',netTotal:20,balanceAmount:20,paidAmount:0,sourceHeldBills:[{id:11,number:'HLD-11',status:'INVOICE_CREATED',amount:20}],items:[]};
 apis.salesApi.search=async()=>({data:[invoice]});apis.salesApi.getById=async id=>({data:Number(id)===11?bill:invoice});let voided,heldCancelled=false;apis.salesApi.void=async(id,reason)=>{voided={id,reason};return {data:{...invoice,status:'VOIDED'}};};apis.salesApi.cancelHeld=async()=>{heldCancelled=true;};
 const {AuthProvider}=await server.ssrLoadModule('/src/context/AuthContext.jsx');const {ToastProvider}=await server.ssrLoadModule('/src/context/ToastContext.jsx');const {default:Hub}=await server.ssrLoadModule('/src/views/InvoicingHub.jsx');
 await act(async()=>root.render(React.createElement(AuthProvider,null,React.createElement(ToastProvider,null,React.createElement(Hub,{activeSubTab:'sales'})))));
 await act(async()=>new Promise(resolve=>setTimeout(resolve,50)));
 const row=[...host.querySelectorAll('tbody tr')].find(row=>row.textContent.includes('INV-101'));assert.ok(row,'Invoice should load');await act(async()=>row.click());
 const cancel=[...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='Cancel Invoice');assert.ok(cancel);await act(async()=>cancel.click());
 const reason=document.querySelector('[aria-label="Status change reason"]');await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set.call(reason,'Invoice entered incorrectly');reason.dispatchEvent(new window.Event('input',{bubbles:true}));});
 await act(async()=>document.querySelector('[aria-label="Confirm status change"]').click());assert.deepEqual(voided,{id:101,reason:'Invoice entered incorrectly'});assert.equal(heldCancelled,false);
 const {default:Details}=await server.ssrLoadModule('/src/components/HeldBillDetails.jsx');let selected;
 await act(async()=>root.render(React.createElement(Details,{bill,user:{username:'admin',permissions:['SALES_VOID']},onClose:()=>{},onCancel:value=>selected=value})));
 assert.equal(document.querySelector('[aria-label="Cancel Onhold Bill"]'),null);assert.equal(document.querySelector('[aria-label="Cancel Invoice"]'),null);assert.equal(selected,undefined);
 await act(async()=>new Promise(resolve=>setTimeout(resolve,100)));
 }finally{await act(async()=>new Promise(resolve=>setTimeout(resolve,5100)));await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','localStorage','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
