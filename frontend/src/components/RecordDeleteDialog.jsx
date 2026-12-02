import React,{useEffect,useState} from 'react';
import {Trash2,X} from 'lucide-react';
import './SupplierStatusDialog.css';
import DeletionReasonField from './DeletionReasonField';

export default function RecordDeleteDialog({
  record,
  label = 'record',
  permanent = false,
  description,
  busy,
  requireReason = true,
  reason: controlledReason,
  onReasonChange,
  onClose,
  onConfirm
}) {
  const [submitted, setSubmitted] = useState(false);
  const [localReason, setLocalReason] = useState('');
  const reason = controlledReason ?? localReason;
  const changeReason = value => {
    setSubmitted(false);
    setLocalReason(value);
    onReasonChange?.(value);
  };
  useEffect(() => {
    const close = event => {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [busy, onClose]);

  const title = permanent ? `Permanently delete ${label.toLowerCase()}` : `Delete ${label.toLowerCase()}`;
  const isReasonMissing = requireReason && !String(reason || '').trim();

  return (
    <div className="modal-backdrop purchasing-no-shadows purchasing-status-backdrop" style={{ padding: 12, zIndex: 2000 }}>
      <section className="glass-modal supplier-status-dialog supplier-status-deactivate" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <div className="purchasing-status-symbol"><Trash2 size={19} /></div>
          <h3>{title}</h3>
          <button type="button" disabled={busy} aria-label="Close deletion confirmation" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="purchasing-status-body">
          <strong>{record.name || record.fullName || record.code || record.supplierCode || record.id}</strong>
          <p className="purchasing-status-description">
            {description || (permanent
              ? 'This record will leave the recycle bin and cannot be restored. Historical references remain available.'
              : 'This record will move to the global recycle bin. You can restore it later. Linked history will remain available.')}
          </p>
          {requireReason && <DeletionReasonField reason={reason} onChange={changeReason} showError={submitted && isReasonMissing} busy={busy} label={label} autoFocus />}
        </div>
        <footer>
          <button className="btn btn-glass erp-button" type="button" autoFocus={!requireReason} disabled={busy} onClick={onClose}>
            Back
          </button>
          <button
            className="supplier-status-confirm"
            type="button"
            disabled={busy}
            onClick={() => {
              if (busy) return;
              setSubmitted(true);
              if (!isReasonMissing) onConfirm(reason.trim());
            }}
          >
            {busy ? 'Deleting…' : permanent ? 'Delete permanently' : 'Move to recycle bin'}
          </button>
        </footer>
      </section>
    </div>
  );
}
