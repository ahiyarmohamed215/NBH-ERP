import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('GRN header fields align supplier search and date picker identically', () => {
  const grnViewJsx = fs.readFileSync(path.resolve('src/views/GrnView.jsx'), 'utf8').replace(/\r\n/g, '\n');
  const grnViewCss = fs.readFileSync(path.resolve('src/views/GrnView.css'), 'utf8').replace(/\r\n/g, '\n');

  // 1. Verify DatePicker label and ariaLabel in GrnView.jsx match Supplier label casing and no input-glass
  assert.ok(grnViewJsx.includes('label="GRN Date *"'), 'DatePicker label is "GRN Date *" with Title Case matching "Supplier *"');
  assert.ok(grnViewJsx.includes('ariaLabel="GRN Date"'), 'DatePicker ariaLabel is "GRN Date"');
  assert.ok(!grnViewJsx.includes('label="GRN date *"'), 'No lowercase "date" in label');
  assert.ok(!grnViewJsx.includes('<DatePicker\n              value={formData.grnDate}\n              onChange={date => setFormData(prev => ({ ...prev, grnDate: date }))}\n              required\n              ariaLabel="GRN Date"\n              label="GRN Date *"\n              className="input-glass"'), 'DatePicker does not have className="input-glass"');

  // 2. Verify GrnView.css styles both containers identically
  assert.ok(grnViewCss.includes('.grn-header-fields .supplier-search-container,'), 'GrnView.css targets supplier-search-container');
  assert.ok(grnViewCss.includes('.grn-header-fields .date-picker-container'), 'GrnView.css targets date-picker-container');

  // 3. Verify label styling rules align heights, margins, and fonts
  assert.ok(grnViewCss.includes('.grn-header-fields .supplier-search-container label,\n.grn-header-fields .date-picker-container label'), 'Labels are styled together');
  assert.ok(grnViewCss.includes('height:18px !important') || grnViewCss.includes('height: 18px !important'), 'Labels have fixed 18px height');
  assert.ok(grnViewCss.includes('margin:0 !important') || grnViewCss.includes('margin: 0 !important'), 'Labels have margin 0 overriding DatePicker inline marginBottom');

  // 4. Verify input heights are aligned to 36px (and 32px on compact screen)
  assert.ok(grnViewCss.includes('.grn-header-fields .supplier-search-container .purchase-search-input input,\n.grn-header-fields .date-picker-container .date-picker-trigger'), 'Inputs and trigger styled to matching height');
  assert.ok(grnViewCss.includes('height:36px !important') || grnViewCss.includes('height: 36px !important'), 'Inputs have 36px height');
  assert.ok(grnViewCss.includes('height:32px !important') || grnViewCss.includes('height: 32px !important'), 'Inputs have 32px height on compact viewport');
});
