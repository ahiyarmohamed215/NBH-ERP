import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  FileText,
  Edit2,
  Plus,
  Printer,
  Download,
  RefreshCw,
  RotateCcw,
  X,
  Check,
  Trash2,
  CheckCircle,
  AlertCircle,
  CheckSquare,
} from 'lucide-react';
import { quotationApi, salesApi } from '../api/apiClient';
import { quotationWarehouseSections } from '../utils/quotationSections';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { usePermissionGuard } from '../context/PermissionGuardContext';
import { canPerformAction } from '../utils/moduleAccess';
import { useDataSync } from '../hooks/useDataSync';
import { canEditModule } from '../utils/permissionUtils';
import { usePurchasingStatusChange } from '../hooks/usePurchasingStatusChange';
import { documentDate, documentDateTime } from '../utils/documentDateTime';
import { printA4Report } from '../utils/printReport';
import { printQuotationDocument } from '../utils/quotationPrint';
import SearchBar from '../components/SearchBar';
import SupplierSearch from '../components/SupplierSearch';
import DateRangePicker, { matchesDateRange } from '../components/DateRangePicker';
import FilterSelect from '../components/FilterSelect';
import StatusBadge from '../components/StatusBadge';
import SalesTableEmptyState from '../components/SalesTableEmptyState';
import QuotationDetailsModal from '../components/QuotationDetailsModal';
import HeldBillDetails from '../components/HeldBillDetails';
import './GrnView.css';
import './OnholdBillEditor.css';
import '../components/OnholdBillsTable.css';
import '../components/PurchasingAppearance.css';
import '../components/InvoiceWarehouseBreakdown.css';
import './InvoicePresentation.css';
import './QuotationView.css';

const round2 = (value) => Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;

const formatMoney = (value) =>
  Number(value || 0).toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const extractList = (res) => {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.data?.content)) return res.data.content;
  if (Array.isArray(res?.content)) return res.content;
  if (Array.isArray(res?.data?.data?.content)) return res.data.data.content;
  if (Array.isArray(res?.data?.data)) return res.data.data;
  return [];
};

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));

const sortBillsNewestFirst = (a, b) =>
  String(b.reviewedAt || b.createdAt || b.invoiceDate || '').localeCompare(
    String(a.reviewedAt || a.createdAt || a.invoiceDate || '')
  ) || Number(b.id || 0) - Number(a.id || 0);

function QuotationPreviewDialog({
  open,
  customer,
  bills,
  billsTotal,
  taxAmount,
  netTotal,
  busy,
  error,
  onClose,
  onConfirm,
}) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open) {
      if (!el.open) {
        if (typeof el.showModal === 'function') {
          el.showModal();
        } else {
          el.setAttribute('open', '');
        }
      }
    } else if (el.open) {
      if (typeof el.close === 'function') {
        el.close();
      } else {
        el.removeAttribute('open');
      }
    }
  }, [open]);

  if (!open) return null;

  const totalProductCount = bills.reduce((sum, bill) => sum + (bill.items?.length || 0), 0);
  const rawPreviewSections = bills.flatMap((bill) => {
    const billItems = Array.isArray(bill.items) ? bill.items : [];
    if (billItems.length === 0) return [];
    const byWh = new Map();
    for (const item of billItems) {
      const warehouseId =
        item.warehouseId ?? bill.warehouseId ?? `name:${item.warehouseName || bill.warehouseName || 'Default'}`;
      const warehouseName = item.warehouseName || bill.warehouseName || 'Default';
      const warehouseCode = item.warehouseCode || bill.warehouseCode || '';
      const key = String(warehouseId);
      if (!byWh.has(key)) {
        byWh.set(key, { warehouseId, warehouseName, warehouseCode, items: [] });
      }
      byWh.get(key).items.push(item);
    }
    const billNetSum = billItems.reduce(
      (sum, item) => sum + Number(item.totalPrice ?? Number(item.quantity || 0) * Number(item.unitPrice || 0)),
      0
    );
    const wholeBillDiscount = Number(bill.discountAmount || 0);
    const wholeBillTax = Number(bill.taxAmount || 0);
    const singleWarehouse = byWh.size === 1;
    return [...byWh.values()].map((group) => {
      const subtotal = group.items.reduce(
        (sum, item) => sum + Number(item.totalPrice ?? Number(item.quantity || 0) * Number(item.unitPrice || 0)),
        0
      );
      const ratio = !singleWarehouse && billNetSum > 0 ? subtotal / billNetSum : singleWarehouse ? 1 : 0;
      const billDiscount = round2(wholeBillDiscount * ratio);
      const billTax = round2(wholeBillTax * ratio);
      const total =
        singleWarehouse && bill.netTotal != null
          ? Number(bill.netTotal)
          : round2(subtotal - billDiscount + billTax);
      return {
        warehouseId: group.warehouseId,
        warehouseCode: group.warehouseCode,
        warehouseName: group.warehouseName,
        billId: bill.id,
        billNumber: bill.heldNumber || `Bill #${bill.id}`,
        billDate: bill.invoiceDate || null,
        createdAt: bill.createdAt || null,
        items: group.items,
        subtotal,
        billDiscount,
        taxAmount: billTax,
        total,
      };
    });
  });
  const previewSections = quotationWarehouseSections({ warehouseSections: rawPreviewSections }).sort(
    (a, b) =>
      String(a.warehouseName).localeCompare(String(b.warehouseName), undefined, { sensitivity: 'base' }) ||
      String(a.billNumber).localeCompare(String(b.billNumber), undefined, { numeric: true })
  );
  const previewWarehouses = [
    ...new Map(
      previewSections.map((section) => [
        String(section.warehouseId ?? section.warehouseName),
        { id: section.warehouseId, name: section.warehouseName, code: section.warehouseCode },
      ])
    ).values(),
  ];

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="quotation-preview-title"
      className="quotation-preview-dialog invoice-details-popup purchasing-no-shadows"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form
        className="quotation-preview-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) onConfirm();
        }}
      >
        <header className="held-invoice-header invoice-popup-letterhead">
          <div className="invoice-letterhead-top">
            <div className="invoice-letterhead-brand">
              <span className="invoice-letterhead-logo">NBH</span>
              <div>
                <strong>NBH ENTERPRISE</strong>
                <span>Direct Import &amp; Distribution</span>
              </div>
            </div>
            <div className="held-create-identity invoice-letterhead-identity">
              <span className="invoice-popup-eyebrow">Customer Quotation · Preview</span>
              <h1 id="quotation-preview-title" className="erp-dialog-title">Create Customer Quotation</h1>
              <time>{documentDate(new Date().toISOString())}</time>
            </div>
            <button
              type="button"
              className="purchase-inspection-close held-invoice-close"
              aria-label="Close quotation preview"
              disabled={busy}
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="quotation-preview-body">
          <div className="quotation-preview-meta">
            <div>
              <span className="invoice-meta-label">Customer</span>
              <strong>{customer?.name || bills[0]?.customerName || '—'}</strong>
              {customer?.code && <small>Code: {customer.code}</small>}
              {(customer?.address || bills[0]?.customerAddress) && (
                <small>{customer?.address || bills[0]?.customerAddress}</small>
              )}
              {(customer?.phone || bills[0]?.customerPhone) && (
                <small>Phone: {customer?.phone || bills[0]?.customerPhone}</small>
              )}
            </div>
            <div>
              <span className="invoice-meta-label">Quotation Summary</span>
              <small>Reviewed Onhold Bills: <strong>{bills.length}</strong></small>
              <small>Total Products: <strong>{totalProductCount}</strong></small>
              <small>Source onhold bills remain warehouse-reviewed (stock unchanged).</small>
            </div>
          </div>

          <div className="held-source-bills-section">
            <div className="held-source-bills-label">
              <span>Reviewed Onhold Bills ({bills.length}):</span>
            </div>
            <div className="held-source-bills-list">
              {bills.map((bill) => (
                <span key={bill.id} className="held-bill-chip">
                  {bill.heldNumber}
                </span>
              ))}
            </div>
          </div>

          {previewSections.length > 0 ? (
            <section
              className="invoice-warehouse-breakdown quotation-preview-items"
              aria-label="Quotation preview by warehouse and onhold bill"
            >
              {previewWarehouses.map((warehouse) => (
                <section
                  className="invoice-source-warehouse"
                  key={String(warehouse.id ?? warehouse.name)}
                  aria-label={`Warehouse ${warehouse.name}`}
                >
                  <header>
                    <h4>{warehouse.name}</h4>
                    {warehouse.code && <span>{warehouse.code}</span>}
                  </header>
                  {previewSections
                    .filter((s) => String(s.warehouseId ?? s.warehouseName) === String(warehouse.id ?? warehouse.name))
                    .map((section, sIdx) => {
                      const secGross = section.items.reduce(
                        (sum, it) => sum + Number(it.quantity || 0) * Number(it.unitPrice || 0),
                        0
                      );
                      const secNet = section.items.reduce(
                        (sum, it) => sum + Number(it.totalPrice ?? Number(it.quantity || 0) * Number(it.unitPrice || 0)),
                        0
                      );
                      const billDateLabel = section.createdAt
                        ? documentDateTime(section.createdAt)
                        : documentDate(section.billDate);
                      return (
                        <article className="invoice-source-bill" key={`${section.billId ?? section.billNumber}-${sIdx}`}>
                          <div className="invoice-source-heading">
                            <div className="invoice-source-identity">
                              <h5>{section.billNumber}</h5>
                              {billDateLabel && (
                                <span>
                                  Billed Date: <time>{billDateLabel}</time>
                                </span>
                              )}
                            </div>
                            <span>
                              {section.items.length} {section.items.length === 1 ? 'Product' : 'Products'}
                            </span>
                          </div>
                          <div className="erp-table-frame erp-table-scroll">
                            <table className="erp-table">
                              <thead>
                                <tr>
                                  {[
                                    'Product',
                                    'Quantity',
                                    'Unit Price',
                                    'Line Subtotal',
                                    'Line Discount %',
                                    'Line Discount',
                                    'Line Total',
                                  ].map((label) => (
                                    <th key={label}>{label}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {section.items.map((item, idx) => {
                                  const qty = Number(item.quantity || 0);
                                  const unitPrice = Number(item.unitPrice || 0);
                                  const gross = qty * unitPrice;
                                  const net = Number(item.totalPrice ?? gross);
                                  return (
                                    <tr key={item.id || `${section.billId}-${idx}`}>
                                      <td>
                                        <strong>{item.productName || 'Product'}</strong>
                                        <small>{item.productSku || ''}</small>
                                      </td>
                                      <td>{qty}</td>
                                      <td>LKR {formatMoney(unitPrice)}</td>
                                      <td>LKR {formatMoney(gross)}</td>
                                      <td>{Number(item.discountRate || 0)}%</td>
                                      <td>LKR {formatMoney(Math.max(0, gross - net))}</td>
                                      <td>LKR {formatMoney(net)}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                          <div className="invoice-bill-summary-row">
                            <dl className="invoice-source-totals">
                              <div>
                                <dt>Subtotal</dt>
                                <dd>LKR {formatMoney(secGross)}</dd>
                              </div>
                              <div>
                                <dt>Line Discount</dt>
                                <dd>LKR {formatMoney(Math.max(0, secGross - secNet))}</dd>
                              </div>
                              {Number(section.billDiscount) > 0 && (
                                <div>
                                  <dt>Additional Onhold Bill Discount</dt>
                                  <dd>LKR {formatMoney(section.billDiscount)}</dd>
                                </div>
                              )}
                              {Number(section.taxAmount) > 0 && (
                                <div>
                                  <dt>Tax</dt>
                                  <dd>LKR {formatMoney(section.taxAmount)}</dd>
                                </div>
                              )}
                              <div>
                                <dt>Net Onhold Bill Total</dt>
                                <dd>LKR {formatMoney(section.total ?? secNet)}</dd>
                              </div>
                            </dl>
                          </div>
                        </article>
                      );
                    })}
                </section>
              ))}
            </section>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Consolidated quotation items"
              className="erp-table-frame erp-table-scroll quotation-preview-items"
            >
              <table className="erp-table">
                <tbody>
                  <tr>
                    <td className="erp-table-cell" style={{ textAlign: 'center', color: '#94a3b8', padding: '20px' }}>
                      No product items found in the selected onhold bills.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          <section className="held-confirm-totals" aria-label="Quotation totals">
            <div>
              <span>Onhold Bills Total ({bills.length})</span>
              <strong>LKR {formatMoney(billsTotal)}</strong>
            </div>
            {taxAmount > 0 && (
              <div>
                <span>Tax</span>
                <strong>+ LKR {formatMoney(taxAmount)}</strong>
              </div>
            )}
            <div className="held-confirm-due">
              <span>Total Quotation Amount</span>
              <strong>LKR {formatMoney(netTotal)}</strong>
            </div>
          </section>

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
            autoFocus
            className="erp-button erp-button-primary held-btn-submit"
            disabled={busy || totalProductCount === 0}
          >
            {busy ? (
              'Generating…'
            ) : (
              <>
                <Check size={16} /> Create Quotation
              </>
            )}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

const QuotationView = React.forwardRef(function QuotationView(props, ref) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { guardAction } = usePermissionGuard();
  const { requestStatusChange, statusChangeDialog } = usePurchasingStatusChange();

  const canCreateQuotationPerm = canPerformAction(user, 'quotations', 'create');
  const canEditQuotationPerm = canPerformAction(user, 'quotations', 'edit') || canEditModule(user, 'QUOTATION');
  const canDeleteQuotationPerm = canPerformAction(user, 'quotations', 'delete');
  const canManage = canCreateQuotationPerm || canEditQuotationPerm || canDeleteQuotationPerm;

  const [showQuotationForm, setShowQuotationForm] = useState(false);

  const onFormModeChange = props.onFormModeChange;
  useEffect(() => {
    onFormModeChange?.(showQuotationForm);
    return () => onFormModeChange?.(false);
  }, [showQuotationForm, onFormModeChange]);

  // Main table state: created quotations only
  const [quotations, setQuotations] = useState([]);
  const [loadingQuotations, setLoadingQuotations] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Builder state: warehouse-reviewed onhold bills (loaded inside New Quotation only)
  const [reviewedBills, setReviewedBills] = useState([]);
  const [reviewedCustomers, setReviewedCustomers] = useState([]);
  const [loadingReviewed, setLoadingReviewed] = useState(false);
  const [editingDraft, setEditingDraft] = useState(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [billSearchQuery, setBillSearchQuery] = useState('');
  const [selectedBillIds, setSelectedBillIds] = useState([]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingMode, setSavingMode] = useState('');
  const [saveError, setSaveError] = useState('');

  // Detail & PDF states
  const [inspectedBill, setInspectedBill] = useState(null);
  const [selectedQuotation, setSelectedQuotation] = useState(null);
  const [downloadingPdfId, setDownloadingPdfId] = useState(null);

  const quotationsSeqRef = useRef(0);
  const reviewedSeqRef = useRef(0);
  const reviewedLoadedRef = useRef(false);

  const loadQuotations = useCallback(async (background = false) => {
    const seq = ++quotationsSeqRef.current;
    if (!background) setLoadingQuotations(true);
    try {
      const res = await quotationApi.search({ size: 200 });
      if (seq !== quotationsSeqRef.current) return;
      setQuotations(extractList(res));
    } catch (err) {
      if (seq === quotationsSeqRef.current) {
        addToast(err?.response?.data?.message || err?.message || 'Failed to load quotations', 'error');
      }
    } finally {
      if (seq === quotationsSeqRef.current && !background) setLoadingQuotations(false);
    }
  }, [addToast]);

  const loadReviewedBills = useCallback(async (background = false) => {
    const seq = ++reviewedSeqRef.current;
    if (!background) setLoadingReviewed(true);
    try {
      const res = await quotationApi.getReviewedBills();
      if (seq !== reviewedSeqRef.current) return;
      const payload = res?.data?.data || res?.data || {};
      const billsList = Array.isArray(payload?.bills)
        ? payload.bills
        : extractList(res).filter((b) => !b.originalCopy && b.status === 'STOCK_ADJUSTED' && !b.mergedInvoiceId);
      const custList = Array.isArray(payload?.customers) ? payload.customers : [];
      reviewedLoadedRef.current = true;
      setReviewedBills(billsList);
      setReviewedCustomers(custList);
    } catch (err) {
      if (seq === reviewedSeqRef.current) {
        addToast(err?.response?.data?.message || err?.message || 'Failed to load warehouse-reviewed onhold bills', 'error');
      }
    } finally {
      if (seq === reviewedSeqRef.current && !background) setLoadingReviewed(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadQuotations(false);
  }, [loadQuotations]);

  useDataSync(
    () => {
      loadQuotations(true);
      if (showQuotationForm) {
        loadReviewedBills(true);
      }
    },
    ['erp:sales_updated', 'erp:quotations_updated'],
    [loadQuotations, loadReviewedBills, showQuotationForm],
    ['sales', 'quotations']
  );

  // Drop any selected bill IDs that are no longer unmerged warehouse-reviewed bills
  useEffect(() => {
    if (!reviewedLoadedRef.current || loadingReviewed) return;
    const validIds = new Set(reviewedBills.map((b) => b.id));
    setSelectedBillIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [reviewedBills, loadingReviewed]);

  const resetBuilder = useCallback(() => {
    setEditingDraft(null);
    setSelectedCustomerId('');
    setBillSearchQuery('');
    setSelectedBillIds([]);
    setPreviewOpen(false);
    setSavingMode('');
    setSaveError('');
  }, []);

  const openCreate = useCallback(() => {
    resetBuilder();
    setShowQuotationForm(true);
    loadReviewedBills(false);
  }, [resetBuilder, loadReviewedBills]);

  const openEditDraft = useCallback((qt) => {
    if (!qt || qt.status !== 'DRAFT') return;
    resetBuilder();
    setSelectedQuotation(null);
    setEditingDraft(qt);
    setSelectedCustomerId(qt.customerId != null ? String(qt.customerId) : '');
    setSelectedBillIds(Array.isArray(qt.sourceHeldBillIds) ? qt.sourceHeldBillIds.map(Number) : []);
    setShowQuotationForm(true);
    loadReviewedBills(false);
  }, [resetBuilder, loadReviewedBills]);

  React.useImperativeHandle(ref, () => ({
    openCreate,
    openList: () => setShowQuotationForm(false),
    refresh: () => loadQuotations(false),
  }), [openCreate, loadQuotations]);

  // Filtered created quotations shown in the main Quotation table
  const visibleQuotations = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return quotations
      .filter((qt) => {
        const qStatus = String(qt.status || '').toUpperCase();
        if (statusFilter !== 'ALL') {
          if (statusFilter === 'CREATED') {
            if (!['CREATED', 'PENDING', 'ACCEPTED'].includes(qStatus)) return false;
          } else if (qStatus !== statusFilter) {
            return false;
          }
        }
        const dateVal = qt.quotationDate || qt.date || qt.createdAt;
        if ((fromDate || toDate) && !matchesDateRange(dateVal, fromDate, toDate)) return false;
        if (!query) return true;
        const haystack = [
          qt.quotationNumber,
          qt.quotationNo,
          qt.customerName,
          qt.customerCode,
          qt.customerAddress,
          qt.customerPhone,
          ...(Array.isArray(qt.sourceHeldNumbers) ? qt.sourceHeldNumbers : []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(query);
      })
      .sort(
        (a, b) =>
          String(b.createdAt || b.quotationDate || b.date || '').localeCompare(
            String(a.createdAt || a.quotationDate || a.date || '')
          ) || Number(b.id || 0) - Number(a.id || 0)
      );
  }, [quotations, statusFilter, fromDate, toDate, searchTerm]);

  // Existing active customers with warehouse-reviewed onhold bills
  const existingCustomerOptions = useMemo(() => {
    const summaryMap = new Map(reviewedCustomers.map((c) => [String(c.id), c]));
    const map = new Map();
    for (const bill of reviewedBills) {
      if (bill.customerId == null) continue;
      const id = String(bill.customerId);
      const prev = map.get(id);
      const meta = summaryMap.get(id);
      map.set(id, {
        id,
        name: meta?.name || bill.customerName || bill.customerCode || `Customer ${id}`,
        code: meta?.code || bill.customerCode || '',
        address: meta?.address || bill.customerAddress || '',
        phone: meta?.phone || bill.customerPhone || '',
        email: meta?.email || '',
        billCount: (prev?.billCount || 0) + 1,
        totalAmount: round2((prev?.totalAmount || 0) + Number(bill.netTotal || 0)),
      });
    }
    return [...map.values()].sort(
      (a, b) => a.name.localeCompare(b.name) || (a.address || '').localeCompare(b.address || '')
    );
  }, [reviewedBills, reviewedCustomers]);

  const selectedCustomer = useMemo(
    () => existingCustomerOptions.find((c) => c.id === selectedCustomerId) || null,
    [existingCustomerOptions, selectedCustomerId]
  );

  // Inside New Quotation: show ONLY warehouse-reviewed onhold bills.
  // Before choosing a customer, list all reviewed bills; selecting a customer (or clicking any bill) scopes to that customer.
  const availableReviewedBills = useMemo(() => {
    const query = billSearchQuery.trim().toLowerCase();
    return reviewedBills
      .filter((bill) => !selectedCustomerId || String(bill.customerId) === selectedCustomerId)
      .filter((bill) => {
        if (!query) return true;
        return [
          bill.heldNumber,
          bill.customerName,
          bill.customerCode,
          bill.createdByName,
          bill.createdBy,
          bill.customerAddress,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query);
      })
      .sort(sortBillsNewestFirst);
  }, [reviewedBills, selectedCustomerId, billSearchQuery]);

  const selectedBills = useMemo(() => {
    const byId = new Map(reviewedBills.map((b) => [b.id, b]));
    return selectedBillIds.map((id) => byId.get(id)).filter(Boolean);
  }, [reviewedBills, selectedBillIds]);

  const allCustomerBillsSelected =
    Boolean(selectedCustomerId) &&
    availableReviewedBills.length > 0 &&
    availableReviewedBills.every((b) => selectedBillIds.includes(b.id));

  const canSelectBill = (bill) =>
    !loadingReviewed &&
    !saving &&
    bill?.customerId != null &&
    (!selectedCustomerId || String(bill.customerId) === selectedCustomerId) &&
    (selectedBillIds.length < 100 || selectedBillIds.includes(bill.id));

  const toggleBillSelection = (bill) => {
    if (!canSelectBill(bill)) return;
    const billCustomerId = String(bill.customerId);
    if (!selectedCustomerId) {
      setSelectedCustomerId(billCustomerId);
      setSelectedBillIds([bill.id]);
      return;
    }
    setSelectedBillIds((prev) =>
      prev.includes(bill.id) ? prev.filter((id) => id !== bill.id) : [...prev, bill.id]
    );
  };

  const handleAddAllBills = () => {
    if (!selectedCustomerId || !availableReviewedBills.length || saving) return;
    setSelectedBillIds((prev) => {
      const next = [...prev];
      for (const bill of availableReviewedBills) {
        if (!next.includes(bill.id)) {
          if (next.length >= 100) {
            addToast('Reached the maximum of 100 bills per quotation.', 'warning');
            break;
          }
          next.push(bill.id);
        }
      }
      return next;
    });
  };

  // Totals (matches backend QuotationService.createFromHeldBills with no extra quotation discount)
  const billsSubtotal = selectedBills.reduce((sum, b) => sum + Number(b.subtotal ?? b.netTotal ?? 0), 0);
  const sourceBillDiscounts = selectedBills.reduce((sum, b) => sum + Number(b.discountAmount || 0), 0);
  const quotationTax = round2(selectedBills.reduce((sum, b) => sum + Number(b.taxAmount || 0), 0));
  const billsTotal = round2(selectedBills.reduce((sum, b) => sum + Number(b.netTotal || 0), 0));
  const quotationNetTotal = Math.max(
    0,
    round2(billsSubtotal - sourceBillDiscounts + quotationTax)
  );
  const canCreateQuotation =
    canManage &&
    Boolean(selectedCustomerId) &&
    selectedBills.length > 0 &&
    !loadingReviewed &&
    !saving;

  const submitHeldQuotation = async (targetStatus) => {
    if (!canCreateQuotation) return;
    const isDraftTarget = targetStatus === 'DRAFT';
    setSaving(true);
    setSavingMode(targetStatus);
    setSaveError('');
    try {
      const payload = {
        customerId: Number(selectedCustomerId),
        heldBillIds: selectedBills.map((b) => b.id),
        validUntil: null,
        discountPercent: 0,
        notes: null,
        status: targetStatus,
      };
      const res = editingDraft?.id != null
        ? await quotationApi.updateFromHeldBills(editingDraft.id, payload)
        : await quotationApi.createFromHeldBills(payload);
      const saved = res?.data?.data || res?.data;
      addToast(
        isDraftTarget
          ? `Draft quotation ${saved?.quotationNumber || ''} saved.`
          : `Quotation ${saved?.quotationNumber || ''} created successfully.`,
        'success'
      );
      setPreviewOpen(false);
      setShowQuotationForm(false);
      resetBuilder();
      if (!isDraftTarget && saved?.id != null) {
        setSelectedQuotation(saved);
      }
      await loadQuotations(false);
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.friendlyMessage ||
        err?.message ||
        (isDraftTarget ? 'Unable to save draft quotation.' : 'Unable to create quotation.');
      setSaveError(msg);
      addToast(msg, 'error');
    } finally {
      setSaving(false);
      setSavingMode('');
    }
  };

  const handleConfirmCreate = () => submitHeldQuotation('CREATED');
  const handleSaveDraft = () => submitHeldQuotation('DRAFT');

  const handleFinalizeDraft = async (qt) => {
    if (!qt?.id || qt.status !== 'DRAFT' || saving) return;
    const ids = Array.isArray(qt.sourceHeldBillIds) ? qt.sourceHeldBillIds.map(Number) : [];
    if (!qt.customerId || !ids.length) {
      openEditDraft(qt);
      return;
    }
    setSaving(true);
    setSavingMode('CREATED');
    try {
      const res = await quotationApi.updateFromHeldBills(qt.id, {
        customerId: Number(qt.customerId),
        heldBillIds: ids,
        validUntil: null,
        discountPercent: 0,
        notes: null,
        status: 'CREATED',
      });
      const finalized = res?.data?.data || res?.data;
      addToast(`Quotation ${finalized?.quotationNumber || qt.quotationNumber || ''} created successfully.`, 'success');
      if (finalized?.id != null) setSelectedQuotation(finalized);
      await loadQuotations(false);
    } catch (err) {
      addToast(err?.response?.data?.message || err?.message || 'Unable to finalize draft quotation.', 'error');
    } finally {
      setSaving(false);
      setSavingMode('');
    }
  };

  const handleViewHeldDetail = async (billRef) => {
    const id = Number(billRef?.id);
    if (!Number.isFinite(id) || id <= 0) return;
    const cached = reviewedBills.find((b) => Number(b.id) === id);
    if (cached) {
      setInspectedBill(cached);
      return;
    }
    try {
      const res = await salesApi.getById(id);
      const fullBill = res?.data?.data || res?.data;
      if (fullBill) {
        setInspectedBill(fullBill);
      } else {
        addToast('Unable to load onhold bill details.', 'error');
      }
    } catch (err) {
      addToast(
        err?.response?.data?.message || err?.message || 'Unable to load onhold bill details.',
        'error'
      );
    }
  };

  const handleDownloadPdf = async (qt) => {
    if (!qt?.id || downloadingPdfId === qt.id) return;
    setDownloadingPdfId(qt.id);
    try {
      await quotationApi.downloadPdf(qt.id, qt.quotationNumber || qt.quotationNo);
    } catch (err) {
      addToast(
        err?.response?.data?.message || err?.message || 'Unable to download quotation PDF.',
        'error'
      );
    } finally {
      setDownloadingPdfId(null);
    }
  };

  const handleCancelQuotation = (quotation) => {
    if (quotation.status === 'CANCELLED') return;
    if (!guardAction(canDeleteQuotationPerm, { action: 'cancel or delete quotations', moduleName: 'Quotations', permission: 'QUOTATION_DELETE' })) return;
    requestStatusChange({
      type: 'Quotation',
      number: quotation.quotationNumber || quotation.quotationNo,
      title: `Cancel Quotation #${quotation.quotationNumber || quotation.quotationNo || quotation.id}`,
      confirmLabel: 'Cancel Quotation',
      current: quotation.status,
      target: 'CANCELLED',
      zIndex: 2000,
      description: 'Enter the reason for cancelling this quotation. The linked warehouse-reviewed onhold bills will remain unchanged.',
      onConfirm: async (reason) => {
        await quotationApi.cancel(quotation.id, { reason });
        addToast(`Quotation ${quotation.quotationNumber || quotation.quotationNo} has been cancelled.`, 'success');
        setSelectedQuotation(null);
        await loadQuotations(false);
      },
    });
  };

  const handlePrintDirectory = () => {
    const totalAmount = round2(visibleQuotations.reduce((sum, q) => sum + Number(q.totalAmount || 0), 0));
    const totalProducts = visibleQuotations.reduce((sum, q) => sum + (q.items?.length || 0), 0);
    const totalBills = visibleQuotations.reduce(
      (sum, q) => sum + (Array.isArray(q.sourceHeldNumbers) ? q.sourceHeldNumbers.length : Number(q.sourceBillCount || 0)),
      0
    );
    printA4Report({
      title: 'Customer Quotations',
      metaItems: [
        { label: 'Search', value: escapeHtml(searchTerm.trim()) || 'All Customers' },
        { label: 'Status', value: escapeHtml(statusFilter) },
        { label: 'Date Range', value: `${escapeHtml(fromDate || 'Any date')} to ${escapeHtml(toDate || 'Any date')}` },
      ],
      columns: [
        { header: 'Quotation #', accessor: 'quotationNumber' },
        { header: 'Customer', accessor: 'customer' },
        { header: 'Amount (LKR)', accessor: 'amount', align: 'right' },
        { header: 'Date', accessor: 'date' },
        { header: 'Status', accessor: 'status' },
      ],
      data: visibleQuotations.map((qt) => ({
        quotationNumber: escapeHtml(qt.quotationNumber || qt.quotationNo || ''),
        customer: escapeHtml([qt.customerName, qt.customerCode].filter(Boolean).join(' · ')),
        amount: formatMoney(qt.totalAmount),
        date: escapeHtml(documentDateTime(qt.quotationDate || qt.date || qt.createdAt)),
        status: escapeHtml(qt.status || ''),
      })),
      summaryItems: [
        { label: 'Total Quotations', value: String(visibleQuotations.length) },
        { label: 'Total Onhold Bills', value: String(totalBills) },
        { label: 'Total Products', value: String(totalProducts) },
        { label: 'Total Amount Value', value: `LKR ${formatMoney(totalAmount)}` },
      ],
    });
  };

  const hasDirectoryFilters = Boolean(searchTerm.trim() || statusFilter !== 'ALL' || fromDate || toDate);
  const hasBuilderFilters = Boolean(selectedCustomerId || billSearchQuery.trim());

  // Full-height two-column Create Quotation workspace matching Create Invoice (OnholdBillsTable)
  if (showQuotationForm) {
    return (
      <div
        className="grn-page onhold-editor onhold-invoice-workspace quotation-builder-workspace"
        aria-labelledby="create-quotation-title"
      >
        <header className="onhold-review-header">
          <div className="onhold-review-heading">
            <span className="onhold-review-symbol"><FileText size={20} /></span>
            <div>
              <div className="onhold-review-title-row">
                <h1 className="erp-dialog-title" id="create-quotation-title">
                  {editingDraft ? 'Edit Draft Quotation' : 'Create Quotation'}
                </h1>
              </div>
              <p>
                {editingDraft
                  ? `${editingDraft.quotationNumber || editingDraft.quotationNo} · Update selected bills, save draft, or create the quotation.`
                  : 'Select warehouse-reviewed bills for one customer. Click a row to select or deselect it.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="onhold-review-close"
            aria-label="Close create quotation"
            disabled={saving}
            onClick={() => {
              setShowQuotationForm(false);
              resetBuilder();
            }}
          >
            <X size={18} />
          </button>
        </header>

        <div className="grn-form-body onhold-review-body">
          <div className="grn-workspace onhold-invoice-grid">
            <aside className="grn-entry onhold-invoice-details onhold-invoice-inputs" aria-label="Quotation Inputs">
              <h2 className="onhold-invoice-panel-title">Quotation Details</h2>

              <div className="onhold-invoice-selectors quotation-single-selector">
                <SupplierSearch
                  selectOnFocus
                  suppliers={existingCustomerOptions.map((row) => ({
                    id: row.id,
                    name: row.name,
                    address: row.address,
                  }))}
                  showAddress
                  addressPosition="right"
                  entityLabel="Customer"
                  label="Customer"
                  ariaLabel="Quotation existing customer"
                  placeholder="Search customers..."
                  value={selectedCustomerId}
                  disabled={saving}
                  onChange={(value) => {
                    setSelectedCustomerId(String(value || ''));
                    setSelectedBillIds([]);
                    setBillSearchQuery('');
                  }}
                />
              </div>

              <div className={`onhold-invoice-filter-row quotation-bill-search-row${hasBuilderFilters ? ' has-reset' : ''}`}>
                <div className="onhold-invoice-search-field">
                  <label>Search Bills</label>
                  <SearchBar
                    value={billSearchQuery}
                    onChange={(event) => setBillSearchQuery(event.target.value)}
                    onClear={() => setBillSearchQuery('')}
                    placeholder="Search bills..."
                    ariaLabel="Search reviewed onhold bills"
                  />
                </div>
                {hasBuilderFilters && (
                  <button
                    type="button"
                    className="erp-button onhold-invoice-reset"
                    title="Reset all filters to default"
                    disabled={saving}
                    onClick={() => {
                      setSelectedCustomerId('');
                      setBillSearchQuery('');
                      setSelectedBillIds([]);
                    }}
                  >
                    <X size={13} />Reset
                  </button>
                )}
              </div>

              <div className="onhold-invoice-available-heading">
                <h2 className="onhold-invoice-panel-title">Reviewed Onhold Bills</h2>
                <span>{availableReviewedBills.length} Available</span>
              </div>

              <div
                className="onhold-invoice-available"
                role="group"
                aria-label="Available Reviewed Bills"
                aria-busy={Boolean(loadingReviewed)}
              >
                {loadingReviewed ? (
                  <p role="status">Refreshing onhold bill records…</p>
                ) : (
                  availableReviewedBills.map((bill) => (
                    <button
                      key={bill.id}
                      type="button"
                      className="onhold-invoice-bill-option"
                      data-customer-name={bill.customerName}
                      data-customer-address={bill.customerAddress || ''}
                      aria-label={`Select ${bill.heldNumber}`}
                      aria-pressed={selectedBillIds.includes(bill.id)}
                      disabled={!canSelectBill(bill)}
                      onClick={() => toggleBillSelection(bill)}
                    >
                      <span>
                        <strong>{bill.heldNumber}</strong>
                        <small>{[bill.customerName, bill.customerAddress].filter(Boolean).join(' - ')}</small>
                      </span>
                      <span className="onhold-invoice-bill-amount">
                        <span>
                          LKR {formatMoney(bill.netTotal)}
                          {selectedBillIds.includes(bill.id) && <Check size={13} />}
                        </span>
                        <small className="onhold-invoice-bill-date">
                          {documentDate(bill.createdAt || bill.invoiceDate)}
                        </small>
                      </span>
                    </button>
                  ))
                )}
                {!loadingReviewed && !availableReviewedBills.length && (
                  <p>No reviewed bills match these filters.</p>
                )}
              </div>
            </aside>

            <section className="grn-items onhold-invoice-selected" aria-label="Selected Onhold Bills">
              <div className="onhold-invoice-selected-heading">
                <h2 className="onhold-invoice-panel-title">Selected Onhold Bills ({selectedBills.length})</h2>
                <div className="onhold-sales-return-header-actions">
                  {selectedCustomerId && availableReviewedBills.length > 0 && (
                    <button
                      type="button"
                      className="erp-button quotation-add-all-btn"
                      disabled={saving || allCustomerBillsSelected}
                      onClick={handleAddAllBills}
                    >
                      <CheckSquare size={12} />
                      {allCustomerBillsSelected ? 'All Added' : `Add All (${availableReviewedBills.length})`}
                    </button>
                  )}
                  {selectedBills.length > 0 && (
                    <button
                      type="button"
                      className="erp-button quotation-clear-bills-btn"
                      disabled={saving}
                      onClick={() => setSelectedBillIds([])}
                    >
                      <X size={12} /> Clear All
                    </button>
                  )}
                </div>
              </div>

              <div
                className="grn-table-scroll erp-table-frame erp-table-scroll onhold-selected-table"
                role="region"
                aria-label="Selected Bill Records"
                aria-busy={Boolean(loadingReviewed)}
                tabIndex={0}
              >
                <table className="erp-table">
                  <thead>
                    <tr>
                      {['Onhold Bill', 'Bill Date', 'Staff', 'Amount', 'Actions'].map((label) => (
                        <th
                          key={label}
                          className={`erp-table-heading${label === 'Amount' ? ' onhold-money' : label === 'Actions' ? ' erp-table-actions' : ''}`}
                        >
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {loadingReviewed ? (
                      <tr>
                        <td colSpan={5} className="erp-table-cell onhold-loading-cell">
                          <span role="status">Refreshing onhold bill records…</span>
                        </td>
                      </tr>
                    ) : (
                      selectedBills.map((bill) => (
                        <tr
                          key={bill.id}
                          tabIndex={0}
                          aria-label={`View Selected ${bill.heldNumber}`}
                          onClick={() => setInspectedBill(bill)}
                          onKeyDown={(event) => {
                            if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) {
                              event.preventDefault();
                              setInspectedBill(bill);
                            }
                          }}
                        >
                          <td className="erp-table-cell erp-table-code">{bill.heldNumber}</td>
                          <td className="erp-table-cell erp-table-date">
                            {documentDate(bill.createdAt || bill.invoiceDate)}
                          </td>
                          <td className="erp-table-cell">{bill.createdByName || bill.createdBy || '—'}</td>
                          <td className="erp-table-cell onhold-money">LKR {formatMoney(bill.netTotal)}</td>
                          <td className="erp-table-cell erp-table-actions" onClick={(event) => event.stopPropagation()}>
                            <div>
                              <button
                                type="button"
                                className="erp-table-icon-action"
                                data-tone="danger"
                                aria-label={`Remove ${bill.heldNumber}`}
                                title="Remove From Quotation"
                                disabled={saving}
                                onClick={() => setSelectedBillIds((prev) => prev.filter((id) => id !== bill.id))}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                    {!loadingReviewed && !selectedBills.length && (
                      <tr>
                        <td colSpan={5} className="erp-table-cell grn-empty">
                          Select reviewed bills from the left to add them to this quotation.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <footer className="onhold-editor-footer grn-form-actions onhold-invoice-footer">
              <div className="onhold-invoice-footer-actions">
                <div className="onhold-invoice-total">
                  <span>Onhold Bills</span>
                  <strong>{selectedBills.length}</strong>
                </div>
                {quotationTax > 0 && (
                  <>
                    <div className="onhold-invoice-total">
                      <span>Onhold Bill Total</span>
                      <strong>LKR {formatMoney(billsTotal)}</strong>
                    </div>
                    <div className="onhold-invoice-total">
                      <span>Tax</span>
                      <strong>+LKR {formatMoney(quotationTax)}</strong>
                    </div>
                  </>
                )}
                <div className="onhold-invoice-total onhold-invoice-net-total">
                  <span>Net Quotation Total</span>
                  <strong>LKR {formatMoney(quotationNetTotal)}</strong>
                </div>
                <div className="onhold-invoice-submit-actions quotation-grn-footer-actions">
                  <button
                    type="button"
                    className="erp-button quotation-grn-btn-cancel"
                    disabled={saving}
                    onClick={() => {
                      setShowQuotationForm(false);
                      resetBuilder();
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="quotation-grn-btn-draft"
                    disabled={!canCreateQuotation}
                    onClick={handleSaveDraft}
                  >
                    {saving && savingMode === 'DRAFT' ? 'Saving...' : editingDraft ? 'Update Draft' : 'Save Draft'}
                  </button>
                  <button
                    type="button"
                    className="quotation-grn-btn-primary"
                    disabled={!canCreateQuotation}
                    onClick={() => {
                      setSaveError('');
                      setPreviewOpen(true);
                    }}
                  >
                    <CheckCircle size={16} />
                    {saving && savingMode === 'CREATED' ? 'Saving...' : 'Create Quotation'}
                  </button>
                </div>
              </div>
            </footer>
          </div>
        </div>

        <QuotationPreviewDialog
          open={previewOpen}
          customer={selectedCustomer}
          bills={selectedBills}
          billsTotal={billsTotal}
          taxAmount={quotationTax}
          netTotal={quotationNetTotal}
          busy={saving}
          error={saveError}
          onClose={() => setPreviewOpen(false)}
          onConfirm={handleConfirmCreate}
        />

        {inspectedBill && (
          <HeldBillDetails
            bill={inspectedBill}
            user={user}
            onClose={() => setInspectedBill(null)}
            onChanged={() => loadReviewedBills(true)}
            zIndex={1700}
          />
        )}
      </div>
    );
  }

  // Main Quotation page: shows ONLY created quotations
  return (
    <div className="onhold-directory quotation-directory-root purchasing-no-shadows">
      <div className="onhold-directory-toolbar">
        <SearchBar
          value={searchTerm}
          onChange={(event) => setSearchTerm(event.target.value)}
          onClear={() => setSearchTerm('')}
          placeholder="Search quotation #, customer name, code, or onhold bill #..."
          ariaLabel="Search quotations by customer or number"
        />

        <div className="onhold-directory-actions">
          <button
            type="button"
            className={`erp-button erp-button-primary quotation-toolbar-create${!canCreateQuotationPerm ? ' erp-action-restricted' : ''}`}
            aria-disabled={!canCreateQuotationPerm || undefined}
            onClick={() => guardAction(canCreateQuotationPerm, { action: 'create a new quotation', moduleName: 'Quotations', permission: 'QUOTATION_CREATE' }, openCreate)}
          >
            <Plus size={15} /> New Quotation
          </button>
        </div>

        <div className="purchase-date-controls onhold-directory-controls">
          <DateRangePicker
            placeholder="Date Range"
            documentType="Quotations"
            from={fromDate}
            to={toDate}
            onChange={(start, end) => {
              setFromDate(start);
              setToDate(end);
            }}
          />

          <FilterSelect
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filter quotations by status"
            style={{ width: '140px' }}
          >
            <option value="ALL">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="CREATED">Created</option>
            <option value="CANCELLED">Cancelled</option>
          </FilterSelect>

          {hasDirectoryFilters && (
            <button
              type="button"
              className="erp-button onhold-reset"
              title="Reset filters"
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('ALL');
                setFromDate('');
                setToDate('');
              }}
            >
              <RotateCcw size={13} /> Reset
            </button>
          )}

          <button
            type="button"
            className="onhold-toolbar-icon"
            aria-label="Print table (A4)"
            title="Print table (A4)"
            onClick={handlePrintDirectory}
            disabled={loadingQuotations}
          >
            <Printer size={15} />
          </button>

          <button
            type="button"
            className="onhold-toolbar-icon"
            aria-label="Refresh records"
            title="Refresh records"
            onClick={() => loadQuotations(false)}
            disabled={loadingQuotations}
          >
            <RefreshCw size={15} className={loadingQuotations ? 'animate-spin' : undefined} />
          </button>
        </div>
      </div>

      <div className="erp-table-frame quotation-grn-table-frame">
        <div
          tabIndex={0}
          role="region"
          aria-label="Quotations"
          aria-busy={Boolean(loadingQuotations)}
          className="erp-table-scroll quotation-grn-table-scroll"
        >
          <table className={`erp-table quotation-grn-table${!loadingQuotations && !visibleQuotations.length ? ' sales-table-is-empty' : ''}`}>
            <thead>
              <tr>
                <th scope="col" className="erp-table-heading">QUOTATION NUMBER</th>
                <th scope="col" className="erp-table-heading">CUSTOMER</th>
                <th scope="col" className="erp-table-heading quotation-grn-col-right">AMOUNT (LKR)</th>
                <th scope="col" className="erp-table-heading">DATE</th>
                <th scope="col" className="erp-table-heading">STATUS</th>
                <th scope="col" className="erp-table-heading erp-table-actions quotation-grn-col-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {loadingQuotations && (
                <tr>
                  <td colSpan={6} className="erp-table-cell quotation-grn-loading-cell">
                    <span role="status">Loading quotation records...</span>
                  </td>
                </tr>
              )}
              {!loadingQuotations &&
                visibleQuotations.map((qt) => {
                  const qNum = qt.quotationNumber || qt.quotationNo;
                  const displayStatus =
                    qt.status === 'PENDING' || qt.status === 'ACCEPTED' ? 'CREATED' : qt.status;
                  return (
                    <tr
                      key={qt.id}
                      tabIndex={0}
                      className="quotation-grn-row"
                      title="Click row to view complete quotation details"
                      aria-label={`View quotation ${qNum}`}
                      onClick={() => setSelectedQuotation(qt)}
                      onKeyDown={(event) => {
                        if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) {
                          event.preventDefault();
                          setSelectedQuotation(qt);
                        }
                      }}
                    >
                      <td className="erp-table-cell">
                        <span className="erp-table-code quotation-grn-code">{qNum}</span>
                      </td>
                      <td className="erp-table-cell quotation-grn-customer">
                        <span>{qt.customerName || '—'}</span>
                        {(qt.customerCode || qt.customerAddress) && (
                          <div className="quotation-grn-subtext">
                            {[qt.customerCode, qt.customerAddress].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="erp-table-cell quotation-grn-amount">
                        LKR {formatMoney(qt.totalAmount)}
                      </td>
                      <td className="erp-table-cell erp-table-date">
                        {documentDate(qt.quotationDate || qt.date || qt.createdAt) || '—'}
                      </td>
                      <td className="erp-table-cell">
                        <StatusBadge status={displayStatus} />
                      </td>
                      <td className="erp-table-cell erp-table-actions quotation-grn-col-right" onClick={(event) => event.stopPropagation()}>
                        <div className="quotation-grn-row-actions">
                          {qt.status === 'DRAFT' && (
                            <button
                              type="button"
                              className={`erp-table-icon-action quotation-grn-icon-btn${!canEditQuotationPerm ? ' erp-action-restricted' : ''}`}
                              aria-disabled={!canEditQuotationPerm || undefined}
                              aria-label={`Edit draft ${qNum}`}
                              title="Edit draft"
                              onClick={() => guardAction(canEditQuotationPerm, { action: 'edit quotations', moduleName: 'Quotations', permission: 'QUOTATION_EDIT' }, () => openEditDraft(qt))}
                            >
                              <Edit2 size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="erp-table-icon-action quotation-grn-icon-btn"
                            aria-label={`Download PDF ${qNum}`}
                            title="Download PDF"
                            disabled={downloadingPdfId === qt.id}
                            onClick={() => handleDownloadPdf(qt)}
                          >
                            <Download size={13} />
                          </button>
                          <button
                            type="button"
                            className="erp-table-icon-action quotation-grn-icon-btn"
                            aria-label={`Print ${qNum}`}
                            title="Print quotation"
                            onClick={() => printQuotationDocument(qt)}
                          >
                            <Printer size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              {!loadingQuotations && visibleQuotations.length === 0 && (
                <SalesTableEmptyState
                  colSpan={6}
                  title={quotations.length ? 'No Quotations Match Your Filters' : 'No Quotations Found'}
                  description={
                    quotations.length
                      ? 'Try a different search or clear the filters to see more quotation records.'
                      : 'Click + New Quotation to create a customer quotation from warehouse-reviewed onhold bills.'
                  }
                />
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedQuotation && (
        <QuotationDetailsModal
          quotation={selectedQuotation}
          canManage={true}
          processing={saving}
          downloadingPdf={downloadingPdfId === selectedQuotation.id}
          onClose={() => setSelectedQuotation(null)}
          onEdit={(qt) => guardAction(canEditQuotationPerm, { action: 'edit quotations', moduleName: 'Quotations', permission: 'QUOTATION_EDIT' }, () => openEditDraft(qt))}
          onFinalize={(qt) => guardAction(canCreateQuotationPerm || canEditQuotationPerm, { action: 'finalize draft quotations', moduleName: 'Quotations', permission: 'QUOTATION_CREATE' }, () => handleFinalizeDraft(qt))}
          onDownloadPdf={handleDownloadPdf}
          onPrint={printQuotationDocument}
          onCancel={handleCancelQuotation}
          onViewHeldDetail={handleViewHeldDetail}
          zIndex={1600}
        />
      )}

      {inspectedBill && (
        <HeldBillDetails
          bill={inspectedBill}
          user={user}
          onClose={() => setInspectedBill(null)}
          onChanged={() => {
            loadQuotations(true);
            loadReviewedBills(true);
          }}
          zIndex={1800}
        />
      )}

      {statusChangeDialog}
    </div>
  );
});

export default QuotationView;
