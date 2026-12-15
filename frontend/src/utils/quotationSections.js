/**
 * Builds normalized Warehouse -> Onhold Bill sections matching backend InvoiceWarehouseSection
 * so Quotation popup view, preview dialog, and A4 print share the exact same Invoice-style breakdown.
 */
export function quotationWarehouseSections(quotation = {}) {
  if (Array.isArray(quotation?.warehouseSections) && quotation.warehouseSections.length > 0) {
    return quotation.warehouseSections.map((sec, idx) => {
      const items = Array.isArray(sec.items) ? sec.items : [];
      const lineNet = items.reduce(
        (sum, item) => sum + Number(item.totalPrice ?? Number(item.quantity || 0) * Number(item.unitPrice || 0)),
        0
      );
      const subtotal = Number(sec.subtotal ?? lineNet);
      const billDiscount = Number(sec.billDiscount ?? 0);
      const taxAmount = Number(sec.taxAmount ?? 0);
      const total = Number(sec.total ?? subtotal - billDiscount + taxAmount);
      return {
        warehouseId: sec.warehouseId ?? `wh-${idx}`,
        warehouseCode: sec.warehouseCode || '',
        warehouseName: sec.warehouseName || 'Warehouse',
        billId: sec.billId ?? null,
        billNumber: sec.billNumber || 'Items',
        billDate: sec.billDate || sec.invoiceDate || quotation.quotationDate || quotation.date || null,
        createdAt: sec.createdAt || null,
        items,
        subtotal,
        billDiscount,
        taxAmount,
        total,
      };
    });
  }

  const items = Array.isArray(quotation?.items) ? quotation.items : [];
  if (!items.some((item) => item?.sourceHeldNumber && String(item.sourceHeldNumber).trim())) {
    return [];
  }

  const billIds = Array.isArray(quotation?.sourceHeldBillIds) ? quotation.sourceHeldBillIds : [];
  const billNumbers = Array.isArray(quotation?.sourceHeldNumbers) ? quotation.sourceHeldNumbers : [];
  const billIdByNumber = new Map();
  billNumbers.forEach((num, idx) => {
    if (num && billIds[idx] != null) billIdByNumber.set(String(num), billIds[idx]);
  });

  const groups = new Map();
  for (const item of items) {
    const warehouseId = item.warehouseId ?? `name:${item.warehouseName || 'Warehouse'}`;
    const warehouseName = item.warehouseName || 'Warehouse';
    const warehouseCode = item.warehouseCode || '';
    const billNumber = String(item.sourceHeldNumber || 'Items').trim();
    const key = `${warehouseId}||${billNumber}`;
    let entry = groups.get(key);
    if (!entry) {
      entry = {
        warehouseId,
        warehouseCode,
        warehouseName,
        billId: billIdByNumber.get(billNumber) ?? null,
        billNumber,
        billDate: item.billDate || quotation.quotationDate || quotation.date || null,
        createdAt: item.billCreatedAt || null,
        items: [],
      };
      groups.set(key, entry);
    }
    entry.items.push(item);
  }

  return [...groups.values()]
    .map((entry) => {
      const subtotal = entry.items.reduce(
        (sum, item) => sum + Number(item.totalPrice ?? Number(item.quantity || 0) * Number(item.unitPrice || 0)),
        0
      );
      return {
        ...entry,
        subtotal,
        billDiscount: 0,
        taxAmount: 0,
        total: subtotal,
      };
    })
    .sort(
      (a, b) =>
        String(a.warehouseName).localeCompare(String(b.warehouseName), undefined, { sensitivity: 'base' }) ||
        String(a.billNumber).localeCompare(String(b.billNumber), undefined, { numeric: true })
    );
}
