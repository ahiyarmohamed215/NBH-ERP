import React from 'react';

/** Shared blue-box NBH logo, matching the warehouse and invoice print headers. */
export default function NbhLogo({size=36,width,height,className='',style={},onClick}){
 const logoHeight=height || size;
 return <div className={`nbh-logo ${className}`} style={{display:'inline-flex',alignItems:'center',justifyContent:'center',flexShrink:0,cursor:onClick?'pointer':'default',userSelect:'none',...style}} onClick={onClick}>
  <svg viewBox="0 0 48 48" width={width || logoHeight} height={logoHeight} xmlns="http://www.w3.org/2000/svg" role="img" aria-label="NBH Logo" style={{display:'block',flexShrink:0}}>
   <rect width="48" height="48" rx="8" fill="#0284c7"/>
   <text x="24" y="24" dy=".35em" textAnchor="middle" fontFamily="Segoe UI, Arial, sans-serif" fontSize="18" fontWeight="700" fill="#ffffff">NBH</text>
  </svg>
 </div>;
}
