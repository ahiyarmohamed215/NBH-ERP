import test from 'node:test';import assert from 'node:assert/strict';import React,{act} from 'react';import {createServer} from 'vite';import {Window} from 'happy-dom';
test('Refresh fetches fresh Onhold Bills and visibly reloads existing table records',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,localStorage:window.localStorage,IS_REACT_ACT_ENVIRONMENT:true});const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
 const apis=await server.ssrLoadModule('/src/api/apiClient.js');for(const [name,api] of Object.entries(apis))if(name.endsWith('Api') && api && typeof api==='object')for(const key of Object.keys(api))if(typeof api[key]==='function')api[key]=async()=>({data:[]});
 apis.setAccessToken(`test.${Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')}.sig`);apis.authApi.getMe=async()=>({data:{username:'admin',roles:['ROLE_ADMIN'],permissions:['SALES_VIEW','SALES_EDIT']}});
 const bill={id:1,heldNumber:'HLD-OLD',customerId:1,customerName:'Alpha',status:'STOCK_ADJUSTED',netTotal:50,items:[]};let calls=0,finish;
 apis.salesApi.getHeldWorkspace=async()=>{calls++;if(calls===1)return {data:{bills:[bill]}};return new Promise(resolve=>{finish=resolve;});};
 const {AuthProvider}=await server.ssrLoadModule('/src/context/AuthContext.jsx');const {ToastProvider}=await server.ssrLoadModule('/src/context/ToastContext.jsx');const {default:Hub}=await server.ssrLoadModule('/src/views/InvoicingHub.jsx');
 await act(async()=>root.render(React.createElement(AuthProvider,null,React.createElement(ToastProvider,null,React.createElement(Hub,{activeSubTab:'hold-bills'})))));
 await act(async()=>new Promise(resolve=>setTimeout(resolve,250)));
 assert.match(host.querySelector('tbody').textContent,/HLD-OLD/);
 const actionButtons=[...host.querySelectorAll('.onhold-directory-actions button')];assert.equal(actionButtons.length,2);
 await act(async()=>host.querySelector('[aria-label="Refresh onhold bills"]').click());assert.equal(calls,2);
 assert.match(host.querySelector('tbody').textContent,/Refreshing onhold bill records/);assert.ok(!host.querySelector('tbody').textContent.includes('HLD-OLD'));assert.equal(host.querySelector('[aria-label="Onhold bill records"]').getAttribute('aria-busy'),'true');assert.ok(host.querySelector('[aria-label="Refresh onhold bills"]').disabled);
 assert.deepEqual([...host.querySelectorAll('.onhold-directory-actions button')],actionButtons,'Refreshing only replaces table data');for(const button of actionButtons)assert.equal(button.disabled,false,'New Invoice and Warehouse Review stay available while fetching');
 await act(async()=>finish({data:{bills:[{...bill,id:2,heldNumber:'HLD-UPDATED'}]}}));assert.match(host.querySelector('tbody').textContent,/HLD-UPDATED/);assert.equal(host.querySelector('[aria-label="Onhold bill records"]').getAttribute('aria-busy'),'false');assert.equal(host.querySelector('[aria-label="Refresh onhold bills"]').disabled,false);
 const create=[...host.querySelectorAll('button')].find(button=>button.textContent.trim()==='New Invoice');assert.ok(create);
 await act(async()=>create.click());assert.ok(host.querySelector('.onhold-invoice-focus'));assert.equal(host.querySelector('.onhold-invoice-focus').getAttribute('data-focused'),'true');assert.equal(host.querySelector('#onhold-invoice-title').textContent,'Create Invoice');assert.ok(host.querySelector('.onhold-review-body .onhold-selected-table'));
 await act(async()=>host.querySelector('[aria-label="Close create invoice"]').click());assert.equal(host.querySelector('.onhold-invoice-focus'),null);assert.equal(host.querySelector('#onhold-invoice-title'),null);

 }finally{await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','localStorage','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
