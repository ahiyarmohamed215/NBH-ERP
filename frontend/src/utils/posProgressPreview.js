// Preview the in-memory bill against server-provided thresholds without saving a draft.
export function previewPosProgress(progress,amount) {
  if(!progress)return null;
  const bill=Math.max(0,Number(Number(amount || 0).toFixed(2)));
  const percent=(value,goal)=>goal<=0?100:Math.max(0,Math.min(100,Number((value*100/goal).toFixed(2))));
  const rangeBill=Number(Math.max(0,bill-Number((bill*0.05).toFixed(2))-Number(progress.rangeReturnShortfall || 0)).toFixed(2));
  const milestone=(value,addition=bill)=>{
    if(!value)return value;
    const goal=Number(value.goal || 0),completed=Number(value.completedAmount || 0);
    const projected=Number((completed+addition).toFixed(2)),remaining=Number(Math.max(0,goal-projected).toFixed(2));
    const completedPercent=percent(completed,goal);
    return {...value,projectedAmount:projected,remaining,completedPercent,billPercent:Number(Math.max(0,percent(projected,goal)-completedPercent).toFixed(2)),state:completed>=goal?'ACHIEVED':remaining===0?'WITH_BILL':'IN_PROGRESS'};
  };
  return {...progress,currentBillAmount:bill,projectedMonthlyPurchases:Number((Number(progress.monthlyPurchases || 0)+rangeBill).toFixed(2)),
    nextRange:milestone(progress.nextRange,rangeBill),ranges:(progress.ranges || []).map(value=>milestone(value,rangeBill)),
    targets:(progress.targets || []).map(target=>{const shortfall=Math.max(0,Number(target.calculation?.salesReturns || 0)-Number(target.calculation?.amountBeforeReturns || 0));const addition=Math.max(0,bill-Number((bill*0.05).toFixed(2))-shortfall);return {...target,milestones:(target.milestones || []).map(value=>milestone(value,addition))};})};
}
