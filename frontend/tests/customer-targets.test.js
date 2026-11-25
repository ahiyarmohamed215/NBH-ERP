import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {Window} from 'happy-dom';
import { createServer } from 'vite';

test('target-only roles can view or manage ranges without customer creation access', async () => {
  const window=new Window();Object.assign(globalThis,{window,document:window.document,localStorage:window.localStorage,IS_REACT_ACT_ENVIRONMENT:true});
  const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
  const server = await createServer({
    server: { middlewareMode: true,hmr:false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const apis=await server.ssrLoadModule('/src/api/apiClient.js');for(const[name,api]of Object.entries(apis))if(name.endsWith('Api')&&api&&typeof api==='object')for(const method of Object.keys(api))if(typeof api[method]==='function')api[method]=async()=>({data:[]});
    localStorage.setItem('nbh_token',`test.${Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')}.sig`);
    let permission='CUSTOMER_TARGET_VIEW';apis.authApi.getMe=async()=>({data:{username:'target-staff',roles:['ROLE_TARGET'],permissions:[permission]}});
    const { default: CustomersHub } = await server.ssrLoadModule('/src/views/CustomersHub.jsx');
    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { customerTargetApi } = await server.ssrLoadModule('/src/api/apiClient.js');

    assert.ok(customerTargetApi, 'customerTargetApi should be exported');
    assert.equal(typeof customerTargetApi.getAll, 'function');
    assert.equal(typeof customerTargetApi.getCustomerProgress, 'function');
    assert.equal(typeof customerTargetApi.create, 'function');
    assert.equal(typeof customerTargetApi.update, 'function');
    assert.equal(typeof customerTargetApi.toggleActive, 'function');

    await act(async()=>root.render(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          ToastProvider,
          null,
          React.createElement(CustomersHub, { activeSubTab: 'targets' })
        )
      )
    ));
    const button=label=>[...host.querySelectorAll('button')].find(element=>element.textContent.trim().startsWith(label));
    const rangeTab = host.querySelector('.erp-tab[data-active="true"]');
    assert.ok(rangeTab.textContent.includes('Range & Targets'));
    assert.equal(rangeTab.getAttribute('aria-haspopup'), 'menu', 'Range & Targets is a main nav dropdown');
    assert.ok(host.querySelector('.customer-range-toolbar [aria-label="Search customer ranges"]'), 'Customer Range uses shared toolbar search bar');
    assert.ok(host.querySelector('.customer-range-toolbar [aria-label="Customer range date range"]'), 'Customer Range toolbar includes Date Range');
    assert.ok(host.querySelector('.customer-range-toolbar [aria-label="Customer status filter"]'), 'Customer Range toolbar includes All Statuses filter');
    assert.ok(host.querySelector('.customer-range-toolbar [aria-label="Print Customer Range Report (A4)"]'), 'Customer Range toolbar includes Print icon');
    assert.equal(button('Customer List'), undefined, 'Target-only role has no customer list tab');
    assert.equal(button('New Customer'), undefined, 'Target-only role has no customer creation button');
    await act(async()=>rangeTab.click());
    const menuItems = [...document.querySelectorAll('.customers-range-nav-menu [role="menuitem"]')];
    assert.deepEqual(menuItems.map(el => el.textContent.trim()), ['Range Tiers', 'Customer Range'], 'Main nav dropdown shows Range Tiers first then Customer Range');
    await act(async()=>menuItems.find(el => el.textContent.trim() === 'Range Tiers').click());
    assert.ok(host.querySelector('.range-tiers-toolbar'), 'Selecting Range Tiers opens the Range Tiers view');
    assert.ok(host.querySelector('.range-tiers-toolbar [aria-label="Range tier date range"]'), 'Range Tiers toolbar includes Date Range');
    assert.ok(host.querySelector('.range-tiers-toolbar [aria-label="Range tier status filter"]'), 'Range Tiers toolbar includes All Statuses filter');
    assert.ok(host.querySelector('.range-tiers-toolbar [aria-label="Print Range Tiers Report (A4)"]'), 'Range Tiers toolbar includes Print icon');
    assert.equal(button('New Range Tier'),undefined,'View permission does not grant range creation');
    permission='CUSTOMER_TARGET_MANAGE';await act(async()=>window.dispatchEvent(new window.Event('erp:roles_updated')));
    assert.equal(button('New Customer'), undefined, 'Target management permission still does not expose New Customer');
    assert.ok(button('New Range Tier'));assert.equal(button('New Range Tier').disabled,false);

    // Hovering Range & Targets opens the dropdown without needing to click first
    assert.equal(document.querySelector('.customers-range-nav-menu'), null);
    await act(async () => rangeTab.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true })));
    const hoveredItems = [...document.querySelectorAll('.customers-range-nav-menu [role="menuitem"]')];
    assert.deepEqual(hoveredItems.map(el => el.textContent.trim()), ['Range Tiers', 'Customer Range'], 'Hovering Range & Targets shows Range Tiers first then Customer Range');
    await act(async () => hoveredItems.find(el => el.textContent.trim() === 'Customer Range').click());
    assert.ok(host.querySelector('.customer-range-toolbar'), 'Clicking hovered menu item switches to Customer Range');
    assert.equal(document.querySelector('.customers-range-nav-menu'), null);
    await act(async () => rangeTab.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true })));
    assert.ok(document.querySelector('.customers-range-nav-menu'), 'Hover reopens menu');
    await act(async () => {
      rangeTab.dispatchEvent(new window.MouseEvent('mouseout', { bubbles: true }));
      document.querySelector('.customers-range-nav-menu').dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true }));
      await new Promise(resolve => setTimeout(resolve, 180));
    });
    assert.ok(document.querySelector('.customers-range-nav-menu'), 'Moving pointer onto dropdown keeps menu open');
    await act(async () => {
      document.querySelector('.customers-range-nav-menu').dispatchEvent(new window.MouseEvent('mouseout', { bubbles: true }));
      await new Promise(resolve => setTimeout(resolve, 180));
    });
    assert.equal(document.querySelector('.customers-range-nav-menu'), null, 'Leaving dropdown closes menu');
  } finally {
    await act(async()=>root.unmount());
    await server.close();
    await window.happyDOM.close();for(const key of ['window','document','localStorage','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];
  }
});
