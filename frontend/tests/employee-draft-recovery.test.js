import test from 'node:test';
import assert from 'node:assert/strict';
import React, {act, useState} from 'react';
import {Window} from 'happy-dom';
import {createServer} from 'vite';

test('employee creation validates only on create; any entered field can be saved as a draft', async () => {
  const window = new Window();
  Object.assign(globalThis, {window, document:window.document, IS_REACT_ACT_ENVIRONMENT:true});
  const server = await createServer({server:{middlewareMode:true, hmr:false},appType:'custom', optimizeDeps:{noDiscovery:true, include:[]}});
  const {createRoot} = await import('react-dom/client');
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  try {
    const {default:Editor} = await server.ssrLoadModule('/src/components/EmployeeEditorModal.jsx');
    const calls = [];
    function Harness() {
      const [form, setForm] = useState({fullName:'',username:'',email:'',phone:'',password:'',roles:[],employeeType:'Full-time'});
      return React.createElement(Editor,{form,setForm,editing:false,saving:false,roles:[],onClose:()=>calls.push('cancel'),onSubmit:(_,state)=>calls.push(state || 'create')});
    }
    await act(async()=>root.render(React.createElement(Harness)));
    const button = label => [...host.querySelectorAll('button')].find(node=>node.textContent.trim()===label);
    const input = host.querySelector('[name="email"]');
    assert.equal(host.querySelector('[aria-label="Employee summary"]').textContent.includes('Active'),false);
    assert.equal(host.querySelector('[aria-label="Employee summary"]').textContent.includes('Status'),false, 'Status field is not shown in New Employee summary');
    assert.equal(button('Save draft').disabled,true);
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    await act(async()=>{setter.call(input,'unfinished@'); input.dispatchEvent(new window.Event('input',{bubbles:true}));});
    await act(async()=>input.dispatchEvent(new window.FocusEvent('blur',{bubbles:true})));
    assert.equal(host.querySelectorAll('.supplier-field-error').length,0);
    assert.equal(button('Save draft').disabled,false);
    await act(async()=>button('Save draft').click());
    assert.deepEqual(calls,['DRAFT']);
    assert.equal(host.querySelectorAll('.supplier-field-error').length,0);
    await act(async()=>host.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));
    assert.ok(host.textContent.includes('Required'));
    assert.ok(host.querySelectorAll('.supplier-field-error').length>0);
    assert.deepEqual(calls,['DRAFT']);
    await act(async()=>button('Save draft').click());
    assert.equal(host.querySelectorAll('.supplier-field-error').length,0);
    await act(async()=>button('Cancel').click());
    assert.deepEqual(calls,['DRAFT','DRAFT','cancel']);

    function EditHarness() {
      const [form, setForm] = useState({fullName:'John Doe',username:'john',email:'john@example.com',phone:'771234567',status:'ACTIVE',employeeType:'Full-time'});
      return React.createElement(Editor,{form,setForm,editing:true,saving:false,selectedEmployee:{id:1,employeeCode:'EMP-001',status:'ACTIVE'},roles:[],onClose:()=>calls.push('cancel'),onSubmit:(_,state)=>calls.push(state || 'update')});
    }
    await act(async()=>root.render(React.createElement(EditHarness)));
    assert.equal(host.querySelector('[aria-label="Employee summary"]').textContent.includes('Status'), true, 'Status field is shown in Edit Employee summary');
  } finally {
    await act(async()=>root.unmount()); await server.close(); await window.happyDOM.close();
    for (const key of ['window','document','IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});
