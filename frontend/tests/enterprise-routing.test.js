import test from 'node:test';
import assert from 'node:assert/strict';
import { matchRoute, buildUrl, resolveLegacyHash, ROUTE_DEFINITIONS } from '../src/router/routes.js';

test('Enterprise Route Table - All required routes are defined', () => {
  const paths = ROUTE_DEFINITIONS.map(r => r.path);

  // Authentication & Profile
  assert.ok(paths.includes('/login'));
  assert.ok(paths.includes('/signup'));
  assert.ok(paths.includes('/forgot-password'));
  assert.ok(paths.includes('/profile'));

  // Main / Dashboard
  assert.ok(paths.includes('/dashboard'));

  // Sales
  assert.ok(paths.includes('/sales/invoices'));
  assert.ok(paths.includes('/sales/invoices/:publicId'));
  assert.ok(paths.includes('/sales/pos'));
  assert.ok(paths.includes('/sales/held-bills'));
  assert.ok(paths.includes('/sales/quotations'));
  assert.ok(paths.includes('/sales/returns'));

  // Inventory
  assert.ok(paths.includes('/inventory/products'));
  assert.ok(paths.includes('/inventory/products/:publicId'));
  assert.ok(paths.includes('/inventory/balances'));
  assert.ok(paths.includes('/inventory/adjustments'));
  assert.ok(paths.includes('/inventory/warehouses'));
  assert.ok(paths.includes('/inventory/brands'));
  assert.ok(paths.includes('/inventory/categories'));
  assert.ok(paths.includes('/inventory/allocation'));

  // Customers
  assert.ok(paths.includes('/customers'));
  assert.ok(paths.includes('/customers/:publicId'));
  assert.ok(paths.includes('/customers/groups'));
  assert.ok(!paths.includes('/customers/history'));
  assert.ok(paths.includes('/customers/targets'));

  // Purchasing
  assert.ok(paths.includes('/purchasing/orders'));
  assert.ok(paths.includes('/purchasing/suppliers'));
  assert.ok(paths.includes('/purchasing/grn'));
  assert.ok(paths.includes('/purchasing/gtn'));
  assert.ok(paths.includes('/purchasing/prn'));

  // Payments
  assert.ok(paths.includes('/payments'));
  assert.ok(paths.includes('/payments/advances'));
  assert.ok(paths.includes('/payments/outstanding'));

  // Delivery
  assert.ok(paths.includes('/delivery/trips'));
  assert.ok(paths.includes('/delivery/routes'));
  assert.ok(paths.includes('/delivery/vehicles'));

  // Reports
  assert.ok(paths.includes('/reports'));
  assert.ok(paths.includes('/reports/day-summary'));
  assert.ok(paths.includes('/reports/user-performance'));
  assert.ok(paths.includes('/reports/warehouse-reviewed'));
  assert.ok(paths.includes('/reports/sales'));
  assert.ok(paths.includes('/reports/sales-returns'));
  assert.ok(paths.includes('/reports/discounts'));
  assert.ok(paths.includes('/reports/delivery'));
  assert.ok(paths.includes('/reports/outstanding'));
  assert.ok(paths.includes('/reports/advance'));
  assert.ok(paths.includes('/reports/inventory'));
  assert.ok(paths.includes('/reports/purchasing'));

  // Employees
  assert.ok(paths.includes('/employees'));
  assert.ok(paths.includes('/employees/pending-approvals'));
  assert.ok(paths.includes('/employees/roles'));
  assert.ok(paths.includes('/sales/performance'));

  // Utilities
  assert.ok(paths.includes('/recycle-bin'));
  assert.ok(paths.includes('/help-support'));
});

test('matchRoute - Matches exact path and maps to module view and tab', () => {
  const r1 = matchRoute('/dashboard');
  assert.equal(r1.route.view, 'dashboard');
  assert.equal(r1.route.tab, '');

  const r2 = matchRoute('/sales/invoices');
  assert.equal(r2.route.view, 'invoicing');
  assert.equal(r2.route.tab, 'sales');

  const r3 = matchRoute('/sales/pos');
  assert.equal(r3.route.view, 'invoicing');
  assert.equal(r3.route.tab, 'pos');

  const r4 = matchRoute('/inventory/adjustments');
  assert.equal(r4.route.view, 'inventory');
  assert.equal(r4.route.tab, 'adjustments');

  const r5 = matchRoute('/customers/targets');
  assert.equal(r5.route.view, 'customers');
  assert.equal(r5.route.tab, 'targets');

  const r5b = matchRoute('/customers/customer-range');
  assert.equal(r5b.route.view, 'customers');
  assert.equal(r5b.route.tab, 'customer-range');

  const r6 = matchRoute('/purchasing/grn');
  assert.equal(r6.route.view, 'purchasing');
  assert.equal(r6.route.tab, 'grn');

  const r7 = matchRoute('/payments/advances');
  assert.equal(r7.route.view, 'payments');
  assert.equal(r7.route.tab, 'advance-payments');

  const rRepRoot = matchRoute('/reports');
  assert.equal(rRepRoot.route.view, 'reports');
  assert.equal(rRepRoot.route.tab, '');

  const rRepDay = matchRoute('/reports/day-summary');
  assert.equal(rRepDay.route.view, 'reports');
  assert.equal(rRepDay.route.tab, 'day-summary');

  const rRepDisc = matchRoute('/reports/discounts');
  assert.equal(rRepDisc.route.view, 'reports');
  assert.equal(rRepDisc.route.tab, 'discounts');

  const rQuotations = matchRoute('/quotations');
  assert.equal(rQuotations.route.view, 'invoicing');
  assert.equal(rQuotations.route.tab, 'quotations');

  const rQuotation = matchRoute('/quotation');
  assert.equal(rQuotation.route.view, 'invoicing');
  assert.equal(rQuotation.route.tab, 'quotations');

  const rSalesQuot = matchRoute('/sales/quotation');
  assert.equal(rSalesQuot.route.view, 'invoicing');
  assert.equal(rSalesQuot.route.tab, 'quotations');

  const rSalesQuots = matchRoute('/sales/quotations');
  assert.equal(rSalesQuots.route.view, 'invoicing');
  assert.equal(rSalesQuots.route.tab, 'quotations');
});

test('matchRoute - Extracts publicId parameters securely for invoices, products, and customers', () => {
  const invMatch = matchRoute('/sales/invoices/inv_0123456789abcdefghjkmnpq');
  assert.ok(invMatch.route);
  assert.equal(invMatch.route.view, 'invoicing');
  assert.equal(invMatch.route.tab, 'sales');
  assert.equal(invMatch.params.publicId, 'inv_0123456789abcdefghjkmnpq');

  const prdMatch = matchRoute('/inventory/products/prd_0123456789abcdefghjkmnpq');
  assert.ok(prdMatch.route);
  assert.equal(prdMatch.route.view, 'inventory');
  assert.equal(prdMatch.route.tab, 'products');
  assert.equal(prdMatch.params.publicId, 'prd_0123456789abcdefghjkmnpq');

  const cusMatch = matchRoute('/customers/cus_0123456789abcdefghjkmnpq');
  assert.ok(cusMatch.route);
  assert.equal(cusMatch.route.view, 'customers');
  assert.equal(cusMatch.route.tab, 'list');
  assert.equal(cusMatch.params.publicId, 'cus_0123456789abcdefghjkmnpq');
});

test('matchRoute - Returns null route for unmatched invalid paths', () => {
  const unknown1 = matchRoute('/unknown/random/path');
  assert.equal(unknown1.route, null);

  const unknown2 = matchRoute('/sales/nonexistent');
  assert.equal(unknown2.route, null);
});

test('buildUrl - Generates canonical clean paths from view, tab, and params', () => {
  assert.equal(buildUrl('dashboard'), '/dashboard');
  assert.equal(buildUrl('invoicing', 'sales'), '/sales/invoices');
  assert.equal(buildUrl('invoicing', 'quotations'), '/sales/quotations');
  assert.equal(buildUrl('invoicing', 'quotation'), '/sales/quotations');
  assert.equal(buildUrl('invoicing', 'pos'), '/sales/pos');
  assert.equal(buildUrl('invoicing', 'hold-bills'), '/sales/held-bills');
  assert.equal(buildUrl('invoicing', 'sales', { publicId: 'inv_abc123' }), '/sales/invoices/inv_abc123');
  assert.equal(buildUrl('inventory', 'products'), '/inventory/products');
  assert.equal(buildUrl('inventory', 'products', { publicId: 'prd_abc123' }), '/inventory/products/prd_abc123');
  assert.equal(buildUrl('customers', 'list'), '/customers');
  assert.equal(buildUrl('customers', 'list', { publicId: 'cus_abc123' }), '/customers/cus_abc123');
  assert.equal(buildUrl('customers', 'groups'), '/customers/groups');
  assert.equal(buildUrl('purchasing', 'grn'), '/purchasing/grn');
  assert.equal(buildUrl('payments', 'advance-payments'), '/payments/advances');
  assert.equal(buildUrl('employees', 'roles'), '/employees/roles');
});

test('resolveLegacyHash - Translates legacy hash URLs to canonical clean URLs', () => {
  // Legacy query format: #view=...&tab=...
  assert.equal(resolveLegacyHash('#view=invoicing&tab=sales'), '/sales/invoices');
  assert.equal(resolveLegacyHash('#view=invoicing&tab=pos'), '/sales/pos');
  assert.equal(resolveLegacyHash('#view=inventory&tab=products'), '/inventory/products');
  assert.equal(resolveLegacyHash('#view=customers&tab=groups'), '/customers/groups');
  assert.equal(resolveLegacyHash('#view=purchasing&tab=grn'), '/purchasing/grn');
  assert.equal(resolveLegacyHash('#view=dashboard'), '/dashboard');

  // Legacy direct slug format: #pos, #held-bills, #products, etc.
  assert.equal(resolveLegacyHash('#pos'), '/sales/pos');
  assert.equal(resolveLegacyHash('#held-bills'), '/sales/held-bills');
  assert.equal(resolveLegacyHash('#products'), '/inventory/products');
  assert.equal(resolveLegacyHash('#customers'), '/customers');
  assert.equal(resolveLegacyHash('#grn'), '/purchasing/grn');
  assert.equal(resolveLegacyHash('#gtn'), '/purchasing/gtn');
  assert.equal(resolveLegacyHash('#suppliers'), '/purchasing/suppliers');

  // Empty or non-hash returns null
  assert.equal(resolveLegacyHash(''), null);
  assert.equal(resolveLegacyHash('#'), null);
});

test('matchRoute - Normalizes trailing slashes seamlessly', () => {
  const normal = matchRoute('/sales/invoices');
  const trailing = matchRoute('/sales/invoices/');
  assert.deepEqual(normal, trailing);

  const prodNormal = matchRoute('/inventory/products');
  const prodTrailing = matchRoute('/inventory/products/');
  assert.deepEqual(prodNormal, prodTrailing);
});

test('Enterprise POS Mode - Correctly classifies /sales/pos as dedicated POS workspace', () => {
  const posRoute = matchRoute('/sales/pos');
  assert.ok(posRoute.route);
  assert.equal(posRoute.route.view, 'invoicing');
  assert.equal(posRoute.route.tab, 'pos');
  const isPos = posRoute.route.view === 'invoicing' && posRoute.route.tab === 'pos';
  assert.equal(isPos, true);

  const nonPosRoute = matchRoute('/sales/invoices');
  const isNotPos = nonPosRoute.route.view === 'invoicing' && nonPosRoute.route.tab === 'pos';
  assert.equal(isNotPos, false);
});

test('Public ID Pilot - Matches only 26-character Base32 lowercase identifiers with entity prefixes', () => {
  const validInv = 'inv_0123456789abcdefghjkmnpq';
  const matchInv = matchRoute(`/sales/invoices/${validInv}`);
  assert.equal(matchInv.params.publicId, validInv);

  const validPrd = 'prd_9876543210abcdefghjkmnpq';
  const matchPrd = matchRoute(`/inventory/products/${validPrd}`);
  assert.equal(matchPrd.params.publicId, validPrd);

  const validCus = 'cus_abcdefghjkmnpq0123456789';
  const matchCus = matchRoute(`/customers/${validCus}`);
  assert.equal(matchCus.params.publicId, validCus);
});

test('retired customer history links resolve to customer directory', () => {
  const match = matchRoute('/customers/history');
  assert.equal(match.route.path, '/customers');
  assert.deepEqual(match.params, {});
  assert.equal(buildUrl('customers', 'history'), '/customers');
});
