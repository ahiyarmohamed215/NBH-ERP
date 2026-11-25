import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState} from 'react';
import {Window} from 'happy-dom';
import {createServer} from 'vite';

test('Product brand and category pickers search names and codes with separate option columns',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try {
  const {default:MasterWorkspace}=await server.ssrLoadModule('/src/components/MasterWorkspace.jsx');
  function Harness(){const [form,setForm]=useState({sku:'P-1',name:'Sample product',brandId:'',categoryId:'',warehouseId:1,minStockLevel:0,markupPercent:0});return React.createElement(MasterWorkspace,{type:'products',form,setForm,saving:false,brands:[{id:1,name:'Acme',code:'BRD-001',isActive:true},{id:2,name:'Other Brand',code:'BRD-002',isActive:true},{id:3,name:'Inactive',code:'BRD-003',isActive:false}],categories:[{id:1,name:'Hardware',code:'CAT-001',isActive:true},{id:2,name:'Electrical',code:'CAT-002',isActive:true}],warehouses:[],onClose(){},onSave(){}});}
  await act(async()=>root.render(React.createElement(Harness)));
  for(const [label,query,name,code,id] of [['Brand','brd-002','Other Brand','BRD-002','2'],['Category','electrical','Electrical','CAT-002','2']]){
   const input=host.querySelector(`input[aria-label="${label}"]`);assert.equal(input.getAttribute('role'),'combobox');
   await act(async()=>{input.focus();Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,query);input.dispatchEvent(new window.Event('input',{bubbles:true}));});
   const options=document.querySelectorAll('.master-record-options [role="option"]');assert.equal(options.length,1);
   assert.equal(options[0].querySelector('.master-record-option-name').textContent,name);
   assert.equal(options[0].querySelector('.master-record-option-code').textContent,code);
   await act(async()=>input.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true})));
   assert.equal(input.value,name);assert.equal(host.querySelector(`select[name="${label==='Brand'?'brandId':'categoryId'}"]`).value,id);
  }
  await act(async()=>host.querySelector('[aria-label="Show brand options"]').click());
  assert.ok(!document.querySelector('.master-record-options').textContent.includes('Inactive'));
 } finally {await act(async()=>root.unmount());await server.close();await window.happyDOM.close();delete globalThis.IS_REACT_ACT_ENVIRONMENT;}
});
