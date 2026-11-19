// One account position after offsetting unallocated advances against delivered debt.
export function customerAccountPosition(account={}) {
 const cents=value=>Math.max(0,Math.round((Number(value || 0)+Number.EPSILON)*100));
 const net=cents(account.outstandingBalance ?? account.currentBalance)-cents(account.advanceBalance);
 const outstanding=Math.max(0,net)/100,advance=Math.max(0,-net)/100;
 return {outstanding,advance,isAdvance:advance>0,label:advance>0?'Advance Available':'Outstanding Balance',amount:advance>0?advance:outstanding};
}
