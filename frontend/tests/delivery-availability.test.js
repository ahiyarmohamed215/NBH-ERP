import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';

test('delivery selectors hide inactive routes, unavailable vehicles and inactive staff',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try {
  const {default:Workspace}=await server.ssrLoadModule('/src/components/DeliveryWorkspace.jsx');
  const routes=[{id:1,routeName:'Active route',isActive:true,status:'ACTIVE'}, {id:2,routeName:'Inactive route',isActive:false,status:'INACTIVE'}, {id:3,routeName:'Draft route',isActive:true,status:'DRAFT'}];
  const vehicles=[{id:1,vehicleNumber:'AVAILABLE-1',isActive:true,status:'AVAILABLE'},{id:2,vehicleNumber:'GARAGE-2',isActive:true,status:'IN_GARAGE'},{id:3,vehicleNumber:'INACTIVE-3',isActive:false,status:'AVAILABLE'},{id:4,vehicleNumber:'RESERVED-4',isActive:true,status:'AVAILABLE',deliveryAssigned:true},{id:5,vehicleNumber:'SERVICE-5',isActive:true,status:'IN_SERVICE',serviceEndsAt:'2099-12-01T14:00:00'}];
  const employees=[{id:1,fullName:'Active staff',isActive:true,approvalStatus:'APPROVED'},{id:2,fullName:'Inactive staff',isActive:false},{id:3,fullName:'Draft staff',isActive:true,status:'DRAFT'},{id:4,fullName:'Unapproved staff',isActive:true,approvalStatus:'PENDING'}];
  const render = form => root.render(React.createElement(Workspace,{form,setForm:()=>{},routes,vehicles,employees,onClose:()=>{},onSave:()=>{}}));
  await act(async()=>render({}));
  const get=label=>host.querySelector(`[aria-label="${label}"]`);
  await act(async()=>get('Delivery route').click());let options=[...document.querySelectorAll('[role="option"]')].map(node=>node.textContent).join(' ');assert.match(options,/Active route/);assert.doesNotMatch(options,/Inactive route|Draft route/);await act(async()=>get('Delivery route').click());
  await act(async()=>get('Vehicle').click());options=[...document.querySelectorAll('[role="option"]')].map(node=>node.textContent).join(' ');assert.match(options,/AVAILABLE-1/);assert.doesNotMatch(options,/GARAGE-2|INACTIVE-3|RESERVED-4/);await act(async()=>get('Vehicle').click());
  const serviceOption = () => [...document.querySelectorAll('[aria-label="Vehicle options"] [role="option"]')].find(node=>node.textContent.includes('SERVICE-5'));
  await act(async()=>get('Vehicle').click());
  assert.match(serviceOption().textContent, /In Service.*Due 1 Dec 99 · 14:00/);
  assert.ok(serviceOption().querySelector('.erp-status-badge[data-status="IN_SERVICE"]'));
  assert.ok(document.querySelector('[aria-label="Vehicle options"] .erp-status-badge[data-status="AVAILABLE"]'));
  assert.equal(serviceOption().disabled, true);
  await act(async()=>render({plannedDeparture:'2099-12-01T14:00'}));
  assert.equal(serviceOption().disabled, false);
  assert.ok(serviceOption().querySelector('.erp-status-badge[data-status="AVAILABLE"]'));
  assert.doesNotMatch(serviceOption().textContent, /Due|In Service/);
  await act(async()=>get('Vehicle').click());
  for(const label of ['Driver','Delivery assistant']){
   await act(async()=>get(label).focus());options=[...document.querySelectorAll('[role="option"]')].map(node=>node.textContent).join(' ');assert.match(options,/Active staff/);assert.doesNotMatch(options,/Inactive staff|Draft staff|Unapproved staff/);await act(async()=>get(label).blur());
  }
 } finally {await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});

test('driver and assistant selectors never offer the person chosen for the other role',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try {
  const {default:Workspace}=await server.ssrLoadModule('/src/components/DeliveryWorkspace.jsx');
  const employees=[{id:1,fullName:'Driver One'},{id:2,fullName:'Assistant Two'},{id:3,fullName:'Staff Three'}];
  function Harness(){const [form,setForm]=React.useState({driverId:1,assistantStaffId:2,selectedInvoiceIds:[]});return React.createElement(Workspace,{form,setForm,employees,onClose:()=>{},onSave:()=>{}});}
  await act(async()=>root.render(React.createElement(Harness)));
  const get=label=>host.querySelector(`[aria-label="${label}"]`),options=()=>[...document.querySelectorAll('[role="option"]')].map(node=>node.textContent).join(' ');
  await act(async()=>get('Driver').focus());assert.match(options(),/Driver One|Staff Three/);assert.doesNotMatch(options(),/Assistant Two/);
  await act(async()=>[...document.querySelectorAll('[role="option"]')].find(node=>node.textContent.includes('Staff Three')).click());
  await act(async()=>get('Delivery assistant').focus());assert.match(options(),/Assistant Two/);assert.match(options(),/Driver One/);assert.doesNotMatch(options(),/Staff Three/);
 } finally {await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
