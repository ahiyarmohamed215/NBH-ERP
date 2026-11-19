import {getReturnCondition,getReturnConditions,getSettlementStatus,returnStatusLabel} from './salesReturnStatus.js';
export function allocateReturn(lines,quantity) {
 let left=Number(quantity || 0);
 const result=[];
 const ordered=[...lines].sort((a,b)=>String(b.invoiceDate).localeCompare(String(a.invoiceDate)) || Number(b.invoiceId)-Number(a.invoiceId) || Number(b.invoiceItemId)-Number(a.invoiceItemId));
 for(const line of ordered) {
  if(left<=0)break;
  const amount=Math.min(left,Number(line.availableQuantity || 0));
  if(amount<=0)continue;
  left=Number((left-amount).toFixed(3));
  const gross=Number(line.unitPrice)*amount;
  const posDiscount=gross*Number(line.posDiscountRate || 0)/100+Number(line.posDiscountAmount || 0)*amount;
  const basis=gross-posDiscount;
  const invoiceDiscount=basis*Number(line.invoiceDiscountRate || 0)/100;
  const cashDiscount=basis*Number(line.cashDiscountRate || 0)/100;
  const netUnit=line.netUnitAmount!=null?Number(line.netUnitAmount):(amount>0?Math.max(0,basis-invoiceDiscount-cashDiscount)/amount:Number(line.unitPrice || 0));
  result.push({...line,posDiscount,invoiceDiscount,cashDiscount,returnQuantity:amount,returnAmount:Number((netUnit*amount).toFixed(2))});
 }
 return {lines:result,uncovered:left,total:result.reduce((sum,line)=>sum+line.returnAmount,0)};
}
export const returnMoney=value=>`LKR ${Number(value || 0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;

export function combineReturnDocuments(documents) {
 if(!documents?.length)return null;
 const first=documents[0];
 const statuses=documents.map(row=>row.status==='COMPLETED'?'APPROVED':row.status);
 const status=statuses.every(value=>value===statuses[0])?statuses[0]:statuses.some(value=>['APPLIED_TO_INVOICE','PARTIALLY_APPLIED_TO_INVOICE','DEDUCTED_FROM_INVOICE','PARTIALLY_DEDUCTED_FROM_INVOICE'].includes(value))?'PARTIALLY_APPLIED_TO_INVOICE':statuses.some(value=>['CANCELLED','CANCELED'].includes(value))?'CANCELLED':first.status;
 const result={...first,status,documents,returnNumber:documents.map(row=>row.returnNumber).join(' / '),
  invoiceNumber:documents.map(row=>row.invoiceNumber).join(' / '),
  creditNoteNumber:documents.map(row=>row.creditNoteNumber).filter(Boolean).join(' / '),
  totalAmount:documents.reduce((sum,row)=>sum+Number(row.totalAmount || 0),0),
  originalInvoiceDeduction:documents.reduce((sum,row)=>sum+Number(row.originalInvoiceDeduction || 0),0),
  appliedCredit:documents.reduce((sum,row)=>sum+Number(row.appliedCredit || 0),0),
  availableCredit:documents.reduce((sum,row)=>sum+Number(row.availableCredit || 0),0),
  items:documents.flatMap(row=>(row.items || []).map(line=>({...line,invoiceNumber:line.invoiceNumber || row.invoiceNumber,invoiceDate:line.invoiceDate || row.invoiceDate}))) };
 result.condition=getReturnCondition(result);result.conditions=getReturnConditions(result);result.settlementStatus=getSettlementStatus(result);result.settlementStatusLabel=returnStatusLabel(result);return result;
}
