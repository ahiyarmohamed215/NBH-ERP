import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';

test('POS range popup shows all sales-return list columns and keeps SR status',async()=>{
 const window=new Window();
 Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=await import('react-dom/client');
 const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try {
  const {default:RangeCalculationDetails}=await server.ssrLoadModule('/src/components/RangeCalculationDetails.jsx');
  const calculation={monthlyPurchases:80,reviewedBills:[],salesReturns:20,salesReturnDocuments:[{
   id:1,number:'SR-0001',customerName:'Range Customer',amount:20,date:'2026-11-04',
   invoiceNumber:'INV-10 / INV-11',condition:'GOOD_RETURN',status:'PARTIALLY_DEDUCTED'
  }]};
  await act(async()=>root.render(React.createElement(RangeCalculationDetails,{calculation})));
  const table=document.querySelector('[aria-label="Returns deducted from progress"]');
  assert.deepEqual([...table.querySelectorAll('thead th')].map(cell=>cell.textContent),['Return number','Customer','Return amount','Date','Invoice','Condition','Status']);
  assert.match(table.textContent,/SR-0001.*Range Customer.*LKR 20\.00.*2026-11-04.*INV-10 \/ INV-11.*Good Return.*Partially Deducted/s);
 } finally {
  await act(async()=>root.unmount());await server.close();await window.happyDOM.close();
  for(const key of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];
 }
});
