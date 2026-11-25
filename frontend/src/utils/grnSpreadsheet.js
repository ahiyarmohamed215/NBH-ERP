import {numberError} from './purchasingValidation.js';

export const GRN_SHEET_HEADERS = ['Product code', 'Product name', 'Received qty', 'Unit cost'];
const text = value => String(value ?? '').trim();
const key = value => text(value).toLowerCase().replace(/[^a-z0-9]/g, '');

function findColumn(headerKeys, aliases) {
  for (const alias of aliases) {
    const idx = headerKeys.indexOf(alias);
    if (idx >= 0) return idx;
  }
  return -1;
}

export function parseCsvRows(content) {
  const rows = []; let row = [], value = '', quoted = false;
  for (let index = 0; index < content.length; index++) {
    const char = content[index];
    if (char === '"') {
      if (quoted && content[index + 1] === '"') { value += '"'; index++; }
      else quoted = !quoted;
    }
    else if (char === ',' && !quoted) { row.push(value); value = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && content[index + 1] === '\n') index++;
      row.push(value); rows.push(row); row = []; value = '';
    }
    else value += char;
  }
  if (quoted) throw new Error('A quoted CSV field is not closed.');
  if (value || row.length) { row.push(value); rows.push(row); }
  return rows;
}

export function importGrnRows(rows, products, suppliers = []) {
  const nonempty = rows.filter(row => row.some(value => text(value)));
  if (nonempty.length < 2) throw new Error('The spreadsheet has no product rows.');
  const header = nonempty[0].map(key);

  const codeIndex = findColumn(header, ['productcode', 'code', 'sku', 'itemcode']);
  const nameIndex = findColumn(header, ['productname', 'name', 'itemname', 'description']);
  const qtyIndex = findColumn(header, ['receivedqty', 'qty', 'quantity', 'receivedquantity', 'quantityreceived']);
  const costIndex = findColumn(header, ['unitcost', 'cost', 'costprice', 'unitprice', 'price']);
  const mpIndex = findColumn(header, ['mp', 'markuppercent', 'markup']);
  const sellingIndex = findColumn(header, ['sellingprice', 'saleprice', 'selling']);
  const supplierIndex = findColumn(header, ['supplier', 'suppliername', 'suppliercode']);
  const remarksIndex = findColumn(header, ['remarks', 'notes', 'remark', 'note']);

  if (new Set(header).size !== header.length) throw new Error('Remove duplicate column headers.');

  const missing = [];
  if (codeIndex < 0 && nameIndex < 0) missing.push('Product code');
  if (qtyIndex < 0) missing.push('Received qty');
  if (costIndex < 0) missing.push('Unit cost');
  if (missing.length) throw new Error(`Missing columns: ${missing.join(', ')}.`);

  let supplierId = null, remarks = '';
  const items = [], seen = new Set();
  const errors = [];

  for (const [index, row] of nonempty.slice(1).entries()) {
    const code = codeIndex >= 0 ? text(row[codeIndex]) : '';
    const name = nameIndex >= 0 ? text(row[nameIndex]) : '';
    const qty = qtyIndex >= 0 ? text(row[qtyIndex]) : '';
    const cost = costIndex >= 0 ? text(row[costIndex]) : '';
    const mp = mpIndex >= 0 ? text(row[mpIndex]) : '';
    const selling = sellingIndex >= 0 ? text(row[sellingIndex]) : '';
    const supplier = supplierIndex >= 0 ? text(row[supplierIndex]) : '';
    const note = remarksIndex >= 0 ? text(row[remarksIndex]) : '';

    // Unfilled catalogue rows in the template are not receipts.
    if (!qty) continue;

    try {
      const matches = products.filter(product =>
        code ? text(product.sku).toLowerCase() === code.toLowerCase()
             : text(product.name).toLowerCase() === name.toLowerCase()
      );
      if (matches.length !== 1) {
        throw new Error(`Product ${code || name || '(empty)'} ${matches.length ? 'is ambiguous' : 'was not found'}.`);
      }
      const product = matches[0];
      if (code && name && text(product.name) && name.toLowerCase() !== text(product.name).toLowerCase()) {
        throw new Error(`Product name does not match code ${code}.`);
      }
      if (seen.has(product.id)) {
        throw new Error(`Product ${code || name} appears more than once; combine its quantity into one row.`);
      }

      // Quantity validation
      const quantityError = numberError(qty, 'Received quantity', { positive: true });
      if (quantityError) throw new Error(quantityError);
      const quantityReceived = Number(qty);

      // Cost validation
      const unitCost = cost === '' ? Number(product.costPrice || 0) : Number(cost);
      const costError = numberError(cost === '' ? unitCost : cost, 'Unit cost');
      if (costError) throw new Error(costError);

      // Auto MP% and selling price calculation
      const defaultMp = Number(product.markupPercent ?? product.brandMarkupPercent ?? 0);
      let markupPercent = mp === '' ? defaultMp : Number(mp);
      if (!Number.isFinite(markupPercent) || markupPercent < -100 || markupPercent > 99999 || (mp && !/^-?\d+(\.\d{1,2})?$/.test(mp))) {
        throw new Error('Enter a valid MP% with up to 2 decimal places, between -100 and 99999.');
      }

      let salePrice = selling === '' ? Number((unitCost * (1 + markupPercent / 100)).toFixed(2)) : Number(selling);
      const saleError = numberError(selling === '' ? salePrice : selling, 'Selling price');
      if (saleError) throw new Error(saleError);

      if (selling !== '' && mp !== '' && Math.abs(salePrice - Number((unitCost * (1 + markupPercent / 100)).toFixed(2))) > 0.005) {
        throw new Error('Selling price does not match unit cost + MP%. Correct MP% or leave it empty for manual pricing.');
      }
      if (selling !== '' && mp === '') {
        markupPercent = unitCost ? Number(((salePrice / unitCost - 1) * 100).toFixed(2)) : 0;
      }
      if (markupPercent > 99999) throw new Error('Selling price produces an MP% greater than 99999.');

      const useBrandMarkup = (selling === '' && mp === '');

      // Optional supplier handling (if supplier column exists in old file)
      if (supplier && suppliers && suppliers.length) {
        const suppliersMatched = suppliers.filter(item =>
          [item.name, item.code, item.supplierCode].some(value => text(value).toLowerCase() === supplier.toLowerCase())
        );
        if (suppliersMatched.length !== 1) throw new Error('Enter a matching active supplier name or supplier code.');
        if (supplierId && supplierId !== suppliersMatched[0].id) throw new Error('All rows in one GRN must use the same supplier.');
        supplierId = suppliersMatched[0].id;
      }

      // Optional remarks handling (if remarks column exists in old file)
      if (note) {
        if (note.length > 5000) throw new Error('Remarks must be 5000 characters or fewer.');
        if (remarks && note !== remarks) throw new Error('Remarks are common to the GRN; use the same remarks on each row.');
        remarks = note;
      }

      seen.add(product.id);
      const amount = quantityReceived * unitCost;
      const gpPercent = salePrice ? ((salePrice - unitCost) / salePrice) * 100 : 0;

      items.push({
        productId: product.id,
        productCode: product.sku,
        tradeName: product.name,
        productName: product.name,
        unitOfMeasure: product.unitOfMeasure || 'PCS',
        quantityReceived,
        unitCost,
        salePrice,
        markupPercent,
        brandMarkupPercent: Number(product.markupPercent ?? product.brandMarkupPercent ?? markupPercent),
        useBrandMarkup,
        freeQuantity: 0,
        packQty: 1,
        packSize: 1,
        purchaseValue: amount,
        amount,
        discountPercent: 0,
        discountAmount: 0,
        freeCostPrice: unitCost,
        gpPercent,
        notes: ''
      });
    } catch (error) {
      errors.push(`Row ${index + 2}: ${error.message}`);
    }
  }

  if (errors.length) throw new Error(errors.slice(0, 5).join('\n') + (errors.length > 5 ? `\nAnd ${errors.length - 5} more row errors.` : ''));
  if (!items.length) throw new Error('Enter received quantities for at least one product.');
  return { supplierId, remarks, items };
}

async function workbook() {
  const module = await import('exceljs');
  return new (module.default || module).Workbook();
}

export async function readGrnWorkbook(buffer) {
  const book = await workbook();
  await book.xlsx.load(buffer);
  const sheet = book.worksheets[0];
  if (!sheet) throw new Error('The workbook has no worksheet.');
  const rows = [];
  sheet.eachRow(row => rows.push(Array.from({ length: Math.max(4, row.cellCount) }, (_, index) => row.getCell(index + 1).text)));
  return rows;
}

export async function createGrnTemplate(products) {
  const book = await workbook();
  const sheet = book.addWorksheet('GRN intake');
  sheet.addRow(GRN_SHEET_HEADERS);
  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  // Simple, normal header - clean bold text, no background colors
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };
  headerRow.height = 20;

  // Set column widths: Code, Name, Received qty, Unit cost
  [20, 35, 16, 16].forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });

  // Populate catalogue products
  for (const product of products) {
    sheet.addRow([
      product.sku || '',
      product.name || '',
      null, // Quantity left empty for user to fill
      Number(product.costPrice || 0)
    ]);
  }

  sheet.autoFilter = 'A1:D1';
  sheet.getColumn(1).numFmt = '@'; // Product code as text
  sheet.getColumn(3).numFmt = '0.00'; // Received qty
  sheet.getColumn(4).numFmt = '0.00'; // Unit cost

  return book.xlsx.writeBuffer();
}
