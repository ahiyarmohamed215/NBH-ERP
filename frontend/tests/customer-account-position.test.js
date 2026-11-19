import test from 'node:test';
import assert from 'node:assert/strict';
import {customerAccountPosition as position} from '../src/utils/customerAccountPosition.js';
import {printCustomerStatementA4} from '../src/utils/customerPrintTemplates.js';
test('customer summaries show only net outstanding or remaining advance',()=>{
 assert.deepEqual(position({currentBalance:10000,advanceBalance:3000}),{outstanding:7000,advance:0,isAdvance:false,label:'Outstanding Balance',amount:7000});
 assert.deepEqual(position({outstandingBalance:10000,advanceBalance:12000}),{outstanding:0,advance:2000,isAdvance:true,label:'Advance Available',amount:2000});
 assert.equal(position({currentBalance:100,advanceBalance:100}).amount,0);assert.equal(position({currentBalance:100,advanceBalance:100}).isAdvance,false);
 assert.equal(position({advanceBalance:10.25}).amount,10.25);assert.equal(position({currentBalance:10.25,advanceBalance:0.15}).amount,10.1);assert.equal(position().amount,0);
});
test('customer statement summary prints two financial values with the same net balance',()=>{
 let html='';const popup={closed:false,focus(){},print(){},document:{readyState:'complete',querySelectorAll(){return[];},open(){},write(value){html=value;},close(){}}};globalThis.window={open:()=>popup};
 try{
  printCustomerStatementA4({name:'Account customer',currentBalance:10000,advanceBalance:12000,creditLimit:50000},{invoices:[{invoiceNumber:'INV-NET',netTotal:10000,balanceAmount:10000}]});
  const summary=html.split('<div class="metrics-strip account-position-metrics">')[1].split('<!-- AGING')[0];
  assert.equal((summary.match(/class="metric-cell"/g)||[]).length,2);assert.match(summary,/Advance Available/);assert.match(summary,/2,000.00/);assert.match(summary,/Approved Credit Limit/);assert.doesNotMatch(summary,/Current Outstanding|Available Credit Facility/);
 } finally {delete globalThis.window;}
});
