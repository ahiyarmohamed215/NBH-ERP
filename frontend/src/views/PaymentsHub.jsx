import {useDataSync} from '../hooks/useDataSync';
import {canWriteTab,hasPermission,canAccessTab,canPerformAction} from '../utils/moduleAccess';
import NoPermissionState from '../components/NoPermissionState';
import { usePermissionGuard } from '../context/PermissionGuardContext';
import useModuleTab from '../hooks/useModuleTab';
import ErpTabs, {ErpTab} from '../components/ErpTabs';
import EmployeeDirectoryToolbar from '../components/EmployeeDirectoryToolbar';
import FilterSelect from '../components/FilterSelect';
import PaymentEditorWorkspace from '../components/PaymentEditorWorkspace';
import PaymentDetailsDialog from '../components/PaymentDetailsDialog';
import RefundEditorWorkspace from '../components/RefundEditorWorkspace';
import RecordDetailsModal from '../components/RecordDetailsModal';
import StatusBadge from '../components/StatusBadge';
import SalesTableEmptyState from '../components/SalesTableEmptyState';
import '../components/SupplierDetailsModal.css';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { formatBusinessDate, invoiceTotal } from '../utils/invoiceMapping';
import { outstandingPaymentStatus } from '../utils/customerOutstanding';
import { advanceOriginLabel, outstandingOriginLabel } from '../utils/invoiceBalanceOrigin';
import { printCurrentDirectory, printDirectoryRow } from '../utils/printDirectory';
import { salesApi, paymentApi, customerApi } from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { canEditModule } from '../utils/permissionUtils';
import {
  CreditCard,
  DollarSign,
  Tag,
  AlertCircle,
  Printer,
  Plus,
  X,
  Eye,
  Edit2,
  CheckCircle,
  FileText,
  Calendar,
  RotateCcw,
} from 'lucide-react';

export default function PaymentsHub({ activeSubTab = 'payments', onSubTabChange }) {
  const { addToast } = useToast();
  const { user } = useAuth();
  const { guardAction } = usePermissionGuard();
  const canEditPayment = canEditModule(user, 'PAYMENT');

  const PAYMENT_TABS = [
    { id: 'payments', label: 'Payments', icon: DollarSign },
    { id: 'outstanding-payments', label: 'Outstanding Balance', icon: AlertCircle },
    { id: 'advance-payments', label: 'Advance Balance', icon: Tag },
    { id: 'refunds', label: 'Refunds', icon: RotateCcw },
  ];

  const [currentTab, setCurrentTab] = useModuleTab('payments',activeSubTab,'payments',user);
  const canViewCurrentTab = canAccessTab(user, 'payments', currentTab);
  const currentTabLabel = PAYMENT_TABS.find((t) => t.id === currentTab)?.label || 'Payments';

  useEffect(() => {
    if (activeSubTab && PAYMENT_TABS.some((t) => t.id === activeSubTab)) {
      setCurrentTab(activeSubTab);
    }
  }, [activeSubTab]);

  const handleTabClick = (tabId) => {
    setCurrentTab(tabId);
    if (onSubTabChange) {
      onSubTabChange(tabId);
    }
  };

  // -------------------------------------------------------------
  // STATE: PAYMENTS DATA & FILTERS
  // -------------------------------------------------------------
  const [payments, setPayments] = useState([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [isSavingPayment, setIsSavingPayment] = useState(false);
  const [paymentSearchQuery, setPaymentSearchQuery] = useState('');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState('ALL');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('ALL');
  const directoryRef = useRef(null);
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [editingPayment, setEditingPayment] = useState(null);
  const [isEditingPaymentDialog, setIsEditingPaymentDialog] = useState(false);
  const [selectedAdvance, setSelectedAdvance] = useState(null);
  const [selectedRefund, setSelectedRefund] = useState(null);

  // -------------------------------------------------------------
  // STATE: ADVANCE BALANCE DATA & FILTERS
  // -------------------------------------------------------------
  const [advances, setAdvances] = useState([]);
  const [loadingAdvances, setLoadingAdvances] = useState(false);
  const [advanceSearchQuery, setAdvanceSearchQuery] = useState('');

  // -------------------------------------------------------------
  // STATE: OUTSTANDING BALANCE DATA & FILTERS
  // -------------------------------------------------------------
  const [invoices, setInvoices] = useState([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [outstandingSearchQuery, setOutstandingSearchQuery] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState(null);

  // -------------------------------------------------------------
  // MODALS STATE
  // -------------------------------------------------------------
  const [showRecordPaymentModal, setShowRecordPaymentModal] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    customerId: '',
    customerName: '',
    invoiceNo: '',
    amount: '',
    paymentMethod: 'Cash',
    paymentDate: formatBusinessDate(),
    status: 'PAID',
    notes: '',
  });

  const [showRecordAdvanceModal, setShowRecordAdvanceModal] = useState(false);
  const [advanceForm, setAdvanceForm] = useState({
    customerName: '',
    amount: '',
    paymentMethod: 'Bank Transfer',
    paymentDate: formatBusinessDate(),
    notes: '',
  });

  // -------------------------------------------------------------
  // STATE: REFUNDS DATA & FILTERS
  // -------------------------------------------------------------
  const [refunds, setRefunds] = useState([]);
  const [loadingRefunds, setLoadingRefunds] = useState(false);
  const [refundSearchQuery, setRefundSearchQuery] = useState('');
  const [refundMethodFilter, setRefundMethodFilter] = useState('ALL');
  const [showRecordRefundModal, setShowRecordRefundModal] = useState(false);
  const [isSavingRefund, setIsSavingRefund] = useState(false);
  const [customersList, setCustomersList] = useState([]);
  const [refundForm, setRefundForm] = useState({
    customerId: '',
    customerName: '',
    advanceVoucherId: '',
    amount: '',
    paymentMethod: 'Cash',
    paymentDate: formatBusinessDate(),
    referenceNumber: '',
    notes: '',
  });

  // -------------------------------------------------------------
  // DATA LOADERS
  // -------------------------------------------------------------
  const loadBackendPayments = async ({ manual = false } = {}) => {
    try {
      setLoadingPayments(true);
      const [res] = await Promise.all([
        paymentApi.search({ size: 100 }, manual ? { skipCache: true, skipDedupe: true } : {}),
        manual ? new Promise((resolve) => setTimeout(resolve, 300)) : Promise.resolve(),
      ]);
      const liveList = res.data?.content || res.data || [];
      const formatted = liveList.map((p) => ({
        id: p.id,
        receiptNo: p.receiptNo || p.paymentNumber,
        paymentNumber: p.paymentNumber,
        invoiceNo: p.invoiceNo || p.invoiceNumber || 'DIRECT',
        invoiceNumber: p.invoiceNumber,
        deliveryNumber: p.deliveryNumber || '',
        customerId: p.customerId,
        customerName: p.customerName || 'Walk-in',
        customerAddress: p.customerAddress || p.address || '',
        paymentDate: p.paymentDate || (p.createdAt ? p.createdAt.split('T')[0] : ''),
        paymentMethod: p.paymentMethod || 'Cash',
        amount: Number(p.amount || 0),
        notes: p.notes || '',
        status: p.status === 'COMPLETED' ? 'PAID' : p.status === 'VOIDED' ? 'CANCELLED' : (p.status || 'PAID'),
      }));
      setPayments(formatted);
    } catch (err) {
      console.error('Failed to load backend payments:', err);
      if (manual) addToast('Failed to refresh payment records.', 'error');
    } finally {
      setLoadingPayments(false);
    }
  };

  const loadBackendAdvances = async ({ manual = false } = {}) => {
    try {
      setLoadingAdvances(true);
      const [res] = await Promise.all([
        paymentApi.search({ paymentType: 'ADVANCE', size: 100 }, manual ? { skipCache: true, skipDedupe: true } : {}),
        manual ? new Promise((resolve) => setTimeout(resolve, 300)) : Promise.resolve(),
      ]);
      const liveList = res.data?.content || res.data || [];
      const formatted = liveList.map((p) => ({
        id: p.id,
        voucherNo: p.voucherNo || p.paymentNumber,
        paymentNumber: p.paymentNumber,
        customerName: p.customerName || 'Customer',
        customerId: p.customerId,
        date: p.paymentDate || (p.createdAt ? p.createdAt.split('T')[0] : ''),
        amount: Number(p.amount || 0),
        balance: Number(p.availableAmount ?? p.amount ?? 0),
        paymentMethod: p.paymentMethod || 'Bank Transfer',
        status: p.status || 'ACTIVE',
        carriedToInvoiceId: p.carriedToInvoiceId || null,
        carriedToInvoiceNumber: p.carriedToInvoiceNumber || null,
        sourceInvoiceNumber: p.sourceInvoiceNumber || null,
        sourceInvoiceDate: p.sourceInvoiceDate || null,
      }));
      setAdvances(formatted);
    } catch (err) {
      console.error('Failed to load advances:', err);
      if (manual) addToast('Failed to refresh advance payment records.', 'error');
    } finally {
      setLoadingAdvances(false);
    }
  };

  const loadBackendInvoices = async ({ manual = false } = {}) => {
    if(!canAccessTab(user,'payments','outstanding-payments')){setInvoices([]);return;}
    try {
      setLoadingInvoices(true);
      const [res] = await Promise.all([
        salesApi.search({ size: 100 }, manual ? { skipCache: true, skipDedupe: true } : {}),
        manual ? new Promise((resolve) => setTimeout(resolve, 300)) : Promise.resolve(),
      ]);
      const liveList = res.data?.content || res.data || [];
      const formatted = liveList.map((inv) => ({
        id: String(inv.id),
        invoiceNumber: inv.invoiceNumber,
        customerName: inv.customerName || (inv.customer ? inv.customer.name : 'Walk-in'),
        customerId: inv.customerId || (inv.customer ? inv.customer.id : null),
        deliveryStatus: inv.deliveryStatus || 'PENDING',
        deliveryNumber: inv.deliveryNumber || null,
        invoiceDate: inv.invoiceDate ? inv.invoiceDate.split('T')[0] : '',
        displayDate: inv.invoiceDate ? new Date(inv.invoiceDate).toLocaleDateString() : '',
        paymentType: inv.paymentType || (Number(inv.balanceAmount || 0) === 0 ? 'Full Payment' : 'Installment'),
        paymentMethod: inv.paymentMethod || 'Cash',
        totalAmount: invoiceTotal(inv),
        netTotal: inv.netTotal,
        paidAmount: Number(inv.paidAmount || 0),
        balanceAmount: Number(inv.balanceAmount || 0),
        overpaidAmount: Number(inv.overpaidAmount || 0),
        paymentStatus: inv.paymentStatus || '',
        previousOutstandingBalance: Number(inv.previousOutstandingBalance || 0),
        previousAdvanceBalance: Number(inv.previousAdvanceBalance || 0),
        totalAmountToPay: Number(inv.totalAmountToPay ?? inv.balanceAmount ?? 0),
        carriedToInvoiceId: inv.carriedToInvoiceId || null,
        carriedToInvoiceNumber: inv.carriedToInvoiceNumber || null,
        carriedOutstandings: inv.carriedOutstandings || [],
        carriedAdvances: inv.carriedAdvances || [],
        status: inv.status || (Number(inv.balanceAmount || 0) === 0 ? 'PAID' : 'PARTIAL'),
        salesman: inv.salesman || inv.salesmanName || (inv.user ? inv.user.fullName : (user?.fullName || 'Sales Executive')),
        items: inv.items || inv.invoiceItems || inv.lines || [],
      }));
      setInvoices(formatted);
    } catch (err) {
      console.error('Failed to load backend invoices:', err);
      if (manual) addToast('Failed to refresh outstanding invoices.', 'error');
    } finally {
      setLoadingInvoices(false);
    }
  };

  const loadBackendRefunds = async ({ manual = false } = {}) => {
    try {
      setLoadingRefunds(true);
      const [res] = await Promise.all([
        paymentApi.search({ paymentType: 'REFUND', size: 100 }, manual ? { skipCache: true, skipDedupe: true } : {}),
        manual ? new Promise((resolve) => setTimeout(resolve, 300)) : Promise.resolve(),
      ]);
      const liveList = res.data?.content || res.data || [];
      const formatted = liveList.map((p) => ({
        id: p.id,
        refundNo: p.receiptNo || p.paymentNumber,
        paymentNumber: p.paymentNumber,
        customerName: p.customerName || 'Customer',
        customerId: p.customerId,
        paymentDate: p.paymentDate || (p.createdAt ? p.createdAt.split('T')[0] : ''),
        paymentMethod: p.paymentMethod || 'Cash',
        referenceNumber: p.referenceNumber || '—',
        amount: Number(p.amount || 0),
        status: p.status === 'COMPLETED' ? 'PAID' : p.status === 'VOIDED' ? 'CANCELLED' : (p.status || 'PAID'),
        notes: p.notes || '',
      }));
      setRefunds(formatted);
    } catch (err) {
      console.error('Failed to load backend refunds:', err);
      if (manual) addToast('Failed to refresh refund records.', 'error');
    } finally {
      setLoadingRefunds(false);
    }
  };

  const loadCustomers = async () => {
    try {
      const res = await customerApi.getAll();
      setCustomersList(res.data || []);
    } catch {
      // silent fallback
    }
  };

  useEffect(() => {
    if (!user) return;
    loadBackendPayments();
    loadBackendAdvances();
    loadBackendRefunds();
    loadBackendInvoices();
    loadCustomers();
  }, [user]);

  useDataSync(() => Promise.allSettled([loadBackendPayments(),loadBackendAdvances(),loadBackendRefunds(),loadBackendInvoices(),loadCustomers()]), ['erp:sales_updated','erp:customers_updated'], [], ['payments','returns','sales','customers']);
  const resolveCustomerId = async (name) => {
    try {
      const res = await customerApi.search(name);
      const matches = (res.data || []).filter((c) => c.name.toLowerCase() === name.trim().toLowerCase());
      if (matches.length === 1) return matches[0].id;
    } catch (err) {
      console.warn('Customer lookup error:', err);
    }
    return undefined;
  };

  // -------------------------------------------------------------
  // ACTIONS: PAYMENTS
  // -------------------------------------------------------------
  const handleSavePayment = async (e, statusOverride) => {
    e.preventDefault();
    if (isSavingPayment) return;
    const nextStatus = statusOverride || paymentForm.status || 'PAID';
    const isDraft = nextStatus === 'DRAFT';
    if (!paymentForm.customerName || (!isDraft && !paymentForm.amount)) {
      addToast('Please provide customer name and payment amount', 'error');
      return;
    }
    const amt = parseFloat(paymentForm.amount) || 0;
    setIsSavingPayment(true);
    try {
      const payload = {
        customerId: paymentForm.customerId ? Number(paymentForm.customerId) : (paymentForm.invoiceNo ? undefined : await resolveCustomerId(paymentForm.customerName)),
        customerName: paymentForm.customerName,
        invoiceNumber: paymentForm.invoiceNo || null,
        amount: amt,
        paymentMethod: paymentForm.paymentMethod || 'Cash',
        paymentDate: paymentForm.paymentDate || formatBusinessDate(),
        status: nextStatus,
        notes: paymentForm.notes || '',
      };
      const res = await paymentApi.create(payload);
      if (editingPayment?.id) {
        try {
          await paymentApi.void(editingPayment.id, 'Replaced by edited payment');
        } catch {
          // ignore if original record cannot be voided (e.g. draft)
        }
      }
      addToast(
        editingPayment
          ? `Payment receipt ${res.data?.receiptNo || res.data?.paymentNumber || 'updated'} successfully!`
          : `Payment receipt ${res.data?.receiptNo || res.data?.paymentNumber || 'recorded'} successfully!`,
        'success'
      );
      setShowRecordPaymentModal(false);
      setEditingPayment(null);
      setIsEditingPaymentDialog(false);
      setSelectedPayment(null);
      setPaymentForm({
        customerId: '',
        customerName: '',
        invoiceNo: '',
        amount: '',
        paymentMethod: 'Cash',
        paymentDate: formatBusinessDate(),
        status: 'PAID',
        notes: '',
      });
      await Promise.all([loadBackendPayments(), loadBackendAdvances(), loadBackendInvoices()]);
    } catch (err) {
      console.error('Failed to record payment:', err);
      if (err.isUnknownStatus) {
        addToast("We couldn't confirm the payment status. Please check the payment record before trying again.", 'warning');
      } else {
        addToast('Unable to process payment. Please try again.', 'error');
      }
    } finally {
      setIsSavingPayment(false);
    }
  };

  const handleVoidPayment = async (payment) => {
    if(!canEditPayment){addToast('You do not have permission to void payments.','error');return;}
    const entries = Array.isArray(payment.entries) && payment.entries.length > 0
      ? payment.entries.filter((e) => !['VOIDED', 'CANCELLED', 'CANCELED'].includes(String(e.status || '').toUpperCase()))
      : [payment];
    const targetLabel = payment.invoiceNo && payment.invoiceNo !== 'DIRECT'
      ? `payment(s) for invoice ${payment.invoiceNo}`
      : `payment receipt ${payment.receiptNo || payment.paymentNumber}`;
    if (!window.confirm(`Are you sure you want to void ${targetLabel}?`)) {
      return;
    }
    try {
      for (const entry of entries) {
        if (entry.id) {
          await paymentApi.void(entry.id, 'User voided via UI');
        }
      }
      addToast(`${targetLabel} voided successfully!`, 'success');
      await Promise.all([loadBackendPayments(), loadBackendAdvances(), loadBackendInvoices()]);
    } catch (err) {
      console.error('Failed to void payment:', err);
      addToast(err.response?.data?.message || 'Failed to void payment', 'error');
    }
  };

  const matchesPaymentStatus = (rawStatus, filter) => {
    if (filter === 'ALL') return true;
    const status = String(rawStatus || '').toUpperCase();
    if (filter === 'CANCELLED') return status === 'CANCELLED' || status === 'CANCELED' || status === 'VOIDED';
    if (filter === 'PAID') return status === 'PAID' || status === 'COMPLETED';
    if (filter === 'UNPAID') return status === 'UNPAID' || status === 'PENDING';
    if (filter === 'PAID_MORE') return status === 'PAID_MORE' || status === 'OVERPAID';
    if (filter === 'PARTIAL') return status === 'PARTIAL' || status === 'PARTIAL_PAID';
    return status === filter;
  };

  const groupedPayments = useMemo(() => {
    const invoiceByNum = new Map(
      (invoices || []).map((inv) => [String(inv.invoiceNumber || '').trim().toUpperCase(), inv])
    );
    const groups = new Map();
    const result = [];

    for (const p of payments) {
      const invKey = p.invoiceNo && p.invoiceNo !== 'DIRECT' ? String(p.invoiceNo).trim().toUpperCase() : '';
      if (!invKey) {
        result.push({ ...p, entries: [p] });
        continue;
      }
      if (!groups.has(invKey)) {
        groups.set(invKey, []);
        result.push({ _groupKey: invKey });
      }
      groups.get(invKey).push(p);
    }

    return result.map((item) => {
      if (!item._groupKey) return item;
      const entries = groups.get(item._groupKey) || [];
      const active = entries.filter((e) => !['VOIDED', 'CANCELLED', 'CANCELED'].includes(String(e.status || '').toUpperCase()));
      const source = active.length > 0 ? active : entries;
      const primary = source[0] || entries[0];
      const totalAmount = source.reduce((sum, e) => sum + Number(e.amount || 0), 0);
      const latestDate = source.reduce((latest, e) => (!latest || (e.paymentDate && e.paymentDate > latest) ? e.paymentDate : latest), primary.paymentDate);
      const methods = [...new Set(source.map((e) => e.paymentMethod).filter(Boolean))];
      const matchedInv = invoiceByNum.get(item._groupKey);

      let status = 'PAID';
      if (active.length === 0) {
        status = 'CANCELLED';
      } else if (active.every((e) => String(e.status || '').toUpperCase() === 'DRAFT')) {
        status = 'DRAFT';
      } else if (matchedInv) {
        const invPayStatus = String(matchedInv.paymentStatus || '').toUpperCase();
        const prevOut = Number(matchedInv.previousOutstandingBalance || 0) || (matchedInv.carriedOutstandings || []).reduce((s, e) => s + Number(e?.amount ?? e?.currentRemaining ?? 0), 0);
        const carriedAdv = (matchedInv.carriedAdvances || []).reduce((s, e) => s + Number(e?.amount ?? e?.currentRemaining ?? 0), 0);
        const prevAdv = Number(matchedInv.previousAdvanceBalance || 0) || carriedAdv;
        const payable = Math.max(0, Number(matchedInv.netTotal ?? matchedInv.totalAmount ?? 0) + prevOut - prevAdv);
        if (Number(matchedInv.overpaidAmount || 0) > 0 || invPayStatus === 'PAID_MORE' || invPayStatus === 'OVERPAID' || totalAmount > payable + 0.005) {
          status = 'PAID_MORE';
        } else if (Number(matchedInv.balanceAmount || 0) > 0 || invPayStatus === 'PARTIAL' || invPayStatus === 'PARTIAL_PAID') {
          status = 'PARTIAL';
        } else {
          status = 'PAID';
        }
      } else if (active.some((e) => ['PAID_MORE', 'OVERPAID'].includes(String(e.status || '').toUpperCase()))) {
        status = 'PAID_MORE';
      } else if (active.some((e) => ['PARTIAL', 'PARTIAL_PAID'].includes(String(e.status || '').toUpperCase()))) {
        status = 'PARTIAL';
      }

      return {
        ...primary,
        deliveryNumber: primary.deliveryNumber || matchedInv?.deliveryNumber || '',
        amount: totalAmount,
        paymentDate: latestDate,
        paymentMethod: methods.join(', ') || primary.paymentMethod,
        status,
        entries,
      };
    });
  }, [payments, invoices]);

  const filteredPayments = useMemo(() => {
    return groupedPayments.filter((p) => {
      if (paymentMethodFilter !== 'ALL') {
        const entryMatch = (p.entries || []).some((e) => e.paymentMethod === paymentMethodFilter);
        if (p.paymentMethod !== paymentMethodFilter && !entryMatch) return false;
      }
      if (!matchesPaymentStatus(p.status, paymentStatusFilter)) return false;
      if (paymentSearchQuery.trim()) {
        const query = paymentSearchQuery.toLowerCase();
        if (showRecordPaymentModal) {
    return (
      <PaymentEditorWorkspace
        form={paymentForm}
        setForm={setPaymentForm}
        customers={customersList}
        invoices={invoices}
        saving={isSavingPayment}
        onClose={() => setShowRecordPaymentModal(false)}
        onSubmit={handleSavePayment}
      />
    );
  }

  return (
          (p.receiptNo || '').toLowerCase().includes(query) ||
          (p.invoiceNo || '').toLowerCase().includes(query) ||
          (p.deliveryNumber || '').toLowerCase().includes(query) ||
          (p.customerName || '').toLowerCase().includes(query) ||
          (p.entries || []).some((e) =>
            (e.receiptNo || '').toLowerCase().includes(query) ||
            (e.notes || '').toLowerCase().includes(query)
          )
        );
      }
      return true;
    });
  }, [groupedPayments, paymentSearchQuery, paymentMethodFilter, paymentStatusFilter]);

  // -------------------------------------------------------------
  // ACTIONS: ADVANCE PAYMENTS
  // -------------------------------------------------------------
  const handleSaveAdvance = async (e) => {
    e.preventDefault();
    if (isSavingPayment) return;
    if (!advanceForm.customerName || !advanceForm.amount) {
      addToast('Please provide customer name and advance amount', 'error');
      return;
    }
    const amt = parseFloat(advanceForm.amount) || 0;
    setIsSavingPayment(true);
    try {
      const payload = {
        customerId: await resolveCustomerId(advanceForm.customerName),
        customerName: advanceForm.customerName,
        amount: amt,
        paymentMethod: advanceForm.paymentMethod || 'Bank Transfer',
        paymentDate: advanceForm.paymentDate || formatBusinessDate(),
        notes: advanceForm.notes || '',
      };
      const res = await paymentApi.createAdvance(payload);
      const created = res.data?.data || res.data;
      addToast(`Advance deposit voucher ${created?.paymentNumber || created?.receiptNo || 'recorded'} successfully!`, 'success');
      setShowRecordAdvanceModal(false);
      setAdvanceForm({
        customerName: '',
        amount: '',
        paymentMethod: 'Bank Transfer',
        paymentDate: formatBusinessDate(),
        notes: '',
      });
      await loadBackendAdvances();
    } catch (err) {
      console.error('Failed to record advance:', err);
      if (err.isUnknownStatus) {
        addToast("We couldn't confirm the payment status. Please check the payment record before trying again.", 'warning');
      } else {
        addToast('Unable to process payment. Please try again.', 'error');
      }
    } finally {
      setIsSavingPayment(false);
    }
  };

  const activeAdvances = useMemo(() => {
    return advances.filter((a) => {
      if (a.status === 'VOIDED') return false;
      if (a.carriedToInvoiceId || a.carriedToInvoiceNumber) return false;
      return Number(a.balance ?? a.amount ?? 0) > 0;
    });
  }, [advances]);

  const filteredAdvances = useMemo(() => {
    const query = advanceSearchQuery.trim().toLowerCase();
    if (!query) return activeAdvances;
    return activeAdvances.filter((a) => (
      (a.voucherNo || '').toLowerCase().includes(query) ||
      (a.sourceInvoiceNumber || '').toLowerCase().includes(query) ||
      (a.customerName || '').toLowerCase().includes(query) ||
      (a.paymentMethod || '').toLowerCase().includes(query)
    ));
  }, [activeAdvances, advanceSearchQuery]);

  const totalAdvanceBalance = useMemo(
    () => filteredAdvances.reduce((sum, a) => sum + Number(a.balance ?? a.amount ?? 0), 0),
    [filteredAdvances]
  );

  // -------------------------------------------------------------
  // ACTIONS: REFUNDS
  // -------------------------------------------------------------
  const handleSaveRefund = async (e) => {
    e.preventDefault();
    if (isSavingRefund) return;
    if (!refundForm.customerName || !refundForm.amount) {
      addToast('Please provide customer name and refund amount', 'error');
      return;
    }
    const amt = parseFloat(refundForm.amount) || 0;
    if (amt <= 0) {
      addToast('Refund amount must be greater than zero', 'error');
      return;
    }
    setIsSavingRefund(true);
    try {
      const cId = refundForm.customerId || (await resolveCustomerId(refundForm.customerName));
      const payload = {
        customerId: cId,
        customerName: refundForm.customerName,
        amount: amt,
        paymentMethod: refundForm.paymentMethod || 'Cash',
        paymentDate: refundForm.paymentDate || formatBusinessDate(),
        referenceNumber: refundForm.referenceNumber || (refundForm.advanceVoucherId ? `Adv: ${refundForm.advanceVoucherId}` : ''),
        notes: refundForm.notes || 'Customer refund for advance / invoice return',
      };
      const res = await paymentApi.createRefund(payload);
      const created = res.data?.data || res.data;
      addToast(`Customer refund ${created?.paymentNumber || created?.receiptNo || 'voucher'} processed successfully!`, 'success');
      setShowRecordRefundModal(false);
      setRefundForm({
        customerId: '',
        customerName: '',
        advanceVoucherId: '',
        amount: '',
        paymentMethod: 'Cash',
        paymentDate: formatBusinessDate(),
        referenceNumber: '',
        notes: '',
      });
      await Promise.all([loadBackendRefunds(), loadBackendAdvances(), loadBackendPayments()]);
    } catch (err) {
      console.error('Failed to process refund:', err);
      addToast(err.response?.data?.message || err.message || 'Unable to process refund. Please try again.', 'error');
    } finally {
      setIsSavingRefund(false);
    }
  };

  const handleVoidRefund = async (refund) => {
    if (!canEditPayment) {
      addToast('You do not have permission to void refunds.', 'error');
      return;
    }
    if (!window.confirm(`Are you sure you want to void refund voucher ${refund.refundNo || refund.paymentNumber}?`)) {
      return;
    }
    try {
      if (refund.id) {
        await paymentApi.void(refund.id, 'User voided via UI');
      }
      addToast(`Refund ${refund.refundNo || refund.paymentNumber} voided successfully!`, 'success');
      await Promise.all([loadBackendRefunds(), loadBackendAdvances(), loadBackendPayments()]);
    } catch (err) {
      console.error('Failed to void refund:', err);
      addToast(err.response?.data?.message || 'Failed to void refund', 'error');
    }
  };

  const filteredRefunds = useMemo(() => {
    return refunds.filter((r) => {
      if (refundMethodFilter !== 'ALL' && r.paymentMethod !== refundMethodFilter) return false;
      if (refundSearchQuery.trim()) {
        const query = refundSearchQuery.toLowerCase();
        if (showRecordPaymentModal) {
    return (
      <PaymentEditorWorkspace
        form={paymentForm}
        setForm={setPaymentForm}
        customers={customersList}
        invoices={invoices}
        saving={isSavingPayment}
        onClose={() => setShowRecordPaymentModal(false)}
        onSubmit={handleSavePayment}
      />
    );
  }

  return (
          (r.refundNo || '').toLowerCase().includes(query) ||
          (r.customerName || '').toLowerCase().includes(query) ||
          (r.referenceNumber || '').toLowerCase().includes(query) ||
          (r.notes || '').toLowerCase().includes(query)
        );
      }
      return true;
    });
  }, [refunds, refundSearchQuery, refundMethodFilter]);

  // -------------------------------------------------------------
  // ACTIONS: OUTSTANDING BALANCE
  // -------------------------------------------------------------
  const activeOutstandingInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      const bal = Number(inv.balanceAmount || 0);
      if (inv.deliveryStatus !== 'DELIVERED' || bal <= 0 || !['COMPLETED', 'PARTIAL', 'PAID'].includes(inv.status)) return false;
      if (inv.carriedToInvoiceId || inv.carriedToInvoiceNumber) return false;
      return true;
    });
  }, [invoices]);

  const outstandingInvoices = useMemo(() => {
    const q = outstandingSearchQuery.trim().toLowerCase();
    if (!q) return activeOutstandingInvoices;
    return activeOutstandingInvoices.filter((inv) => {
      const num = (inv.invoiceNumber || '').toLowerCase();
      const cust = (inv.customerName || '').toLowerCase();
      const method = (inv.paymentMethod || '').toLowerCase();
      return num.includes(q) || cust.includes(q) || method.includes(q);
    });
  }, [activeOutstandingInvoices, outstandingSearchQuery]);

  const totalOutstandingBalance = useMemo(
    () => outstandingInvoices.reduce((sum, inv) => sum + Number(inv.balanceAmount || 0), 0),
    [outstandingInvoices]
  );

  const selectedInvoiceItems = useMemo(() => {
    if (!selectedInvoice) return [];
    if (Array.isArray(selectedInvoice.items) && selectedInvoice.items.length > 0) {
      return selectedInvoice.items;
    }
    return [];
  }, [selectedInvoice]);

  const paymentModalInvoice = useMemo(() => {
    const num = String(paymentForm.invoiceNo || '').trim().toLowerCase();
    if (!num) return null;
    return invoices.find((inv) => (inv.invoiceNumber || '').toLowerCase() === num) || null;
  }, [invoices, paymentForm.invoiceNo]);

  if (showRecordPaymentModal) {
    return (
      <PaymentEditorWorkspace
        form={paymentForm}
        setForm={setPaymentForm}
        customers={customersList}
        invoices={invoices}
        editing={Boolean(editingPayment)}
        saving={isSavingPayment}
        onClose={() => { setShowRecordPaymentModal(false); setEditingPayment(null); }}
        onSubmit={handleSavePayment}
      />
    );
  }

  if (showRecordRefundModal) {
    return (
      <RefundEditorWorkspace
        form={refundForm}
        setForm={setRefundForm}
        customers={customersList}
        saving={isSavingRefund}
        onClose={() => setShowRecordRefundModal(false)}
        onSubmit={handleSaveRefund}
      />
    );
  }

  return (
    <div ref={directoryRef} className="erp-page"
      style={{
        display: 'flex',
        flex: 1,
        minHeight: 0,
        width: '100%',
        maxWidth: '100%',
        boxSizing: 'border-box',
        padding: '24px',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {/* Page Header (Sticky at top) */}
      <div className="erp-page-header"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '16px',
          flexWrap: 'wrap',
          flexShrink: 0,
        }}
      >
        <div>
          <h1 className="erp-page-title"

          >
            Payment Management
          </h1>
          <p className="erp-page-description">
            Track customer payments, advance balances, outstanding balances, and receipt settlements.
          </p>
        </div>

        {(currentTab === 'outstanding-payments' || currentTab === 'advance-payments') && (() => {
          const isOutstanding = currentTab === 'outstanding-payments';
          const totalValue = isOutstanding ? totalOutstandingBalance : totalAdvanceBalance;
          const recordCount = isOutstanding ? outstandingInvoices.length : filteredAdvances.length;
          const hasSearch = Boolean((isOutstanding ? outstandingSearchQuery : advanceSearchQuery).trim());
          const accent = isOutstanding ? '#dc2626' : '#059669';
          const borderColor = isOutstanding ? '#fecaca' : '#bbf7d0';
          const unitLabel = isOutstanding
            ? (recordCount === 1 ? 'Invoice' : 'Invoices')
            : (recordCount === 1 ? 'Advance' : 'Advances');
          return (
            <div
              className="payment-balance-summary-card"
              role="region"
              aria-label={isOutstanding ? 'Total outstanding balance' : 'Total advance balance'}
              style={{
                backgroundColor: '#ffffff',
                border: `1px solid ${borderColor}`,
                borderLeft: `3px solid ${accent}`,
                borderRadius: '8px',
                padding: '10px 16px',
                minWidth: '230px',
                display: 'flex',
                flexDirection: 'column',
                gap: '2px',
                boxSizing: 'border-box',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                <span style={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#64748b' }}>
                  {isOutstanding ? 'Total Outstanding Balance' : 'Total Advance Balance'}
                </span>
                <span style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', whiteSpace: 'nowrap' }}>
                  {hasSearch ? `Filtered · ${recordCount} ${unitLabel}` : `${recordCount} ${unitLabel}`}
                </span>
              </div>
              <strong style={{ fontSize: '1.18rem', fontWeight: 800, color: accent, fontVariantNumeric: 'tabular-nums', lineHeight: 1.25 }}>
                LKR {Number(totalValue || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </strong>
            </div>
          );
        })()}
      </div>

      {/* Sub-Tabs Navigation Bar */}
      <ErpTabs module="payments"
        style={{
          display: 'flex',
          alignItems: 'center',
          borderBottom: '1px solid #e2e8f0',
          flexShrink: 0,
        }}
      >
        {PAYMENT_TABS.map((tab) => {
          const isActive = currentTab === tab.id;
          const IconComponent = tab.icon;
          if (showRecordPaymentModal) {
    return (
      <PaymentEditorWorkspace
        form={paymentForm}
        setForm={setPaymentForm}
        customers={customersList}
        invoices={invoices}
        saving={isSavingPayment}
        onClose={() => setShowRecordPaymentModal(false)}
        onSubmit={handleSavePayment}
      />
    );
  }

  return (
            <ErpTab tabId={tab.id} data-active={isActive} aria-pressed={isActive}
              key={tab.id}
              type="button"
              onClick={() => handleTabClick(tab.id)}



            >
              <IconComponent size={16} />
              {tab.label}
            </ErpTab>
          );
        })}
      </ErpTabs>

      {!canViewCurrentTab && (
        <NoPermissionState pageName={currentTabLabel} />
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 1: PAYMENTS (Customer Payments & Receipts) */}
      {/* ------------------------------------------------------------- */}
      {canViewCurrentTab && currentTab === 'payments' && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: '16px', overflow: 'hidden' }}>
          <EmployeeDirectoryToolbar
            value={paymentSearchQuery}
            onChange={(e) => setPaymentSearchQuery(e.target.value)}
            onClear={() => setPaymentSearchQuery('')}
            placeholder="Search payments by receipt #, invoice #, or customer name..."
            ariaLabel="Search payments"
            searchSibling={
              <button
                type="button"
                aria-disabled={!canPerformAction(user, 'payments', 'create') || undefined}
                className={`btn btn-primary erp-button erp-button-primary${!canPerformAction(user, 'payments', 'create') ? ' erp-action-restricted' : ''}`}
                onClick={() => guardAction(canPerformAction(user, 'payments', 'create'), { action: 'record a new payment', moduleName: 'Payments', permission: 'PAYMENT_CREATE' }, () => {
                  setPaymentForm({
                    customerName: '',
                    invoiceNo: '',
                    amount: '',
                    paymentMethod: 'Cash',
                    paymentDate: formatBusinessDate(),
                    notes: '',
                  });
                  setShowRecordPaymentModal(true);
                })}
                style={{ height: '38px', padding: '0 16px', gap: '6px', whiteSpace: 'nowrap', flexShrink: 0 }}
              >
                <Plus size={17} /> New Payment
              </button>
            }
            controls={<>
              <FilterSelect value={paymentMethodFilter} onChange={(e) => setPaymentMethodFilter(e.target.value)} aria-label="Payment method filter" style={{ width: 150 }}>
                <option value="ALL">All Methods</option>
                <option value="Cash">Cash</option>
                <option value="Cheque">Cheque</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </FilterSelect>
              <FilterSelect value={paymentStatusFilter} onChange={(e) => setPaymentStatusFilter(e.target.value)} aria-label="Payment status filter" style={{ width: 150 }}>
                <option value="ALL">All Statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="CANCELLED">Cancelled</option>
                <option value="PAID">Paid</option>
                <option value="PAID_MORE">Overpaid</option>
                <option value="PARTIAL">Partial Paid</option>
              </FilterSelect>
              {(paymentSearchQuery || paymentMethodFilter !== 'ALL' || paymentStatusFilter !== 'ALL') && (
                <button
                  type="button"
                  className="erp-button"
                  style={{
                    height: '38px',
                    padding: '0 12px',
                    border: '1px solid #e2e8f0',
                    backgroundColor: '#f1f5f9',
                    color: '#64748b',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    boxSizing: 'border-box',
                  }}
                  onClick={() => {
                    setPaymentSearchQuery('');
                    setPaymentMethodFilter('ALL');
                    setPaymentStatusFilter('ALL');
                  }}
                  title="Reset filters"
                >
                  <X size={13} /> Reset
                </button>
              )}
            </>}
            onPrint={() => printCurrentDirectory(directoryRef.current, 'Payments Directory')}
            onRefresh={() => loadBackendPayments({ manual: true })}
            loading={loadingPayments}
            printTitle="Print Payments (A4)"
            refreshTitle="Refresh payment records"
          />

          {/* Table Container */}
          <div className="erp-table-frame"
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              width: '100%',
              maxWidth: '100%',
              boxSizing: 'border-box',
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <div className="erp-table-scroll" style={{ width: '100%', maxWidth: '100%', overflowY: 'auto', overflowX: 'auto', flex: 1, minHeight: 0 }}>
              <table className={`erp-table${!filteredPayments.length ? ' sales-table-is-empty' : ''}`} style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 'var(--erp-text-field)' }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#fafbfc' }}>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>RECEIPT #</th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>INVOICE #</th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>CUSTOMER</th>
                    <th className="erp-table-heading" style={{ textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>AMOUNT PAID</th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>DATE</th>
                    <th className="erp-table-heading" style={{ textAlign: 'center', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>STATUS</th>
                    <th className="erp-table-heading erp-table-actions" style={{ textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPayments.map((p) => {
                    const matchedCustomer = customersList.find(
                      (c) => (p.customerId && String(c.id) === String(p.customerId)) || (p.customerName && c.name?.toLowerCase() === p.customerName.toLowerCase())
                    );
                    const customerAddress = p.customerAddress || matchedCustomer?.address || matchedCustomer?.billingAddress || matchedCustomer?.city || '';
                    return (
                    <tr
                      key={p.id}
                      onClick={() => {
                        setEditingPayment(null);
                        setIsEditingPaymentDialog(false);
                        setSelectedPayment(p);
                      }}
                      style={{ borderBottom: '1px solid #f1f5f9', transition: 'background-color 0.15s ease', cursor: 'pointer' }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <td className="erp-table-cell erp-table-code" style={{ fontWeight: 700, color: '#0284c7', fontFamily: 'monospace' }}>
                        {p.receiptNo}
                      </td>
                      <td className="erp-table-cell erp-table-code" style={{ fontWeight: 600, color: '#475569', fontFamily: 'monospace' }}>
                        {p.invoiceNo}
                      </td>
                      <td className="erp-table-cell" style={{ color: '#0f172a' }}>
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>{p.customerName}</div>
                        {customerAddress ? (
                          <div style={{ fontSize: 'var(--erp-text-small)', color: '#64748b', marginTop: '2px' }}>
                            {customerAddress}
                          </div>
                        ) : null}
                      </td>
                      <td className="erp-table-cell" style={{ textAlign: 'right', fontWeight: 700, color: '#16a34a', fontFamily: 'monospace' }}>
                        LKR {Number(p.amount || 0).toFixed(2)}
                      </td>
                      <td className="erp-table-cell" style={{ color: '#64748b' }}>
                        {p.paymentDate ? new Date(p.paymentDate).toLocaleDateString() : '—'}
                      </td>
                      <td className="erp-table-cell" style={{ textAlign: 'center' }}>
                        <StatusBadge status={p.status} />
                      </td>
                      <td className="erp-table-cell erp-table-actions" onClick={(e) => e.stopPropagation()}>
                        <div className="erp-row-actions">
                          {canEditPayment && !['VOIDED', 'CANCELLED', 'CANCELED'].includes(String(p.status || '').toUpperCase()) && (
                            <button aria-label="Edit Payment"
                              type="button"
                              className="erp-table-icon-action"
                              onClick={() => {
                                const targetEntry = (p.entries && p.entries[0]) || p;
                                setEditingPayment(targetEntry);
                                setPaymentForm({
                                  customerId: matchedCustomer ? String(matchedCustomer.id) : (targetEntry.customerId ? String(targetEntry.customerId) : ''),
                                  customerName: targetEntry.customerName || '',
                                  invoiceNo: targetEntry.invoiceNo === 'DIRECT' ? '' : (targetEntry.invoiceNo || ''),
                                  amount: String(targetEntry.amount || ''),
                                  paymentMethod: targetEntry.paymentMethod === 'BANK_TRANSFER' ? 'Bank Transfer' : targetEntry.paymentMethod === 'CHEQUE' ? 'Cheque' : targetEntry.paymentMethod === 'CASH' ? 'Cash' : (targetEntry.paymentMethod || 'Cash'),
                                  paymentDate: targetEntry.paymentDate || formatBusinessDate(),
                                  status: targetEntry.status || 'PAID',
                                  notes: targetEntry.notes || '',
                                });
                                setSelectedPayment(p);
                                setIsEditingPaymentDialog(true);
                              }}
                              title="Edit Payment"
                            ><Edit2 size={13} /></button>
                          )}
                          <button aria-label="Print Receipt"
                            type="button"
                            className="erp-table-icon-action"
                            onClick={(event) => printDirectoryRow(event, `Payment Receipt - ${p.receiptNo}`)}
                            title="Print Receipt (A4)"
                          ><Printer size={13} /></button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                  {filteredPayments.length === 0 && (
                    <SalesTableEmptyState
                      colSpan={7}
                      title={payments.length ? 'No Payments Match Your Filters' : 'No Payment Receipts Found'}
                      description={
                        payments.length
                          ? 'Try a different search or clear the filters to see more payments.'
                          : 'Click + New Payment to record a customer invoice payment receipt.'
                      }
                    />
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 2: ADVANCE BALANCE (Unattached Customer Advances) */}
      {/* ------------------------------------------------------------- */}
      {canViewCurrentTab && currentTab === 'advance-payments' && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: '16px', overflow: 'hidden' }}>
          <EmployeeDirectoryToolbar
            value={advanceSearchQuery}
            onChange={(e) => setAdvanceSearchQuery(e.target.value)}
            onClear={() => setAdvanceSearchQuery('')}
            placeholder="Search advance balance by invoice #, voucher #, customer, or payment method..."
            ariaLabel="Search advance balance"
            controls={advanceSearchQuery ? (
              <button
                type="button"
                className="erp-button"
                style={{
                  height: '38px',
                  padding: '0 12px',
                  border: '1px solid #e2e8f0',
                  backgroundColor: '#f1f5f9',
                  color: '#64748b',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  boxSizing: 'border-box',
                }}
                onClick={() => setAdvanceSearchQuery('')}
                title="Reset filters"
              >
                <X size={13} /> Reset
              </button>
            ) : null}
            onPrint={() => printCurrentDirectory(directoryRef.current, 'Advance Balance Directory')}
            onRefresh={() => loadBackendAdvances({ manual: true })}
            loading={loadingAdvances}
            printTitle="Print Advance Balance (A4)"
            refreshTitle="Refresh advance balance records"
          />

          {/* Table Container */}
          <div className="erp-table-frame"
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              width: '100%',
              maxWidth: '100%',
              boxSizing: 'border-box',
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <div className="erp-table-scroll" style={{ width: '100%', maxWidth: '100%', overflowY: 'auto', overflowX: 'auto', flex: 1, minHeight: 0 }}>
              <table className={`erp-table${!filteredAdvances.length ? ' sales-table-is-empty' : ''}`} style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 'var(--erp-text-field)' }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#fafbfc' }}>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>INVOICE #</th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>CUSTOMER</th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>DATE</th>
                    <th className="erp-table-heading" style={{ textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>TOTAL ADVANCE</th>
                    <th className="erp-table-heading" style={{ textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>AVAILABLE CREDIT</th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>METHOD</th>
                    <th className="erp-table-heading" style={{ textAlign: 'center', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>STATUS</th>
                    <th className="erp-table-heading erp-table-actions" style={{ textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAdvances.map((a) => (
                    <tr
                      key={a.id}
                      onClick={() => setSelectedAdvance(a)}
                      style={{ borderBottom: '1px solid #f1f5f9', transition: 'background-color 0.15s ease', cursor: 'pointer' }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <td className="erp-table-cell erp-table-code" style={{ fontWeight: 600, color: '#475569', fontFamily: 'monospace' }}>
                        {a.sourceInvoiceNumber || a.carriedToInvoiceNumber || 'DIRECT'}
                        {a.sourceInvoiceNumber && a.sourceInvoiceDate && (
                          <div style={{ fontSize: '11px', fontWeight: 500, color: '#64748b', fontFamily: 'inherit', marginTop: '2px' }}>
                            {a.sourceInvoiceDate}
                          </div>
                        )}
                      </td>
                      <td className="erp-table-cell" style={{ fontWeight: 600, color: '#0f172a' }}>{a.customerName}</td>
                      <td className="erp-table-cell" style={{ color: '#64748b' }}>
                        {a.date ? new Date(a.date).toLocaleDateString() : '—'}
                      </td>
                      <td className="erp-table-cell" style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'monospace' }}>
                        LKR {Number(a.amount || 0).toFixed(2)}
                      </td>
                      <td className="erp-table-cell" style={{ textAlign: 'right', fontWeight: 700, color: '#059669', fontFamily: 'monospace' }}>
                        LKR {Number(a.balance || 0).toFixed(2)}
                      </td>
                      <td className="erp-table-cell" style={{ color: '#334155' }}>{a.paymentMethod}</td>
                      <td className="erp-table-cell" style={{ textAlign: 'center' }}>
                        <StatusBadge status="AVAILABLE" label="Available" />
                      </td>
                      <td className="erp-table-cell erp-table-actions" onClick={(e) => e.stopPropagation()}>
                        <div className="erp-row-actions">
                          <button aria-label="Print Advance Voucher"
                            type="button"
                            className="erp-table-icon-action"
                            onClick={() => {
                              addToast(`Advance deposit voucher ${a.voucherNo} preview printed`, 'info');
                              window.print();
                            }}
                            title="Print Advance Voucher"
                          ><Printer size={13} /></button>
                          <button aria-label="Refund Advance Deposit"
                            type="button"
                            data-tone="danger"
                            className="erp-table-icon-action"
                            onClick={() => {
                              setRefundForm({
                                customerId: a.customerId || '',
                                customerName: a.customerName || '',
                                advanceVoucherId: a.voucherNo || a.paymentNumber || '',
                                amount: String(a.balance ?? a.amount ?? ''),
                                paymentMethod: 'Cash',
                                paymentDate: formatBusinessDate(),
                                referenceNumber: a.voucherNo || a.paymentNumber || '',
                                notes: `Refund payout for advance voucher ${a.voucherNo}`,
                              });
                              setShowRecordRefundModal(true);
                            }}
                            title="Issue refund from this customer advance deposit"
                          ><RotateCcw size={13} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredAdvances.length === 0 && (
                    <SalesTableEmptyState
                      colSpan={8}
                      title={activeAdvances.length ? 'No Advance Balances Match Your Search' : 'No Advance Balances Found'}
                      description={
                        activeAdvances.length
                          ? 'Try a different customer or invoice search to see available advance balances.'
                          : 'No unapplied customer advance balances are currently available.'
                      }
                    />
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 3: REFUNDS (Customer Advance & Invoice Return Refunds) */}
      {/* ------------------------------------------------------------- */}
      {canViewCurrentTab && currentTab === 'refunds' && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: '16px', overflow: 'hidden' }}>
          <EmployeeDirectoryToolbar
            value={refundSearchQuery}
            onChange={(e) => setRefundSearchQuery(e.target.value)}
            onClear={() => setRefundSearchQuery('')}
            placeholder="Search refunds by voucher #, customer, or reference number..."
            ariaLabel="Search refunds"
            searchSibling={
              <button
                type="button"
                aria-disabled={!canPerformAction(user, 'payments', 'create') || undefined}
                className={`btn btn-primary erp-button erp-button-primary${!canPerformAction(user, 'payments', 'create') ? ' erp-action-restricted' : ''}`}
                onClick={() => guardAction(canPerformAction(user, 'payments', 'create'), { action: 'process customer refunds', moduleName: 'Payments', permission: 'PAYMENT_CREATE' }, () => {
                  setRefundForm({
                    customerId: '',
                    customerName: '',
                    advanceVoucherId: '',
                    amount: '',
                    paymentMethod: 'Cash',
                    paymentDate: formatBusinessDate(),
                    referenceNumber: '',
                    notes: '',
                  });
                  setShowRecordRefundModal(true);
                })}
                style={{ height: '38px', padding: '0 16px', gap: '6px', whiteSpace: 'nowrap', flexShrink: 0, backgroundColor: '#dc2626', borderColor: '#b91c1c' }}
              >
                <RotateCcw size={17} /> Process Refund
              </button>
            }
            controls={<>
              <FilterSelect value={refundMethodFilter} onChange={(e) => setRefundMethodFilter(e.target.value)} aria-label="Refund method filter" style={{ width: 150 }}>
                <option value="ALL">All Methods</option>
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cheque">Cheque</option>
                <option value="Online">Online</option>
              </FilterSelect>
              {(refundSearchQuery || refundMethodFilter !== 'ALL') && (
                <button
                  type="button"
                  className="erp-button"
                  style={{
                    height: '38px',
                    padding: '0 12px',
                    border: '1px solid #e2e8f0',
                    backgroundColor: '#f1f5f9',
                    color: '#64748b',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    boxSizing: 'border-box',
                  }}
                  onClick={() => {
                    setRefundSearchQuery('');
                    setRefundMethodFilter('ALL');
                  }}
                  title="Reset filters"
                >
                  <X size={13} /> Reset
                </button>
              )}
            </>}
            onPrint={() => printCurrentDirectory(directoryRef.current, 'Refunds Directory')}
            onRefresh={() => loadBackendRefunds({ manual: true })}
            loading={loadingRefunds}
            printTitle="Print Refunds (A4)"
            refreshTitle="Refresh refund records"
          />

          {/* Table Container */}
          <div className="erp-table-frame"
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              width: '100%',
              maxWidth: '100%',
              boxSizing: 'border-box',
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <div className="erp-table-scroll" style={{ width: '100%', maxWidth: '100%', overflowY: 'auto', overflowX: 'auto', flex: 1, minHeight: 0 }}>
              <table className={`erp-table${!filteredRefunds.length ? ' sales-table-is-empty' : ''}`} style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 'var(--erp-text-field)' }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#fafbfc' }}>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>REFUND VOUCHER #</th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>CUSTOMER</th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>DATE</th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>SOURCE / REFERENCE</th>
                    <th className="erp-table-heading" style={{ textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>REFUND AMOUNT</th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>METHOD</th>
                    <th className="erp-table-heading" style={{ textAlign: 'center', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>STATUS</th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>NOTES / REASON</th>
                    <th className="erp-table-heading erp-table-actions" style={{ textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRefunds.map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => setSelectedRefund(r)}
                      style={{ borderBottom: '1px solid #f1f5f9', transition: 'background-color 0.15s ease', cursor: 'pointer' }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <td className="erp-table-cell erp-table-code" style={{ fontWeight: 700, color: '#dc2626', fontFamily: 'monospace' }}>
                        {r.refundNo}
                      </td>
                      <td className="erp-table-cell" style={{ fontWeight: 600, color: '#0f172a' }}>{r.customerName}</td>
                      <td className="erp-table-cell" style={{ color: '#64748b' }}>
                        {r.paymentDate ? new Date(r.paymentDate).toLocaleDateString() : '—'}
                      </td>
                      <td className="erp-table-cell" style={{ color: '#334155', fontFamily: 'monospace', fontSize: 'var(--erp-text-small)' }}>
                        {r.referenceNumber || 'Direct Refund'}
                      </td>
                      <td className="erp-table-cell" style={{ textAlign: 'right', fontWeight: 800, color: '#dc2626', fontFamily: 'monospace' }}>
                        LKR {Number(r.amount || 0).toFixed(2)}
                      </td>
                      <td className="erp-table-cell" style={{ color: '#334155' }}>{r.paymentMethod}</td>
                      <td className="erp-table-cell" style={{ textAlign: 'center' }}>
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="erp-table-cell" style={{ color: '#64748b', fontSize: 'var(--erp-text-small)', maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.notes}>
                        {r.notes || '—'}
                      </td>
                      <td className="erp-table-cell erp-table-actions" onClick={(e) => e.stopPropagation()}>
                        <div className="erp-row-actions">
                          <button aria-label="Print Refund Voucher"
                            type="button"
                            className="erp-table-icon-action"
                            onClick={() => {
                              addToast(`Refund voucher ${r.refundNo} preview printed`, 'info');
                              window.print();
                            }}
                            title="Print Refund Voucher"
                          ><Printer size={13} /></button>
                          {r.status !== 'VOIDED' && canEditPayment && (
                            <button aria-label="Void Refund"
                              type="button"
                              data-tone="danger"
                              className="erp-table-icon-action"
                              onClick={() => handleVoidRefund(r)}
                              title="Void Refund Voucher"
                            ><X size={13} /></button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredRefunds.length === 0 && (
                    <SalesTableEmptyState
                      colSpan={9}
                      title={refunds.length ? 'No Refunds Match Your Filters' : 'No Customer Refunds Found'}
                      description={
                        loadingRefunds
                          ? 'Loading customer refunds...'
                          : refunds.length
                          ? 'Try a different search or clear the filters to see more refunds.'
                          : 'Customer refund records will appear here.'
                      }
                    />
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 3: OUTSTANDING BALANCE (Unattached Unsettled / Partial Invoices) */}
      {/* ------------------------------------------------------------- */}
      {canViewCurrentTab && currentTab === 'outstanding-payments' && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: '16px', overflow: 'hidden' }}>
          <EmployeeDirectoryToolbar
            value={outstandingSearchQuery}
            onChange={(e) => setOutstandingSearchQuery(e.target.value)}
            onClear={() => setOutstandingSearchQuery('')}
            placeholder="Search outstanding balance by invoice #, customer, or payment method..."
            ariaLabel="Search outstanding balance"
            controls={outstandingSearchQuery ? (
              <button
                type="button"
                className="erp-button"
                style={{
                  height: '38px',
                  padding: '0 12px',
                  border: '1px solid #e2e8f0',
                  backgroundColor: '#f1f5f9',
                  color: '#64748b',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  boxSizing: 'border-box',
                }}
                onClick={() => setOutstandingSearchQuery('')}
                title="Reset filters"
              >
                <X size={13} /> Reset
              </button>
            ) : null}
            onPrint={() => printCurrentDirectory(directoryRef.current, 'Outstanding Balance Directory')}
            onRefresh={() => loadBackendInvoices({ manual: true })}
            loading={loadingInvoices}
            printTitle="Print Outstanding Balance (A4)"
            refreshTitle="Refresh outstanding balance records"
          />

          {/* Table Container */}
          <div className="erp-table-frame"
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              width: '100%',
              maxWidth: '100%',
              boxSizing: 'border-box',
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <div className="erp-table-scroll" style={{ width: '100%', maxWidth: '100%', overflowY: 'auto', overflowX: 'auto', flex: 1, minHeight: 0 }}>
              <table className={`erp-table${!outstandingInvoices.length ? ' sales-table-is-empty' : ''}`} style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 'var(--erp-text-field)' }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#fafbfc' }}>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>INVOICE #</th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>CUSTOMER</th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>DATE</th>
                    <th className="erp-table-heading" style={{ textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>INVOICE TOTAL</th>
                    <th className="erp-table-heading" style={{ textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>PAID TOWARD INVOICE</th>
                    <th className="erp-table-heading" style={{ textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>INVOICE BALANCE</th>
                    <th className="erp-table-heading" style={{ textAlign: 'center', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>STATUS</th>
                    <th className="erp-table-heading erp-table-actions" style={{ textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {outstandingInvoices.length === 0 ? (
                    <SalesTableEmptyState
                      colSpan={8}
                      title={activeOutstandingInvoices.length ? 'No Outstanding Balances Match Your Search' : 'No Outstanding Balances'}
                      description={
                        activeOutstandingInvoices.length
                          ? 'Try a different customer or invoice search to see outstanding balances.'
                          : 'All delivered customer invoices have been settled or carried forward.'
                      }
                    />
                  ) : (
                    outstandingInvoices.map((inv) => (
                      <tr
                        key={inv.id}
                        style={{ borderBottom: '1px solid #f1f5f9', transition: 'background-color 0.15s ease' }}
                        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                      >
                        <td className="erp-table-cell erp-table-code" style={{ fontWeight: 700, color: '#0284c7', fontFamily: 'monospace' }}>
                          {inv.invoiceNumber}
                        </td>
                        <td className="erp-table-cell" style={{ fontWeight: 600, color: '#0f172a' }}>
                          {inv.customerName}
                        </td>
                        <td className="erp-table-cell" style={{ color: '#64748b' }}>
                          {inv.displayDate || inv.invoiceDate}
                        </td>
                        <td className="erp-table-cell" style={{ textAlign: 'right', fontWeight: 600, color: '#0f172a', fontFamily: 'monospace' }}>
                          Rs. {invoiceTotal(inv).toFixed(2)}
                        </td>
                        <td className="erp-table-cell" style={{ textAlign: 'right', fontWeight: 600, color: '#16a34a', fontFamily: 'monospace' }}>
                          Rs. {Number(inv.paidAmount || 0).toFixed(2)}
                        </td>
                        <td className="erp-table-cell" style={{ textAlign: 'right', fontWeight: 800, color: '#dc2626', fontFamily: 'monospace' }}>
                          Rs. {Number(inv.balanceAmount || 0).toFixed(2)}
                        </td>
                        <td className="erp-table-cell" style={{ textAlign: 'center' }}>
                          <StatusBadge status={outstandingPaymentStatus(inv)} />
                        </td>
                        <td className="erp-table-cell erp-table-actions" onClick={(e) => e.stopPropagation()}>
                          <div className="erp-row-actions">
                            <button aria-label="Record payment against this invoice" className="erp-table-icon-action"
                              type="button"
                              onClick={() => {
                                setPaymentForm({
                                  customerId: inv.customerId ? String(inv.customerId) : '',
                                  customerName: inv.customerName,
                                  invoiceNo: inv.invoiceNumber,
                                  amount: String(inv.balanceAmount || ''),
                                  paymentMethod: 'Cash',
                                  paymentDate: formatBusinessDate(),
                                  status: 'PAID',
                                  notes: `Settlement for invoice ${inv.invoiceNumber}`,
                                });
                                setShowRecordPaymentModal(true);
                              }}
                              title="Record payment against this invoice"
                            ><Plus size={13} /></button>
                            <button aria-label="View invoice details"
                              type="button"
                              className="erp-table-icon-action"
                              onClick={async () => {
                                try {
                                  const res = await salesApi.getById(inv.id);
                                  setSelectedInvoice({ ...inv, ...(res.data?.data || res.data) });
                                } catch {
                                  setSelectedInvoice(inv);
                                }
                              }}
                              style={{ padding: '4px 7px' }}
                              title="View invoice details"
                            >
                              <Eye size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: Record Advance Payment */}
      {/* ------------------------------------------------------------- */}
      {showRecordAdvanceModal && (
        <div
          className="modal-backdrop"
          style={{ padding: '12px', zIndex: 1100, overflowY: 'auto' }}
        >
          <div
            className="glass-modal"
            style={{
              width: '100%',
              maxWidth: '480px',
              padding: '24px',
              borderRadius: '12px',
              backgroundColor: '#ffffff',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid #e2e8f0', paddingBottom: '10px' }}>
              <h3 style={{ margin: 0, fontSize: 'var(--erp-text-section)', color: '#0f172a', fontWeight: 800 }}>Record Advance Payment</h3>
              <button
                type="button"
                onClick={() => setShowRecordAdvanceModal(false)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveAdvance} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: 'var(--erp-text-small)', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Voucher #</label>
                  <input className="erp-field"
                    type="text"
                    readOnly
                    value="[Auto-generated by backend]"
                    style={{ width: '100%', padding: '8px 10px', border: '1px solid #e2e8f0', backgroundColor: '#f8fafc', color: '#64748b', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 'var(--erp-text-small)', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Date</label>
                  <input className="erp-field"
                    type="date"
                    value={advanceForm.paymentDate}
                    onChange={(e) => setAdvanceForm({ ...advanceForm, paymentDate: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 'var(--erp-text-small)', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Customer Name *</label>
                <input className="erp-field"
                  type="text"
                  required
                  placeholder="e.g. Apex Engineering Ltd"
                  value={advanceForm.customerName}
                  onChange={(e) => setAdvanceForm({ ...advanceForm, customerName: e.target.value })}
                  style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: 'var(--erp-text-small)', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Advance Amount (LKR) *</label>
                  <input className="erp-field"
                    type="number"
                    step="0.01"
                    required
                    placeholder="0.00"
                    value={advanceForm.amount}
                    onChange={(e) => setAdvanceForm({ ...advanceForm, amount: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', fontWeight: 700, boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 'var(--erp-text-small)', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Payment Method</label>
                  <select className="erp-field"
                    value={advanceForm.paymentMethod}
                    onChange={(e) => setAdvanceForm({ ...advanceForm, paymentMethod: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                  >
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cash">Cash</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Credit Card">Credit Card</option>
                  </select>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 'var(--erp-text-small)', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Notes / Remarks</label>
                <textarea className="erp-field"
                  rows={2}
                  placeholder="Deposit notes / project reference..."
                  value={advanceForm.notes}
                  onChange={(e) => setAdvanceForm({ ...advanceForm, notes: e.target.value })}
                  style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ marginTop: '12px', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn-glass erp-button"
                  onClick={() => setShowRecordAdvanceModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary erp-button erp-button-primary"
                  style={{ borderColor: '#0284c7' }}
                >
                  Save Advance Voucher
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedPayment && (() => {
        const matchedCustomer = customersList.find(
          (c) => (selectedPayment.customerId && String(c.id) === String(selectedPayment.customerId))
            || (selectedPayment.customerName && c.name?.toLowerCase() === selectedPayment.customerName.toLowerCase())
        );
        const customerAddress = selectedPayment.customerAddress
          || matchedCustomer?.address
          || matchedCustomer?.billingAddress
          || matchedCustomer?.city
          || '';
        return (
          <PaymentDetailsDialog
            payment={selectedPayment}
            customerAddress={customerAddress}
            isEditing={isEditingPaymentDialog}
            form={paymentForm}
            setForm={setPaymentForm}
            saving={isSavingPayment}
            canEdit={canEditPayment}
            onClose={() => {
              setSelectedPayment(null);
              setEditingPayment(null);
              setIsEditingPaymentDialog(false);
            }}
            onStartEdit={(targetEntry) => {
              const entry = targetEntry || (selectedPayment.entries && selectedPayment.entries[0]) || selectedPayment;
              setEditingPayment(entry);
              setPaymentForm({
                customerId: matchedCustomer ? String(matchedCustomer.id) : (entry.customerId ? String(entry.customerId) : ''),
                customerName: entry.customerName || '',
                invoiceNo: entry.invoiceNo === 'DIRECT' ? '' : (entry.invoiceNo || ''),
                amount: String(entry.amount || ''),
                paymentMethod: entry.paymentMethod === 'BANK_TRANSFER'
                  ? 'Bank Transfer'
                  : entry.paymentMethod === 'CHEQUE'
                    ? 'Cheque'
                    : entry.paymentMethod === 'CASH'
                      ? 'Cash'
                      : (entry.paymentMethod || 'Cash'),
                paymentDate: entry.paymentDate || formatBusinessDate(),
                status: entry.status || 'PAID',
                notes: entry.notes || '',
              });
              setIsEditingPaymentDialog(true);
            }}
            onCancelEdit={() => {
              setEditingPayment(null);
              setIsEditingPaymentDialog(false);
            }}
            onSubmit={handleSavePayment}
            onCancelPayment={async () => {
              const target = selectedPayment;
              setSelectedPayment(null);
              setEditingPayment(null);
              setIsEditingPaymentDialog(false);
              await handleVoidPayment(target);
            }}
            onPrint={() => {
              addToast(`Payment receipt ${selectedPayment.receiptNo} preview printed`, 'info');
              window.print();
            }}
          />
        );
      })()}

      {selectedAdvance && (
        <RecordDetailsModal
          label="Advance details"
          title={selectedAdvance.voucherNo || selectedAdvance.paymentNumber || '—'}
          subtitle={`Advance · ${selectedAdvance.customerName || 'Customer'}`}
          status={selectedAdvance.status !== 'VOIDED' && (selectedAdvance.carriedToInvoiceId || selectedAdvance.carriedToInvoiceNumber) ? 'ADDED_TO_INVOICE' : selectedAdvance.status}
          className="supplier-inspection supplier-floating-card"
          details={[
            ['Customer', selectedAdvance.customerName],
            ['Date', selectedAdvance.date ? new Date(selectedAdvance.date).toLocaleDateString() : '—'],
            ['Payment method', selectedAdvance.paymentMethod],
            ['Total advance', `LKR ${Number(selectedAdvance.amount || 0).toFixed(2)}`],
            ['Available credit', `LKR ${Number(selectedAdvance.balance || 0).toFixed(2)}`],
            ['Source invoice', selectedAdvance.sourceInvoiceNumber],
            ['Carried to invoice', selectedAdvance.carriedToInvoiceNumber],
          ]}
          onClose={() => setSelectedAdvance(null)}
          onPrint={() => {
            addToast(`Advance deposit voucher ${selectedAdvance.voucherNo} preview printed`, 'info');
            window.print();
          }}
          printTitle="Print Advance Voucher (A4)"
        />
      )}

      {selectedRefund && (
        <RecordDetailsModal
          label="Refund details"
          title={selectedRefund.refundNo || selectedRefund.paymentNumber || '—'}
          subtitle={`Refund · ${selectedRefund.customerName || 'Customer'}`}
          status={selectedRefund.status}
          className="supplier-inspection supplier-floating-card"
          details={[
            ['Customer', selectedRefund.customerName],
            ['Date', selectedRefund.paymentDate ? new Date(selectedRefund.paymentDate).toLocaleDateString() : '—'],
            ['Payment method', selectedRefund.paymentMethod],
            ['Source / Reference', selectedRefund.referenceNumber],
            ['Refund amount', `LKR ${Number(selectedRefund.amount || 0).toFixed(2)}`],
            ['Notes / Reason', selectedRefund.notes, true],
          ]}
          onClose={() => setSelectedRefund(null)}
          onPrint={() => {
            addToast(`Refund voucher ${selectedRefund.refundNo} preview printed`, 'info');
            window.print();
          }}
          printTitle="Print Refund Voucher (A4)"
        />
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: View Outstanding Invoice Details */}
      {/* ------------------------------------------------------------- */}
      {selectedInvoice && (
        <RecordDetailsModal
          label="Invoice details"
          title={selectedInvoice.invoiceNumber || '—'}
          subtitle={`Invoice · ${selectedInvoice.customerName || 'Walk-in Customer'}`}
          status={(selectedInvoice.carriedToInvoiceId || selectedInvoice.carriedToInvoiceNumber) ? 'ADDED_TO_INVOICE' : (selectedInvoice.status || 'PENDING')}
          className="supplier-inspection supplier-floating-card"
          details={[
            ['Customer', selectedInvoice.customerName || 'Walk-in Customer'],
            ['Invoice date', selectedInvoice.displayDate || selectedInvoice.invoiceDate || '—'],
            ['Payment type', `${selectedInvoice.paymentType || 'Full Payment'} (${selectedInvoice.paymentMethod || 'Cash'})`],
            ['Salesman', selectedInvoice.salesman || 'Sales Executive'],
            ['Invoice total', `LKR ${Number(selectedInvoice.totalAmount || 0).toFixed(2)}`],
            ['Paid toward invoice', `LKR ${Number(selectedInvoice.paidAmount || 0).toFixed(2)}`],
            ['Balance outstanding', `LKR ${Number(selectedInvoice.balanceAmount || 0).toFixed(2)}`],
            ...(selectedInvoice.carriedToInvoiceNumber ? [['Carry status', `Added to ${selectedInvoice.carriedToInvoiceNumber}`]] : []),
          ]}
          onClose={() => setSelectedInvoice(null)}
          onPrint={() => window.print()}
          printTitle="Print Invoice Details (A4)"
          footerActions={
            <button
              type="button"
              className="btn btn-primary erp-button erp-button-primary"
              onClick={() => {
                const inv = selectedInvoice;
                setSelectedInvoice(null);
                setPaymentForm({
                  customerId: inv.customerId ? String(inv.customerId) : '',
                  customerName: inv.customerName,
                  invoiceNo: inv.invoiceNumber,
                  amount: String(inv.balanceAmount || ''),
                  paymentMethod: 'Cash',
                  paymentDate: formatBusinessDate(),
                  status: 'PAID',
                  notes: `Settlement for invoice ${inv.invoiceNumber}`,
                });
                setShowRecordPaymentModal(true);
              }}
            >
              <Plus size={15} /> New Payment Against Invoice
            </button>
          }
        >
          {selectedInvoiceItems.length > 0 && (
            <div style={{ marginTop: '14px' }}>
              <div className="erp-table-frame erp-table-scroll">
                <table className="erp-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--erp-text-field)' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f1f5f9', color: '#475569', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                      <th className="erp-table-heading">#</th>
                      <th className="erp-table-heading">SKU / CODE</th>
                      <th className="erp-table-heading">PRODUCT</th>
                      <th className="erp-table-heading" style={{ textAlign: 'center' }}>QTY</th>
                      <th className="erp-table-heading" style={{ textAlign: 'right' }}>UNIT PRICE</th>
                      <th className="erp-table-heading" style={{ textAlign: 'right' }}>SUBTOTAL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedInvoiceItems.map((item, idx) => (
                      <tr key={idx}>
                        <td className="erp-table-cell">{idx + 1}</td>
                        <td className="erp-table-cell erp-table-code">{item.code || item.productSku || item.sku || '—'}</td>
                        <td className="erp-table-cell">{item.name || item.productName || 'Product item'}</td>
                        <td className="erp-table-cell" style={{ textAlign: 'center' }}>{item.quantity || 1}</td>
                        <td className="erp-table-cell" style={{ textAlign: 'right' }}>LKR {(Number(item.unitPrice) || 0).toFixed(2)}</td>
                        <td className="erp-table-cell" style={{ textAlign: 'right', fontWeight: 700 }}>LKR {(Number(item.totalPrice || (item.quantity * item.unitPrice)) || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </RecordDetailsModal>
      )}
    </div>
  );
}
