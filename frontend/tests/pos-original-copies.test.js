import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';

test('POS performance keeps rankings and removes the Held Bills archive',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,localStorage:window.localStorage,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try {
  const {salesApi}=await server.ssrLoadModule('/src/api/apiClient.js');
  assert.equal(salesApi.getHeldOriginals,undefined);
  salesApi.getPosStaffPerformance=async()=>({data:{staff:[]}});
  const {default:Performance}=await server.ssrLoadModule('/src/components/PosPerformanceDialog.jsx');
  let closed=false;
  await act(async()=>root.render(React.createElement(Performance,{user:{username:'cashier'},onClose:()=>{closed=true;}})));
  const dialog=document.querySelector('[aria-labelledby="pos-performance-title"]');
  assert.ok(dialog);assert.match(dialog.textContent,/Staff Rankings/);
  assert.equal(dialog.querySelector('[role="tablist"]'),null);
  assert.doesNotMatch(dialog.textContent,/Held Bills|Onhold Bills/);
  await act(async()=>dialog.querySelector('[aria-label="Close performance"]').click());assert.equal(closed,true);
 } finally {await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','localStorage','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
