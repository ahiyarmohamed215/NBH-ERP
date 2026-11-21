import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

test('GRN edit page does not render the Upload Sheet button near the cross icon', () => {
  const grnViewCode = readFileSync(join(__dirname, '../src/views/GrnView.jsx'), 'utf-8');

  // Verify that the header Upload Sheet button next to the close X button is guarded by !editingGrnId
  assert.ok(grnViewCode.includes('!editingGrnId && ('));
  assert.match(
    grnViewCode,
    /!editingGrnId\s*&&\s*\(\s*<button[\s\S]*?onClick=\{\(\)\s*=>\s*setShowUploadModal\(true\)\}[\s\S]*?Upload Sheet/
  );
});
