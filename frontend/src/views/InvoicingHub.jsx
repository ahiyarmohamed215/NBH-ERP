import InvoiceViewModal from '../components/InvoiceViewModal';
import SalesTableEmptyState from '../components/SalesTableEmptyState';
import InvoiceDetailsSummary from '../components/InvoiceDetailsSummary';
import InvoiceTotals from '../components/InvoiceTotals';
import InvoiceFilters, { InvoiceFilterTags } from '../components/InvoiceFilters';
import './InvoicePresentation.css';
import {invoiceDocumentStatus,invoiceDeliveryBadge} from '../utils/invoicePaymentDisplay';
import {documentDate,documentDateTime} from '../utils/documentDateTime';
import {printInvoiceDocument} from '../utils/invoicePrint';
import { executeA4Print } from '../utils/customerPrintTemplates.js';
import {hasPermission, canAccessTab, canPerformAction} from '../utils/moduleAccess';
import NoPermissionState from '../components/NoPermissionState';
import { usePermissionGuard } from '../context/PermissionGuardContext';
import useModuleTab from '../hooks/useModuleTab';
import ErpTabs, {ErpTab} from '../components/ErpTabs';
import {Edit2} from 'lucide-react';
import StatusBadge from '../components/StatusBadge';
import FilterSelect from '../components/FilterSelect';
import '../components/PurchasingAppearance.css';
import DateRangePicker, { matchesDateRange } from '../components/DateRangePicker';
import { printA4Report } from '../utils/printReport';

import { formatBusinessDate } from '../utils/invoiceMapping';
import { invoiceTotal } from '../utils/invoiceMapping';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { salesApi, salesReturnApi, pdfApi, customerApi, paymentApi, quotationApi } from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { useDataSync } from '../hooks/useDataSync';
import PosView from './PosView';
import OnholdBillEditor from './OnholdBillEditor';
import HeldBillDetails from '../components/HeldBillDetails';
import OnholdBillsTable from '../components/OnholdBillsTable';
import {heldInvoiceCreationOptions} from '../utils/heldInvoiceCreation';
import MergedHeldBills from '../components/MergedHeldBills';
import InvoiceWarehouseBreakdown from '../components/InvoiceWarehouseBreakdown';
import {usePurchasingStatusChange} from '../hooks/usePurchasingStatusChange';
import {printHeldWarehouseSheets} from '../utils/heldWarehousePrint';
import SalesReturnsView from './SalesReturnsView';
import QuotationView from './QuotationView';
import SearchBar from '../components/SearchBar';
import PosStaffPerformance from '../components/PosStaffPerformance';
import { canEditModule } from '../utils/permissionUtils';
import {
  FileText,
  DollarSign,
  Tag,
  RotateCcw,
  Search,
  Sliders,
  Download,
  Calendar,
  Eye,
  Printer,
  Plus,
  X,
  RefreshCw,
  ShoppingCart,
  CheckCircle,
  Clock,
  ArrowRight,
  Filter,
  PauseCircle,
  PlayCircle,
  Building2,
  Package,
  User,
  AlertCircle,
  Truck,
  Send,
  Edit3,
  Ban,
  CheckSquare,
  Layers,
  ClipboardCheck,
  Check,
  Trophy,
} from 'lucide-react';

export default function InvoicingHub({ activeSubTab = 'sales', onSubTabChange, routeParams = {}, onNavigate, setDocumentLabel }) {
  const { addToast } = useToast();
  const { user } = useAuth();
  const { guardAction } = usePermissionGuard();
  const {requestStatusChange,statusChangeDialog}=usePurchasingStatusChange();
  const canEditSales = canEditModule(user, 'SALES');
  const canCreatePos = canPerformAction(user, 'pos', 'create');
  const canCreateSalesInvoice = canPerformAction(user, 'sales', 'create') || canPerformAction(user, 'sales', 'edit');
  const canEditSalesInvoice = canPerformAction(user, 'sales', 'edit') || canEditSales;
  const canDeleteSalesInvoice = canPerformAction(user, 'sales', 'delete');
  const canEditOnhold = canPerformAction(user, 'onhold', 'edit');
  const canDeleteOnhold = canPerformAction(user, 'onhold', 'delete');

  // Sub-tabs for Sales Hub:
  // sales, hold bills, sales return, quotation
  const INVOICING_TABS = [
    { id: 'sales', label: 'Sales Invoices', icon: FileText },
    { id: 'hold-bills', label: 'Onhold Bills', icon: PauseCircle },
    { id: 'refunds', label: 'Sales Returns', icon: RotateCcw },
    { id: 'quotations', label: 'Quotations', icon: FileText },
    { id: 'performance', label: 'Performance', icon: Trophy },
  ];

  const normalizeSubTab = (tab) => {
    if (!tab || tab === 'invoices' || tab === 'sales-invoices') return 'sales';
    if (tab === 'held-history' || tab === 'held') return 'hold-bills';
    if (tab === 'quotation') return 'quotations'; if (tab === 'sales-returns' || tab === 'returns') return 'refunds';
    if (tab === 'staff-performance') return 'performance';
    return tab;
  };

  const [currentTab, setCurrentTab] = useModuleTab('invoicing', normalizeSubTab(activeSubTab), 'sales', user);
  const canViewCurrentTab = canAccessTab(user, 'invoicing', currentTab);
  const currentTabLabel = INVOICING_TABS.find((t) => t.id === currentTab)?.label || 'this page';
  const [performanceSearch, setPerformanceSearch] = useState('');
  const [performanceFromDate, setPerformanceFromDate] = useState('');
  const [performanceToDate, setPerformanceToDate] = useState('');
  const [performanceRefreshKey, setPerformanceRefreshKey] = useState(0);
  const [performanceLoading, setPerformanceLoading] = useState(false);
  const [performanceSnapshot, setPerformanceSnapshot] = useState({ staff: [], data: null });
  const currentTabRef = useRef(currentTab);
  currentTabRef.current = currentTab;

  // -------------------------------------------------------------
  // TAB 3: SALES (Commercial Invoices - Matching Screenshot)
  // -------------------------------------------------------------
  const [salesReturnFocused,setSalesReturnFocused]=useState(false);
  const [quotationFocused,setQuotationFocused]=useState(false);
  const [onholdInvoiceFocused,setOnholdInvoiceFocused]=useState(false);
  const [startInvoiceSelection,setStartInvoiceSelection]=useState(false);
  const [initialInvoiceCustomer,setInitialInvoiceCustomer]=useState('');
  const handleOnholdWorkspaceChange=useCallback(focused=>{setOnholdInvoiceFocused(focused);if(!focused){setStartInvoiceSelection(false);setInitialInvoiceCustomer('');}},[]);
  const [invoices, setInvoices] = useState([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);

  // Filters matching screenshot
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterInvoicePayment, setFilterInvoicePayment] = useState('ALL');
  const [filterDeliveryStatus,setFilterDeliveryStatus]=useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const invoiceFilters=[
    {key:'status',label:'Invoice Status',ariaLabel:'Invoice status',value:filterStatus,onChange:setFilterStatus,options:[['ALL','All Statuses'],['CREATED','Created'],['CANCELLED','Cancelled']]},
    {key:'delivery',label:'Delivery Status',ariaLabel:'Invoice delivery status',value:filterDeliveryStatus,onChange:setFilterDeliveryStatus,options:[['ALL','All Delivery'],['PENDING','Pending'],['SCHEDULED','Scheduled'],['RESCHEDULED','Rescheduled'],['IN_TRANSIT','On Delivery'],['DELIVERED','Delivered'],['PICKUP','Pickup'],['CANCELLED','Cancelled']]},
    {key:'payment',label:'Payment Status',ariaLabel:'Invoice payment status',value:filterInvoicePayment,onChange:setFilterInvoicePayment,options:[['ALL','All Payment Statuses'],['PENDING','Unpaid'],['PARTIAL','Partially Paid'],['PAID','Paid'],['PAID_MORE','Overpaid']]},
  ];
  const clearInvoiceFilters=()=>{setFilterStatus('ALL');setFilterDeliveryStatus('ALL');setFilterInvoicePayment('ALL');setStartDate('');setEndDate('');setSearchQuery('');};
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [editingInvoice, setEditingInvoice] = useState(null);
  const [savingEditedInvoice, setSavingEditedInvoice] = useState(false);

  const handleCloseInvoiceModal = useCallback(() => {
    setSelectedInvoice(null);
    if (routeParams?.publicId && onNavigate) {
      onNavigate('invoicing', 'sales');
    }
  }, [routeParams?.publicId, onNavigate]);

  // Deep-link resolution for :publicId
  useEffect(() => {
    if (routeParams?.publicId) {
      salesApi.getById(routeParams.publicId)
        .then((res) => {
          const inv = res.data?.data || res.data;
          if (inv) setSelectedInvoice(inv);
        })
        .catch((err) => {
          console.warn('Failed to load invoice by public identifier:', err);
        });
    }
  }, [routeParams?.publicId]);

  // Update document label for Breadcrumbs and dynamic title
  useEffect(() => {
    if (selectedInvoice?.invoiceNumber) {
      setDocumentLabel?.(selectedInvoice.invoiceNumber);
    }
  }, [selectedInvoice, setDocumentLabel]);

  // Memoized line items for selected invoice preview (ensures items are always shown)
  const selectedInvoiceItems = useMemo(() => {
    if (!selectedInvoice) return [];
    if (Array.isArray(selectedInvoice.items) && selectedInvoice.items.length > 0) {
      return selectedInvoice.items;
    }
    return [];
  }, [selectedInvoice]);

  // Customise columns modal
  const [showColumnModal, setShowColumnModal] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState({
    invoiceNumber: true,
    customer: true,
    date: true,
    total: true,
    payment: true,
    delivery: true,
    status: true,
  });

  // Load live invoices from backend
  const loadBackendInvoices = async () => {
    if(!hasPermission(user,'SALES_VIEW')){setInvoices([]);return;}
    try {
      setLoadingInvoices(true);
      const res = await salesApi.search({ size: 100, sort: 'createdAt,desc' });
      const liveList = res.data?.content || res.data || [];
      const formattedLive = liveList.map((inv) => ({
        id: String(inv.id),
        publicId: inv.publicId || null,
        invoiceNumber: inv.invoiceNumber,
        createdAt: inv.createdAt,
        customerName: inv.customerName || (inv.customer ? inv.customer.name : 'Walk-in'),
        customerId: inv.customerId || (inv.customer ? inv.customer.id : null),
        customerCode: inv.customerCode,customerAddress:inv.customerAddress,customerPhone:inv.customerPhone,createdBy:inv.createdBy,createdByName:inv.createdByName,customerDeliveryRouteName:inv.customerDeliveryRouteName,
        deliveryStatus: inv.deliveryStatus || 'PENDING',
        deliveryTripStatus:inv.deliveryTripStatus,deliveryType:inv.deliveryType,
        deliveryNumber: inv.deliveryNumber || null,
        deliveryRouteName: inv.deliveryRouteName || null,
        invoiceDate: inv.invoiceDate ? inv.invoiceDate.split('T')[0] : '',
        displayDate: documentDateTime(inv.createdAt || inv.invoiceDate),
        paymentType: inv.paymentType || (Number(inv.balanceAmount || 0) === 0 ? 'Full Payment' : 'Installment'),
        paymentMethod: inv.paymentMethod || '',
        overpaidAmount: Number(inv.overpaidAmount || 0),
        paymentStatus: inv.paymentStatus || (Number(inv.overpaidAmount || 0)>0?'PAID_MORE':Number(inv.balanceAmount || 0)===0?'PAID':Number(inv.paidAmount || 0)>0?'PARTIAL':'PENDING'),
        totalAmount: invoiceTotal(inv),
        netTotal: inv.netTotal,
        returnedAmount: inv.returnedAmount,
        deferredReturnCreditAmount: inv.deferredReturnCreditAmount,
        appliedSalesReturns: inv.appliedSalesReturns || [],
        customerOutstandingBalance: inv.customerOutstandingBalance,
        previousOutstandingBalance: inv.previousOutstandingBalance,
        customerAdvanceBalance: inv.customerAdvanceBalance,
        previousAdvanceBalance: inv.previousAdvanceBalance,
        advanceAppliedAmount: inv.advanceAppliedAmount,
        carriedToInvoiceId: inv.carriedToInvoiceId || null,
        carriedToInvoiceNumber: inv.carriedToInvoiceNumber || null,
        carriedOutstandings: inv.carriedOutstandings || [],
        carriedAdvances: inv.carriedAdvances || [],
        paidAmount: Number(inv.paidAmount || 0),
        balanceAmount: Number(inv.balanceAmount || 0),
        status: inv.status || (Number(inv.balanceAmount || 0) === 0 ? 'PAID' : 'PARTIAL'),
        salesman: inv.salesman || inv.salesmanName || (inv.user ? inv.user.fullName : (user?.fullName || 'Sales Executive')),
        items: inv.items || inv.invoiceItems || inv.lines || [],
        sourceHeldNumbers: inv.sourceHeldNumbers || [],
        sourceHeldBills: inv.sourceHeldBills || [],
        warehouseSections: inv.warehouseSections || [],
        overallDiscountAmount: inv.overallDiscountAmount,
        cashDiscountAmount: inv.cashDiscountAmount,
        packing: inv.packing,
        notes: inv.notes || '',
      }));
      setInvoices(formattedLive);
    } catch (err) {
      console.error('Failed to load backend invoices:', err);
    } finally {
      setLoadingInvoices(false);
    }
  };

  useEffect(() => {
    loadBackendInvoices();
  }, [user]);

  useDataSync(loadBackendInvoices, ['erp:data_changed', 'erp:sales_updated']);


  // Payments filtering & export
  const [paymentSearchQuery, setPaymentSearchQuery] = useState('');

  // Advance Payments filtering & export
  const [advanceSearchQuery, setAdvanceSearchQuery] = useState('');

  // Print Sales Invoices Directory (A4) like GRN
  const handlePrintInvoiceDirectory = () => {
    const escapeText = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[character]));
    printA4Report({
      title: 'Sales Invoices',
      metaItems: [
        { label: 'Search', value: escapeText(searchQuery) || 'All Invoices' },
        { label: 'Status', value: filterStatus === 'ALL' ? 'All' : filterStatus },
        { label: 'Payment Status', value: filterInvoicePayment==='ALL'?'All':filterInvoicePayment },
        { label: 'Delivery Status', value: filterDeliveryStatus==='ALL'?'All':filterDeliveryStatus.replaceAll('_',' ') },
        { label: 'Date Range', value: (startDate || endDate) ? `${startDate || 'Start'} to ${endDate || 'End'}` : 'All Dates' },
      ],
      columns: [
        { header: 'Invoice #', accessor: 'number' },
        { header: 'Customer', accessor: 'customer' },
        { header: 'Date', accessor: 'date' },
        { header: 'Total (LKR)', accessor: 'total', align: 'right' },
        { header: 'Paid (LKR)', accessor: 'paid', align: 'right' },
        { header: 'Balance (LKR)', accessor: 'balance', align: 'right' },
        { header: 'Payment Status', accessor: 'paymentStatus' },
        { header: 'Status', accessor: 'status' },
      ],
      data: filteredInvoices.map((inv) => ({
        number: escapeText(inv.invoiceNumber),
        customer: escapeText(inv.customerName),
        date: escapeText(inv.displayDate || inv.invoiceDate),
        total: Number(invoiceTotal(inv)).toFixed(2),
        paid: Number(inv.paidAmount || 0).toFixed(2),
        balance: Number(inv.balanceAmount || 0).toFixed(2),
        paymentStatus: escapeText(invoiceDocumentStatus(inv)==='CANCELLED'?'—':invoicePaymentValue(inv)),
        status: escapeText(invoiceDocumentStatus(inv)),
      })),
    });
  };

  const invoicePaymentValue = (inv) => {
    if (inv.paymentStatus === 'PAID_MORE' || Number(inv.overpaidAmount || 0) > 0) return 'PAID_MORE';
    const prevOut = Number(inv.previousOutstandingBalance || 0) || (inv.carriedOutstandings || []).reduce((s, e) => s + Number(e?.amount ?? e?.currentRemaining ?? 0), 0);
    const carriedAdv = (inv.carriedAdvances || []).reduce((s, e) => s + Number(e?.amount ?? e?.currentRemaining ?? 0), 0);
    const prevAdv = Number(inv.previousAdvanceBalance || 0) || carriedAdv || Number(inv.advanceAppliedAmount || 0);
    const payable = Math.max(0, Number(invoiceTotal(inv) || 0) + prevOut - prevAdv);
    if (Number(inv.paidAmount || 0) > payable + 0.005) return 'PAID_MORE';
    const ps = String(inv.paymentStatus || 'PENDING').toUpperCase();
    return ps === 'UNPAID' ? 'PENDING' : ps;
  };

  // Filtered invoices
  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (filterStatus !== 'ALL') {
        const match = invoiceDocumentStatus(inv) === filterStatus;
        if (!match) return false;
      }

      const delivery=invoiceDeliveryBadge(inv);
      const deliveryStatus=delivery.label==='Pickup'?'PICKUP':delivery.status==='OUT_FOR_DELIVERY'?'IN_TRANSIT':delivery.status;
      if(filterDeliveryStatus!=='ALL' && deliveryStatus!==filterDeliveryStatus)return false;
      if(filterInvoicePayment!=='ALL' && (invoiceDocumentStatus(inv)==='CANCELLED' || invoicePaymentValue(inv)!==filterInvoicePayment))return false;

      if (startDate || endDate) {
        if (!matchesDateRange(inv.invoiceDate, startDate, endDate)) {
          return false;
        }
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const num = (inv.invoiceNumber || '').toLowerCase();
        const cust = (inv.customerName || '').toLowerCase();
        if (!num.includes(q) && !cust.includes(q)) {
          return false;
        }
      }

      return true;
    }).sort((a,b)=>String(b.createdAt || '').localeCompare(String(a.createdAt || '')) || String(b.id).localeCompare(String(a.id),undefined,{numeric:true}));
  }, [invoices, filterStatus, filterInvoicePayment, filterDeliveryStatus, startDate, endDate, searchQuery]);

  // CSV Export matching top-right button in screenshot
  const handleExportCSV = () => {
    const headers = ['Invoice #', 'Customer', 'Delivery', 'Date', 'Total', 'Paid', 'Balance', 'Status', 'Payment Status'];
    const rows = filteredInvoices.map((inv) => [
      inv.invoiceNumber,
      `"${inv.customerName}"`,
      inv.deliveryStatus,
      inv.displayDate || inv.invoiceDate,
      inv.totalAmount,
      inv.paidAmount,
      inv.balanceAmount,
      invoiceDocumentStatus(inv),
      invoiceDocumentStatus(inv)==='CANCELLED'?'—':invoicePaymentValue(inv),
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Invoices_Export_${formatBusinessDate()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    addToast('Invoices exported to CSV', 'success');
  };

  // Sales Invoices Action Handlers: Void, Edit, Print, Download PDF
  const handleDeleteInvoice = async (inv) => {
    if (!window.confirm(`Are you sure you want to void Invoice ${inv.invoiceNumber}? This will reverse stock and restore customer balances.`)) {
      return;
    }
    try {
      if (inv.id && !String(inv.id).startsWith('inv-')) {
        await salesApi.void(inv.id, 'Voided from Invoicing Hub');
      }
      addToast(`Invoice ${inv.invoiceNumber} voided successfully!`, 'success');
      await loadBackendInvoices();
    } catch (err) {
      console.error('Failed to void invoice:', err);
      addToast(err.response?.data?.message || 'Failed to void invoice', 'error');
    }
    if (selectedInvoice && (selectedInvoice.id === inv.id || selectedInvoice.invoiceNumber === inv.invoiceNumber)) {
      setSelectedInvoice(null);
    }
  };

  const handleOpenEditInvoice = async (inv) => {
    setEditingInvoice({
      ...inv,
      notes: inv.notes || '',
      items: inv.items || [],
      packing: inv.packing || null,
      sourceHeldNumbers: inv.sourceHeldNumbers || [],
      sourceHeldBills: inv.sourceHeldBills || [],
    });
    if (inv.id && !String(inv.id).startsWith('inv-')) {
      try {
        const res = await salesApi.getById(inv.id);
        const fresh = res.data?.data || res.data;
        if (fresh) {
          setEditingInvoice((prev) =>
            prev && String(prev.id) === String(inv.id)
              ? {
                  ...prev,
                  notes: fresh.notes ?? prev.notes ?? '',
                  items: (Array.isArray(fresh.items) && fresh.items.length > 0 ? fresh.items : prev.items) || [],
                  packing: fresh.packing || prev.packing,
                  deliveryStatus:fresh.deliveryStatus ?? prev.deliveryStatus,deliveryTripStatus:fresh.deliveryTripStatus ?? prev.deliveryTripStatus,deliveryType:fresh.deliveryType ?? prev.deliveryType,
                  sourceHeldBills: fresh.sourceHeldBills || prev.sourceHeldBills,
                  sourceHeldNumbers: fresh.sourceHeldNumbers || prev.sourceHeldNumbers,
                }
              : prev
          );
        }
      } catch (err) {
        console.warn('Unable to load full invoice details for edit:', err);
      }
    }
  };

  const handleSaveEditedInvoice = async () => {
    if (!editingInvoice) return;
    if (!canEditSales) {
      addToast('Permission denied: Only permissible staff can edit invoices', 'error');
      return;
    }
    setSavingEditedInvoice(true);
    try {
      if (editingInvoice.id && !String(editingInvoice.id).startsWith('inv-')) {
        await salesApi.update(editingInvoice.id, { notes: editingInvoice.notes });
      }
      addToast(`Invoice ${editingInvoice.invoiceNumber} updated successfully!`, 'success');
      await loadBackendInvoices();
      if (selectedInvoice && (selectedInvoice.id === editingInvoice.id || selectedInvoice.invoiceNumber === editingInvoice.invoiceNumber)) {
        setSelectedInvoice({ ...selectedInvoice, ...editingInvoice });
      }
      setEditingInvoice(null);
    } catch (err) {
      console.error('Failed to update invoice:', err);
      addToast(err.message || 'Failed to update invoice', 'error');
    } finally {
      setSavingEditedInvoice(false);
    }
  };

  const generateInvoicePrintHtml = (inv) => {
    const rawItems = (Array.isArray(inv?.items) && inv.items.length > 0)
      ? inv.items
      : [];

    const itemsRows = rawItems
      .map(
        (it, idx) => `
      <tr>
        <td style="padding: 9px 10px; border-bottom: 1px solid #e2e8f0; text-align: center; color: #64748b;">${idx + 1}</td>
        <td style="padding: 9px 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace; font-weight: bold; color: #0284c7;">${it.code || it.productSku || it.sku || '-'}</td>
        <td style="padding: 9px 10px; border-bottom: 1px solid #e2e8f0; font-weight: 600; color: #0f172a;">${it.name || it.productName || 'Product'}</td>
        <td style="padding: 9px 10px; border-bottom: 1px solid #e2e8f0; text-align: center; font-weight: bold; color: #0f172a;">${it.quantity || 1}</td>
        <td style="padding: 9px 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-family: monospace;">LKR ${(Number(it.unitPrice) || 0).toFixed(2)}</td>
        <td style="padding: 9px 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: bold; font-family: monospace; color: #0f172a;">LKR ${(Number(it.totalPrice || (it.quantity * it.unitPrice)) || 0).toFixed(2)}</td>
      </tr>
    `
      )
      .join('');

    const isHeld = !inv.invoiceNumber || inv.status === 'YET_TO_PRINT' || inv.status === 'SENT_TO_WAREHOUSE' || inv.status === 'HELD';
    const displayStatus = isHeld?(inv.status === 'YET_TO_PRINT'?'SENT TO WAREHOUSE':String(inv.status || 'SENT TO WAREHOUSE').replaceAll('_',' ')):invoiceDocumentStatus(inv);
    const isWarehouseStatus = displayStatus === 'SENT TO WAREHOUSE';

    const statusColor =
      displayStatus === 'CREATED' ? '#16a34a' : isWarehouseStatus ? '#0369a1' : inv.status === 'PARTIAL' ? '#d97706' : '#dc2626';
    const statusBg =
      displayStatus === 'CREATED' ? '#dcfce7' : isWarehouseStatus ? '#e0f2fe' : inv.status === 'PARTIAL' ? '#fef3c7' : '#fee2e2';

    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>Invoice - ${inv.invoiceNumber}</title>
          <style>
            @page { size: A4; margin: 15mm; }
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
              color: #0f172a;
              line-height: 1.45;
              margin: 0;
              padding: 24px;
              background: #ffffff;
            }
            .invoice-box {
              max-width: 820px;
              margin: auto;
              background: #fff;
            }
            .header {
              display: flex;
              justify-content: space-between;
              border-bottom: 2px solid #0284c7;
              padding-bottom: 16px;
              margin-bottom: 20px;
            }
            .company-name {
              font-size: 22px;
              font-weight: 900;
              color: #0f172a;
              letter-spacing: -0.3px;
            }
            .company-sub {
              font-size: 12px;
              color: #64748b;
              margin-top: 3px;
            }
            .invoice-title {
              font-size: 24px;
              font-weight: 900;
              color: #0284c7;
              letter-spacing: 0.5px;
              text-align: right;
            }
            .status-badge {
              display: inline-block;
              font-size: 11px;
              font-weight: 800;
              padding: 3px 12px;
              border-radius: 9999px;
              text-transform: uppercase;
              background: ${statusBg};
              color: ${statusColor};
              margin-top: 6px;
            }
            .meta-grid {
              display: flex;
              justify-content: space-between;
              margin-bottom: 22px;
              background: #f8fafc;
              padding: 16px 20px;
              border-radius: 8px;
              border: 1px solid #e2e8f0;
              font-size: 13px;
            }
            .meta-col {
              flex: 1;
            }
            .meta-label {
              color: #64748b;
              font-size: 11px;
              text-transform: uppercase;
              font-weight: 700;
              letter-spacing: 0.5px;
            }
            .customer-title {
              font-weight: 800;
              font-size: 16px;
              color: #0f172a;
              margin: 3px 0 6px 0;
            }
            .items-table {
              width: 100%;
              border-collapse: collapse;
              margin-bottom: 20px;
              font-size: 13px;
              border: 1px solid #e2e8f0;
              border-radius: 6px;
              overflow: hidden;
            }
            .items-table th {
              background: #0284c7;
              color: #ffffff;
              padding: 10px;
              font-size: 11px;
              text-transform: uppercase;
              letter-spacing: 0.5px;
            }
            .totals-container {
              display: flex;
              justify-content: space-between;
              margin-top: 15px;
              align-items: flex-start;
              gap: 20px;
            }
            .notes-box {
              flex: 1;
              font-size: 12px;
              color: #64748b;
              background: #f8fafc;
              border: 1px solid #e2e8f0;
              border-radius: 6px;
              padding: 12px 16px;
            }
            .totals-table {
              width: 320px;
              border-collapse: collapse;
              font-size: 13px;
            }
            .totals-table td {
              padding: 6px 10px;
            }
            .net-row {
              background: #f0f9ff;
              font-weight: 800;
              font-size: 15px;
              color: #0369a1;
              border-top: 1px solid #0284c7;
              border-bottom: 1px solid #0284c7;
            }
            .footer-signatures {
              display: flex;
              justify-content: space-between;
              margin-top: 48px;
              padding-top: 20px;
            }
            .sig-block {
              text-align: center;
              font-size: 12px;
              color: #475569;
              width: 200px;
              border-top: 1px dashed #94a3b8;
              padding-top: 8px;
              font-weight: 600;
            }
            @media print {
              body { padding: 0; }
              .no-print { display: none; }
            }
          </style>
        </head>
        <body>
          <div class="invoice-box">
            <div class="header">
              <div>
                <div class="company-name">NBH ENTERPRISE</div>
                ${isHeld ? `<div class="company-sub">WAREHOUSE OPERATIONS · DISPATCH VERIFICATION</div>` : `
                <div class="company-sub">No. 45/A, Negombo Road, Colombo, Sri Lanka</div>
                <div class="company-sub">Tel: +94 11 234 5678 | Email: sales@nbhhardware.lk</div>
                <div class="company-sub">VAT Reg No: 10482910-7000</div>`}
              </div>
              <div style="text-align: right;">
                <div class="invoice-title">${isHeld ? 'ONHOLD BILL' : 'COMMERCIAL INVOICE'}</div>
                <div><span class="status-badge">${displayStatus}</span></div>
              </div>
            </div>

            <div class="meta-grid">
              <div class="meta-col">
                <div class="meta-label">${isHeld ? 'Customer:' : 'Billed To:'}</div>
                <div class="customer-title">${inv.customerName || 'Walk-in Customer'}</div>
              </div>
              <div class="meta-col" style="text-align: right;">
                <div class="meta-label">${isHeld ? 'Bill Reference:' : 'Invoice Details:'}</div>
                <div style="font-weight: 800; font-size: 16px; color: #0284c7; font-family: monospace; margin: 3px 0 6px 0;">${inv.invoiceNumber || inv.heldNumber || inv.id}</div>
                <div style="color: #475569;">Date: <strong>${inv.displayDate || inv.invoiceDate || new Date().toLocaleDateString()}</strong></div>
                <div style="color: #475569; margin-top: 2px;">Salesman: <strong>${inv.salesman || 'Sales Executive'}</strong></div>
                ${inv.odnNumber ? `<div style="color: #475569; margin-top: 2px;">ODN Ref: <strong>${inv.odnNumber}</strong></div>` : ''}
              </div>
            </div>

            ${(isHeld || inv.notes) ? `
            <div style="background:#f0f9ff;border:1px solid #0284c7;border-radius:6px;padding:9px 14px;margin-bottom:18px;font-size:12px;">
              <strong style="color:#0369a1;text-transform:uppercase;letter-spacing:0.5px;">Common Remarks:</strong>
              <span style="color:#0f172a;margin-left:6px;">${inv.notes || 'Standard warehouse dispatch & inventory verification'}</span>
            </div>` : ''}

            <table class="items-table">
              <thead>
                <tr>
                  <th style="width: 36px; text-align: center;">#</th>
                  <th style="width: 120px; text-align: left;">Code / SKU</th>
                  <th style="text-align: left;">Item Description</th>
                  <th style="width: 60px; text-align: center;">Qty</th>
                  <th style="width: 120px; text-align: right;">Unit Price (LKR)</th>
                  <th style="width: 130px; text-align: right;">Total (LKR)</th>
                </tr>
              </thead>
              <tbody>
                ${itemsRows}
              </tbody>
            </table>

            ${inv.packing ? `<p style="padding:12px 0;border-top:1px solid #cbd5e1;font-size:12px;"><strong>Packing:</strong> Box ${Number(inv.packing.boxes) || 0} · Bag ${Number(inv.packing.bags) || 0} · P. Bag ${Number(inv.packing.pBags) || 0} · Others ${Number(inv.packing.others) || 0}</p>` : ''}
            <div class="totals-container">
              <div class="notes-box">
                <strong style="color: #0f172a;">Customer Terms & Conditions:</strong><br>
                1. All products sold subject to manufacturer guarantee and warranty terms.<br>
                2. Cheques are accepted subject to realization.<br>
                3. Thank you for your business with NBH Automotive & Hardware!
              </div>
              <table class="totals-table">
                <tr>
                  <td style="color: #64748b;">Gross Subtotal:</td>
                  <td style="text-align: right; font-weight: 600; font-family: monospace;">LKR ${(Number(inv.totalAmount) || 0).toFixed(2)}</td>
                </tr>
                <tr>
                  <td style="color: #64748b;">Discount:</td>
                  <td style="text-align: right; font-weight: 600; font-family: monospace;">LKR 0.00</td>
                </tr>
                <tr class="net-row">
                  <td>NET TOTAL:</td>
                  <td style="text-align: right; font-family: monospace;">LKR ${(Number(inv.totalAmount) || 0).toFixed(2)}</td>
                </tr>

                <tr>
                  <td style="color: ${Number(inv.balanceAmount) > 0 ? '#dc2626' : '#64748b'}; font-weight: 700;">Balance Due:</td>
                  <td style="text-align: right; color: ${Number(inv.balanceAmount) > 0 ? '#dc2626' : '#64748b'}; font-weight: 800; font-family: monospace;">LKR ${(Number(inv.balanceAmount) || 0).toFixed(2)}</td>
                </tr>
              </table>
            </div>

            <div class="footer-signatures">
              <div class="sig-block">Prepared / Authorized By</div>
              <div class="sig-block">Customer Acceptance</div>
            </div>
          </div>

        </body>
      </html>
    `;
  };

  const handlePrintInvoice = async (inv) => {
    try {
      let invoice=inv;
      if(inv?.id && !String(inv.id).startsWith('inv-')){
        const response=await salesApi.getById(inv.id);invoice={...inv,...(response.data?.data || response.data)};
      }
      if(invoice.warehouseSections?.length){
        const ids=[...new Set(invoice.warehouseSections.filter(section=>!section.createdAt).map(section=>section.billId))];
        const dates=Object.fromEntries(await Promise.all(ids.map(async id=>{const response=await salesApi.getById(id);const bill=response.data?.data || response.data;return [id,bill.createdAt || bill.invoiceDate];})));
        invoice={...invoice,warehouseSections:invoice.warehouseSections.map(section=>({...section,createdAt:section.createdAt || dates[section.billId]}))};
      }
      if(!printInvoiceDocument(invoice))throw new Error('Unable to open invoice print. Please allow printing and try again.');
    } catch(error){addToast(error.response?.data?.message || error.message || 'Unable to print invoice.','error');}
  };

  const handleDownloadInvoicePdf = (inv) => {
    if (inv?.id && !String(inv.id).startsWith('inv-')) {
      pdfApi.downloadInvoice(inv.id, inv.invoiceNumber);
      addToast(`Downloading PDF for Invoice ${inv.invoiceNumber}...`, 'success');
    } else {
      executeA4Print(generateInvoicePrintHtml(inv), inv.invoiceNumber || 'Invoice');
      addToast(`Printable document opened for ${inv.invoiceNumber}`, 'success');
    }
  };

  // -------------------------------------------------------------
  // HELD BILLS DATA & WORKFLOW ACTIONS (100% Backend REST API)
  // -------------------------------------------------------------
  const [heldBills, setHeldBills] = useState([]);
  const heldRequest=useRef(0),heldScope=useRef(''),heldLoadedScope=useRef(null);

  const [heldOwnerScope,setHeldOwnerScope]=useState('mine');
  const [creatingMergedInvoice,setCreatingMergedInvoice]=useState(false);
  const [heldWorkspace,setHeldWorkspace]=useState(null);
  const [warehouseReviewQueue,setWarehouseReviewQueue]=useState(false);
  const [loadingHeldBills, setLoadingHeldBills] = useState(false);
  const [heldSearchQuery, setHeldSearchQuery] = useState('');
  const [heldStatusFilter, setHeldStatusFilter] = useState('ALL');
  heldScope.current=`${heldOwnerScope}:${heldSearchQuery}`;
  const [selectedHeldDetail, setSelectedHeldDetail] = useState(null);
  const [editingOnhold,setEditingOnhold]=useState(null);
  const [printingOnholdId,setPrintingOnholdId]=useState(null);
  const [pendingHeldPrint,setPendingHeldPrint]=useState(null);

  // Workflow states: selection, warehouse adjustment, and dispatch note
  const [selectedHeldIds, setSelectedHeldIds] = useState([]);

  const resetHeldDirectoryState = useCallback(() => {
    setSelectedHeldIds([]);
    setHeldStatusFilter('ALL');
    setHeldOwnerScope('mine');
    setEditingOnhold(null);
    setWarehouseReviewQueue(false);
    setStartInvoiceSelection(false);
    setInitialInvoiceCustomer('');
    heldLoadedScope.current = null;
  }, []);

  useEffect(() => {
    if (activeSubTab) {
      const normalized = normalizeSubTab(activeSubTab);
      if (normalized !== currentTabRef.current) {
        resetHeldDirectoryState();
      }
      currentTabRef.current = normalized;
      setCurrentTab(normalized);
    }
  }, [activeSubTab]);

  const handleTabClick = (tabId) => {
    resetHeldDirectoryState();
    currentTabRef.current = tabId;
    setCurrentTab(tabId);
    if (onSubTabChange) {
      onSubTabChange(tabId);
    }
  };

  const openHeldInvoiceSelection = (initialCustomer = '') => {
    resetHeldDirectoryState();
    setInitialInvoiceCustomer(initialCustomer);
    setStartInvoiceSelection(true);
    setHeldOwnerScope('all');
    setHeldSearchQuery('');
    setHeldStatusFilter('STOCK_ADJUSTED');
    currentTabRef.current = 'hold-bills';
    setCurrentTab('hold-bills');
    if (onSubTabChange) {
      onSubTabChange('hold-bills');
    }
  };

  const loadHeldBills = async () => {
    const request=++heldRequest.current,scope=heldScope.current;
    heldLoadedScope.current=null;
    try {
      setLoadingHeldBills(true);
      const res = await salesApi.getHeldWorkspace({scope:heldOwnerScope,query:heldSearchQuery});
      if(request!==heldRequest.current || scope!==heldScope.current)return;
      const workspace=res.data?.data || res.data;
      setHeldWorkspace(workspace);setHeldBills(workspace?.bills || []);heldLoadedScope.current=scope;
    } catch (err) {
      if(request!==heldRequest.current || scope!==heldScope.current)return;
      console.error('Failed to load held bills:', err);
      setHeldBills([]);addToast(err.message || 'Unable to load held bills. Refresh to try again.','error');
    } finally {
      if(request===heldRequest.current && scope===heldScope.current)setLoadingHeldBills(false);
    }
  };

  useEffect(() => {
    if(currentTab!=='hold-bills' || heldLoadedScope.current===heldScope.current)return;
    const timer=setTimeout(loadHeldBills,200);
    return()=>{clearTimeout(timer);};
  },[currentTab,heldOwnerScope,heldSearchQuery]);
  useDataSync(() => {heldLoadedScope.current=null;return currentTab==='hold-bills'?loadHeldBills():undefined;},
    ['erp:sales_updated'], [], ['sales']);


  
  const isInvoicePendingDelivery = (inv) => {
    if (!inv) return false;
    if (invoiceDocumentStatus(inv) === 'CANCELLED') return false;
    const badge = invoiceDeliveryBadge(inv);
    const deliv = String(badge?.status || inv.deliveryTripStatus || inv.deliveryStatus || 'PENDING').toUpperCase();
    return deliv === 'PENDING' || deliv === 'PENDING_DELIVERY';
  };

  const handleEditInvoiceInCreatePage = (inv) => {
    if (!inv) return;
    if (!isInvoicePendingDelivery(inv)) {
      addToast('Only invoices with pending delivery can be edited.', 'warning');
      return;
    }
    setSelectedInvoice(null);
    setEditingInvoice(null);
    const custId = inv.customerId || (inv.customer ? inv.customer.id : null);
    openHeldInvoiceSelection(custId ? String(custId) : (inv.customerName || ''));
  };

  const handleCreateInvoiceFromSales = () =>
    guardAction(
      canCreateSalesInvoice,
      { action: 'create a new sales invoice', moduleName: 'Sales Invoices', permission: 'SALES_CREATE' },
      () => openHeldInvoiceSelection('')
    );

  // Workflow Action 1: Send bill to warehouse
  const handleSendToWarehouse = async (heldBill) => {
    try { await salesApi.sendHeld(heldBill.id, { expectedVersion:heldBill.recordVersion }); await loadHeldBills();
      addToast(`Bill ${heldBill.heldNumber} sent for warehouse verification`, 'success');
    } catch (err) { addToast(err.message, 'error'); }
  };

  // Workflow Action 2: Open warehouse stock adjustment modal
  const handleOpenStockAdjustment = async heldBill => {
    if (!guardAction(canEditOnhold, { action: 'edit or review onhold bills', moduleName: 'Onhold Bills', permission: 'ONHOLD_EDIT' })) return;
    try {const res=await salesApi.getById(heldBill.id);const fresh=res.data?.data || res.data;
      if(!['SENT_TO_WAREHOUSE','STOCK_ADJUSTED'].includes(fresh.status) || fresh.mergedInvoiceId)throw new Error('Only sent or warehouse-reviewed bills that have not been invoiced can be edited.');
      setSelectedHeldDetail(null);setEditingOnhold(fresh);
    }catch(error){addToast(error.message,'error');}
  };
  const handlePrintOnhold = async bill => {
    if(printingOnholdId)return;
    setPrintingOnholdId(bill.id);
    try{
      printHeldWarehouseSheets(bill);
      if(!['CANCELLED','CANCELED','VOIDED','INVOICE_CANCELLED'].includes(bill.status)){
        try{await salesApi.printHeld(bill.id);}catch(_){}
      }
      await loadHeldBills();
      addToast('Warehouse sheets opened for printing.','success');
    }
    catch(error){addToast(error.message,'error');}finally{setPrintingOnholdId(null);}
  };

  const handleCancelCommercialInvoice = invoice =>
    guardAction(
      canDeleteSalesInvoice,
      { action: 'cancel or void sales invoices', moduleName: 'Sales Invoices', permission: 'SALES_DELETE' },
      () => requestStatusChange({type:'Invoice',number:invoice.invoiceNumber,current:invoiceDocumentStatus(invoice),target:'CANCELLED',
        description:'Cancel this entire invoice and restore its sold stock and customer balance. Payments, return credits, returns, or delivery assignments must be reversed first where applicable. Enter the reason for cancellation.',
        onConfirm:async reason=>{await salesApi.void(invoice.id,reason);setSelectedHeldDetail(null);setSelectedInvoice(null);setSelectedHeldIds([]);await Promise.all([loadHeldBills(),loadBackendInvoices()]);addToast('Invoice cancelled. Stock and customer balance updated.','success');}})
    );

  const handleCancelOnhold = async bill => {
    if (!guardAction(canDeleteOnhold, { action: 'cancel or delete onhold bills', moduleName: 'Onhold Bills', permission: 'ONHOLD_DELETE' })) return;
    if(bill.mergedInvoiceId || ['MERGED','INVOICE_CREATED','INVOICE_CANCELLED'].includes(bill.status)){
      addToast('This onhold bill has already been invoiced and cannot be cancelled.','warning');return;
    }
    requestStatusChange({type:'Onhold Bill',number:bill.heldNumber,current:bill.status,target:'CANCELLED',
      description:'Cancel this saved bill and release its reserved stock. The original POS copy remains available. Enter the reason for cancellation.',
      onConfirm:async reason=>{await salesApi.cancelHeld(bill.id,{reason,expectedVersion:bill.recordVersion});setSelectedHeldDetail(null);setSelectedHeldIds(ids=>ids.filter(id=>id!==bill.id));await Promise.all([loadHeldBills(),loadBackendInvoices()]);addToast('Onhold bill cancelled. Stock updated.','success');}});
  };

  const createInvoiceFromHeld = async (options={}) => {
    if(creatingMergedInvoice || !selectedHeldIds.length)return;
    setCreatingMergedInvoice(true);
    try{
      const previewResponse=await salesApi.previewHeldMerge(selectedHeldIds);
      const preview=previewResponse.data?.data || previewResponse.data;
      const response=await salesApi.completeHeld(preview.sourceBillIds || selectedHeldIds,preview.expectedVersions,preview.packing,heldInvoiceCreationOptions(preview,options));
      const created=(response.data?.data || response.data)?.[0];
      addToast(`Invoice ${created?.invoiceNumber || ''} created from the selected held bills. Assign its delivery in Delivery.`, 'success');
      handleTabClick('sales');
      await loadBackendInvoices();
    }catch(error){addToast(error.response?.data?.message || error.message || 'Unable to create invoice. Please try again.','error');}
    finally{setCreatingMergedInvoice(false);}
  };

  const filteredHeldBills = useMemo(() => {
    return heldBills.filter((b) => {
      if (heldStatusFilter !== 'ALL' && b.status !== heldStatusFilter) return false;
      if (heldSearchQuery.trim()) {
        const q = heldSearchQuery.toLowerCase();
        const num = (b.heldNumber || '').toLowerCase();
        const cust = (b.customerName || '').toLowerCase();
        const salesman = (b.salesman || b.salesmanName || b.createdBy || '').toLowerCase();
        const wh = (b.warehouseName || b.warehouseCode || '').toLowerCase();
        if (!num.includes(q) && !cust.includes(q) && !salesman.includes(q) && !wh.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [heldBills, heldSearchQuery, heldStatusFilter]);

  const handleExportHeldBillsCSV = () => {
    if (filteredHeldBills.length === 0) {
      addToast('No held bills to export', 'error');
      return;
    }
    const headers = ['Held #', 'Customer', 'Date / Time', 'Warehouse', 'Items Count', 'Cashier', 'Status', 'Total Amount'];
    const rows = filteredHeldBills.map((b) => [
      `"${b.heldNumber || ''}"`,
      `"${b.customerName || 'Walk-in'}"`,
      `"${b.invoiceDate ? new Date(b.invoiceDate).toLocaleString() : ''}"`,
      `"${b.warehouseName || b.warehouseCode || ''}"`,
      b.items?.length || 1,
      `"${b.createdBy || ''}"`,
      `"${b.status || 'HELD'}"`,
      Number(b.netTotal || b.totalAmount || 0).toFixed(2),
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `Held_Bills_Export_${formatBusinessDate()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    addToast('Onhold Bills exported to CSV', 'success');
  };

  // -------------------------------------------------------------
  // OTHER TABS DATA (Quotations, Payments, Advances, Outstanding)
  // -------------------------------------------------------------




  if(editingOnhold)return <OnholdBillEditor key={editingOnhold.id} bill={editingOnhold} user={user}
    onBack={()=>{setEditingOnhold(null);loadHeldBills();}}
    onSaved={()=>{setEditingOnhold(null);setSelectedHeldIds([]);loadHeldBills();addToast('Warehouse review saved.','success');}}/>;

  // Dedicated POS Full-Screen Mode (No navigation, no header, pure POS desk)
  if (currentTab === 'pos') {
    return (
      <div style={{ flex: 1, minHeight: 0, height: '100vh', maxHeight: '100vh', overflow: 'hidden', backgroundColor: '#f8fafc' }}>
        <PosView
          onNavigate={onNavigate}
          onExitPos={() => {
            handleTabClick('hold-bills');
          }}
        />
      </div>
    );
  }

    const isDocumentFocused = Boolean(
    (currentTab === 'hold-bills' && onholdInvoiceFocused) ||
    (currentTab === 'quotations' && quotationFocused) ||
    (currentTab === 'refunds' && salesReturnFocused)
  );

  return (
    <div className={`erp-page ${currentTab==='refunds' && salesReturnFocused?'sales-return-focus':''} ${currentTab==='hold-bills' && onholdInvoiceFocused?'onhold-invoice-focus':''} ${currentTab==='quotations' && quotationFocused?'quotation-form-focus':''}`} data-focused={isDocumentFocused}
      style={{
        padding: isDocumentFocused ? '12px' : '24px 32px',
        flex: 1,
        height: '100%',
        maxHeight: '100%',
        minHeight: 0,
        width: '100%',
        maxWidth: '100%',
        boxSizing: 'border-box',
        backgroundColor: '#f8fafc',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {!isDocumentFocused && (
        <>
      {/* Page Header (Fixed / Sticky at Top) - Matching InventoryHub / EmployeesHub */}
      <div className="erp-page-header"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        <div>
          <h1 className="erp-page-title"

          >
            Sales Management
          </h1>
          <p className="erp-page-description">
            Create and manage commercial invoices, quotations, held bills, and sales returns.
          </p>
        </div>

        {/* Action Button matching current active tab - Matching InventoryHub */}
          <div className="invoice-page-actions" style={{display:'flex',alignItems:'center',gap:'8px'}}>
          <button
            className={`erp-button${!canCreatePos ? ' erp-action-restricted' : ''}`}
            type="button"
            aria-disabled={!canCreatePos || undefined}
            onClick={() => guardAction(canCreatePos, { action: 'open the POS terminal', moduleName: 'Sales / POS', permission: 'ONHOLD_CREATE or SALES_CREATE' }, () => handleTabClick('pos'))}
            style={{
              backgroundColor: 'var(--erp-accent)',
              color: '#ffffff',
              padding: '9px 18px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            <ShoppingCart size={17} /> Open POS
          </button>
          </div>

      </div>

      {/* Subtabs Bar (Underline Style matching InventoryHub - Fixed / Sticky) */}
      <ErpTabs module="invoicing"
        style={{
          display: 'flex',
          alignItems: 'center',
          borderBottom: '1px solid #e2e8f0',
          flexShrink: 0,
        }}
      >
        {INVOICING_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = currentTab === tab.id;

          return (
            <ErpTab tabId={tab.id} data-active={isActive} aria-pressed={isActive}
              key={tab.id}
              type="button"
              onClick={() => handleTabClick(tab.id)}

            >
              <Icon size={16} />
              {tab.label}
            </ErpTab>
          );
        })}
      </ErpTabs>
        </>
      )}

      {!canViewCurrentTab && (
        <NoPermissionState pageName={currentTabLabel} />
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 3: SALES (Commercial Invoices - Standardized Inventory Structure) */}
      {/* ------------------------------------------------------------- */}
      {canViewCurrentTab && currentTab === 'sales' && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: '16px', overflow: 'hidden' }}>
          {/* Search Bar & Action Controls (GRN Style Theme) */}
          <div className="invoice-directory-toolbar"
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              padding: '10px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              width: '100%',
              maxWidth: '100%',
              boxSizing: 'border-box',
              flexWrap: 'nowrap',
              flexShrink: 0,
            }}
          >
            {/* Left Control: Search Input */}
            <div style={{ position: 'relative', flex: 1, minWidth: '180px' }}>
              <Search
                size={17}
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '11px',
                  color: '#94a3b8',
                  pointerEvents: 'none',
                }}
              />
              <input className="erp-field"
                type="text"
                placeholder="Search by invoice number, customer..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: '100%',
                  height: '38px',
                  padding: '0 32px 0 38px',
                  border: '1px solid #cbd5e1',
                  outline: 'none',
                  backgroundColor: '#ffffff',
                  color: '#0f172a',
                  boxSizing: 'border-box',
                  boxShadow: 'none',
                  transition: 'border-color 0.15s ease',
                }}
                onFocus={(e) => {
                  e.currentTarget.style.borderColor = '#0284c7';
                  e.currentTarget.style.boxShadow = 'none';
                }}
                onBlur={(e) => {
                  e.currentTarget.style.borderColor = '#cbd5e1';
                  e.currentTarget.style.boxShadow = 'none';
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '10px',
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#94a3b8',
                    padding: '2px',
                  }}
                  title="Clear search text"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <button type="button" className={`erp-button erp-button-primary invoice-toolbar-create${!canCreateSalesInvoice ? ' erp-action-restricted' : ''}`} aria-disabled={!canCreateSalesInvoice || undefined} disabled={creatingMergedInvoice} onClick={handleCreateInvoiceFromSales}><Plus size={15}/>New Invoice</button>

            {/* Right Controls: Filters, Print, Refresh (GRN Theme) */}
            <div className="purchase-date-controls" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, flexWrap: 'wrap' }}>
              <DateRangePicker documentType="Invoice" placeholder="Date Range" from={startDate} to={endDate} onChange={(from, to) => { setStartDate(from); setEndDate(to); }} />

              <FilterSelect value={filterStatus} onChange={event=>setFilterStatus(event.target.value)} className="invoice-full-label-filter" aria-label="Invoice status" searchable={false}>
                {invoiceFilters.find(filter=>filter.key==='status').options.map(([value,label])=><option key={value} value={value}>{label}</option>)}
              </FilterSelect>
              <InvoiceFilters filters={invoiceFilters.filter(filter=>filter.key!=='status')} onClearAll={clearInvoiceFilters}/>

              <button
                type="button"
                onClick={handlePrintInvoiceDirectory}
                style={{
                  height: '38px',
                  width: '38px',
                  minWidth: '38px',
                  padding: 0,
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  color: '#334155',
                  fontSize: 'var(--erp-text-body)',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  cursor: 'pointer',
                  boxSizing: 'border-box',
                  boxShadow: 'none',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  transition: 'all 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = '#f8fafc';
                  e.currentTarget.style.borderColor = '#94a3b8';
                  e.currentTarget.style.color = '#0f172a';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = '#ffffff';
                  e.currentTarget.style.borderColor = '#cbd5e1';
                  e.currentTarget.style.color = '#334155';
                }}
                title="Print Sales Invoices Directory (A4)"
                aria-label="Print Sales Invoices Directory (A4)"
              >
                <Printer size={15} />
              </button>

              <button
                type="button"
                onClick={loadBackendInvoices}
                style={{
                  height: '38px',
                  width: '38px',
                  minWidth: '38px',
                  padding: 0,
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  color: '#334155',
                  fontSize: 'var(--erp-text-body)',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  cursor: 'pointer',
                  boxSizing: 'border-box',
                  boxShadow: 'none',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  transition: 'all 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = '#f8fafc';
                  e.currentTarget.style.borderColor = '#94a3b8';
                  e.currentTarget.style.color = '#0f172a';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = '#ffffff';
                  e.currentTarget.style.borderColor = '#cbd5e1';
                  e.currentTarget.style.color = '#334155';
                }}
                title="Refresh invoice records"
                aria-label="Refresh invoice records"
                disabled={loadingInvoices}
              >
                <RefreshCw size={15} className={loadingInvoices ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          <InvoiceFilterTags filters={invoiceFilters} onClearAll={clearInvoiceFilters} extraFilters={[
            ...(startDate || endDate?[{key:'date',label:`Date: ${startDate || 'Start'} – ${endDate || 'Today'}`,remove:()=>{setStartDate('');setEndDate('');}}]:[]),
            ...(searchQuery?[{key:'search',label:`Search: ${searchQuery}`,remove:()=>setSearchQuery('')}]:[]),
          ]}/>

          {/* Invoices Table Card (Fixed Table Frame, Sticky Header, Internal Scroll for Data Rows Only - GRN Theme) */}
          <div className="erp-table-frame"
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              overflow: 'hidden',
              width: '100%',
              maxWidth: '100%',
              boxSizing: 'border-box',
              boxShadow: 'none',
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div className="erp-table-scroll" style={{ width: '100%', maxWidth: '100%', overflowY: 'auto', overflowX: 'auto', flex: 1, minHeight: 0 }}>
              <table className={`erp-table${!loadingInvoices && !filteredInvoices.length?' sales-table-is-empty':''}`} style={{ width: '100%', minWidth: '920px', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#fafbfc' }}>
                    {visibleColumns.invoiceNumber && (
                      <th className="erp-table-heading" style={{ width: '14%', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                        INVOICE #
                      </th>
                    )}
                    {visibleColumns.customer && (
                      <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                        CUSTOMER
                      </th>
                    )}
                    {visibleColumns.date && (
                      <th className="erp-table-heading" style={{ width: '11%', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                        DATE
                      </th>
                    )}
                    {visibleColumns.total && (
                      <th className="erp-table-heading onhold-money" style={{ width: '13%', textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                        VALUES
                      </th>
                    )}
                    {visibleColumns.payment && (
                      <th className="erp-table-heading" style={{ width: '12%', textAlign: 'center', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                        PAYMENT
                      </th>
                    )}
                    {visibleColumns.delivery && (
                      <th className="erp-table-heading" style={{ width: '13%', textAlign: 'center', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                        DELIVERY
                      </th>
                    )}
                    {visibleColumns.status && (
                      <th className="erp-table-heading" style={{ width: '11%', textAlign: 'center', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                        STATUS
                      </th>
                    )}
                    <th className="erp-table-heading erp-table-actions" style={{ width: '10%', textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                      ACTIONS
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {loadingInvoices ? (
                    <tr>
                      <td className="erp-table-cell" colSpan={Object.values(visibleColumns).filter(Boolean).length+1} style={{ textAlign: 'center', color: '#64748b' }}>
                        Loading invoices...
                      </td>
                    </tr>
                  ) : filteredInvoices.length === 0 ? (
                    <SalesTableEmptyState colSpan={Object.values(visibleColumns).filter(Boolean).length+1} title={invoices.length?'No Invoices Match Your Filters':'No Invoices Found'} description={invoices.length?'Try a different search or clear the filters to see more invoices.':'Click + New Invoice to create an invoice from warehouse-reviewed onhold bills.'}/>
                  ) : (
                    filteredInvoices.map((inv, idx) => (
                      <tr
                        key={inv.id || idx}
                        tabIndex={0} onKeyDown={event=>{if(event.target===event.currentTarget && ['Enter',' '].includes(event.key)){event.preventDefault();event.currentTarget.click();}}}
                        onClick={async () => {
                          try {
                            const res = await salesApi.getById(inv.publicId || inv.id);
                            setSelectedInvoice({ ...inv, ...(res.data?.data || res.data) });
                            if (onNavigate) {
                              onNavigate('invoicing', 'sales', '', { publicId: inv.publicId || inv.id });
                            }
                          } catch (e) {
                            addToast(e.message, 'error');
                          }
                        }}
                        style={{
                          borderBottom: '1px solid #f1f5f9',
                          cursor: 'pointer',
                          transition: 'background-color 0.1s ease',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                        title="Click row to view complete invoice details"
                      >
                        {/* Invoice # */}
                        {visibleColumns.invoiceNumber && (
                          <td className="erp-table-cell">
                            <span className="erp-table-code" style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>
                              {inv.invoiceNumber}
                            </span>
                          </td>
                        )}

                        {/* Customer */}
                        {visibleColumns.customer && (
                          <td className="erp-table-cell invoice-customer-cell" style={{ fontWeight: 600, color: '#0f172a' }}>
                            <span>{inv.customerName}</span>
                            {inv.customerAddress && <small className="invoice-customer-address">{inv.customerAddress}</small>}
                          </td>
                        )}

                        {/* Date */}
                        {visibleColumns.date && (
                          <td className="erp-table-cell erp-table-date" style={{ color: '#475569', whiteSpace: 'nowrap' }}>
                            {documentDate(inv.createdAt || inv.invoiceDate)}
                          </td>
                        )}

                        {/* Total */}
                        {visibleColumns.total && (() => {
                          const prevOut = Number(inv.previousOutstandingBalance || 0) || (inv.carriedOutstandings || []).reduce((s, e) => s + Number(e?.amount ?? e?.currentRemaining ?? 0), 0);
                          const carriedAdv = (inv.carriedAdvances || []).reduce((s, e) => s + Number(e?.amount ?? e?.currentRemaining ?? 0), 0);
                          const prevAdv = Number(inv.previousAdvanceBalance || 0) || carriedAdv || Number(inv.advanceAppliedAmount || 0);
                          const netVal = Number(invoiceTotal(inv) || 0);
                          const totalToPay = Math.max(0, netVal + prevOut - prevAdv);
                          const fmt = (v) => v.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                          return (
                            <td className="erp-table-cell onhold-money onhold-bill-total" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                              <div>LKR {fmt(totalToPay)}</div>
                              {prevOut > 0 && (
                                <small style={{ display: 'block', fontSize: '11px', fontWeight: 500, color: '#b45309' }}>
                                  + Outst: LKR {fmt(prevOut)}
                                </small>
                              )}
                              {prevAdv > 0 && (
                                <small style={{ display: 'block', fontSize: '11px', fontWeight: 500, color: '#15803d' }}>
                                  − Adv: LKR {fmt(prevAdv)}
                                </small>
                              )}
                            </td>
                          );
                        })()}

                        {/* Payment Status */}
                        {visibleColumns.payment && (
                          <td className="erp-table-cell" style={{ textAlign: 'center' }}>
                            {invoiceDocumentStatus(inv)==='CANCELLED'?'—':(()=>{
                              const ps=invoicePaymentValue(inv);
                              return <StatusBadge status={ps==='PENDING'?'UNPAID':ps} label={ps==='PENDING'?'Unpaid':ps==='PARTIAL'?'Partially Paid':ps==='PAID_MORE'?'Overpaid':'Paid'}/>;
                            })()}
                          </td>
                        )}

                        {/* Delivery Status */}
                        {visibleColumns.delivery && (
                          <td className="erp-table-cell" style={{ textAlign: 'center' }}>
                            <StatusBadge {...invoiceDeliveryBadge(inv)}/>
                          </td>
                        )}

                        {/* Status */}
                        {visibleColumns.status && (
                          <td className="erp-table-cell" style={{ textAlign: 'center' }}>
                            <StatusBadge status={invoiceDocumentStatus(inv)}/>
                          </td>
                        )}

                        {/* Actions (GRN Theme) */}
                        <td className="erp-table-cell erp-table-actions" style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', justifyContent: 'flex-end' }}>

                            {isInvoicePendingDelivery(inv) && (
                              <button aria-label="Edit Invoice" aria-disabled={!canEditSalesInvoice || undefined} className={`erp-table-icon-action${!canEditSalesInvoice ? ' erp-action-restricted' : ''}`}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  guardAction(canEditSalesInvoice, { action: 'edit sales invoices', moduleName: 'Sales Invoices', permission: 'SALES_EDIT' }, () => handleEditInvoiceInCreatePage(inv));
                                }}
                                style={{
                                  width: '30px',
                                  height: '30px',
                                  background: '#ffffff',
                                  border: '1px solid #bae6fd',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  color: '#0284c7',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  transition: 'all 0.15s ease',
                                }}
                                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f0f9ff')}
                                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#ffffff')}
                                title="Edit Invoice"
                              >
                                <Edit2 size={13} />
                              </button>
                            )}
                            <button aria-label="Print Invoice" className="erp-table-icon-action"
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handlePrintInvoice(inv);
                              }}
                              style={{
                                width: '30px',
                                height: '30px',
                                background: '#ffffff',
                                border: '1px solid #bae6fd',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                color: '#0284c7',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                transition: 'all 0.15s ease',
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f0f9ff')}
                              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#ffffff')}
                              title="Print Invoice PDF"
                            >
                              <Printer size={13} />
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
      {/* TAB: HOLD BILLS (Standardized Inventory Structure) */}
      {/* ------------------------------------------------------------- */}
      {(canViewCurrentTab && currentTab==='hold-bills') && <OnholdBillsTable bills={heldBills} loading={loadingHeldBills} user={user}
        scope={heldOwnerScope} onScopeChange={value=>{setHeldOwnerScope(value);setSelectedHeldIds([]);}}
        query={heldSearchQuery} onQueryChange={setHeldSearchQuery} status={heldStatusFilter} onStatusChange={setHeldStatusFilter}
        onRefresh={loadHeldBills} onView={setSelectedHeldDetail} onPrint={handlePrintOnhold} onEdit={handleOpenStockAdjustment} onCancel={handleCancelOnhold}
        selected={selectedHeldIds} onSelect={setSelectedHeldIds} onMerge={createInvoiceFromHeld} merging={creatingMergedInvoice}
        workspace={heldWorkspace} initialSelection={startInvoiceSelection} initialCustomer={initialInvoiceCustomer} onWorkspaceChange={handleOnholdWorkspaceChange} reviewQueue={warehouseReviewQueue} onReviewQueueChange={setWarehouseReviewQueue}
/>}

      {/* ------------------------------------------------------------- */}
      {/* TAB 1: QUOTATIONS (Standardized Inventory Structure) */}
      {/* ------------------------------------------------------------- */}
      {/* TAB 3: REFUNDS (Sales Returns) */}
      {/* ------------------------------------------------------------- */}
      {canViewCurrentTab && currentTab === 'refunds' && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <SalesReturnsView embedded={true} onWorkspaceChange={setSalesReturnFocused} />
        </div>
      )}



      {/* ------------------------------------------------------------- */}
      {/* TAB 7: QUOTATIONS (Draft Quotations & Proposals) */}
      {/* ------------------------------------------------------------- */}
      {canViewCurrentTab && currentTab === 'quotations' && (
        <QuotationView
          onFormModeChange={setQuotationFocused}
          onConvertToInvoice={() => {
            loadBackendInvoices();
          }}
        />
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 8: PERFORMANCE (Staff Performance Rankings - GRN Toolbar) */}
      {/* ------------------------------------------------------------- */}
      {canViewCurrentTab && currentTab === 'performance' && (
        <section className="sales-performance-page" aria-label="Sales performance">
          <div
            className="master-toolbar sales-performance-grn-toolbar"
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              padding: '10px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              width: '100%',
              maxWidth: '100%',
              boxSizing: 'border-box',
              flexWrap: 'wrap',
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: '260px', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: '220px' }}>
                <SearchBar
                  value={performanceSearch}
                  onChange={(e) => setPerformanceSearch(e.target.value)}
                  onClear={() => setPerformanceSearch('')}
                  placeholder="Search staff by name or username..."
                  ariaLabel="Search staff performance"
                />
              </div>
            </div>

            <div className="purchase-date-controls" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, flexWrap: 'wrap' }}>
              <DateRangePicker
                documentType="Performance"
                placeholder="Date range"
                from={performanceFromDate}
                to={performanceToDate}
                onChange={(from, to) => {
                  setPerformanceFromDate(from);
                  setPerformanceToDate(to);
                }}
              />

              {(performanceSearch || performanceFromDate || performanceToDate) && (
                <button
                  className="erp-button"
                  type="button"
                  onClick={() => {
                    setPerformanceSearch('');
                    setPerformanceFromDate('');
                    setPerformanceToDate('');
                  }}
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
                  title="Reset all filters to default"
                >
                  <X size={13} /> Reset
                </button>
              )}

              <button
                type="button"
                className="sales-performance-icon-btn"
                onClick={() => {
                  const rows = (performanceSnapshot.staff || []).map((row) => ({
                    rank: `#${row.rank}`,
                    staff: row.fullName || row.username,
                    salesValue: `Rs. ${Number(row.originalAmount || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                    totalReturn: `Rs. ${Number(row.salesReturnAmount ?? (Number(row.goodReturnAmount || 0) + Number(row.damagedReturnAmount || 0))).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                    bills: row.billCount || 0,
                    ranges: row.rangeMilestones || 0,
                    targets: row.targetAchievements?.length || 0,
                  }));
                  const periodText =
                    performanceFromDate || performanceToDate
                      ? `${performanceFromDate || performanceToDate} to ${performanceToDate || performanceFromDate}`
                      : performanceSnapshot.data?.periodStart && performanceSnapshot.data?.periodEnd
                        ? `${performanceSnapshot.data.periodStart} to ${performanceSnapshot.data.periodEnd}`
                        : 'Current Month';
                  printA4Report({
                    title: 'Staff Performance Report',
                    subtitle: `Period: ${periodText}`,
                    columns: [
                      { key: 'rank', label: 'Rank' },
                      { key: 'staff', label: 'Staff' },
                      { key: 'salesValue', label: 'Sales Value', align: 'right' },
                      { key: 'totalReturn', label: 'Total Sales Return', align: 'right' },
                      { key: 'bills', label: 'Total Bills', align: 'right' },
                      { key: 'ranges', label: 'Ranges Achieved', align: 'right' },
                      { key: 'targets', label: 'Targets Achieved', align: 'right' },
                    ],
                    rows,
                  });
                }}
                style={{
                  height: '38px',
                  width: '38px',
                  minWidth: '38px',
                  padding: 0,
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  color: '#334155',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  boxSizing: 'border-box',
                  boxShadow: 'none',
                  transition: 'all 0.15s ease',
                }}
                title="Print Staff Performance (A4)"
                aria-label="Print Staff Performance (A4)"
                disabled={performanceLoading}
              >
                <Printer size={15} />
              </button>

              <button
                type="button"
                className="sales-performance-icon-btn"
                onClick={() => setPerformanceRefreshKey((k) => k + 1)}
                style={{
                  height: '38px',
                  width: '38px',
                  minWidth: '38px',
                  padding: 0,
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  color: '#334155',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  boxSizing: 'border-box',
                  boxShadow: 'none',
                  transition: 'all 0.15s ease',
                }}
                title="Refresh performance rankings"
                aria-label="Refresh performance rankings"
                disabled={performanceLoading}
              >
                <RefreshCw size={15} className={performanceLoading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          <PosStaffPerformance
            user={user}
            fromDate={performanceFromDate}
            toDate={performanceToDate}
            searchQuery={performanceSearch}
            refreshKey={performanceRefreshKey}
            showMonthFilter={false}
            onLoadingChange={setPerformanceLoading}
            onDataChange={setPerformanceSnapshot}
          />
        </section>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: Customise Columns */}
      {/* ------------------------------------------------------------- */}
      {showColumnModal && (
        <div
          className="modal-backdrop"
          style={{ padding: '12px', zIndex: 1050, overflowY: 'auto' }}
        >
          <div
            className="glass-modal"
            style={{
              width: '100%',
              maxWidth: '420px',
              padding: '24px',
              borderRadius: '12px',
              backgroundColor: '#ffffff',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid #e2e8f0', paddingBottom: '10px' }}>
              <h3 style={{ margin: 0, fontSize: 'var(--erp-text-section)', color: '#0f172a' }}>Customise Invoicing Columns</h3>
              <button
                type="button"
                onClick={() => setShowColumnModal(false)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: 'var(--erp-text-field)' }}>
              {Object.keys(visibleColumns).map((colKey) => (
                <label
                  key={colKey}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '6px 8px',
                    borderRadius: '6px',
                    backgroundColor: '#f8fafc',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={visibleColumns[colKey]}
                    onChange={(e) =>
                      setVisibleColumns({
                        ...visibleColumns,
                        [colKey]: e.target.checked,
                      })
                    }
                  />
                  <span style={{ textTransform: 'capitalize', color: '#334155', fontWeight: 500 }}>
                    {colKey.replace(/([A-Z])/g, ' $1')}
                  </span>
                </label>
              ))}
            </div>

            <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-primary erp-button erp-button-primary"
                onClick={() => setShowColumnModal(false)}
                style={{ borderColor: '#0284c7', padding: '6px 16px' }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: View Invoice Details */}
      {/* ------------------------------------------------------------- */}
      {selectedInvoice && (
        <InvoiceViewModal
          invoice={selectedInvoice}
          onClose={handleCloseInvoiceModal}
          onPrint={handlePrintInvoice}
          canEdit={isInvoicePendingDelivery(selectedInvoice)}
          onEdit={(inv) => {
            guardAction(canEditSalesInvoice, { action: 'edit sales invoices', moduleName: 'Sales Invoices', permission: 'SALES_EDIT' }, () => handleEditInvoiceInCreatePage(inv || selectedInvoice));
          }}
          canVoid={true}
          onVoid={handleCancelCommercialInvoice}
          onViewHeldDetail={async (bill) => {
            try {
              const res = await salesApi.getById(bill.id);
              setSelectedHeldDetail(res.data?.data || res.data);
            } catch (e) {
              addToast(e.message, 'error');
            }
          }}
        />
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: Edit Commercial Invoice */}
      {/* ------------------------------------------------------------- */}
      {editingInvoice && (
        <div
          className="modal-backdrop"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            zIndex: 1200,
            overflowY: 'auto',
          }}
          onClick={() => setEditingInvoice(null)}
        >
          <div
            className="glass-modal erp-edit-invoice-modal purchasing-no-shadows"
            style={{
              width: '100%',
              maxWidth: 'min(calc(780px + 3in), 96vw)',
              maxHeight: '92vh',
              display: 'flex',
              flexDirection: 'column',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '16px',
              boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.25)',
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '18px 24px',
                backgroundColor: '#f8fafc',
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '10px',
                    backgroundColor: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#0284c7',
                    flexShrink: 0,
                  }}
                >
                  <Edit3 size={20} />
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: '1.15rem', color: '#0f172a', fontWeight: 800 }}>
                      Edit Invoice: <span className="erp-table-code" style={{ fontSize: '0.95rem' }}>{editingInvoice.invoiceNumber}</span>
                    </h3>
                    <StatusBadge status={invoiceDocumentStatus(editingInvoice)}/>
                    <StatusBadge {...invoiceDeliveryBadge(editingInvoice)}/>
                  </div>
                  <span style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '2px', display: 'block' }}>
                    Issued on {editingInvoice.displayDate || editingInvoice.invoiceDate || 'Today'} · Sales Rep: {editingInvoice.salesman || 'Sales Staff'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingInvoice(null)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#64748b',
                  padding: '6px',
                  borderRadius: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all 0.15s ease',
                }}
                aria-label="Close edit invoice"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Body & Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSaveEditedInvoice();
              }}
              style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}
            >
              <div
                style={{
                  padding: '20px 24px',
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '16px',
                  flex: 1,
                }}
              >
                {/* Audit & Compliance Notice */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px',
                    padding: '10px 14px',
                    backgroundColor: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    borderRadius: '10px',
                    color: '#1e40af',
                    fontSize: '0.82rem',
                    lineHeight: 1.4,
                  }}
                >
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px', color: '#0284c7' }} />
                  <span>
                    Financial entries, tax calculations, and item lines are locked for regulatory and accounting audit integrity. You can update invoice notes, delivery remarks, and instructions below.
                  </span>
                </div>

                {/* 3-Column Info Cards */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '12px' }}>
                  {/* Card 1: Customer */}
                  <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#64748b', fontWeight: 700 }}>
                      Billed Customer
                    </span>
                    <strong style={{ fontSize: '0.92rem', color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {editingInvoice.customerName || 'Walk-in Customer'}
                    </strong>

                  </div>

                  {/* Card 2: Sales Staff */}
                  <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#64748b', fontWeight: 700 }}>
                      Sales Staff
                    </span>
                    <strong style={{ fontSize: '0.92rem', color: '#0f172a' }}>
                      {editingInvoice.salesman || 'Sales Staff'}
                    </strong>

                  </div>

                  {/* Card 3: Financial Summary */}
                  <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#64748b', fontWeight: 700 }}>
                      Financial Summary
                    </span>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Total:</span>
                      <strong style={{ fontSize: '0.88rem', color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
                        LKR {Number(editingInvoice.totalAmount || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Balance:</span>
                      <strong
                        style={{
                          fontSize: '0.88rem',
                          fontVariantNumeric: 'tabular-nums',
                          color: Number(editingInvoice.balanceAmount || 0) > 0 ? '#dc2626' : '#16a34a',
                        }}
                      >
                        LKR {Number(editingInvoice.balanceAmount || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Source Onhold Bills & Packing (if present) */}
                {(editingInvoice.sourceHeldNumbers?.length > 0 || editingInvoice.sourceHeldBills?.length > 0 || editingInvoice.packing) && (
                  <div
                    style={{
                      backgroundColor: '#f0fdf4',
                      border: '1px solid #bbf7d0',
                      borderRadius: '10px',
                      padding: '10px 14px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                    }}
                  >
                    {(editingInvoice.sourceHeldNumbers?.length > 0 || editingInvoice.sourceHeldBills?.length > 0) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#166534', display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <Layers size={13} /> Merged Onhold Bills:
                        </span>
                        {(editingInvoice.sourceHeldBills?.length > 0
                          ? editingInvoice.sourceHeldBills.map((b) => b.number || b.heldNumber)
                          : editingInvoice.sourceHeldNumbers || []
                        ).map((num) => (
                          <span
                            key={num}
                            style={{
                              padding: '2px 8px',
                              backgroundColor: '#ffffff',
                              border: '1px solid #86efac',
                              borderRadius: '6px',
                              fontFamily: 'monospace',
                              fontSize: '0.76rem',
                              fontWeight: 700,
                              color: '#15803d',
                            }}
                          >
                            {num}
                          </span>
                        ))}
                      </div>
                    )}
                    {editingInvoice.packing && (
                      <div style={{ fontSize: '0.78rem', color: '#166534', fontWeight: 600 }}>
                        Packing: Box {editingInvoice.packing.boxes || 0} · Bag {editingInvoice.packing.bags || 0} · P. Bag {editingInvoice.packing.pBags || 0} · Others {editingInvoice.packing.othersText || editingInvoice.packing.others || '—'}
                      </div>
                    )}
                  </div>
                )}

                {/* Line Items Preview */}
                {Array.isArray(editingInvoice.items) && editingInvoice.items.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                      Invoiced Line Items ({editingInvoice.items.length})
                    </span>
                    <div
                      className="erp-table-frame erp-table-scroll"
                      style={{
                        maxHeight: '170px',
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        overflowY: 'auto',
                      }}
                    >
                      <table className="erp-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                        <thead>
                          <tr style={{ backgroundColor: '#f8fafc', color: '#475569', borderBottom: '1px solid #e2e8f0' }}>
                            <th className="erp-table-heading" style={{ width: '36px', textAlign: 'center' }}>#</th>
                            <th className="erp-table-heading" style={{ width: '120px' }}>SKU</th>
                            <th className="erp-table-heading">Product Name</th>
                            <th className="erp-table-heading" style={{ width: '70px', textAlign: 'right' }}>Qty</th>
                            <th className="erp-table-heading" style={{ width: '105px', textAlign: 'right' }}>Unit Price</th>
                            <th className="erp-table-heading" style={{ width: '110px', textAlign: 'right' }}>Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {editingInvoice.items.map((it, idx) => (
                            <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                              <td className="erp-table-cell" style={{ textAlign: 'center', color: '#94a3b8' }}>{idx + 1}</td>
                              <td className="erp-table-cell erp-table-code" style={{ fontFamily: 'monospace', fontWeight: 600, color: '#0284c7' }}>
                                {it.code || it.productSku || it.sku || '-'}
                              </td>
                              <td className="erp-table-cell" style={{ fontWeight: 600, color: '#1e293b' }}>
                                {it.name || it.productName || 'Product item'}
                              </td>
                              <td className="erp-table-cell" style={{ textAlign: 'right', fontWeight: 700, color: '#0f172a' }}>
                                {it.quantity || 1}
                              </td>
                              <td className="erp-table-cell" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#475569' }}>
                                Rs. {(Number(it.unitPrice) || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td className="erp-table-cell" style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#0f172a' }}>
                                Rs. {(Number(it.totalPrice || (it.quantity * it.unitPrice)) || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Editable Notes Section */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label
                      htmlFor="edit-invoice-notes"
                      style={{
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        color: '#1e293b',
                        textTransform: 'uppercase',
                        letterSpacing: '0.4px',
                      }}
                    >
                      Invoice Notes, Delivery Instructions & Remarks
                    </label>
                    <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                      {(editingInvoice.notes || '').length} / 500 characters
                    </span>
                  </div>
                  <textarea
                    id="edit-invoice-notes"
                    rows={4}
                    className="erp-field"
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      backgroundColor: '#f8fbff',
                      color: '#0f172a',
                      fontSize: '0.88rem',
                      fontFamily: 'inherit',
                      lineHeight: 1.5,
                      resize: 'vertical',
                    }}
                    placeholder="Add delivery instructions, special handling, customer purchase order notes, or remarks..."
                    value={editingInvoice.notes || ''}
                    maxLength={500}
                    disabled={savingEditedInvoice}
                    onChange={(e) => setEditingInvoice({ ...editingInvoice, notes: e.target.value })}
                  />
                  <span style={{ fontSize: '0.74rem', color: '#64748b' }}>
                    These remarks will appear on printed invoices, delivery dispatch notes, and customer statements.
                  </span>
                </div>
              </div>

              {/* Modal Footer */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '14px 24px',
                  backgroundColor: '#f8fafc',
                  borderTop: '1px solid #e2e8f0',
                }}
              >
                <button
                  type="button"
                  className="erp-button btn-glass"
                  disabled={savingEditedInvoice}
                  onClick={() => setEditingInvoice(null)}
                  style={{ padding: '8px 16px', fontWeight: 600 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="erp-button erp-button-primary"
                  disabled={savingEditedInvoice}
                  style={{
                    padding: '8px 20px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                  }}
                >
                  {savingEditedInvoice ? (
                    'Saving…'
                  ) : (
                    <>
                      <Check size={16} /> Save Changes
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: Held Bill Inspection */}
      {/* ------------------------------------------------------------- */}
      {statusChangeDialog}
            {selectedHeldDetail && <HeldBillDetails key={selectedHeldDetail.id} bill={selectedHeldDetail} user={user} onClose={()=>setSelectedHeldDetail(null)} onChanged={loadHeldBills} onEdit={handleOpenStockAdjustment} onCancel={handleCancelOnhold}/>}


      {/* ------------------------------------------------------------- */}
      {/* MODAL: Warehouse Stock Adjustment */}
      {/* ------------------------------------------------------------- */}
      {/* ------------------------------------------------------------- */}




    </div>
  );
}
