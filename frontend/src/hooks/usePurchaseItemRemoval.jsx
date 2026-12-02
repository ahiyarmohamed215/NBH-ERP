import React,{useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Trash2,X} from 'lucide-react';
import '../components/PurchasingAppearance.css';
import '../components/PurchaseItemRemoval.css';
import DeletionReasonField from '../components/DeletionReasonField';

export function RemovalDialog({
  item,
  product,
  onClose,
  onConfirm,
  busy = false,
  title = 'Remove product?',
  description = 'Remove this added product from the document?',
  confirmLabel = 'Remove product',
  icon: Icon = Trash2,
  requireReason = false,
  reasonLabel = 'product',
  className = '',
  backdropClassName = '',
}) {
  const [reason, setReason] = useState(''), [submitted, setSubmitted] = useState(false);
  const dialog = useRef(null), cancel = useRef(null), titleId = useId(), descriptionId = useId();
  useEffect(() => {
    const previous = document.activeElement;
    cancel.current?.focus();
    const keydown = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); if (!busy) onClose(); }
      if (event.key === 'Tab') {
        const buttons = [...dialog.current.querySelectorAll('button:not(:disabled),textarea:not(:disabled)')];
        if (!buttons.length) { event.preventDefault(); return; }
        const first = buttons[0], last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', keydown);
    return () => { document.removeEventListener('keydown', keydown); if (previous?.isConnected) previous.focus(); };
  }, [busy]);
  const name = product?.name || item?.productName || item?.name || item?.tradeName || 'Selected product';
  const code = product?.sku || item?.sku || item?.productSku || item?.productCode || item?.customerCode || item?.code || (item?.productId ? `ID: ${item.productId}` : '');
  return createPortal(
    <div
      className={`modal-backdrop purchasing-no-shadows purchase-remove-backdrop ${backdropClassName}`.trim()}
      onMouseDown={(event) => { if (!busy && event.target === event.currentTarget) onClose(); }}
    >
      <div
        ref={dialog}
        className={`purchase-remove-dialog ${className}`.trim()}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      >
        <header>
          <span className="purchase-remove-symbol"><Icon size={18} /></span>
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="purchase-remove-close" aria-label="Close removal confirmation" disabled={busy} onClick={onClose}><X size={18} /></button>
        </header>
        <p id={descriptionId}>{description}</p>
        <div className="purchase-remove-product">
          {code && <small>{code}</small>}
          <strong>{name}</strong>
        </div>
        {requireReason && <DeletionReasonField reason={reason} onChange={(value) => { setReason(value); setSubmitted(false); }} showError={submitted && !reason.trim()} busy={busy} label={reasonLabel} />}
        <footer>
          <button ref={cancel} type="button" disabled={busy} onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="purchase-remove-confirm"
            disabled={busy}
            onClick={() => {
              if (busy) return;
              setSubmitted(true);
              if (!requireReason || reason.trim()) onConfirm(reason.trim());
            }}
          >
            {busy ? 'Clearing…' : confirmLabel}
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}

export function useReasonedRemoval({onRemove, ...dialogProps}) {
  const [pending,setPending]=useState(null);
  const [busy,setBusy]=useState(false);
  const confirm=async reason=>{
    if(!pending || busy)return;
    setBusy(true);
    try { await onRemove(pending,reason);setPending(null); }
    finally { setBusy(false); }
  };
  return {requestRemoval:setPending,removalDialog:pending && <RemovalDialog {...dialogProps} requireReason item={pending} busy={busy} onClose={()=>!busy && setPending(null)} onConfirm={confirm}/>};
}

export function usePurchaseItemRemoval({
  items,
  products = [],
  onRemove,
  requireReason = false,
  title = 'Remove product?',
  description = 'Are you sure you want to remove this product from the table?',
  confirmLabel = 'Remove product',
}) {
  const [pending, setPending] = useState(null);
  const [pendingIndex, setPendingIndex] = useState(null);
  const close = () => {
    setPending(null);
    setPendingIndex(null);
  };
  const requestRemove = (index) => {
    if (items && items[index]) {
      setPending(items[index]);
      setPendingIndex(index);
    }
  };
  const confirm = () => {
    const targetIndex = pendingIndex !== null ? pendingIndex : items.indexOf(pending);
    if (targetIndex !== null && targetIndex >= 0 && targetIndex < (items?.length || 0)) {
      onRemove(targetIndex);
    }
    close();
  };
  return {
    requestRemove,
    isRemovalOpen: pending !== null,
    removalDialog: pending && (
      <RemovalDialog
        requireReason={requireReason}
        title={title}
        description={description}
        confirmLabel={confirmLabel}
        item={pending}
        product={products?.find((product) => String(product.id) === String(pending.productId))}
        onClose={close}
        onConfirm={confirm}
      />
    ),
  };
}
