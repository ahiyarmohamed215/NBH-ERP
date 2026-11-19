import {returnMoney} from './salesReturnPlan.js';

const money=value=>Math.round((Number(value)+Number.EPSILON)*100)/100;
export const returnUnitPrice=value=>`LKR ${Number(value).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:6})}`;

export function salesReturnCalculation(record,item){
 const total=Number(item.totalAmount || 0),quantity=Number(item.quantity || 0);
 if(item.conditionType==='REJECTED')return {kind:'rejected',quantity,total:0,steps:[],message:'Rejected goods do not create invoice credit.'};
 const draft=record.status==='DRAFT';
 const hasOriginal=item.grossAmount!=null || item.originalUnitPrice!=null;
 if(!hasOriginal){
  if(quantity>0 && (item.unitPrice!=null || total>0))return {kind:draft?'estimate':'net',quantity,total,unitPrice:item.unitPrice==null?total/quantity:Number(item.unitPrice),gross:total,steps:[],message:draft?'Saved estimate; invoice discounts are confirmed when created.':'Uses the recorded net return price.'};
  return {kind:'unavailable',quantity,total,steps:[],message:'Original invoice pricing is unavailable for this record.'};
 }
 const unitPrice=item.originalUnitPrice==null?Number(item.grossAmount)/quantity:Number(item.originalUnitPrice);
 const gross=item.grossAmount==null?money(unitPrice*quantity):Number(item.grossAmount);
 const steps=[
  ['POS percentage discount',-Number(item.posPercentageDiscount || 0)],
  ['POS amount discount',-Number(item.posAmountDiscount || 0)],
  ['Invoice discount',-Number(item.invoiceDiscount || 0)],
  ['Cash discount',-Number(item.cashDiscount || 0)],
  ['Tax / adjustment',Number(item.taxAmount || 0)]
 ].filter(([,amount])=>amount!==0).map(([label,amount])=>({label,amount}));
 const difference=money(total-gross-steps.reduce((sum,step)=>sum+step.amount,0));
 if(difference!==0)steps.push({label:'Rounding / adjustment',amount:difference});
 return {kind:'invoice',quantity,total,unitPrice,gross,steps};
}

export function salesReturnCalculationText(record,item){
 const calculation=salesReturnCalculation(record,item);
 if(calculation.unitPrice==null)return `${calculation.message} Return amount: ${returnMoney(calculation.total)}`;
 return `${calculation.kind==='estimate'?'Estimated net price':calculation.kind==='net'?'Net return price':'Invoice unit price'}: ${returnUnitPrice(calculation.unitPrice)} × ${calculation.quantity} = ${returnMoney(calculation.gross)}; ${calculation.steps.map(step=>`${step.label}: ${step.amount<0?'−':'+'}${returnMoney(Math.abs(step.amount))}`).join('; ')}${calculation.message || ''}; Return amount: ${returnMoney(calculation.total)}`;
}

export function salesReturnDiscountAmount(item){
 if(item.conditionType==='REJECTED')return null;
 const values=[item.posPercentageDiscount,item.posAmountDiscount,item.invoiceDiscount,item.cashDiscount];
 return values.some(value=>value!=null)?money(values.reduce((sum,value)=>sum+Number(value || 0),0)):null;
}
