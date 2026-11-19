import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

test('quotation customer dropdown uses compact two-line one-centimetre results', () => {
  const quotation = fs.readFileSync(path.join(root, 'src/views/QuotationView.jsx'), 'utf8');
  const customerSearch = fs.readFileSync(path.join(root, 'src/components/CustomerSearch.jsx'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'src/views/QuotationView.css'), 'utf8');

  assert.match(quotation, /className="quotation-customer-search"[\s\S]*compactResults[\s\S]*showAddress=\{true\}/);
  assert.match(customerSearch, /customer-search-compact-title[\s\S]*purchase-result-name[\s\S]*customer-search-compact-code[\s\S]*customer-search-compact-address/);
  assert.match(styles, /\.quotation-customer-search \.purchase-product-results > button \{[\s\S]*height: 1cm;[\s\S]*min-height: 1cm;[\s\S]*max-height: 1cm;/);
  assert.match(styles, /\.customer-search-compact-title \{[\s\S]*display: flex;/);
  assert.match(styles, /\.customer-search-compact-address \{[\s\S]*text-overflow: ellipsis;[\s\S]*white-space: nowrap;/);
});
