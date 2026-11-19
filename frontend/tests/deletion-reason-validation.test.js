import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React, {act} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';
import {fillDeletionReason} from './helpers/deletionReason.js';

test('all record delete popups validate on confirm only and keep a neutral reason border', async () => {
  const window = new Window();
  Object.assign(globalThis, {window, document:window.document, IS_REACT_ACT_ENVIRONMENT:true});
  const {createRoot} = await import('react-dom/client');
  const host = document.createElement('div');document.body.append(host);
  const root = createRoot(host);
  const server = await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
  try {
    const style = document.createElement('style');
    style.textContent = await readFile(new URL('../src/components/ErpDesignSystem.css', import.meta.url),'utf8') + await readFile(new URL('../src/components/DeletionReasonField.css', import.meta.url),'utf8');
    document.head.append(style);
    const {default:Dialog} = await server.ssrLoadModule('/src/components/RecordDeleteDialog.jsx');
    const {default:SupplierDialog} = await server.ssrLoadModule('/src/components/SupplierDeleteDialog.jsx');
    const {RemovalDialog} = await server.ssrLoadModule('/src/hooks/usePurchaseItemRemoval.jsx');
    for (const label of ['Vehicle','Delivery route','Product','Brand','Category','Warehouse','Allocation','Customer','Employee','Role','Supplier','Permanent deletion','Purchase item','Sales item']) {
      let confirmed;
      const props = {key:label,record:{id:1,name:'Selected record'},label,onClose(){},onConfirm:reason=>{confirmed=reason;}};
      const component = label==='Supplier' ? React.createElement(SupplierDialog,{...props,supplier:props.record})
        : label.endsWith('item') ? React.createElement(RemovalDialog,{...props,item:{name:'Selected item'},requireReason:true})
        : React.createElement(Dialog,{...props,permanent:label==='Permanent deletion'});
      await act(async () => root.render(component));
      const dialog = document.querySelector('[role="dialog"], [role="alertdialog"]');
      const field = dialog.querySelector('[aria-label="Deletion reason"]');
      const confirm = dialog.querySelector('footer button:last-child');
      assert.ok(field,label);
      assert.equal(dialog.querySelector('[role="alert"]'),null,label+' starts without an error');
      await act(async()=>{field.focus();field.blur();});
      assert.equal(dialog.querySelector('[role="alert"]'),null,label+' does not validate on blur');
      assert.equal(confirm.disabled,false);
      await act(async()=>confirm.click());
      assert.equal(confirmed,undefined,label+' blocks empty confirmation');
      assert.ok(dialog.querySelector('[role="alert"]'),label+' shows an error on confirmation');
      assert.equal(window.getComputedStyle(field).borderTopColor,'#cbd5e1',label+' keeps a neutral border');
      assert.equal(window.getComputedStyle(dialog.querySelector('[role="alert"]')).color,'#b91c1c');
      await fillDeletionReason(window,'   ');
      assert.equal(dialog.querySelector('[role="alert"]'),null);
      await act(async()=>confirm.click());
      assert.equal(confirmed,undefined,label+' rejects whitespace');
      await fillDeletionReason(window,'  Duplicate record  ');
      assert.equal(dialog.querySelector('[role="alert"]'),null);
      await act(async()=>confirm.click());
      assert.equal(confirmed,'Duplicate record',label+' passes the trimmed reason');
      await act(async()=>root.render(null));
    }
  } finally {
    await act(async()=>root.unmount());await server.close();await window.happyDOM.close();
    for (const key of ['window','document','IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});
