export function invoiceNotes(invoice){
 return String(invoice.notes || '').replace(/^Held bills:[ \t]*[^\r\n\[]*/i,'').trim();
}
