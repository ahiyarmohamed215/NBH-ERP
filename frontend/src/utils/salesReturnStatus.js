const upper=value=>String(value || '').toUpperCase();
const financialCodes=new Set(['PARTIALLY_DEDUCTED','PARTIALLY_APPLIED_TO_INVOICE','PARTIALLY_DEDUCTED_FROM_INVOICE','APPLIED_TO_INVOICE','DEDUCTED_FROM_INVOICE','DEDUCTED_IN_INVOICE']);
export const normalizeReturnStatus=value=>financialCodes.has(upper(value))?'DEDUCTED_IN_INVOICE':upper(value)==='CANCELED'?'CANCELLED':upper(value);
export function getReturnConditions(row){
 if(!row || ['CANCELLED','CANCELED','DRAFT'].includes(upper(row.status)))return [];
 let values=(row.items || []).map(item=>upper(item.conditionType)).filter(Boolean);
 if(!values.length)values=row.conditions?.length?row.conditions:[row.condition || (['REJECTED','DAMAGED'].includes(upper(row.status))?row.status:'GOOD_RETURN')];
 const found=new Set(values.map(value=>['RESTOCKABLE','APPROVED'].includes(upper(value))?'GOOD_RETURN':upper(value)));
 return ['GOOD_RETURN','DAMAGED','REJECTED'].filter(value=>found.has(value));
}
export function getReturnCondition(row){const values=getReturnConditions(row);return values.length>1?'MIXED':values[0] || null;}
function physicalStatus(row){
 const delivery=upper(row.rejectedDeliveryStatus);
 if(delivery==='DELIVERED')return 'RETURNED_TO_CUSTOMER';
 if(['CANCELLED','CANCELED','DRAFT'].includes(delivery))return 'NOT_ADDED_TO_DELIVERY';
 if(row.rejectedDeliveryId || ['SCHEDULED','RESCHEDULED','IN_TRANSIT','DISPATCHED'].includes(delivery))return 'ADDED_TO_DELIVERY';
 const server=normalizeReturnStatus(row.settlementStatus);
 return getReturnConditions(row).length===1 && ['ADDED_TO_DELIVERY','RETURNED_TO_CUSTOMER','NOT_ADDED_TO_DELIVERY'].includes(server)?server:'NOT_ADDED_TO_DELIVERY';
}
function financialStatus(row){
 const explicit=normalizeReturnStatus(row.settlementStatus || row.status);
 if(['ADDED_TO_DELIVERY','RETURNED_TO_CUSTOMER'].includes(explicit))return explicit;
 if(upper(row.returnType)==='REFUND' && Number(row.refundAmount || 0)>0)return 'RETURNED_TO_CUSTOMER';
 if(Number(row.appliedCredit || 0)+Number(row.originalInvoiceDeduction || 0)>0 || financialCodes.has(upper(row.status)) || normalizeReturnStatus(row.settlementStatus)==='DEDUCTED_IN_INVOICE')return 'DEDUCTED_IN_INVOICE';
 return 'CREDIT_AVAILABLE';
}
export function getSettlementStatus(row){
 if(!row)return 'CREDIT_AVAILABLE';
 const raw=normalizeReturnStatus(row.status),server=normalizeReturnStatus(row.settlementStatus);
 if(raw==='CANCELLED' || server==='CANCELLED')return 'CANCELLED';
 if(raw==='DRAFT')return ['DEDUCTED_IN_INVOICE','ADDED_TO_DELIVERY','RETURNED_TO_CUSTOMER'].includes(server)?server:'DRAFT';
 const conditions=getReturnConditions(row);
 return conditions.length===1 && conditions[0]==='REJECTED'?physicalStatus(row):financialStatus(row);
}
export const getSettlementLabel=code=>({DEDUCTED_IN_INVOICE:'Deducted in Invoice',RETURNED_TO_CUSTOMER:'Returned to Customer',ADDED_TO_DELIVERY:'Added to Delivery',NOT_ADDED_TO_DELIVERY:'Not Added to Delivery',CREDIT_AVAILABLE:'Credit Available',CANCELLED:'Cancelled',DRAFT:'Draft'}[normalizeReturnStatus(code)] || String(code || '—').replaceAll('_',' '));
export const conditionLabel=code=>({GOOD_RETURN:'Good Return',RESTOCKABLE:'Good Return',DAMAGED:'Damaged',REJECTED:'Rejected',MIXED:'Mixed'}[code] || '—');
export const conditionStatuses=row=>getReturnConditions(row).map(condition=>({condition,status:condition==='REJECTED'?physicalStatus(row):financialStatus(row)}));
export const returnConditionLabel=row=>getReturnConditions(row).map(conditionLabel).join(' / ') || '—';
export const returnStatusLabel=row=>getReturnConditions(row).length>1?conditionStatuses(row).map(value=>`${conditionLabel(value.condition)}: ${getSettlementLabel(value.status)}`).join(' / '):getSettlementLabel(getSettlementStatus(row));
export function canEditSalesReturn(row){
 if(!row || row.editable===false || getSettlementStatus(row)==='CANCELLED')return false;
 if(row.documents?.some(part=>!['CANCELLED','CANCELED'].includes(upper(part.status)) && !canEditSalesReturn(part)))return false;
 if(upper(row.returnType)==='REFUND' && Number(row.refundAmount || 0)>0)return false;
 if((row.rejectedDeliveryId || row.rejectedDeliveryStatus) && physicalStatus(row)!=='NOT_ADDED_TO_DELIVERY')return false;
 if(upper(row.status)==='DRAFT')return getSettlementStatus(row)==='DRAFT';
 if(Number(row.appliedCredit || 0)+Number(row.originalInvoiceDeduction || 0)>0)return false;
 return conditionStatuses(row).length>0 && conditionStatuses(row).every(value=>['CREDIT_AVAILABLE','NOT_ADDED_TO_DELIVERY'].includes(value.status));
}

export function getReturnLifecycleStatus(row){
 const status=normalizeReturnStatus(row?.status);
 if(status==='CANCELLED' || normalizeReturnStatus(row?.settlementStatus)==='CANCELLED')return 'CANCELLED';
 return status==='DRAFT'?'DRAFT':'CREATED';
}

export function extractCancellationReason(record) {
  if (!record) return '';
  if (record.cancelReason) return String(record.cancelReason).trim();
  if (!record.reason) return '';
  const text = String(record.reason).trim();
  const parts = text.split(/\s*\|\s*/);
  for (const part of parts) {
    if (/^cancelled:\s*/i.test(part)) {
      return part.replace(/^cancelled:\s*/i, '').trim();
    }
  }
  if (/^cancelled:\s*/i.test(text)) {
    return text.replace(/^cancelled:\s*/i, '').trim();
  }
  return text;
}
