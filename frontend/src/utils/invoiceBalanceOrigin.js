const formatOriginDate = (value) => {
  if (!value) return '';
  return String(value).split('T')[0];
};

export function outstandingOriginLabel(entry = {}) {
  const num = entry.documentNumber || entry.sourceInvoiceNumber || entry.invoiceNumber || 'Invoice';
  const date = formatOriginDate(entry.documentDate || entry.sourceInvoiceDate || entry.invoiceDate);
  return date ? `${num} (${date})` : num;
}

export function advanceOriginLabel(entry = {}) {
  const srcNum = entry.sourceInvoiceNumber;
  const srcDate = formatOriginDate(entry.sourceInvoiceDate);
  const voucher = entry.documentNumber || entry.paymentNumber;
  const payDate = formatOriginDate(entry.documentDate || entry.paymentDate);
  if (srcNum) {
    return srcDate ? `${srcNum} (${srcDate})` : srcNum;
  }
  if (voucher) {
    return payDate ? `${voucher} (${payDate})` : voucher;
  }
  return payDate || 'Advance payment';
}
