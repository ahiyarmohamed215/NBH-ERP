import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';

test('Inventory and Purchasing modules render seamlessly for full and partial permission roles', async () => {
  const window = new Window({url:'http://localhost/inventory'});
  Object.assign(globalThis, {window, document:window.document, localStorage:window.localStorage, history:window.history, IS_REACT_ACT_ENVIRONMENT:true});
  const {createRoot} = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const server = await createServer({server:{middlewareMode:true,hmr:false}, appType:'custom', optimizeDeps:{noDiscovery:true,include:[]}});

  try {
    const apis = await server.ssrLoadModule('/src/api/apiClient.js');
    for (const [key, api] of Object.entries(apis)) {
      if (key.endsWith('Api') && api && typeof api === 'object') {
        for (const method of Object.keys(api)) {
          if (typeof api[method] === 'function') api[method] = async () => ({ data: [] });
        }
      }
    }
    localStorage.setItem('nbh_token', `test.${Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')}.sig`);
    
    // Test 1: Admin user navigating to /inventory and /purchasing
    apis.authApi.getMe = async () => ({ data: { id: 1, username: 'admin', roles: ['ROLE_ADMIN'], permissions: [] } });

    const {AuthProvider} = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const {ToastProvider} = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const {QueryClientProvider} = await import('@tanstack/react-query');
    const {queryClient} = await server.ssrLoadModule('/src/queryClient.js');
    const {default: App} = await server.ssrLoadModule('/src/App.jsx');
    const {default: InventoryHub} = await server.ssrLoadModule('/src/views/InventoryHub.jsx');

    await act(async () => {
      root.render(
        React.createElement(QueryClientProvider, { client: queryClient },
          React.createElement(AuthProvider, null,
            React.createElement(ToastProvider, null,
              React.createElement(App)
            )
          )
        )
      );
    });
    await act(async () => new Promise(r => setTimeout(r, 600)));

    const invWorkspace = host.querySelector('[data-workspace="inventory"]');
    assert.ok(invWorkspace, 'Inventory workspace exists');
    assert.equal(invWorkspace.hidden, false, 'Inventory workspace is visible');
    assert.ok(!invWorkspace.textContent.includes('Access Denied'));

    // Test Stock Adjustment tab renders properly without adjustments ReferenceError
    await act(async () => {
      root.render(
        React.createElement(QueryClientProvider, { client: queryClient },
          React.createElement(AuthProvider, null,
            React.createElement(ToastProvider, null,
              React.createElement(InventoryHub, { activeSubTab: 'adjustments' })
            )
          )
        )
      );
    });
    await act(async () => new Promise(r => setTimeout(r, 300)));
    assert.ok(host.querySelector('.adjustment-table'), 'Stock adjustment table mounted cleanly');

    // Test 2: Role with only PRODUCT_MANAGE (no INVENTORY_VIEW) navigating to /inventory
    apis.authApi.getMe = async () => ({ data: { id: 2, username: 'prod_mgr', roles: [], permissions: ['PRODUCT_MANAGE'] } });
    window.history.pushState(null, '', '/inventory');

    await act(async () => {
      root.render(
        React.createElement(QueryClientProvider, { client: queryClient },
          React.createElement(AuthProvider, null,
            React.createElement(ToastProvider, null,
              React.createElement(App)
            )
          )
        )
      );
    });
    await act(async () => new Promise(r => setTimeout(r, 600)));
    assert.ok(!host.textContent.includes('Access Denied'), 'Product manager not blocked from inventory');

    // Test 3: Role with only GRN_PROCESS (no SUPPLIER_VIEW) navigating to /purchasing
    apis.authApi.getMe = async () => ({ data: { id: 3, username: 'grn_clerk', roles: [], permissions: ['GRN_PROCESS'] } });
    window.history.pushState(null, '', '/purchasing');

    await act(async () => {
      root.render(
        React.createElement(QueryClientProvider, { client: queryClient },
          React.createElement(AuthProvider, null,
            React.createElement(ToastProvider, null,
              React.createElement(App)
            )
          )
        )
      );
    });
    await act(async () => new Promise(r => setTimeout(r, 600)));
    assert.ok(!host.textContent.includes('Access Denied'), 'GRN clerk not blocked from purchasing');

  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.localStorage;
    delete globalThis.history;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});
