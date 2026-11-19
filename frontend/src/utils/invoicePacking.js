export const packingFields=[['boxes','Box'],['bags','Bag'],['pBags','P. Bag'],['othersText','Others']];
export const emptyPacking=()=>Object.fromEntries(packingFields.map(([key])=>[key,key==='othersText'?'':'0']));
export const validPacking=value=>packingFields.every(([key])=>key==='othersText'?String(value?.[key] ?? '').length<=1000:/^\d+$/.test(String(value?.[key] ?? '')) && Number(value[key])<=1000000);
export const packingTotals=rows=>({others:Object.values(rows).reduce((sum,row)=>sum+Number(row.others || 0),0),...Object.fromEntries(packingFields.map(([key])=>[key,key==='othersText'?Object.values(rows).map(row=>row[key]).filter(Boolean).join('; '):Object.values(rows).reduce((sum,row)=>sum+(Number(row[key]) || 0),0)]))});
export const packingValue=(packing,key)=>key==='othersText'?(packing?.othersText || (packing?.others!=null?String(packing.others):'—')):(packing?.[key] || 0);
