import test from 'node:test';
import assert from 'node:assert/strict';
import {documentDate,documentDateTime} from '../src/utils/documentDateTime.js';
test('document timestamps use Sri Lanka time consistently',()=>{
 assert.equal(documentDateTime('2026-11-01T14:30:00'),'2026-11-01 · 02:30 PM');
 assert.equal(documentDateTime('2026-11-01T09:00:00Z'),'2026-11-01 · 02:30 PM');
 assert.equal(documentDateTime('2026-10-31T20:00:00Z'),'2026-11-01 · 01:30 AM');
 assert.equal(documentDateTime('2026-11-01'),'2026-11-01');
 assert.equal(documentDate('2026-11-01T14:30:00'),'2026-11-01');assert.equal(documentDate('2026-10-31T20:00:00Z'),'2026-11-01');
 assert.equal(documentDateTime(null),'—');assert.equal(documentDateTime('bad'),'—');
});
