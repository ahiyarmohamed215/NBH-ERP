import React, { useEffect, useRef, useState } from 'react';
import { Search, X, RotateCcw, PackageCheck, Plus, Trash2 } from 'lucide-react';
import { deliveryApi } from '../api/apiClient';
import { PickerSearchAddBar } from './DeliveryInvoicePicker';
import SalesTableEmptyState from './SalesTableEmptyState';
import StatusBadge from './StatusBadge';
import './RejectedReturnPicker.css';

const sameIdLists = (a = [], b = []) =>
  a.length === b.length && a.every((v, idx) => String(v) === String(b[idx]));

export function rejectedReturnValue(record) {
  if (!record) return 0;
  if (record.totalAmount != null) return Number(record.totalAmount || 0);
  return (record.items || []).reduce((sum, item) => {
    const lineTotal = item.totalAmount != null
      ? Number(item.totalAmount || 0)
      : Number(item.unitPrice || 0) * Number(item.quantity || 0);
    return sum + lineTotal;
  }, 0);
}

const matchesRejectedReturn = (record, query = '') => {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  return [
    record.returnNumber,
    record.customerName,
    record.customerCode,
    record.invoiceNumber,
    ...(record.items || []).flatMap(i => [i.productName, i.productSku, i.reason]),
  ].some(v => String(v || '').toLowerCase().includes(q));
};

function RejectedGoodsLines({ items = [] }) {
  return items.map((item, idx) => (
    <div key={item.id || idx} className="delivery-rejected-item-line">
      <strong>{item.productName} × {item.quantity}</strong>
      <small>{[item.productSku, item.reason].filter(Boolean).join(' · ') || '—'}</small>
    </div>
  ));
}

function RejectedInvoiceMeta({ record }) {
  return (
    <>
      <strong>{record.invoiceNumber || '—'}</strong>
      <small>
        {record.invoiceDate || '—'}
        {record.invoiceCreatedAt ? ` · ${record.invoiceCreatedAt.slice(11, 16)}` : ''}
      </small>
    </>
  );
}

/**
 * Fetches pending rejected returns for the selected invoice IDs and prunes
 * selected IDs that are no longer eligible.
 */
export function usePendingRejectedReturns(invoiceIds = [], selectedIds = [], onChange, deliveryId = null) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const current = useRef();
  current.current = { selectedIds, onChange };

  const key = [...(invoiceIds || [])].map(Number).filter(n => n > 0).sort((a, b) => a - b).join(',');

  useEffect(() => {
    let alive = true;
    setRecords([]);
    setError('');
    if (!key) {
      if ((current.current.selectedIds || []).length > 0) {
        current.current.onChange?.([]);
      }
      return undefined;
    }
    setLoading(true);
    deliveryApi.getPendingRejectedReturns(key.split(',').map(Number), deliveryId)
      .then(response => {
        if (!alive) return;
        const items = response.data?.data || response.data || [];
        setRecords(items);
        const filtered = (current.current.selectedIds || []).filter(id => items.some(r => String(r.id) === String(id)));
        if (!sameIdLists(filtered, current.current.selectedIds || [])) {
          current.current.onChange?.(filtered);
        }
      })
      .catch(() => {
        if (alive) setError('Could not check rejected returns. Retry to add them.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [key, deliveryId, retryCount]);

  return {
    records,
    loading,
    error,
    hasInvoices: Boolean(key),
    retry: () => setRetryCount(value => value + 1),
  };
}

export function RejectedReturnModal({
  open,
  records = [],
  selectedIds = [],
  loading = false,
  error = '',
  hasInvoices = false,
  disabled = false,
  onRetry,
  onToggle,
  onClear,
  onClose,
}) {
  if (!open) return null;

  const selectedRecords = records.filter(r => selectedIds.some(id => String(id) === String(r.id)));
  const unselectedRecords = records.filter(r => !selectedIds.some(id => String(id) === String(r.id)));
  const selectedValue = selectedRecords.reduce((sum, r) => sum + rejectedReturnValue(r), 0);
  const fmtMoney = val => Number(val || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div
      className="modal-backdrop delivery-dialog delivery-picker-modal-backdrop"
      onClick={() => !disabled && onClose?.()}
    >
      <section
        className="glass-modal delivery-picker-modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Rejected Sales Returns Modal"
        onClick={e => e.stopPropagation()}
        onKeyDown={e => {
          if (e.key === 'Escape' && !disabled) {
            e.stopPropagation();
            onClose?.();
          }
        }}
      >
        <header className="delivery-picker-modal-header">
          <div className="delivery-picker-modal-title-group">
            <div className="delivery-picker-modal-icon tone-rose" aria-hidden="true">
              <RotateCcw size={18} />
            </div>
            <div>
              <div className="delivery-picker-modal-heading-row">
                <h2 className="erp-dialog-title">Rejected Sales Returns</h2>
                <StatusBadge status="REJECTED" label="Hand-Back" />
              </div>
              <p>Search pending rejected returns, select one from the dropdown, and click Add.</p>
            </div>
          </div>
          <button
            type="button"
            className="purchase-inspection-close"
            aria-label="Close rejected sales returns"
            disabled={disabled}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <div className="delivery-picker-modal-search">
          <PickerSearchAddBar
            items={unselectedRecords}
            matchesItem={matchesRejectedReturn}
            formatSelected={record => [record.returnNumber, record.customerName].filter(Boolean).join(' — ')}
            renderLeft={record => (
              <>
                <strong className="delivery-picker-result-code">{record.returnNumber}</strong>
                <small>{record.returnDate || '—'}</small>
              </>
            )}
            renderRight={record => (
              <>
                <strong>{record.customerName || '—'}</strong>
                <small>{[record.invoiceNumber, (record.items || []).map(i => `${i.productName} × ${i.quantity}`).join(', ')].filter(Boolean).join(' · ') || '—'}</small>
              </>
            )}
            onAddItem={record => {
              if (!selectedIds.some(id => String(id) === String(record.id))) {
                onToggle?.(record.id);
              }
            }}
            placeholder="Search rejected return"
            ariaLabel="Search rejected returns"
            listboxAriaLabel="Rejected return search results"
            addAriaLabel="Add rejected return to table"
            emptyText={!hasInvoices
              ? 'Add delivery invoices first to view pending rejected returns.'
              : loading
              ? 'Checking pending rejected returns...'
              : 'No matching pending rejected returns remain.'}
            disabled={disabled}
            autoFocus
          />
          {error && (
            <div className="delivery-picker-modal-error" role="alert">
              <span>{error}</span>
              {onRetry && (
                <button type="button" className="erp-button" onClick={onRetry}>
                  <RotateCcw size={14} /> Retry
                </button>
              )}
            </div>
          )}
        </div>

        <div className="erp-table-frame erp-table-scroll delivery-picker-modal-table-wrap">
          <table className={`glass-table erp-table delivery-picker-modal-table${!selectedRecords.length ? ' sales-table-is-empty' : ''}`} style={{ margin: 0, minWidth: '600px', width: '100%' }}>
            <thead>
              <tr>
                <th className="erp-table-heading">Return #</th>
                <th className="erp-table-heading">Customer / Invoice</th>
                <th className="erp-table-heading">Rejected Goods</th>
                <th className="erp-table-heading">Date</th>
                <th className="grn-number erp-table-heading">Value (LKR)</th>
                <th className="grn-number erp-table-heading erp-table-actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              {selectedRecords.map(record => (
                <tr key={record.id}>
                  <td className="erp-table-cell" style={{ whiteSpace: 'nowrap' }}>
                    <strong className="grn-product-code">{record.returnNumber}</strong>
                  </td>
                  <td className="erp-table-cell">
                    <strong className="allocation-list-name">{record.customerName || '—'}</strong>
                    <small>{[record.customerCode, record.invoiceNumber].filter(Boolean).join(' · ') || '—'}</small>
                  </td>
                  <td className="erp-table-cell">
                    <RejectedGoodsLines items={record.items} />
                  </td>
                  <td className="erp-table-cell erp-table-date" style={{ whiteSpace: 'nowrap' }}>
                    {record.returnDate || '—'}
                  </td>
                  <td className="grn-number erp-table-cell">
                    {fmtMoney(rejectedReturnValue(record))}
                  </td>
                  <td className="grn-number erp-table-cell erp-table-actions">
                    <div className="grn-row-actions">
                      <button
                        type="button"
                        className="erp-table-icon-action"
                        data-tone="danger"
                        aria-label={`Remove rejected return ${record.returnNumber}`}
                        disabled={disabled}
                        onClick={() => onToggle?.(record.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {selectedRecords.length === 0 && (
                <SalesTableEmptyState
                  colSpan={6}
                  title={!hasInvoices
                    ? 'Add delivery invoices first'
                    : loading
                    ? 'Checking pending rejected returns...'
                    : records.length
                    ? 'No rejected returns added'
                    : 'No pending rejected returns'}
                  description={!hasInvoices
                    ? 'Select customer invoices on the delivery first to check eligible rejected returns.'
                    : records.length
                    ? 'Search above, select from the dropdown, and click Add.'
                    : 'No pending rejected returns exist for the selected invoice customers.'}
                />
              )}
            </tbody>
          </table>
        </div>

        <footer className="delivery-picker-modal-footer">
          <span className="delivery-picker-modal-footer-total">
            Total: <strong>LKR {fmtMoney(selectedValue)}</strong>
          </span>
          <div className="delivery-picker-modal-footer-actions">
            <button
              type="button"
              className="erp-button erp-button-primary"
              onClick={onClose}
            >
              Done
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}

export default function RejectedReturnPicker({ invoiceIds = [], selectedIds = [], onChange, disabled }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { records, loading, error, hasInvoices, retry } = usePendingRejectedReturns(invoiceIds, selectedIds, onChange);

  const selected = records.filter(r => selectedIds.some(id => String(id) === String(r.id)));
  const visible = records.filter(r => matchesRejectedReturn(r, query));
  const toggle = id => onChange(
    selectedIds.some(value => String(value) === String(id))
      ? selectedIds.filter(value => String(value) !== String(id))
      : [...selectedIds, id]
  );

  return (
    <section className="rejected-return-picker" aria-label="Rejected returns to send back">
      <div className="rejected-return-toolbar">
        <div>
          <strong>Return rejected goods</strong>
          <small>Send goods back with this customer's delivery. No stock or credit changes.</small>
        </div>
        <button
          type="button"
          className="btn btn-glass erp-button"
          disabled={disabled || !hasInvoices || loading}
          onClick={() => setOpen(value => !value)}
          aria-expanded={open}
        >
          <PackageCheck size={16} />{loading ? 'Checking…' : 'Add Rejected Returns'} <span className="rejected-return-count">{records.length}</span>
        </button>
      </div>
      {error && (
        <div className="rejected-return-error" role="alert">
          <span className="erp-status-badge erp-status-inactive">{error}</span>
          <button type="button" className="btn btn-glass erp-button" onClick={retry}><RotateCcw size={14} />Retry</button>
        </div>
      )}
      {open && (
        <div className="rejected-return-options">
          <label className="rejected-return-search">
            <Search size={16} />
            <input className="erp-field" placeholder="Search customer, SR, invoice or product" aria-label="Search rejected returns" value={query} onChange={event => setQuery(event.target.value)} />
            <button type="button" className="erp-table-icon-action" aria-label="Close rejected returns" onClick={() => setOpen(false)}><X size={16} /></button>
          </label>
          <div className="rejected-return-scroll">
            <table>
              <thead>
                <tr><th>Add</th><th>Customer / Sales Return</th><th>Original Invoice</th><th>Rejected goods</th></tr>
              </thead>
              <tbody>
                {visible.map(record => (
                  <tr key={record.id}>
                    <td><input type="checkbox" aria-label={`Add ${record.returnNumber}`} checked={selectedIds.some(id => String(id) === String(record.id))} disabled={disabled} onChange={() => toggle(record.id)} /></td>
                    <td><strong>{record.customerName}</strong><small>{record.customerCode} · {record.returnNumber}</small><small>Return date: {record.returnDate}</small></td>
                    <td><RejectedInvoiceMeta record={record} /></td>
                    <td><RejectedGoodsLines items={record.items} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visible.length && !loading && <p>No pending rejected returns for the selected invoice customers.</p>}
          </div>
        </div>
      )}
      {Boolean(selected.length) && (
        <div className="rejected-return-selected">
          <strong>{selected.length} sales return{selected.length === 1 ? '' : 's'} added for hand-back</strong>
          {selected.map(record => (
            <div key={record.id}>
              <span>{record.customerName} · {record.returnNumber} · {record.invoiceNumber}</span>
              <button type="button" className="erp-table-icon-action" disabled={disabled} aria-label={`Remove ${record.returnNumber}`} onClick={() => toggle(record.id)}><X size={14} /></button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
