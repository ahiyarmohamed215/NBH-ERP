import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Check, AlertCircle, Plus } from 'lucide-react';
import '../views/InvoicePresentation.css';
import InvoiceDetailsSummary from './InvoiceDetailsSummary';
import { advanceOriginLabel, outstandingOriginLabel } from '../utils/invoiceBalanceOrigin';
import './HeldInvoiceDialog.css';

const fields = [
  ['boxes', 'Box'],
  ['bags', 'Bag'],
  ['pBags', 'P. Bag'],
  ['others', 'Others']
];

export default function HeldInvoiceDialog({
  preview,
  busy = false,
  error,
  onClose,
  onConfirm
}) {
  const packing=preview?.packing || {boxes:0,bags:0,pBags:0,others:0};
  const cashDiscount=String(preview?.cashDiscountPercent ?? (preview?.applyCashDiscount?5:0));
  const cashRate=Number(cashDiscount || 0);
  const cashValid=/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})?$/.test(cashDiscount) && Number.isFinite(cashRate) && cashRate>=0 && cashRate<=5;
  const [selectedCredits,setSelectedCredits]=useState(()=>new Set((preview?.selectedReturnCreditIds || []).map(String)));
  const [returnPickerOpen,setReturnPickerOpen]=useState(false);
  const invoiceDiscount=preview?.invoiceDiscountPercent!=null?Math.round(Number(preview.cashDiscountBase || 0)*Number(preview.invoiceDiscountPercent))/100:Number(preview?.invoiceDiscount || 0);
  const cashBase=Math.max(0,Math.round((Number(preview?.cashDiscountBase || 0)-invoiceDiscount)*100)/100);
  const cashAmount=cashValid?Math.round(cashBase*cashRate)/100:0;
  const saleTotal=(cashAmount>0 || invoiceDiscount>0)?Number((cashBase-cashAmount+(cashBase-cashAmount)*Number(preview?.taxRate || 0)/100).toFixed(2)):Number(preview?.totalAmount || 0);
  const creditAllocations={};
  let selectedReturnTotal=0;
  for(const credit of preview?.returnCredits || [])if(selectedCredits.has(String(credit.id))) {
    const amount=Number(Number(credit.available || 0).toFixed(2));
    if(amount>0){creditAllocations[credit.id]=amount;selectedReturnTotal=Number((selectedReturnTotal+amount).toFixed(2));}
  }
  const remainingCreditBalance=Number(Math.max(0,saleTotal-selectedReturnTotal).toFixed(2));
  const pendingReturnCredit=Number(Math.max(0,selectedReturnTotal-saleTotal).toFixed(2));
  const appliedCredit=selectedReturnTotal;
  const dialog = useRef(null);
  const first = useRef(null);
  const valid=fields.every(([key])=>Number.isInteger(Number(packing[key])) && Number(packing[key])>=0 && Number(packing[key])<=100000000);

  useEffect(() => {
    const previous = document.activeElement;
    first.current?.focus();
    return () => previous?.focus?.();
  }, []);

  const keydown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (!busy) onClose();
    }
    if (event.key === 'Tab') {
      const controls = [
        ...dialog.current.querySelectorAll('button:not(:disabled), input:not(:disabled)')
      ];
      const firstControl = controls[0];
      const lastControl = controls.at(-1);
      if (event.shiftKey && document.activeElement === firstControl) {
        event.preventDefault();
        lastControl?.focus();
      } else if (!event.shiftKey && document.activeElement === lastControl) {
        event.preventDefault();
        firstControl?.focus();
      }
    }
  };

  const sourceBillsList = Array.isArray(preview?.sourceBills)
    ? preview.sourceBills
    : typeof preview?.sourceBills === 'string'
    ? preview.sourceBills.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  return createPortal(
    <div className="modal-backdrop held-invoice-backdrop">
      <form
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="held-invoice-title"
        className="held-invoice-dialog invoice-details-popup purchasing-no-shadows"
        onKeyDown={keydown}
        onSubmit={(event) => {
          event.preventDefault();
          if (valid && cashValid && !busy) {
            onConfirm(
              Object.fromEntries(fields.map(([key]) => [key, Number(packing[key])])),
              {cashDiscount:cashRate>0,cashDiscountPercent:cashRate,discountAmount:invoiceDiscount,...(preview?.invoiceDiscountPercent!=null?{discountPercent:preview.invoiceDiscountPercent}:{}),returnCredits:creditAllocations}
            );
          }
        }}
      >
        <header className="held-invoice-header invoice-popup-letterhead"><div className="invoice-letterhead-top">
          <div className="invoice-letterhead-brand">
            <span className="invoice-letterhead-logo">NBH</span>
            <div><strong>NBH ENTERPRISE</strong><span>Direct Import &amp; Distribution</span></div>
          </div>
          <div className="held-create-identity invoice-letterhead-identity">
            <span className="invoice-popup-eyebrow">Sales Invoice · Preview</span>
            <h2 id="held-invoice-title" className="erp-dialog-title">Create Commercial Invoice</h2>
            <time>{preview?.date}</time>
          </div>
          <button
            type="button"
            className="purchase-inspection-close held-invoice-close"
            aria-label="Close create invoice"
            ref={first}
            disabled={busy}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div></header>

        <div className="held-invoice-body">
          <InvoiceDetailsSummary invoice={{...preview,netTotal:saleTotal,balanceAmount:remainingCreditBalance,pendingReturnCredit,sourceHeldNumbers:[],invoiceNumber:'Preview'}}/>
          <section className="held-onhold-section" aria-label="Onhold Bills">
          <h3 className="held-section-title">Onhold Bills</h3>
          {/* Merged Onhold Bills Pill Row */}
          <div className="held-source-bills-section">
            <div className="held-source-bills-label">
              <span>Source Onhold Bills ({sourceBillsList.length}):</span>
            </div>
            <div className="held-source-bills-list">
              {sourceBillsList.map((billNumber) => (
                <span key={billNumber} className="held-bill-chip">
                  {billNumber}
                </span>
              ))}
            </div>
          </div>

          {/* Line Items Table */}
          <div className="held-invoice-items-wrapper">
            <div className="held-items-table-header">
              <span>Consolidated Invoiced Items ({preview?.items?.length || 0})</span>
            </div>
            <div className="erp-table-frame erp-table-scroll held-invoice-items">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th className="erp-table-heading" style={{ width: '40px', textAlign: 'center' }}>#</th>
                    <th className="erp-table-heading">Product / Description</th>
                    <th className="erp-table-heading" style={{ width: '130px' }}>Warehouse</th>
                    <th className="erp-table-heading" style={{ width: '80px', textAlign: 'right' }}>Quantity</th>
                    <th className="erp-table-heading" style={{ width: '110px', textAlign: 'right' }}>Unit Price</th>
                    <th className="erp-table-heading" style={{ width: '120px', textAlign: 'right' }}>Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(preview?.items || []).map((item, index) => {
                    const unitPrice = Number(item.unitPrice || 0);
                    const lineTotal = Number(item.totalPrice ?? (item.quantity * unitPrice));
                    return (
                      <tr key={index}>
                        <td className="erp-table-cell" style={{ textAlign: 'center', color: '#94a3b8' }}>
                          {index + 1}
                        </td>
                        <td className="erp-table-cell">
                          <strong className="held-item-name">{item.productName || 'Product'}</strong>
                          <span className="held-item-sku">{item.productSku || '—'}</span>
                        </td>
                        <td className="erp-table-cell">
                          <span className="held-wh-badge">{item.warehouseName || 'Default'}</span>
                        </td>
                        <td className="erp-table-cell" style={{ textAlign: 'right', fontWeight: 700 }}>
                          {item.quantity}
                        </td>
                        <td className="erp-table-cell" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                          Rs. {unitPrice.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="erp-table-cell" style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#0f172a' }}>
                          Rs. {lineTotal.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    );
                  })}
                  {(!preview?.items || preview.items.length === 0) && (
                    <tr>
                      <td colSpan={6} className="erp-table-cell" style={{ textAlign: 'center', color: '#94a3b8', padding: '24px' }}>
                        No line items found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          </section>
          <section className="held-invoice-return-credit" aria-label="Invoice discounts and return credit">
            <div className="held-return-heading">
              <div><h3>Sales Returns</h3><p>Select available returns for {preview?.customerName || 'this customer'}.</p></div>
              <button type="button" className="erp-button held-add-returns" disabled={busy} aria-expanded={returnPickerOpen} aria-controls="held-return-picker" onClick={()=>setReturnPickerOpen(open=>!open)}><Plus size={15}/>Add Sales Returns</button>
            </div>
            <p className="held-return-summary">{selectedCredits.size?`${selectedCredits.size} return credit(s) selected · LKR ${appliedCredit.toFixed(2)} applied`:'No sales returns added.'}</p>
            {returnPickerOpen && <div id="held-return-picker" className="held-return-picker">
              <h4>Available Return Credits</h4>
            {(preview?.returnCredits || []).map(credit=><label key={credit.id}><input type="checkbox" aria-label={`Use return credit ${credit.number}`} disabled={busy} checked={selectedCredits.has(String(credit.id))} onChange={()=>setSelectedCredits(previous=>{const next=new Set(previous);if(next.has(String(credit.id)))next.delete(String(credit.id));else next.add(String(credit.id));return next;})}/><span><strong>{credit.number}</strong><small>Available LKR {Number(credit.available).toFixed(2)}</small></span><strong className="held-return-applied">Apply LKR {Number(creditAllocations[credit.id] || 0).toFixed(2)}</strong></label>)}
              {!(preview?.returnCredits || []).length && <p>No available sales return credit for this customer.</p>}
              <button type="button" className="erp-button" disabled={busy} onClick={()=>setReturnPickerOpen(false)}>Done</button>
            </div>}
          </section>
          <section className="held-confirm-totals" aria-label="Invoice totals">
            <div><span>Onhold Bill Total</span><strong>LKR {Number(preview?.totalAmount || 0).toFixed(2)}</strong></div>
            {invoiceDiscount>0 && <div><span>Overall Discount</span><strong>− LKR {invoiceDiscount.toFixed(2)}</strong></div>}
            {cashAmount>0 && <div><span>Cash Discount ({cashRate}%)</span><strong>− LKR {cashAmount.toFixed(2)}</strong></div>}
            <div><span>Invoice Total</span><strong className="held-grand-total">LKR {saleTotal.toFixed(2)}</strong></div>
            <div><span>Sales Returns Deducted</span><strong>− LKR {appliedCredit.toFixed(2)}</strong></div>
            {Number(preview?.previousOutstandingBalance || 0) > 0 && (
              <div>
                <span>
                  Previous Outstanding
                  {(preview?.carriedOutstandings || []).map((entry, idx) => (
                    <small key={`prev-out-${entry.sourceInvoiceId || idx}`} style={{ display: 'block', color: '#64748b', fontWeight: 400 }}>
                      {outstandingOriginLabel(entry)} · LKR {Number(entry.amount || 0).toFixed(2)}
                    </small>
                  ))}
                </span>
                <strong>+ LKR {Number(preview.previousOutstandingBalance).toFixed(2)}</strong>
              </div>
            )}
            {Number(preview?.previousAdvanceBalance || 0) > 0 && (
              <div>
                <span>
                  Advance Brought Forward
                  {(preview?.carriedAdvances || []).map((entry, idx) => (
                    <small key={`prev-adv-${entry.sourcePaymentId || idx}`} style={{ display: 'block', color: '#64748b', fontWeight: 400 }}>
                      {advanceOriginLabel(entry)} · LKR {Number(entry.amount || 0).toFixed(2)}
                    </small>
                  ))}
                </span>
                <strong>− LKR {Number(preview.previousAdvanceBalance).toFixed(2)}</strong>
              </div>
            )}
            <div className="held-confirm-due">
              <span>{(Number(preview?.previousOutstandingBalance || 0) > 0 || Number(preview?.previousAdvanceBalance || 0) > 0) ? 'Total Amount to Pay' : 'Amount Due'}</span>
              <strong>LKR {Math.max(0, remainingCreditBalance + Number(preview?.previousOutstandingBalance || 0) - Number(preview?.previousAdvanceBalance || 0)).toFixed(2)}</strong>
            </div>
            {pendingReturnCredit>0 && <div className="held-confirm-pending-return"><span>Pending Return Credit<small>Remains as Return Credit after delivery</small></span><strong>LKR {pendingReturnCredit.toFixed(2)}</strong></div>}
          </section>

          {!cashValid && <p className="held-invoice-error" role="alert">Cash discount must be between 0% and 5%, with at most two decimal places.</p>}
          {error && (
            <div className="held-invoice-error" role="alert">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}
        </div>

        <footer className="held-invoice-footer">
          <button
            type="button"
            className="erp-button btn-glass held-btn-cancel"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="erp-button erp-button-primary held-btn-submit"
            disabled={busy || !valid || !cashValid}
          >
            {busy ? (
              'Creating…'
            ) : (
              <>
                <Check size={16} /> Create Invoice
              </>
            )}
          </button>
        </footer>
      </form>
    </div>,
    document.body
  );
}
