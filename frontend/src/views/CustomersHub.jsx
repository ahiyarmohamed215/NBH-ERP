import {customerAccountPosition} from '../utils/customerAccountPosition';
import CustomerOutstandingTable from '../components/CustomerOutstandingTable';
import {usePurchasingStatusChange} from '../hooks/usePurchasingStatusChange';
import {customerOutstandingInvoices,outstandingPaymentStatus} from '../utils/customerOutstanding';
import {hasPermission} from '../utils/moduleAccess';
import {conflictingCustomerGroup} from '../utils/customerGroupAssignment';
import useModuleTab from '../hooks/useModuleTab';
import ErpTabs, {ErpTab} from '../components/ErpTabs';
import { Trash2 } from 'lucide-react';
import StatusBadge from '../components/StatusBadge';
import SalesTableEmptyState from '../components/SalesTableEmptyState';
import CustomerDetailsModal from '../components/CustomerDetailsModal';
import CustomerEditorModal from '../components/CustomerEditorModal';
import FilterSelect from '../components/FilterSelect';
import SearchBar from '../components/SearchBar';
import './CustomersHub.css';
import '../components/PurchaseProductSearch.css';
import '../components/PurchaseInspectionModal.css';
import './GrnView.css';
import useRecordDeletion from '../hooks/useRecordDeletion';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  customerApi,
  salesmanApi,
  salesApi,
  customerGroupApi,
  deliveryRouteApi,
  routeApi,
  pdfApi,
  paymentApi,
} from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { canEditModule } from '../utils/permissionUtils';
import { useDataSync } from '../hooks/useDataSync';
import {
  printA4Report,
  printCustomerStatementA4,
  printCustomerGroupRosterA4,
  printCustomerDirectoryA4,
  printCustomerLedgerA4,
} from '../utils/printReport';
import {
  Users,
  UserCheck,
  Plus,
  Edit2,
  Search,
  RefreshCw,
  X,
  CheckCircle,
  Ban,
  MapPin,
  MessageSquare,
  FileText,
  DollarSign,
  Phone,
  Mail,
  Building,
  Navigation,
  ShieldAlert,
  AlertTriangle,
  Copy,
  Check,
  Table,
  ListFilter,
  Upload,
  Download,
  ArrowLeft,
  History,
  Clock,
  ArrowUpRight,
  ArrowDownLeft,
  Printer,
  Receipt,
  Calendar,
  CreditCard,
  ChevronRight,
  Eye,
  Target,
} from 'lucide-react';
import CustomerMonthlyRangeHub from './CustomerMonthlyRangeHub';
import { historyDocumentReference, historyDetailRows } from '../utils/customerHistoryDetails';

export default function CustomersHub({ activeSubTab = 'list', onSubTabChange, deliveryMode = false, onWorkspaceChange, routeParams = {}, onNavigate, setDocumentLabel }) {
  const { user } = useAuth();
  const canEditCustomer = canEditModule(user, deliveryMode ? 'DELIVERY' : 'CUSTOMER');
  const customerDeletion=useRecordDeletion('CUSTOMER','Customer',()=>loadInitialData());
  const routeDeletion=useRecordDeletion('DELIVERY_ROUTE','Delivery route',async()=>{handleCloseRouteView();await loadInitialData();});
  const {requestStatusChange:requestRouteStatusChange,statusChangeDialog:routeStatusDialog}=usePurchasingStatusChange();
  const { addToast } = useToast();

  const [moduleTab, setModuleTab] = useModuleTab(deliveryMode ? 'delivery' : 'customers',deliveryMode ? 'routes' : activeSubTab === 'routes' ? 'groups' : activeSubTab === 'ranges' ? 'targets' : activeSubTab,deliveryMode ? 'routes' : 'list',user);
  const activeTab = deliveryMode ? 'groups' : moduleTab;
  const setActiveTab = tab => setModuleTab(deliveryMode ? 'routes' : tab);
  const groupText = text => deliveryMode ? text.replaceAll('Customer Groups', 'Delivery Routes').replaceAll('Customer Group', 'Delivery Route').replaceAll('Customer group', 'Delivery route').replaceAll('customer groups', 'delivery routes').replaceAll('customer group', 'delivery route').replaceAll('Groups', 'Routes').replaceAll('Group', 'Route').replaceAll('group', 'route') : text;
  const groupApi = deliveryMode ? deliveryRouteApi : customerGroupApi;

  // Data states
  const [customers, setCustomers] = useState([]);
  const [salesmen, setSalesmen] = useState([]);
  const [loading, setLoading] = useState(false);

  // Customer List Filters (Defaults to ALL so all statuses and all groups are shown by default)
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'INACTIVE'
  const [groupFilter, setGroupFilter] = useState('ALL'); // 'ALL' | groupId

  // Customer Status Change Confirmation Modal
  const [confirmStatusModal, setConfirmStatusModal] = useState({
    isOpen: false,
    customer: null,
  });

  // Customer Add/Edit Modal
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [customerForm, setCustomerForm] = useState({
    code: '',
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
    creditLimit: '0',
  });
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [viewingCustomer, setViewingCustomer] = useState(null);

  const handleCloseCustomerModal = () => {
    setViewingCustomer(null);
    if (routeParams?.publicId && onNavigate) {
      onNavigate('customers', 'list');
    }
  };

  // Deep-link resolution for :publicId
  useEffect(() => {
    if (routeParams?.publicId) {
      customerApi.getById(routeParams.publicId)
        .then((res) => {
          const c = res.data?.data || res.data;
          if (c) setViewingCustomer(c);
        })
        .catch((err) => {
          console.warn('Failed to load customer by public identifier:', err);
        });
    }
  }, [routeParams?.publicId]);

  // Update document label for Breadcrumbs and dynamic title
  useEffect(() => {
    if (viewingCustomer?.name) {
      setDocumentLabel?.(`${viewingCustomer.customerCode || viewingCustomer.code || ''} - ${viewingCustomer.name}`.trim());
    }
  }, [viewingCustomer, setDocumentLabel]);

  // Customer History State
  const [selectedHistoryCustomerId, setSelectedHistoryCustomerId] = useState('');
  const [customerSearchInput, setCustomerSearchInput] = useState('');
  const [isCustomerSearchOpen, setIsCustomerSearchOpen] = useState(false);
  const searchContainerRef = useRef(null);
  const [historyTableTab, setHistoryTableTab] = useState('invoices'); // 'invoices' | 'advances' | 'payments' | 'cheques' | 'outstanding'

  // Per-table search and filter states
  const [invoiceSearchQuery, setInvoiceSearchQuery] = useState('');
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState('ALL');

  const [advanceSearchQuery, setAdvanceSearchQuery] = useState('');
  const [advanceStatusFilter, setAdvanceStatusFilter] = useState('ALL');

  const [paymentSearchQuery, setPaymentSearchQuery] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('ALL');

  const [chequeSearchQuery, setChequeSearchQuery] = useState('');
  const [chequeStatusFilter, setChequeStatusFilter] = useState('ALL');

  const [outstandingSearchQuery, setOutstandingSearchQuery] = useState('');
  const [outstandingStatusFilter, setOutstandingStatusFilter] = useState('ALL');

  const [previewModalDoc, setPreviewModalDoc] = useState(null);

  const historyPreviewRequest = useRef(0);
  const escapePrintText = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fetchHistoryDocument = async (docType, data) => {
    const response = await (docType.includes('Invoice') ? salesApi : paymentApi).getById(data.id);
    return { ...response.data, customerName: response.data.customerName || selectedHistoryCustomer?.name };
  };
  const openHistoryDocument = async (docType, data) => {
    const request = ++historyPreviewRequest.current;
    setPreviewModalDoc({ docType, data, loading: true });
    try {
      const details = await fetchHistoryDocument(docType, data);
      setPreviewModalDoc((current) => current && request === historyPreviewRequest.current ? { docType, data: details } : current);
    } catch (err) {
      setPreviewModalDoc((current) => current && request === historyPreviewRequest.current ? { ...current, loading: false, error: 'Could not load full details. Close and try again.' } : current);
    }
  };
  const printHistoryDocument = async (docType, data) => {
    try {
      if (docType.includes('Invoice')) {
        await pdfApi.printInvoice(data.id);
      } else {
        const details = data;
        printA4Report({
          title: docType,
          subtitle: `Reference: ${escapePrintText(historyDocumentReference(details))}`,
          columns: [{ header: 'Detail', accessor: 'label' }, { header: 'Value', accessor: 'value' }],
          data: historyDetailRows(details).map((field) => ({ label: escapePrintText(field.label), value: escapePrintText(field.value) })),
        });
      }
    } catch (err) {
      addToast('Failed to print document: ' + err.message, 'error');
    }
  };

  // Routes / Groups State
  const [routes, setRoutes] = useState([]);
  const groupDialogRef = useRef(null);

  // Inline Route View state (replaces all popups for Groups & Routes)
  const [selectedRoute, setSelectedRoute] = useState(null);
  const [isCreatingRoute, setIsCreatingRoute] = useState(false);
  const [routeNameRequired, setRouteNameRequired] = useState(false);
  const [routeModalMode, setRouteModalMode] = useState('view'); // 'view' or 'edit'
  const [groupStatusFilter, setGroupStatusFilter] = useState('all'); // 'all', 'active', 'inactive'
  const [routeEditForm, setRouteEditForm] = useState({
    name: '',
    routeCode: '',
    description: '',
    salesmanId: '',
    isActive: true,
    selectedCustomerIds: [],
  });
  const [customerSearchInRoute, setCustomerSearchInRoute] = useState('');
  const [routeSearchTerm, setRouteSearchTerm] = useState('');

  // Staff search state in group edit form
  const [staffSearchQuery, setStaffSearchQuery] = useState('');
  const [isStaffSearchOpen, setIsStaffSearchOpen] = useState(false);
  const staffSearchRef = useRef(null);

  // Inline customer search & add state (No separate modal popup)
  const [inlineCustomerSearch, setInlineCustomerSearch] = useState('');
  const [isInlineCustomerSearchOpen, setIsInlineCustomerSearchOpen] = useState(false);
  const inlineCustomerSearchRef = useRef(null);

  // Sync subTab prop
  useEffect(() => {
    if (activeSubTab) {
      setActiveTab(
        activeSubTab === 'groups' || activeSubTab === 'routes'
          ? 'groups'
          : activeSubTab === 'history'
            ? 'history'
            : activeSubTab === 'targets' || activeSubTab === 'ranges'
              ? 'targets'
              : 'list'
      );
    }
  }, [activeSubTab]);

  // Notify parent container (e.g. DeliveryHub) when route workspace is open/closed
  useEffect(() => {
    if (deliveryMode && onWorkspaceChange) {
      onWorkspaceChange(Boolean(isCreatingRoute || routeModalMode === 'edit'));
    }
  }, [deliveryMode, isCreatingRoute, routeModalMode, onWorkspaceChange]);

  useEffect(() => {
    return () => {
      if (deliveryMode && onWorkspaceChange) {
        onWorkspaceChange(false);
      }
    };
  }, [deliveryMode, onWorkspaceChange]);


  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setIsCustomerSearchOpen(false);
      }
      if (staffSearchRef.current && !staffSearchRef.current.contains(e.target)) {
        setIsStaffSearchOpen(false);
      }
      if (inlineCustomerSearchRef.current && !inlineCustomerSearchRef.current.contains(e.target)) {
        setIsInlineCustomerSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadInitialData = async (options = {}) => {
    const manualRouteRefresh = deliveryMode && options.manual === true;
    const refreshConfig = manualRouteRefresh ? {force:true,skipCache:true,skipDedupe:true} : {};
    setLoading(true);
    try {
      const [cRes, sRes, rRes] = await Promise.allSettled([
        customerApi.getAll({params: {includeInactive: true}, ...refreshConfig}),
        deliveryMode ? Promise.resolve({data: []}) : salesmanApi.getPosStaff(),
        deliveryMode ? deliveryRouteApi.getAll(refreshConfig) : groupApi.getAll(true),
        manualRouteRefresh ? new Promise(resolve => setTimeout(resolve, 300)) : Promise.resolve(),
      ]);

      let loadedCustomers = [];
      if (cRes.status === 'fulfilled') {
        loadedCustomers = cRes.value.data || cRes.value || [];
        setCustomers(loadedCustomers);
        const directoryIds = new Set(loadedCustomers.map((c) => String(c.id)));
        setViewingCustomer(c => c ? loadedCustomers.find(customer => String(customer.id) === String(c.id)) || null : null);
        setSelectedHistoryCustomerId((id) => directoryIds.has(String(id)) ? id : '');
        setPreviewModalDoc((doc) => doc && directoryIds.has(String(doc.data.customerId)) ? doc : null);
      }

      const rawSalesmen = sRes.status === 'fulfilled' ? (sRes.value.data || sRes.value || []) : [];
      // Only the POS-authorized staff lookup supplies group assignment options.
      const combinedStaff = [];
      const seen = new Set();

      rawSalesmen.forEach((s) => {
        const name = s.fullName || s.name || s.username;
        if (name && !seen.has(String(s.id))) {
          seen.add(String(s.id));
          combinedStaff.push({
            id: String(s.id),
            name: name,
            salesmanCode: s.employeeCode || s.salesmanCode || s.code || 'EMP',
            role: 'POS staff',
            phone: s.phone || '',
          });
        }
      });

      setSalesmen(combinedStaff);

      // Load customer groups from backend
      if (rRes.status === 'fulfilled') {
        const rawGroups = Array.isArray(rRes.value?.data)
          ? rRes.value.data
          : (Array.isArray(rRes.value) ? rRes.value : []);
        const loadedGroups = rawGroups.map((r) => ({
          ...r,
          id: r.id,
          name: r.groupName || r.routeName || r.name,
          groupName: r.groupName || r.routeName || r.name,
          routeName: r.groupName || r.routeName || r.name,
          groupCode: r.groupCode || r.routeCode || '',
          routeCode: r.groupCode || r.routeCode || '',
          description: r.description || '',
          isActive: r.isActive !== undefined ? r.isActive : true,
          salesmanId: r.assignedStaffId || r.salesRepId ? String(r.assignedStaffId || r.salesRepId) : '',
          salesmanName: r.assignedStaffName || r.salesRepName || '',
          assignedStaffId: r.assignedStaffId || r.salesRepId ? String(r.assignedStaffId || r.salesRepId) : '',
          assignedStaffName: r.assignedStaffName || r.salesRepName || '',
          customerIds: (r.customerIds || []).map(String),
          createdAt: r.createdAt || new Date().toISOString(),
          status: r.status || (r.isActive !== false ? 'ACTIVE' : 'INACTIVE'),
        }));
        const sortedGroups = [...loadedGroups].sort((a, b) => {
          const timeB = new Date(b.updatedAt || b.createdAt || 0).getTime();
          const timeA = new Date(a.updatedAt || a.createdAt || 0).getTime();
          if (timeB && timeA && timeB !== timeA) return timeB - timeA;
          if (timeB && !timeA) return 1;
          if (!timeB && timeA) return -1;
          return Number(b.id || 0) - Number(a.id || 0);
        });
        setRoutes(sortedGroups);
      } else if (deliveryMode) {
        addToast(rRes.reason?.response?.data?.message || 'Unable to refresh delivery routes. Please try again.', 'error');
      }
    } catch (err) {
      addToast('Error loading data: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  // Shared directory data loads once; realtime invalidations keep every tab current.
  useEffect(() => {
    loadInitialData();
  }, []);

  useDataSync(loadInitialData, [
    'erp:data_changed',
    'erp:customers_updated',
    'erp:roles_updated',
    'erp:users_updated',
    ...(deliveryMode?['erp:delivery_updated']:[]),
  ]);

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    if (onSubTabChange) {
      onSubTabChange(tabId);
    }
  };

  // Helper to find all customer groups a customer belongs to (Active only)
  const getCustomerRoutes = (customerId) => {
    const cid = String(customerId);
    if (deliveryMode) return routes.filter(route => (route.customerIds || []).some(id => String(id) === cid));
    const cObj = customers.find((c) => String(c.id) === cid);
    const activeRoutes = routes.filter((r) => r.isActive !== false);
    const routesByArray = activeRoutes.filter((r) =>
      Array.isArray(r.customerIds) && r.customerIds.some((id) => String(id) === cid)
    );
    const directGroupIds = [
      ...(Array.isArray(cObj?.customerGroupIds) ? cObj.customerGroupIds : []),
      ...(Array.isArray(cObj?.routeIds) ? cObj.routeIds : []),
      ...(cObj?.customerGroupId ? [cObj.customerGroupId] : []),
      ...(cObj?.routeId ? [cObj.routeId] : []),
    ].map(String);

    const directRoutes = activeRoutes.filter((r) => directGroupIds.includes(String(r.id)));
    const combined = [...directRoutes, ...routesByArray];
    return Array.from(new Map(combined.map((r) => [String(r.id), r])).values());
  };

  // Helper for single customer group fallback (Active only)
  const getCustomerRoute = (customerId) => {
    const assigned = getCustomerRoutes(customerId);
    if (assigned.length > 0) return assigned[0];
    const cid = String(customerId);
    const cObj = customers.find((c) => String(c.id) === cid);
    const groupId = cObj?.customerGroupId || cObj?.routeId;
    if (groupId) {
      const g = routes.find((r) => String(r.id) === String(groupId));
      if (g && g.isActive === false) return null;
    }
    const groupName = cObj?.customerGroupName || cObj?.routeName;
    if (groupName) {
      const gByName = routes.find((r) => (r.name || '').trim().toLowerCase() === groupName.trim().toLowerCase());
      if (gByName && gByName.isActive === false) return null;
      return { id: groupId, name: groupName, groupName: groupName, groupCode: cObj.customerGroupCode || cObj.routeCode || '', routeCode: cObj.customerGroupCode || cObj.routeCode || '' };
    }
    return null;
  };

  const customerStatus = c => c?.draft || c?.status === 'DRAFT' ? 'DRAFT' : (c?.isActive ?? c?.active) ? 'ACTIVE' : 'INACTIVE';
  const isCustomerActive = c => customerStatus(c) === 'ACTIVE';

  const handleSelectCustomerForHistory = (c) => {
    if (!c) {
      setSelectedHistoryCustomerId('');
      setCustomerSearchInput('');
    } else {
      setSelectedHistoryCustomerId(String(c.id));
      setCustomerSearchInput(c.name || '');
    }
    setIsCustomerSearchOpen(false);
  };

  const handleViewCustomerHistory = (customer) => {
    if (customer && customer.id) {
      handleSelectCustomerForHistory(customer);
      handleTabChange('history');
    }
  };

  // Currently selected customer for history
  const selectedHistoryCustomer = useMemo(() => {
    if (!selectedHistoryCustomerId) return null;
    return customers.find((c) => String(c.id) === String(selectedHistoryCustomerId)) || null;
  }, [customers, selectedHistoryCustomerId]);

  // Filtered customer list for the Customer History top selector (Only ACTIVE customers)
  const filteredHistoryCustomerOptions = useMemo(() => {
    const activeCustomers = customers.filter((c) => isCustomerActive(c));
    const q = customerSearchInput.toLowerCase().trim();
    if (!q || (selectedHistoryCustomer && q === (selectedHistoryCustomer.name || '').toLowerCase().trim())) {
      return activeCustomers;
    }
    return activeCustomers.filter((c) => {
      const name = (c.name || '').toLowerCase();
      const code = (c.code || c.customerCode || '').toLowerCase();
      const phone = (c.phone || '').toLowerCase();
      const address = (c.address || '').toLowerCase();
      const route = getCustomerRoute(c.id)?.name?.toLowerCase() || '';
      return name.includes(q) || code.includes(q) || phone.includes(q) || address.includes(q) || route.includes(q);
    });
  }, [customers, customerSearchInput, selectedHistoryCustomer, routes]);

  const matchesCustomer = (itemCustomerId, itemCustomerName, itemCustomerCode) => {
    if (!selectedHistoryCustomer) return false;
    const cId = String(selectedHistoryCustomer.id);
    const cName = (selectedHistoryCustomer.name || '').trim().toLowerCase();
    const cCode = (selectedHistoryCustomer.code || selectedHistoryCustomer.customerCode || '').trim().toLowerCase();

    if (itemCustomerId && String(itemCustomerId) === cId) return true;
    if (itemCustomerCode && cCode && String(itemCustomerCode).trim().toLowerCase() === cCode) return true;
    if (!itemCustomerName) return false;
    const rawName = String(itemCustomerName).trim().toLowerCase();
    if (rawName === cName) return true;
    if (cName && (rawName.includes(cName) || cName.includes(rawName))) return true;
    return false;
  };

  const [historyInvoices, setHistoryInvoices] = useState([]);
  const [historyPayments, setHistoryPayments] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    if (!selectedHistoryCustomer?.id) {
      setHistoryInvoices([]);
      setHistoryPayments([]);
      return;
    }
    const loadCustomerFinancialHistory = async () => {
      try {
        setLoadingHistory(true);
        const [invRes, pmtRes] = await Promise.all([
          salesApi.search({ customerId: selectedHistoryCustomer.id, size: 200 }).catch(() => ({ data: [] })),
          paymentApi.search({ customerId: selectedHistoryCustomer.id, size: 200 }).catch(() => ({ data: [] })),
        ]);
        const invList = invRes.data?.content || invRes.data || [];
        const pmtList = pmtRes.data?.content || pmtRes.data || [];
        setHistoryInvoices(invList.map((inv) => ({ ...inv, totalAmount: inv.netTotal ?? inv.totalAmount })));
        setHistoryPayments(pmtList);
      } catch (err) {
        console.error('Failed to load customer financial history:', err);
      } finally {
        setLoadingHistory(false);
      }
    };
    loadCustomerFinancialHistory();
  }, [selectedHistoryCustomer?.id]);

  // Raw Customer Invoices (from real backend API)
  const rawCustomerInvoices = historyInvoices;

  // Filtered Customer Invoices
  const filteredCustomerInvoices = useMemo(() => {
    return rawCustomerInvoices.filter((inv) => {
      if (invoiceStatusFilter !== 'ALL') {
        if ((inv.status || '').toUpperCase() !== invoiceStatusFilter.toUpperCase()) return false;
      }
      if (invoiceSearchQuery.trim()) {
        const q = invoiceSearchQuery.toLowerCase().trim();
        const num = String(inv.invoiceNumber || inv.id || '').toLowerCase();
        const pt = (inv.paymentType || '').toLowerCase();
        const pm = (inv.paymentMethod || '').toLowerCase();
        if (!num.includes(q) && !pt.includes(q) && !pm.includes(q)) return false;
      }
      return true;
    });
  }, [rawCustomerInvoices, invoiceStatusFilter, invoiceSearchQuery]);

  // Raw Customer Advance Payments (from real backend payments with ADVANCE type or unallocated)
  const rawCustomerAdvances = useMemo(() => {
    return historyPayments.filter((p) => p.paymentType === 'ADVANCE' || !p.invoiceNumber);
  }, [historyPayments]);

  // Filtered Customer Advance Payments
  const filteredCustomerAdvances = useMemo(() => {
    return rawCustomerAdvances.filter((adv) => {
      if (advanceStatusFilter !== 'ALL') {
        if ((adv.status || '').toUpperCase() !== advanceStatusFilter.toUpperCase()) return false;
      }
      if (advanceSearchQuery.trim()) {
        const q = advanceSearchQuery.toLowerCase().trim();
        const num = (adv.voucherNo || adv.paymentNumber || adv.id || '').toLowerCase();
        const pm = (adv.paymentMethod || '').toLowerCase();
        if (!num.includes(q) && !pm.includes(q)) return false;
      }
      return true;
    });
  }, [rawCustomerAdvances, advanceStatusFilter, advanceSearchQuery]);

  // Raw Customer Payments (from real backend payments)
  const rawCustomerPayments = useMemo(() => {
    return historyPayments.filter((p) => p.paymentType !== 'ADVANCE' && p.invoiceNumber);
  }, [historyPayments]);

  // Filtered Customer Payments
  const filteredCustomerPayments = useMemo(() => {
    return rawCustomerPayments.filter((pmt) => {
      if (paymentStatusFilter !== 'ALL') {
        if ((pmt.status || '').toUpperCase() !== paymentStatusFilter.toUpperCase()) return false;
      }
      if (paymentSearchQuery.trim()) {
        const q = paymentSearchQuery.toLowerCase().trim();
        const rec = (pmt.receiptNo || pmt.paymentNumber || pmt.id || '').toLowerCase();
        const inv = (pmt.invoiceNo || pmt.invoiceNumber || '').toLowerCase();
        const pm = (pmt.paymentMethod || '').toLowerCase();
        if (!rec.includes(q) && !inv.includes(q) && !pm.includes(q)) return false;
      }
      return true;
    });
  }, [rawCustomerPayments, paymentStatusFilter, paymentSearchQuery]);

  // Raw Customer Cheques (from real backend payments with paymentMethod === CHEQUE)
  const rawCustomerCheques = useMemo(() => {
    return historyPayments.filter((p) => (p.paymentMethod || '').toUpperCase() === 'CHEQUE');
  }, [historyPayments]);

  // Filtered Customer Cheques
  const filteredCustomerCheques = useMemo(() => {
    return rawCustomerCheques.filter((chq) => {
      if (chequeStatusFilter !== 'ALL') {
        if ((chq.status || '').toUpperCase() !== chequeStatusFilter.toUpperCase()) return false;
      }
      if (chequeSearchQuery.trim()) {
        const q = chequeSearchQuery.toLowerCase().trim();
        const num = (chq.chequeNo || chq.id || '').toLowerCase();
        const bnk = (chq.bankName || '').toLowerCase();
        const inv = (chq.invoiceNo || '').toLowerCase();
        if (!num.includes(q) && !bnk.includes(q) && !inv.includes(q)) return false;
      }
      return true;
    });
  }, [rawCustomerCheques, chequeStatusFilter, chequeSearchQuery]);

  // Raw Customer Outstanding (Invoices with balanceAmount > 0)
  const rawCustomerOutstanding = useMemo(() => {
    return customerOutstandingInvoices(rawCustomerInvoices,selectedHistoryCustomer?.id);
  }, [rawCustomerInvoices,selectedHistoryCustomer?.id]);

  // Filtered Customer Outstanding
  const filteredCustomerOutstanding = useMemo(() => {
    return rawCustomerOutstanding.filter((inv) => {
      if (outstandingStatusFilter !== 'ALL') {
        if (outstandingPaymentStatus(inv) !== outstandingStatusFilter.toUpperCase()) return false;
      }
      if (outstandingSearchQuery.trim()) {
        const q = outstandingSearchQuery.toLowerCase().trim();
        const num = String(inv.invoiceNumber || inv.id || '').toLowerCase();
        const pt = (inv.paymentType || '').toLowerCase();
        if (!num.includes(q) && !pt.includes(q)) return false;
      }
      return true;
    });
  }, [rawCustomerOutstanding, outstandingStatusFilter, outstandingSearchQuery]);

  // Customer Financial Metrics
  const customerHistoryMetrics = useMemo(() => {
    if (!selectedHistoryCustomer) {
      return {
        totalInvoiced: 0,
        totalPaid: 0,
        outstandingBalance: 0,
        creditLimit: 0,
        creditAvailable: 0,
        creditUtilization: 0,
        totalAdvances: 0,
        invoiceCount: 0,
        paymentCount: 0,
        chequeCount: 0,
        outstandingCount: 0,
      };
    }

    const totalInvoiced = rawCustomerInvoices.reduce((sum, inv) => sum + Number(inv.totalAmount || 0), 0);
    const totalPaidOnInvoices = rawCustomerInvoices.reduce((sum, inv) => sum + Number(inv.paidAmount || 0), 0);
    const directReceipts = rawCustomerPayments.reduce((sum, pmt) => sum + Number(pmt.amount || 0), 0);
    const totalPaid = Math.max(totalPaidOnInvoices, directReceipts);
    const outstandingBalance = rawCustomerOutstanding.reduce((sum, inv) => sum + Number(inv.balanceAmount || 0), 0);
    const totalAdvances = Number(selectedHistoryCustomer.advanceBalance ?? rawCustomerAdvances.filter(adv=>!['CANCELLED','VOIDED','REFUNDED'].includes(adv.status)).reduce((sum, adv) => sum + Number(adv.availableAmount ?? adv.balance ?? 0), 0));
    const accountPosition=customerAccountPosition({outstandingBalance:selectedHistoryCustomer.currentBalance ?? outstandingBalance,advanceBalance:totalAdvances});

    const creditLimit = Number(selectedHistoryCustomer.creditLimit || 0);
    const creditAvailable = Math.max(0, creditLimit - outstandingBalance);
    const creditUtilization = creditLimit > 0 ? Math.min(100, Math.round((outstandingBalance / creditLimit) * 100)) : 0;

    return {
      accountPosition,
      totalInvoiced,
      totalPaid,
      outstandingBalance,
      creditLimit,
      creditAvailable,
      creditUtilization,
      totalAdvances,
      invoiceCount: rawCustomerInvoices.length,
      paymentCount: rawCustomerPayments.length,
      chequeCount: rawCustomerCheques.length,
      outstandingCount: rawCustomerOutstanding.length,
    };
  }, [selectedHistoryCustomer, rawCustomerInvoices, rawCustomerPayments, rawCustomerOutstanding, rawCustomerAdvances, rawCustomerCheques]);

  // Export Customer Table CSV
  const handleExportTableCSV = (tabType) => {
    if (!selectedHistoryCustomer) {
      addToast('Please select a customer first', 'error');
      return;
    }

    const safeName = (selectedHistoryCustomer.name || 'Customer').replace(/[^a-zA-Z0-9]/g, '_');
    let headers = [];
    let rows = [];
    let filename = '';

    if (tabType === 'invoices') {
      headers = ['Invoice #', 'Date', 'Payment Type', 'Payment Method', 'Total Amount', 'Paid Toward Invoice', 'Balance', 'Status'];
      rows = filteredCustomerInvoices.map((inv) => [
        `"${inv.invoiceNumber || inv.id}"`,
        `"${inv.displayDate || inv.invoiceDate || ''}"`,
        `"${inv.paymentType || ''}"`,
        `"${inv.paymentMethod || ''}"`,
        Number(inv.totalAmount || 0).toFixed(2),
        Number(inv.paidAmount || 0).toFixed(2),
        Number(inv.balanceAmount || 0).toFixed(2),
        `"${inv.status || ''}"`,
      ]);
      filename = `Invoices_${safeName}`;
    } else if (tabType === 'advances') {
      headers = ['Voucher #', 'Date', 'Payment Method', 'Deposit Amount', 'Available Balance', 'Status'];
      rows = filteredCustomerAdvances.map((adv) => [
        `"${adv.voucherNo || adv.id}"`,
        `"${adv.displayDate || adv.date || ''}"`,
        `"${adv.paymentMethod || ''}"`,
        Number(adv.amount || 0).toFixed(2),
        Number(adv.balance || 0).toFixed(2),
        `"${adv.status || ''}"`,
      ]);
      filename = `Advance_Payments_${safeName}`;
    } else if (tabType === 'payments') {
      headers = ['Receipt #', 'Date', 'Invoice #', 'Payment Method', 'Amount Paid', 'Status'];
      rows = filteredCustomerPayments.map((pmt) => [
        `"${pmt.receiptNo || pmt.id}"`,
        `"${pmt.displayDate || pmt.paymentDate || ''}"`,
        `"${pmt.invoiceNo || ''}"`,
        `"${pmt.paymentMethod || ''}"`,
        Number(pmt.amount || 0).toFixed(2),
        `"${pmt.status || ''}"`,
      ]);
      filename = `Payments_${safeName}`;
    } else if (tabType === 'cheques') {
      headers = ['Cheque #', 'Cheque Date', 'Bank Name', 'Invoice / Ref #', 'Amount', 'Status'];
      rows = filteredCustomerCheques.map((chq) => [
        `"${chq.chequeNo || chq.referenceNumber || chq.paymentNumber || chq.id}"`,
        `"${chq.displayDate || chq.chequeDate || ''}"`,
        `"${chq.bankName || ''}"`,
        `"${chq.invoiceNo || ''}"`,
        Number(chq.amount || 0).toFixed(2),
        `"${chq.status || ''}"`,
      ]);
      filename = `Cheques_${safeName}`;
    } else if (tabType === 'outstanding') {
      headers = ['Invoice #', 'Date', 'Payment Type', 'Total Amount', 'Paid Toward Invoice', 'Outstanding Balance', 'Status'];
      rows = filteredCustomerOutstanding.map((inv) => [
        `"${inv.invoiceNumber || inv.id}"`,
        `"${inv.displayDate || inv.invoiceDate || ''}"`,
        `"${inv.paymentType || ''}"`,
        Number(inv.totalAmount || 0).toFixed(2),
        Number(inv.paidAmount || 0).toFixed(2),
        Number(inv.balanceAmount || 0).toFixed(2),
        `"${inv.status || ''}"`,
      ]);
      filename = `Outstanding_Payments_${safeName}`;
    }

    const titleRows = [
      `"${tabType.toUpperCase()} - ${selectedHistoryCustomer.name.toUpperCase()}"`,
      `"Customer Code: ${selectedHistoryCustomer.code || selectedHistoryCustomer.customerCode || '—'}"`,
      `"Export Date: ${new Date().toLocaleDateString()}"`,
      '',
    ];

    const csvContent = [...titleRows, headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${filename}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    addToast(`${tabType} exported to CSV`, 'success');
  };

  // Export Customer Statement CSV (used by header action button)
  const handleExportCustomerStatementCSV = () => {
    if (!selectedHistoryCustomer) {
      addToast('Please select a customer first', 'error');
      return;
    }
    handleExportTableCSV(historyTableTab);
  };

  // Filtered customers list
  const filteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      if (statusFilter !== 'ALL' && customerStatus(c) !== statusFilter) return false;

      const cRoutes = getCustomerRoutes(c.id);

      if (groupFilter !== 'ALL') {
        const matchesGroup =
          cRoutes.some((r) => String(r.id) === String(groupFilter)) ||
          String(c.customerGroupId || c.routeId) === String(groupFilter) ||
          (Array.isArray(c.customerGroupIds) && c.customerGroupIds.some((id) => String(id) === String(groupFilter))) ||
          (Array.isArray(c.routeIds) && c.routeIds.some((id) => String(id) === String(groupFilter)));
        if (!matchesGroup) return false;
      }

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const code = (c.code || c.customerCode || '').toLowerCase();
        const name = (c.name || '').toLowerCase();
        const contact = (c.contactPerson || '').toLowerCase();
        const phone = (c.phone || '').toLowerCase();
        const email = (c.email || '').toLowerCase();
        const routeNames = cRoutes.map((r) => r.name.toLowerCase()).join(' ');
        if (!code.includes(q) && !name.includes(q) && !contact.includes(q) && !phone.includes(q) && !email.includes(q) && !routeNames.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [customers, statusFilter, groupFilter, searchTerm, routes]);

  // Filtered Routes based on route search term and status filter
  const filteredRoutes = useMemo(() => {
    let list = routes;
    if (groupStatusFilter === 'active') {
      list = list.filter((r) => r.status !== 'DRAFT' && !r.isDraft && r.isActive !== false);
    } else if (groupStatusFilter === 'inactive') {
      list = list.filter((r) => (r.status === 'INACTIVE' || r.isActive === false) && r.status !== 'DRAFT' && !r.isDraft);
    } else if (groupStatusFilter === 'draft') {
      list = list.filter((r) => r.status === 'DRAFT' || r.isDraft);
    }
    const q = routeSearchTerm.trim().toLowerCase();
    if (q) {
      list = list.filter((r) => {
        const assignedSalesman = salesmen.find((s) => String(s.id) === String(r.salesmanId || r.assignedStaffId));
        const repName = (r.assignedStaffName || r.salesmanName || assignedSalesman?.name || '').toLowerCase();
        const name = (r.name || '').toLowerCase();
        const code = (r.groupCode || r.routeCode || '').toLowerCase();
        const desc = (r.description || '').toLowerCase();
        return name.includes(q) || code.includes(q) || repName.includes(q) || desc.includes(q);
      });
    }
    return [...list].sort((a, b) => {
      const timeB = new Date(b.updatedAt || b.createdAt || 0).getTime();
      const timeA = new Date(a.updatedAt || a.createdAt || 0).getTime();
      if (timeB && timeA && timeB !== timeA) return timeB - timeA;
      if (timeB && !timeA) return 1;
      if (!timeB && timeA) return -1;
      return Number(b.id || 0) - Number(a.id || 0);
    });
  }, [routes, routeSearchTerm, groupStatusFilter, salesmen]);

  // Customer Toggle Active
  const handleToggleCustomerActive = async (id, currentStatus) => {
    try {
      await customerApi.toggleActive(id);
      if (currentStatus) {
        setCustomers((list) => list.filter((c) => String(c.id) !== String(id)));
        if (String(viewingCustomer?.id) === String(id)) setViewingCustomer(null);
        if (String(editingCustomer?.id) === String(id)) { setEditingCustomer(null); setShowCustomerModal(false); }
        if (String(selectedHistoryCustomerId) === String(id)) { setSelectedHistoryCustomerId(''); setCustomerSearchInput(''); setPreviewModalDoc(null); }
      }
      addToast(`Status changed to ${currentStatus ? 'Inactive' : 'Active'}`, 'success');
      loadInitialData();
    } catch (err) {
      addToast('Failed to update status: ' + err.message, 'error');
    }
  };

  // Open Add Customer Modal
  const handleOpenAddCustomer = () => {
    setEditingCustomer(null);
    setCustomerForm({
      code: '',
      name: '',
      contactPerson: '',
      phone: '',
      email: '',
      address: '',
      creditLimit: '0',
    });
    setShowCustomerModal(true);
  };

  // Open Edit Customer Modal
  const handleOpenEditCustomer = (c) => {
    setEditingCustomer(c);
    setCustomerForm({
      code: c.code || c.customerCode || '',
      name: c.name || '',
      contactPerson: c.contactPerson || '',
      phone: c.phone || '',
      email: c.email || '',
      address: c.address || '',
      creditLimit: c.creditLimit ? String(c.creditLimit) : '0',
    });
    setShowCustomerModal(true);
  };

  // Save Customer
  const handleSaveCustomer = async (e, draft = false) => {
    if (e && e.preventDefault) e.preventDefault();
    if (editingCustomer && !canEditCustomer) {
      addToast('Permission denied: Only authorized staff can edit existing customer records.', 'error');
      return;
    }
    if (!draft && customerForm.name.trim().length < 2) {
      addToast('Customer name must contain at least 2 characters', 'error');
      return;
    }

    try {
      setSavingCustomer(true);
      const payload = {
        code: customerForm.code.trim().toUpperCase() || undefined,
        customerCode: customerForm.code.trim().toUpperCase() || undefined,
        name: customerForm.name.trim(),
        contactPerson: customerForm.contactPerson.trim(),
        phone: customerForm.phone.trim(),
        email: customerForm.email.trim(),
        address: customerForm.address.trim(),
        creditLimit: parseFloat(customerForm.creditLimit) || 0,
        draft,
      };

      if (editingCustomer) {
        await customerApi.update(editingCustomer.id, payload);
        addToast(draft ? 'Customer draft saved' : editingCustomer.draft ? 'Customer activated successfully' : 'Customer updated successfully', 'success');
      } else {
        await customerApi.create(payload);
        addToast(draft ? 'Customer draft saved' : 'Customer created successfully', 'success');
      }

      setShowCustomerModal(false);
      loadInitialData();
    } catch (err) {
      addToast(err.message || 'Failed to save customer', 'error');
    } finally {
      setSavingCustomer(false);
    }
  };

  // -------------------------------------------------------------
  // Route / Group Management Actions (Inline View - No Popups)
  // -------------------------------------------------------------
  const handleOpenRouteView = (route) => {
    setRouteNameRequired(false);
    setSelectedRoute(route);
    setIsCreatingRoute(false);
    setRouteModalMode('view'); // Show read-only view mode first, not edit mode
    const staffId = route.salesmanId || route.assignedStaffId || '';
    const st = salesmen.find((s) => String(s.id) === String(staffId));
    setRouteEditForm({
      name: route.name || route.routeName || '',
      routeCode: route.routeCode || route.groupCode || '',
      description: route.description || '',
      salesmanId: deliveryMode ? '' : staffId,
      area: route.area || '',
      deliveryDays: route.deliveryDays || '',
      isActive: route.isActive !== false,
      selectedCustomerIds: route.customerIds ? [...route.customerIds] : [],
    });
    setStaffSearchQuery(st ? st.name : '');
    setIsStaffSearchOpen(false);
    setInlineCustomerSearch('');
    setIsInlineCustomerSearchOpen(false);
    setCustomerSearchInRoute('');
  };

  const handleOpenCreateRouteView = () => {
    setRouteNameRequired(false);
    setSelectedRoute(null);
    setIsCreatingRoute(true);
    setRouteModalMode('edit');
    setRouteEditForm({
      name: '',
      routeCode: '',
      description: '',
      area: '',
      deliveryDays: '',
      salesmanId: '',
      isActive: true,
      selectedCustomerIds: [],
    });
    setStaffSearchQuery('');
    setIsStaffSearchOpen(false);
    setInlineCustomerSearch('');
    setIsInlineCustomerSearchOpen(false);
    setCustomerSearchInRoute('');
  };

  const handleCloseRouteView = () => {
    setRouteNameRequired(false);
    setSelectedRoute(null);
    setIsCreatingRoute(false);
    setRouteModalMode('view');
    setCustomerSearchInRoute('');
    setStaffSearchQuery('');
    setIsStaffSearchOpen(false);
    setInlineCustomerSearch('');
    setIsInlineCustomerSearchOpen(false);
  };

  useEffect(() => {
    if (!deliveryMode || !selectedRoute || routeModalMode !== 'view') return;
    const previous = document.activeElement;
    groupDialogRef.current?.querySelector('[aria-label="Close delivery route details"]')?.focus();
    const keydown = event => {
      if (event.defaultPrevented || document.querySelector('.supplier-status-dialog')) return;
      if (event.key === 'Escape') { event.preventDefault(); handleCloseRouteView(); }
      if (event.key === 'Tab') {
        const controls = [...groupDialogRef.current.querySelectorAll('button:not(:disabled),input:not(:disabled)')];
        const first = controls[0], last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    window.addEventListener('keydown', keydown);
    return () => { window.removeEventListener('keydown', keydown); previous?.focus?.(); };
  }, [deliveryMode, selectedRoute?.id, routeModalMode]);

  const handleToggleRouteActive = async (route, e) => {
    if (e) e.stopPropagation();
    if (deliveryMode && (route.status === 'DRAFT' || route.isDraft)) return;
    if (!canEditCustomer) {
      addToast(groupText('Permission denied: Only authorized staff can edit customer groups.'), 'error');
      return;
    }
    if(deliveryMode){
      requestRouteStatusChange({type:'Delivery Route',number:route.routeCode || route.name,current:route.isActive===false?'INACTIVE':'ACTIVE',target:route.isActive===false?'ACTIVE':'INACTIVE',onConfirm:async reason=>{
        const response=await deliveryRouteApi.changeStatus(route.id,route.isActive===false?'ACTIVE':'INACTIVE',reason);
        const dto=response.data?.data || response.data;
        const isActive=dto.isActive;
        const status=dto.status || (isActive ? 'ACTIVE' : 'INACTIVE');
        const statusReason=dto.statusReason || reason;
        setRoutes(previous=>previous.map(row=>row.id===route.id?{...row,isActive,status,statusReason}:row));
        setSelectedRoute(previous=>previous?.id===route.id?{...previous,isActive,status,statusReason}:previous);
        setRouteEditForm(previous=>({...previous,isActive}));
      }});return;
    }
    try {
      const res = await groupApi.toggleActive(route.id);
      const updatedDto = res.data?.data || res.data;
      const nextActive = (updatedDto && updatedDto.isActive !== undefined)
        ? Boolean(updatedDto.isActive)
        : !Boolean(route.isActive !== false);

      setRoutes((prev) =>
        prev.map((r) => (r.id === route.id ? { ...r, isActive: nextActive } : r))
      );
      if (selectedRoute && String(selectedRoute.id) === String(route.id)) {
        setSelectedRoute((prev) => ({ ...prev, isActive: nextActive }));
        setRouteEditForm((prev) => ({ ...prev, isActive: nextActive }));
      }
      addToast(
        groupText(`Customer group "${route.name}" is now ${nextActive ? 'Active' : 'Inactive'}.`),
        'success'
      );
    } catch (err) {
      addToast('Error toggling status: ' + (err.response?.data?.message || err.message), 'error');
    }
  };

  const handleSaveRouteView = async (e, options = {}) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!canEditCustomer) {
      addToast(groupText('Permission denied: Only authorized staff can edit customer groups.'), 'error');
      return;
    }
    const isDraft = Boolean(options?.isDraft);
    setRouteNameRequired(deliveryMode && !isDraft && !routeEditForm.name.trim());
    if (isDraft) {
      const hasAny = Boolean(
        routeEditForm.name.trim() ||
        (routeEditForm.routeCode && routeEditForm.routeCode.trim()) ||
        (routeEditForm.description && routeEditForm.description.trim()) ||
        (routeEditForm.area && routeEditForm.area.trim()) ||
        routeEditForm.salesmanId ||
        (routeEditForm.selectedCustomerIds && routeEditForm.selectedCustomerIds.length > 0)
      );
      if (!hasAny) {
        addToast(groupText('Please fill at least one field to save a draft.'), 'warning');
        return;
      }
    } else {
      if (!routeEditForm.name.trim()) {
        addToast(groupText('Customer group name is required'), 'error');
        return;
      }
    }

    const assignedSalesman = salesmen.find((s) => String(s.id) === String(routeEditForm.salesmanId));
    const salesmanName = assignedSalesman?.name || '';
    const staffIdNum = routeEditForm.salesmanId ? Number(routeEditForm.salesmanId) : null;
    const conflictId = !deliveryMode && routeEditForm.selectedCustomerIds.find((id) => conflictingCustomerGroup(id, staffIdNum, routes, selectedRoute?.id));
    if (conflictId) {
      const customer = customers.find((c) => String(c.id) === String(conflictId));
      addToast(`${customer?.name || 'This customer'} already belongs to another staff member. Remove the existing staff assignment before reassigning.`, 'error');
      return;
    }

    const effectiveName = routeEditForm.name.trim() || (isDraft ? (routeEditForm.routeCode?.trim() ? `Draft ${routeEditForm.routeCode.trim()}` : groupText('Draft Route')) : '');

    const payload = deliveryMode ? {
      ...selectedRoute,
      routeName: effectiveName,
      routeCode: routeEditForm.routeCode.trim() || undefined,
      description: routeEditForm.description.trim(),
      area: routeEditForm.area || '',
      deliveryDays: routeEditForm.deliveryDays || selectedRoute?.deliveryDays || '',
      assignedStaffId: null,
      isDraft,
      status: isDraft ? 'DRAFT' : (selectedRoute?.status || 'ACTIVE'),
      isActive: !isDraft && routeEditForm.isActive !== false,
      customerIds: routeEditForm.selectedCustomerIds.map(Number).filter(Boolean),
    } : {
      groupName: effectiveName,
      routeName: effectiveName,
      groupCode: routeEditForm.routeCode ? routeEditForm.routeCode.trim() : undefined,
      routeCode: routeEditForm.routeCode ? routeEditForm.routeCode.trim() : undefined,
      description: routeEditForm.description ? routeEditForm.description.trim() : '',
      assignedStaffId: staffIdNum,
      salesRepId: staffIdNum,
      isDraft,
      status: isDraft ? 'DRAFT' : (selectedRoute?.status || 'ACTIVE'),
      isActive: !isDraft && routeEditForm.isActive !== false,
      customerIds: (routeEditForm.selectedCustomerIds || []).map((id) => Number(id)).filter(Boolean),
    };

    try {
      if (isCreatingRoute) {
        const res = await groupApi.create(payload);
        const created = res.data?.data || res.data || res;
        const assignedId = created.assignedStaffId || created.salesRepId;
        const normalized = {
          ...created,
          id: created.id,
          name: created.groupName || created.routeName || created.name,
          groupName: created.groupName || created.routeName || created.name,
          routeName: created.groupName || created.routeName || created.name,
          groupCode: created.groupCode || created.routeCode || '',
          routeCode: created.groupCode || created.routeCode || '',
          description: created.description || '',
          status: created.status || (isDraft ? 'DRAFT' : 'ACTIVE'),
          isActive: created.isActive !== undefined ? created.isActive : !isDraft,
          salesmanId: assignedId ? String(assignedId) : '',
          salesmanName: created.assignedStaffName || created.salesRepName || salesmanName,
          assignedStaffId: assignedId ? String(assignedId) : '',
          assignedStaffName: created.assignedStaffName || created.salesRepName || salesmanName,
          customerIds: (created.customerIds || []).map(String),
          createdAt: created.createdAt || new Date().toISOString(),
        };
        setRoutes((prev) => [normalized, ...prev.filter((r) => r.id !== normalized.id)]);
        if (deliveryMode) {
          setSelectedRoute(null);
          setIsCreatingRoute(false);
          setRouteModalMode('view');
          setCustomerSearchInRoute('');
          setStaffSearchQuery('');
          setIsStaffSearchOpen(false);
          setInlineCustomerSearch('');
          setIsInlineCustomerSearchOpen(false);
        } else {
          setSelectedRoute(normalized);
          setIsCreatingRoute(false);
          setRouteModalMode('view');
        }
        addToast(groupText(isDraft ? `Delivery route draft "${normalized.name}" saved successfully!` : `Customer group "${normalized.name}" created successfully!`), 'success');
      } else if (selectedRoute) {
        const res = await groupApi.update(selectedRoute.id, payload);
        const updated = res.data?.data || res.data || res;
        const assignedId = updated.assignedStaffId || updated.salesRepId;
        const normalized = {
          ...updated,
          id: updated.id,
          name: updated.groupName || updated.routeName || updated.name,
          groupName: updated.groupName || updated.routeName || updated.name,
          routeName: updated.groupName || updated.routeName || updated.name,
          groupCode: updated.groupCode || updated.routeCode || '',
          routeCode: updated.groupCode || updated.routeCode || '',
          description: updated.description || '',
          isActive: updated.isActive !== undefined ? updated.isActive : routeEditForm.isActive,
          salesmanId: assignedId ? String(assignedId) : '',
          salesmanName: updated.assignedStaffName || updated.salesRepName || salesmanName,
          assignedStaffId: assignedId ? String(assignedId) : '',
          assignedStaffName: updated.assignedStaffName || updated.salesRepName || salesmanName,
          customerIds: (updated.customerIds || []).map(String),
          createdAt: selectedRoute.createdAt || new Date().toISOString(),
        };
        setRoutes((prev) => [normalized, ...prev.filter((r) => r.id !== selectedRoute.id)]);
        setSelectedRoute(normalized);
        setRouteModalMode('view');
        addToast(groupText(`Customer group "${normalized.name}" updated successfully!`), 'success');
      }
      loadInitialData();
    } catch (err) {
      addToast(groupText('Error saving customer group: ') + (err.response?.data?.message || err.message), 'error');
    }
  };

  // Assigned customers memo for Route View
  const assignedCustomerList = useMemo(() => {
    if (!selectedRoute && !isCreatingRoute) return [];
    const selectedSet = new Set((routeEditForm.selectedCustomerIds || []).map((id) => String(id)));
    let list = customers.filter((c) => selectedSet.has(String(c.id)));
    if (customerSearchInRoute.trim()) {
      const q = customerSearchInRoute.trim().toLowerCase();
      list = list.filter(
        (c) =>
          (c.name && c.name.toLowerCase().includes(q)) ||
          (c.code && c.code.toLowerCase().includes(q)) ||
          (c.customerCode && c.customerCode.toLowerCase().includes(q)) ||
          (c.phone && c.phone.toLowerCase().includes(q)) ||
          (c.contactPerson && c.contactPerson.toLowerCase().includes(q))
      );
    }
    return list;
  }, [customers, routeEditForm.selectedCustomerIds, customerSearchInRoute, selectedRoute, isCreatingRoute]);

  // Filtered staff list for searchable Staff Member autocomplete
  const filteredStaffList = useMemo(() => {
    const q = staffSearchQuery.trim().toLowerCase();
    if (!q) return salesmen;
    return salesmen.filter((s) => {
      const name = (s.name || '').toLowerCase();
      const code = (s.salesmanCode || '').toLowerCase();
      const role = (s.role || '').toLowerCase();
      const phone = (s.phone || '').toLowerCase();
      return name.includes(q) || code.includes(q) || role.includes(q) || phone.includes(q);
    });
  }, [salesmen, staffSearchQuery]);

  // Currently assigned staff member object
  const currentAssignedStaff = useMemo(() => {
    if (!routeEditForm.salesmanId) return null;
    return salesmen.find((s) => String(s.id) === String(routeEditForm.salesmanId)) || null;
  }, [salesmen, routeEditForm.salesmanId]);

  // Available customers for inline customer search & assignment (ACTIVE only)
  const inlineCustomerSearchResults = useMemo(() => {
    const activeCustomers = customers.filter((c) => isCustomerActive(c)
      && (deliveryMode || !conflictingCustomerGroup(c.id, routeEditForm.salesmanId, routes, selectedRoute?.id)));
    const q = inlineCustomerSearch.trim().toLowerCase();
    if (!q) {
      const assignedSet = new Set((routeEditForm.selectedCustomerIds || []).map(String));
      return activeCustomers.filter((c) => !assignedSet.has(String(c.id))).slice(0, 25);
    }
    return activeCustomers.filter(
      (c) =>
        (c.name && c.name.toLowerCase().includes(q)) ||
        (c.code && c.code.toLowerCase().includes(q)) ||
        (c.customerCode && c.customerCode.toLowerCase().includes(q)) ||
        (c.phone && c.phone.toLowerCase().includes(q)) ||
        (c.address && c.address.toLowerCase().includes(q)) ||
        (c.contactPerson && c.contactPerson.toLowerCase().includes(q))
    ).slice(0, 30);
  }, [customers, inlineCustomerSearch, routeEditForm.selectedCustomerIds, routeEditForm.salesmanId, routes, selectedRoute?.id, deliveryMode]);

  // Export CSV matching EmployeesHub style
  const handleExportCSV = () => {
    if (customers.length === 0) {
      addToast('No customers to export', 'error');
      return;
    }
    const headers = ['Code', 'Name', groupText('Customer Group'), 'Contact Person', 'Phone', 'Email', 'Address', 'Credit Limit', 'Current Balance', 'Status'];
    const rows = filteredCustomers.map((c) => {
      const assignedRoutes = getCustomerRoutes(c.id);
      const routeNames = assignedRoutes.map((r) => r.name).join('; ') || 'Unassigned';
      return [
        `"${(c.code || c.customerCode || '').replace(/"/g, '""')}"`,
        `"${(c.name || '').replace(/"/g, '""')}"`,
        `"${routeNames.replace(/"/g, '""')}"`,
        `"${(c.contactPerson || '').replace(/"/g, '""')}"`,
        `"${(c.phone || '').replace(/"/g, '""')}"`,
        `"${(c.email || '').replace(/"/g, '""')}"`,
        `"${(c.address || '').replace(/"/g, '""')}"`,
        c.creditLimit || 0,
        c.currentBalance || 0,
        customerStatus(c),
      ];
    });
    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `customers_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    addToast('Customer list exported to CSV', 'success');
  };

  // Export Customer Groups to CSV
  const handleExportRoutesCSV = () => {
    if (routes.length === 0) {
      addToast(groupText('No customer groups to export'), 'error');
      return;
    }
    const headers = ['Group Name', 'Group Code', 'Assigned Staff', 'Total Customers', 'Description', 'Created Date'];
    const rows = (filteredRoutes.length > 0 ? filteredRoutes : routes).map((r) => {
      const assignedStaff = salesmen.find((s) => String(s.id) === String(r.assignedStaffId || r.salesmanId));
      const repName = r.assignedStaffName || r.salesmanName || assignedStaff?.name || 'Unassigned';
      const count = r.customerIds?.length || 0;
      const createdDate = r.createdAt ? new Date(r.createdAt).toLocaleDateString() : '—';
      return [
        `"${(r.name || '').replace(/"/g, '""')}"`,
        `"${(r.groupCode || r.routeCode || '').replace(/"/g, '""')}"`,
        `"${repName.replace(/"/g, '""')}"`,
        count,
        `"${(r.description || '').replace(/"/g, '""')}"`,
        `"${createdDate}"`,
      ];
    });
    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `customer_groups_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    addToast(groupText('Customer groups exported to CSV'), 'success');
  };

  const handlePrintSingleCustomer = (c) => {
    if (!c) return;
    const r = getCustomerRoute(c.id);
    const rep = salesmen.find((s) => String(s.id) === String(r?.assignedStaffId || r?.salesmanId));
    printCustomerStatementA4(c, {
      groupName: r?.name || r?.groupName,
      salesRep: rep?.name || r?.assignedStaffName,
      invoices: String(selectedHistoryCustomerId) === String(c.id) ? historyInvoices : null,
      payments: String(selectedHistoryCustomerId) === String(c.id) ? historyPayments : null,
    });
  };

  const handlePrintCustomerGroup = (routeObj) => {
    if (!routeObj) return;
    if (deliveryMode) {
      printA4Report({title: 'Delivery Route', subtitle: `${routeObj.routeCode} · ${routeObj.name}`,
        metaItems: [{label:'Area',value:routeObj.area || '—'},{label:'Description',value:routeObj.description || '—'}],
        columns: [{header:'Customer code',accessor:c=>c.customerCode || c.code},{header:'Customer',accessor:'name'},{header:'Phone',accessor:'phone'},{header:'Address',accessor:'address'}],
        data: customers.filter(c => routeObj.customerIds.map(String).includes(String(c.id)))});
      return;
    }
    const assigned = customers.filter((c) => {
      const cRoutes = getCustomerRoutes(c.id);
      return cRoutes.some((r) => String(r.id) === String(routeObj.id));
    });
    const rep = salesmen.find((s) => String(s.id) === String(routeObj.assignedStaffId || routeObj.salesmanId));
    printCustomerGroupRosterA4(routeObj, assigned, {
      salesRepName: rep?.name || routeObj.assignedStaffName || routeObj.salesmanName,
    });
  };

  const handlePrintCustomerDirectoryReport = () => {
    const list = filteredCustomers;
    if (list.length === 0) {
      addToast('No customers available to print', 'info');
      return;
    }
    printCustomerDirectoryA4(list);
  };

  const handlePrintCustomerLedger = (c) => {
    if (!c) {
      addToast('Please select a customer first', 'warning');
      return;
    }
    const r = getCustomerRoute(c.id);
    const rep = salesmen.find((s) => String(s.id) === String(r?.assignedStaffId || r?.salesmanId));
    printCustomerLedgerA4(c, {
      invoices: filteredCustomerInvoices,
      payments: filteredCustomerPayments,
    }, {
      groupName: r?.name || r?.groupName,
      salesRep: rep?.name || r?.assignedStaffName,
    });
  };

  const handlePrintCustomerGroupsReport = () => {
    const list = filteredRoutes;
    if (list.length === 0) {
      addToast(groupText('No customer groups to print'), 'error');
      return;
    }
    if (list.length === 1) {
      handlePrintCustomerGroup(list[0]);
      return;
    }
    printA4Report({
      title: groupText('Customer Groups Master Directory'),
      subtitle: groupText(`Total Groups: ${list.length}`),
      metaItems: [
        { label: 'Date', value: new Date().toLocaleDateString() },
        { label: 'Filter', value: groupStatusFilter.toUpperCase() },
      ],
      columns: [
        { header: groupText('Group Name'), accessor: 'name' },
        { header: groupText('Group Code'), accessor: (r) => r.groupCode || r.routeCode || '—' },
        ...(!deliveryMode ? [{ header: 'Assigned Staff / Rep', accessor: (r) => {
          const assignedStaff = salesmen.find((s) => String(s.id) === String(r.assignedStaffId || r.salesmanId));
          return r.assignedStaffName || r.salesmanName || assignedStaff?.name || 'Unassigned';
        }}] : []),
        { header: 'Total Customers', accessor: (r) => {
          const assigned = customers.filter((c) => {
            const cRoutes = getCustomerRoutes(c.id);
            return cRoutes.some((rg) => String(rg.id) === String(r.id));
          });
          return String(assigned.length);
        }, align: 'center' },
        { header: 'Status', accessor: (r) => (r.isActive !== false ? 'Active' : 'Inactive'), align: 'center' },
      ],
      data: list,
    });
  };

  const isFiltered = Boolean(searchTerm.trim() || statusFilter !== 'ALL' || groupFilter !== 'ALL');
  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('ALL');
    setGroupFilter('ALL');
  };

  return (
    <div className={`erp-page customers-page purchasing-no-shadows${showCustomerModal ? ' inventory-allocation-focus' : ''}`}
      style={{
        '--erp-page-padding': deliveryMode ? '0px' : undefined,
        padding: deliveryMode ? 0 : showCustomerModal ? '12px' : '24px 32px',
        flex: 1,
        height: deliveryMode && !(isCreatingRoute || routeModalMode === 'edit') ? 'auto' : '100%',
        maxHeight: '100%',
        minHeight: 0,
        width: '100%',
        maxWidth: '100%',
        boxSizing: 'border-box',
        backgroundColor: '#f8fafc',
        fontFamily: "var(--font-sans, 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif)",
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {showCustomerModal ? (
        <CustomerEditorModal
          form={customerForm}
          setForm={setCustomerForm}
          editing={editingCustomer}
          saving={savingCustomer}
          canEditCustomer={canEditCustomer}
          onClose={() => setShowCustomerModal(false)}
          onSubmit={handleSaveCustomer}
        />
      ) : (
        <>
          {/* Page Header (Fixed / Sticky to Desktop Screen) */}
      {!deliveryMode && <div className="erp-page-header"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        <div>
          <h1 className="erp-page-title"

          >
            Customer Management
          </h1>
          <p className="erp-page-description">
            Create and manage customer records, credit limits, customer groups, and transaction history.
          </p>
        </div>

        {activeTab !== 'history' && (
          <button disabled={!hasPermission(user,'CUSTOMER_MANAGE')} className="erp-button erp-button-primary"
            type="button"
            onClick={handleOpenAddCustomer}
            style={{
              padding: '9px 18px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              cursor: 'pointer',
            }}
          >
            <Plus size={17} /> New Customer
          </button>
        )}
      </div>}

      {/* Subtabs Bar (Underline Style matching EmployeesHub - Fixed / Sticky) */}
      {!deliveryMode && <ErpTabs module="customers"
        style={{
          display: 'flex',
          alignItems: 'center',
          borderBottom: '1px solid #e2e8f0',
          flexShrink: 0,
        }}
      >
        <ErpTab tabId="list" data-active={activeTab === 'list'} aria-pressed={activeTab === 'list'}
          type="button"
          onClick={() => handleTabChange('list')}

        >
          <ListFilter size={16} /> Customer List
        </ErpTab>

        <ErpTab tabId="groups" data-active={activeTab === 'groups'} aria-pressed={activeTab === 'groups'}
          type="button"
          onClick={() => handleTabChange('groups')}

        >
          <Users size={16} /> Customer Groups
        </ErpTab>

        <ErpTab tabId="history" data-active={activeTab === 'history'} aria-pressed={activeTab === 'history'}
          type="button"
          onClick={() => handleTabChange('history')}

        >
          <History size={16} /> Customer History
        </ErpTab>

        <ErpTab tabId="targets" data-active={activeTab === 'targets'} aria-pressed={activeTab === 'targets'}
          type="button"
          onClick={() => handleTabChange('targets')}

        >
          <Target size={16} /> Range & Targets
        </ErpTab>
      </ErpTabs>}

      {/* ------------------------------------------------------------- */}
      {/* TAB 1: Customer List View                                    */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'list' && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
            width: '100%',
            maxWidth: '100%',
            minWidth: 0,
            boxSizing: 'border-box',
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
          }}
        >
          <div className="customers-toolbar">
            <SearchBar value={searchTerm} onChange={e => setSearchTerm(e.target.value)} onClear={() => setSearchTerm('')}
              placeholder="Search customers by code, name, phone..." ariaLabel="Search customers" />
            <div className="customers-toolbar-actions">
              <FilterSelect value={groupFilter} onChange={e => setGroupFilter(e.target.value)} aria-label="Customer group filter" style={{width: 180}}>
                <option value="ALL">All Groups</option>
                {routes.map(r => <option key={r.id} value={String(r.id)}>{r.name || r.groupName || r.routeName}</option>)}
              </FilterSelect>
              <FilterSelect value={statusFilter} onChange={e => setStatusFilter(e.target.value)} aria-label="Customer status filter" style={{width: 140}}>
                <option value="ALL">All Statuses</option><option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option><option value="DRAFT">Draft</option>
              </FilterSelect>
              {isFiltered && <button type="button" className="erp-button customers-reset" onClick={handleResetFilters} title="Reset all filters to default"><X size={13}/> Reset</button>}
              <button type="button" className="customers-icon-button" onClick={handlePrintCustomerDirectoryReport} title="Print Customer Directory (A4)" aria-label="Print customer directory"><Printer size={16}/></button>
              <button type="button" className="customers-icon-button" onClick={loadInitialData} disabled={loading} title="Refresh customer records" aria-label="Refresh customer records"><RefreshCw size={16} className={loading ? 'animate-spin' : undefined}/></button>
            </div>
          </div>

          {/* Customers Table (Fixed Table Frame, Sticky Header, Internal Scroll for Data Rows Only) */}
          <div className="erp-table-frame"
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              overflow: 'hidden',
              width: '100%',
              maxWidth: '100%',
              boxSizing: 'border-box',
              boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)',
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div className="erp-table-scroll" style={{ width: '100%', maxWidth: '100%', overflowY: 'auto', overflowX: 'auto', flex: 1, minHeight: 0 }}>
              <table className={`erp-table${!loading && !filteredCustomers.length ? ' sales-table-is-empty' : ''}`} style={{ width: '100%', minWidth: '820px', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#fafbfc' }}>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                      CUSTOMER NAME & CODE
                    </th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                      CUSTOMER GROUP
                    </th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                      CONTACT PERSON
                    </th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                      PHONE NUMBER
                    </th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                      ADDRESS
                    </th>
<th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                      STATUS
                    </th>
                    <th className="erp-table-heading erp-table-actions" style={{ textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                      ACTIONS
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td className="erp-table-cell" colSpan="7" style={{ textAlign: 'center', color: '#64748b' }}>
                        Loading customer records...
                      </td>
                    </tr>
                  ) : filteredCustomers.length === 0 ? (
                    <SalesTableEmptyState
                      colSpan="7"
                      title={customers.length ? 'No Customers Match Your Filters' : 'No Customers Found'}
                      description={
                        customers.length
                          ? 'Try a different search or clear the filters to see more customers.'
                          : 'Click + New Customer to register a customer account.'
                      }
                    />
                  ) : (
                    filteredCustomers.map((c) => {
                      const active = isCustomerActive(c);
                      const code = c.code || c.customerCode;
                      const assignedRoutes = getCustomerRoutes(c.id);

                      return (
                        <tr
                          key={c.id}
                          onClick={() => {
                            setViewingCustomer(c);
                            if (onNavigate) {
                              onNavigate('customers', 'list', '', { publicId: c.publicId || c.id });
                            }
                          }}
                          style={{
                            borderBottom: '1px solid #f1f5f9',
                            cursor: 'pointer',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                          title="Click row to view customer profile"
                        >
                          <td className="erp-table-cell">
                              <div>
                                <div style={{ fontWeight: 600, color: '#0f172a', fontSize: 'var(--erp-text-field)', lineHeight: '1.25' }}>
                                  {c.name}
                                </div>
                                <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', fontFamily: 'monospace', fontWeight: 500, marginTop: '2px' }}>
                                  {code || 'NO CODE'}
                                </div>
                              </div>
                          </td>

                          <td className="erp-table-cell" style={{ color: '#334155', fontWeight: 500 }}>
                            {assignedRoutes.length > 0 ? (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                {assignedRoutes.map((r) => (
                                  <span
                                    key={r.id}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      backgroundColor: '#eff6ff',
                                      color: '#1d4ed8',
                                      border: '1px solid #dbeafe',
                                      borderRadius: '5px',
                                      padding: '2px 8px',
                                      fontSize: 'var(--erp-text-caption)',
                                      fontWeight: 500,
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    <Users size={11} color="#2563eb" /> {r.name}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span style={{ color: '#94a3b8', fontSize: 'var(--erp-text-small)' }}>Unassigned</span>
                            )}
                          </td>

                          <td className="erp-table-cell" style={{ color: '#1e293b', fontWeight: 500 }}>
                            {c.contactPerson || '—'}
                          </td>

                          <td className="erp-table-cell" style={{ color: '#334155' }}>
                            <div>{c.phone || '—'}</div>
                            {c.email && <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', marginTop: '2px' }}>{c.email}</div>}
                          </td>

                          <td className="erp-table-cell" style={{ color: '#475569', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={c.address || ''}>
                            {c.address ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                <MapPin size={12} color="#64748b" style={{ flexShrink: 0 }} /> {c.address}
                              </span>
                            ) : (
                              <span style={{ color: '#94a3b8' }}>—</span>
                            )}
                          </td>

                          <td className="erp-table-cell">
                            <StatusBadge status={customerStatus(c)} onClick={(e) => {
                                e.stopPropagation();
                                setConfirmStatusModal({ isOpen: true, customer: c });
                              }} disabled={!canEditCustomer} title={`Status: ${customerStatus(c)} (Click to change status)`}/>
                          </td>

                          <td className="erp-table-cell erp-table-actions" style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                              {/* Print Customer Profile A4 */}
                              <button aria-label="Print Customer Statement (A4)" className="erp-table-icon-action"
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePrintSingleCustomer(c);
                                }}
                                style={{
                                  width: '30px',
                                  height: '30px',
                                  background: '#ffffff',
                                  border: '1px solid #e2e8f0',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  color: '#334155',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  transition: 'all 0.15s ease',
                                }}
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.backgroundColor = '#f1f5f9';
                                  e.currentTarget.style.color = '#0f172a';
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.backgroundColor = '#ffffff';
                                  e.currentTarget.style.color = '#334155';
                                }}
                                title="Print Customer Statement (A4)"
                              >
                                <Printer size={13} />
                              </button>

                              {/* History */}
                              <button aria-label="View Customer History & Ledger" className="erp-table-icon-action"
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleViewCustomerHistory(c);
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
                                title="View Customer History & Ledger"
                              >
                                <History size={13} />
                              </button>

                              {/* Edit */}
                              {canEditCustomer && <button type="button" className="erp-table-icon-action" data-tone="danger" aria-label="Delete Customer" title="Delete Customer" onClick={event=>{event.stopPropagation();customerDeletion.requestDeletion(c);}}><Trash2 size={13}/></button>}
                              {canEditCustomer && <button disabled={customerStatus(c) === 'INACTIVE'} aria-label="Edit Customer" className="erp-table-icon-action"
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenEditCustomer(c);
                                }}
                                style={{
                                  width: '30px',
                                  height: '30px',
                                  background: '#ffffff',
                                  border: '1px solid #e2e8f0',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  color: '#475569',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                                title="Edit Customer"
                              >
                                <Edit2 size={13} />
                              </button>}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 2: Customer Groups & Routes View */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'groups' && (
        (deliveryMode && (isCreatingRoute || routeModalMode === 'edit')) ? (
          /* FULL PAGE WORKSPACE: Create / Edit Delivery Route (GRN Layout & Spacing) */
          <div
            className="delivery-route-workspace-page grn-page"
            ref={groupDialogRef}
            role="dialog"
            aria-modal="false"
            aria-label={groupText(isCreatingRoute ? 'Create Customer Group' : 'Customer Group Details')}
            style={{
              display: 'flex',
              flexDirection: 'column',
              flex: 1,
              minHeight: 0,
              height: '100%',
              backgroundColor: '#ffffff',
              borderRadius: '10px',
              border: '1px solid #e2e8f0',
              overflow: 'hidden',
              boxShadow: 'none',
            }}
          >
            <div className="grn-page-content" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              {/* Form heading */}
              <div className="delivery-workspace-header"
                style={{
                  padding: '12px 20px',
                  borderBottom: '1px solid #e2e8f0',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  backgroundColor: '#ffffff',
                  flexShrink: 0,
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '8px',
                      backgroundColor: '#e0f2fe',
                      color: '#0284c7',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Navigation size={20} />
                  </div>
                  <div>
                    <h2 className="erp-dialog-title" style={{ margin: 0, color: '#0f172a' }}>
                      {isCreatingRoute ? 'New Delivery Route' : (routeEditForm.name ? `Edit Delivery Route: ${routeEditForm.name}` : 'Edit Delivery Route')}
                    </h2>
                    <p style={{ margin: '1px 0 0 0', fontSize: 'var(--erp-text-small)', color: '#64748b' }}>
                      Configure route settings, territory / area, description, and assign customer delivery stops.
                    </p>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {!isCreatingRoute && selectedRoute && (
                    <button
                      type="button"
                      onClick={() => setRouteModalMode('view')}
                      className="erp-button"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        height: '32px',
                        padding: '0 12px',
                        fontSize: 'var(--erp-text-caption, 12px)',
                        border: '1px solid #cbd5e1',
                        backgroundColor: '#ffffff',
                        color: '#475569',
                        borderRadius: '6px',
                        cursor: 'pointer',
                        fontWeight: 600,
                      }}
                    >
                      <ArrowLeft size={14} /> Back to View
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCloseRouteView}
                    aria-label="Close delivery route editor"
                    title="Close editor and return to routes directory"
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#64748b',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Workspace Body: GRN 2-Column Layout & Tight Gap */}
              <div className="grn-form-body" style={{ padding: '12px', flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <div className="grn-form-content" style={{ gap: '12px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                  <div
                    className="grn-workspace delivery-workspace-grid"
                    style={{
                      display: 'grid',
                      gap: '12px',
                      flex: 1,
                      minHeight: 0,
                    }}
                  >
                    {/* Left Column: Route Information (grn-entry style) */}
                    <div
                      className="grn-entry"
                      style={{
                        backgroundColor: '#f5f9ff',
                        border: '1px solid #dbeafe',
                        borderRadius: '10px',
                        padding: '12px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                        overflowY: 'auto',
                        minHeight: 0,
                        boxSizing: 'border-box',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          fontWeight: 700,
                          fontSize: 'var(--erp-text-subtitle, 14px)',
                          color: '#1e3a8a',
                          paddingBottom: '8px',
                          borderBottom: '1px solid #dbeafe',
                          flexShrink: 0,
                        }}
                      >
                        <FileText size={15} color="#0284c7" />
                        <span>Route Information</span>
                      </div>

                      {/* Route Name Input */}
                      <div>
                        <label
                          style={{
                            display: 'block',
                            fontSize: 'var(--erp-text-caption, 11px)',
                            fontWeight: 600,
                            color: '#475569',
                            marginBottom: '6px',
                          }}
                        >
                          Route Name <span style={{ color: '#e11d48' }}>*</span>
                        </label>
                        <input
                          className="erp-field input-glass"
                          type="text"
                          aria-label="Route name"
                          aria-required="true"
                          aria-invalid={routeNameRequired && !routeEditForm.name.trim()}
                          aria-describedby={routeNameRequired && !routeEditForm.name.trim() ? "route-name-required" : undefined}
                          value={routeEditForm.name}
                          onChange={(e) => setRouteEditForm({ ...routeEditForm, name: e.target.value })}
                          style={{
                            width: '100%',
                            height: '36px',
                            padding: '0 10px',
                            border: '1px solid #cbd5e1',
                            borderRadius: '6px',
                            backgroundColor: '#ffffff',
                            boxSizing: 'border-box',
                            fontSize: 'var(--erp-text-field)',
                          }}
                        />
                        {routeNameRequired && !routeEditForm.name.trim() && <small id="route-name-required" role="alert" style={{display:'block',marginTop:'4px',color:'#e11d48',fontSize:'var(--erp-text-caption)'}}>Required</small>}
                      </div>

                      {/* Route Code Input */}
                      <div>
                        <label
                          style={{
                            display: 'block',
                            fontSize: 'var(--erp-text-caption, 11px)',
                            fontWeight: 600,
                            color: '#475569',
                            marginBottom: '6px',
                          }}
                        >
                          Route Code <span style={{ color: '#94a3b8', textTransform: 'none', fontWeight: 400 }}>(Optional)</span>
                        </label>
                        <input
                          className="erp-field input-glass"
                          type="text"
                          aria-label="Route code"
                          value={routeEditForm.routeCode}
                          onChange={(e) => setRouteEditForm({ ...routeEditForm, routeCode: e.target.value })}
                          style={{
                            width: '100%',
                            height: '36px',
                            padding: '0 10px',
                            border: '1px solid #cbd5e1',
                            borderRadius: '6px',
                            backgroundColor: '#ffffff',
                            fontFamily: 'monospace',
                            boxSizing: 'border-box',
                            fontSize: 'var(--erp-text-field)',
                          }}
                        />
                      </div>

                      {/* Area / Territory */}
                      <div>
                        <label
                          style={{
                            display: 'block',
                            fontSize: 'var(--erp-text-caption, 11px)',
                            fontWeight: 600,
                            color: '#475569',
                            marginBottom: '6px',
                          }}
                        >
                          Territory / Area
                        </label>
                        <input
                          className="erp-field input-glass"
                          aria-label="Route area"
                          type="text"
                          value={routeEditForm.area || ''}
                          onChange={(e) => setRouteEditForm({ ...routeEditForm, area: e.target.value })}
                          style={{
                            width: '100%',
                            height: '36px',
                            padding: '0 10px',
                            border: '1px solid #cbd5e1',
                            borderRadius: '6px',
                            backgroundColor: '#ffffff',
                            boxSizing: 'border-box',
                            fontSize: 'var(--erp-text-field)',
                          }}
                        />
                      </div>

                      {/* Description / Notes */}
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        <label
                          style={{
                            display: 'block',
                            fontSize: 'var(--erp-text-caption, 11px)',
                            fontWeight: 600,
                            color: '#475569',
                            marginBottom: '6px',
                          }}
                        >
                          Route Description / Notes
                        </label>
                        <textarea
                          className="erp-field input-glass"
                          rows="4"
                          aria-label="Route notes"
                          value={routeEditForm.description}
                          onChange={(e) => setRouteEditForm({ ...routeEditForm, description: e.target.value })}
                          style={{
                            width: '100%',
                            padding: '8px 10px',
                            border: '1px solid #cbd5e1',
                            borderRadius: '6px',
                            backgroundColor: '#ffffff',
                            boxSizing: 'border-box',
                            fontSize: 'var(--erp-text-field)',
                            resize: 'vertical',
                            height: 'calc(76px + .5in)',
                            minHeight: 'calc(76px + .5in)',
                          }}
                        />
                      </div>
                    </div>

                    {/* Right Column: Customer Assignment (grn-items style) */}
                    <div
                      className="grn-items"
                      style={{
                        backgroundColor: '#ffffff',
                        border: 'none',
                        borderRadius: 0,
                        padding: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                        minHeight: 0,
                        minWidth: 0,
                        flex: 1,
                        overflow: 'hidden',
                        boxSizing: 'border-box',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          paddingBottom: '8px',
                          borderBottom: '1px solid #f1f5f9',
                          flexShrink: 0,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <Users size={15} color="#0284c7" />
                          <span style={{ fontSize: 'var(--erp-text-subtitle, 14px)', fontWeight: 700, color: '#0f172a' }}>
                            Assigned Customers
                          </span>
                          <span
                            style={{
                              fontSize: 'var(--erp-text-caption)',
                              fontWeight: 600,
                              backgroundColor: '#f0f9ff',
                              color: '#0284c7',
                              border: '1px solid #bae6fd',
                              padding: '1px 7px',
                              borderRadius: '9999px',
                            }}
                          >
                            {assignedCustomerList.length} Selected
                          </span>
                        </div>
                        <span style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b' }}>
                          Search below to add customers to this route
                        </span>
                      </div>

                      {/* Customer Search & Add Input */}
                      <div
                        ref={inlineCustomerSearchRef}
                        className="purchase-product-search"
                        style={{ position: 'relative', width: '100%', flexShrink: 0 }}
                      >
                        <div className="purchase-search-input" style={{ width: '100%' }}>
                          <Search size={15} />
                          <input
                            className="erp-field"
                            type="text"
                            aria-label="Search customers to add to route"
                            placeholder="Search customers"
                            value={inlineCustomerSearch}
                            onChange={(e) => {
                              setInlineCustomerSearch(e.target.value);
                              setIsInlineCustomerSearchOpen(true);
                            }}
                            onFocus={() => setIsInlineCustomerSearchOpen(true)}
                            style={{ height: '36px', fontSize: 'var(--erp-text-field)' }}
                          />
                          {inlineCustomerSearch && (
                            <button
                              type="button"
                              aria-label="Clear customer search"
                              onClick={() => {
                                setInlineCustomerSearch('');
                                setIsInlineCustomerSearchOpen(false);
                              }}
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>

                        {/* Dropdown with matching customers to add */}
                        {isInlineCustomerSearchOpen && (
                          <div
                            className="purchase-product-results"
                            role="listbox"
                            aria-label="Customer search results"
                            style={{
                              position: 'absolute',
                              top: '100%',
                              left: 0,
                              right: 0,
                              marginTop: '4px',
                              maxHeight: '260px',
                              overflowY: 'auto',
                              zIndex: 100,
                            }}
                          >
                            {inlineCustomerSearchResults.length === 0 ? (
                              <p style={{ padding: '12px', margin: 0, textAlign: 'center', color: '#64748b' }}>
                                {inlineCustomerSearch ? `No active customers found matching "${inlineCustomerSearch}"` : 'Type customer name, code, phone or address to search'}
                              </p>
                            ) : (
                              inlineCustomerSearchResults.map((c) => {
                                const isAlreadyAssigned = (routeEditForm.selectedCustomerIds || []).some(
                                  (id) => String(id) === String(c.id)
                                );
                                return (
                                  <div
                                    role="option"
                                    key={c.id}
                                    tabIndex={isAlreadyAssigned ? -1 : 0}
                                    onClick={() => {
                                      if (isAlreadyAssigned) return;
                                      setRouteEditForm((prev) => ({
                                        ...prev,
                                        selectedCustomerIds: [...prev.selectedCustomerIds, String(c.id)],
                                      }));
                                      addToast(groupText(`Added "${c.name}" to route`), 'success');
                                      setInlineCustomerSearch('');
                                      setIsInlineCustomerSearchOpen(false);
                                    }}
                                    style={{
                                      cursor: isAlreadyAssigned ? 'default' : 'pointer',
                                      backgroundColor: isAlreadyAssigned ? '#f8fafc' : undefined,
                                      opacity: isAlreadyAssigned ? 0.75 : 1,
                                      width: '100%',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      gap: '12px',
                                      padding: '8px 12px',
                                      textAlign: 'left',
                                      border: 'none',
                                      borderBottom: '1px solid #f1f5f9',
                                      boxSizing: 'border-box',
                                    }}
                                    onMouseEnter={(e) => {
                                      if (!isAlreadyAssigned) e.currentTarget.style.backgroundColor = '#eff6ff';
                                    }}
                                    onMouseLeave={(e) => {
                                      if (!isAlreadyAssigned) e.currentTarget.style.backgroundColor = isAlreadyAssigned ? '#f8fafc' : '#ffffff';
                                    }}
                                  >
                                    <span className="purchase-result-product" style={{ minWidth: 0, flex: 1 }}>
                                      <span className="purchase-result-title" style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                                        {(c.code || c.customerCode) && (
                                          <span className="purchase-result-code" style={{ fontFamily: 'monospace', fontWeight: 600, color: 'var(--erp-accent)' }}>
                                            {c.code || c.customerCode}
                                          </span>
                                        )}
                                        <div className="purchase-result-name" style={{ fontWeight: 600, color: '#0f172a', display: 'inline' }}>
                                          {c.name}
                                        </div>
                                      </span>
                                    </span>

                                    <span
                                      className="purchase-result-stock"
                                      style={{
                                        color: '#64748b',
                                        fontWeight: 500,
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '8px',
                                        maxWidth: '240px',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                        flexShrink: 0,
                                        marginLeft: 'auto',
                                        textAlign: 'right',
                                      }}
                                    >
                                      {c.address ? (
                                        <span title={c.address} style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                          {c.address}
                                        </span>
                                      ) : (
                                        <span style={{ color: '#94a3b8' }}>—</span>
                                      )}
                                      {isAlreadyAssigned && (
                                        <span style={{ color: '#059669', fontWeight: 600, fontSize: 'var(--erp-text-caption)' }}>
                                          Assigned
                                        </span>
                                      )}
                                    </span>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>

                      <SearchBar value={customerSearchInRoute} onChange={event=>setCustomerSearchInRoute(event.target.value)} onClear={()=>setCustomerSearchInRoute('')} placeholder="Filter customers" ariaLabel="Search route customers" className="route-assigned-filter" style={{flex:'0 0 auto',minWidth:0,width:'100%'}} />

                      {/* Table of assigned customers */}
                      <div
                        className="grn-table-scroll erp-table-scroll erp-table-frame"
                        style={{
                          border: '1px solid #e2e8f0',
                          borderRadius: '8px',
                          overflow: 'auto',
                          backgroundColor: '#ffffff',
                          flex: 1,
                          minHeight: 0,
                        }}
                      >
                        <table className="glass-table erp-table" style={{ width: '100%', margin: 0, borderCollapse: 'collapse', fontSize: 'var(--erp-text-body)' }}>
                          <thead style={{ position: 'sticky', top: 0, zIndex: 2, background: '#f8fafc' }}>
                            <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#475569', textAlign: 'left' }}>
                              <th className="erp-table-heading" style={{ padding: '8px 12px' }}>Customer</th>
                              <th className="erp-table-heading" style={{ padding: '8px 12px' }}>Contact / Phone</th>
                              <th className="erp-table-heading" style={{ padding: '8px 12px' }}>Address</th>
                              <th className="erp-table-heading" style={{ padding: '8px 12px' }}>Status</th>
                              <th className="erp-table-heading erp-table-actions" style={{ padding: '8px 12px', textAlign: 'right' }}>Remove</th>
                            </tr>
                          </thead>
                          <tbody>
                            {assignedCustomerList.length === 0 ? (
                              <tr>
                                <td className="erp-table-cell grn-empty" colSpan="5" style={{ textAlign: 'center', padding: '28px 12px', color: '#94a3b8' }}>
                                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                                    <Users size={28} color="#cbd5e1" />
                                    <div style={{ fontWeight: 600, color: '#475569', fontSize: 'var(--erp-text-body)' }}>
                                      {customerSearchInRoute ? 'No matching assigned customers found' : 'No customers assigned to this route yet'}
                                    </div>
                                    <div style={{ fontSize: 'var(--erp-text-caption)', color: '#94a3b8' }}>
                                      {customerSearchInRoute
                                        ? 'Try adjusting your search query above.'
                                        : 'Search and select customers in the box above to add delivery stops to this route.'}
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            ) : (
                              assignedCustomerList.map((c) => (
                                <tr
                                  key={c.id}
                                  style={{ borderBottom: '1px solid #f1f5f9' }}
                                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                                >
                                  <td className="erp-table-cell" style={{ padding: '8px 12px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                      <div
                                        style={{
                                          width: '24px',
                                          height: '24px',
                                          borderRadius: '50%',
                                          backgroundColor: '#e0f2fe',
                                          color: '#0284c7',
                                          border: '1px solid #bae6fd',
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          fontWeight: 600,
                                          fontSize: 'var(--erp-text-caption)',
                                          flexShrink: 0,
                                        }}
                                      >
                                        {(c.name || 'C').slice(0, 1).toUpperCase()}
                                      </div>
                                      <div>
                                        <div style={{ fontWeight: 600, color: '#0f172a' }}>{c.name}</div>
                                        <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', fontFamily: 'monospace' }}>
                                          {c.code || c.customerCode}
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="erp-table-cell" style={{ padding: '8px 12px', color: '#334155' }}>
                                    <div>{c.contactPerson || '—'}</div>
                                    {c.phone && <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b' }}>{c.phone}</div>}
                                  </td>
                                  <td className="erp-table-cell" style={{ padding: '8px 12px', color: '#475569', fontSize: 'var(--erp-text-caption)' }}>
                                    {c.address || '—'}
                                  </td>
                                  <td className="erp-table-cell" style={{ padding: '8px 12px' }}>
                                    <StatusBadge status={isCustomerActive(c) ? 'Active' : 'Inactive'} />
                                  </td>
                                  <td className="erp-table-cell erp-table-actions" style={{ padding: '8px 12px', textAlign: 'right' }}>
                                    <button
                                      type="button"
                                      data-tone="danger"
                                      aria-label={groupText('Remove customer from group')}
                                      title={groupText('Remove customer from group')}
                                      className="erp-button erp-table-icon-action"
                                      onClick={() => {
                                        setRouteEditForm({
                                          ...routeEditForm,
                                          selectedCustomerIds: routeEditForm.selectedCustomerIds.filter((id) => id !== String(c.id)),
                                        });
                                      }}
                                      style={{
                                        border: '1px solid #cbd5e1',
                                        backgroundColor: '#ffffff',
                                        color: '#dc2626',
                                        cursor: 'pointer',
                                        width: '28px',
                                        height: '28px',
                                        borderRadius: '6px',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                      }}
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
              {/* Pinned actions footer (Matching GRN style) */}
              <div
                className="grn-form-actions"
                style={{
                  padding: '10px 16px',
                  borderTop: '1px solid #e2e8f0',
                  backgroundColor: '#ffffff',
                  display: 'flex',
                  justifyContent: 'flex-end',
                  alignItems: 'center',
                  flexShrink: 0,
                  flexWrap: 'wrap',
                  gap: '12px',
                }}
              >
                <span style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b' }}>
                  {routeEditForm.selectedCustomerIds.length} customers selected
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <button
                    type="button"
                    className="erp-button"
                    onClick={() => {
                      if (!isCreatingRoute && selectedRoute) {
                        setRouteModalMode('view');
                      } else {
                        handleCloseRouteView();
                      }
                    }}
                    style={{
                      height: '34px',
                      padding: '0 16px',
                      border: '1px solid #cbd5e1',
                      backgroundColor: '#ffffff',
                      color: '#475569',
                      borderRadius: '6px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                  {isCreatingRoute && (
                    <button
                      type="button"
                      className="erp-button"
                      onClick={(e) => handleSaveRouteView(e, { isDraft: true })}
                      style={{
                        height: '34px',
                        padding: '0 16px',
                        border: '1px solid #cbd5e1',
                        backgroundColor: '#f8fafc',
                        color: '#334155',
                        borderRadius: '6px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Save as Draft
                    </button>
                  )}
                  <button
                    type="button"
                    className="erp-button erp-button-primary"
                    onClick={handleSaveRouteView}
                    disabled={!isCreatingRoute && !canEditCustomer}
                    style={{
                      height: '34px',
                      padding: '0 18px',
                      backgroundColor: '#0284c7',
                      color: '#ffffff',
                      borderRadius: '6px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <Check size={15} /> {isCreatingRoute ? 'Save New Delivery Route' : 'Save Changes'}
                  </button>
                </div>
              </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            width: '100%',
            maxWidth: '100%',
            minWidth: 0,
            boxSizing: 'border-box',
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
          }}
        >
          {!deliveryMode && <>
          {/* Header row with Title, subtitle and Create Group button (Fixed / Sticky to Desktop Screen) */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '4px',
              flexWrap: 'wrap',
              gap: '12px',
              flexShrink: 0,
            }}
          >
            <div>
              <h2 className="erp-dialog-title" style={{ color: '#0f172a', margin: '0 0 4px 0' }}>
                {groupText('Customer Groups')}
              </h2>
              <p style={{ color: '#64748b', fontSize: 'var(--erp-text-field)', margin: 0 }}>
                {deliveryMode ? 'Organize customers into delivery routes.' : 'Organize customers into groups and assign a dedicated staff member to manage each customer group.'}
              </p>
            </div>

            <button className="erp-button erp-button-primary"
              disabled={!canEditCustomer}
              type="button"
              onClick={handleOpenCreateRouteView}
              aria-label={deliveryMode ? 'New Delivery Route' : groupText('Create Customer Group')}
              title={deliveryMode ? 'New Delivery Route' : groupText('Create Customer Group')}
              style={{
                padding: '9px 18px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                cursor: 'pointer',
                transition: 'background-color 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#0369a1')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#0284c7')}
            >
              <Plus size={16} /> {deliveryMode ? 'New Delivery Route' : groupText('Create Customer Group')}
            </button>
          </div>

          </>}
          {/* Routes Toolbar: Search Input + Action Icons (White Card Look - Matching Employees Page Theme) */}
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              padding: deliveryMode ? 'calc(10px - 0.15cm) 16px' : '10px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              width: '100%',
              maxWidth: '100%',
              boxSizing: 'border-box',
              flexWrap: 'wrap',
              flexShrink: 0,
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
            }}
          >
            {/* Search bar filling width */}
            <div style={{ position: 'relative', flex: 1, minWidth: '240px' }}>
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
                placeholder={deliveryMode ? "Search routes" : "Search customer groups by name, assigned staff, description..."}
                value={routeSearchTerm}
                onChange={(e) => setRouteSearchTerm(e.target.value)}
                style={{
                  width: '100%',
                  height: '34px',
                  padding: '0 32px 0 38px',
                  border: '1px solid #e2e8f0',
                  outline: 'none',
                  backgroundColor: '#ffffff',
                  color: '#0f172a',
                  boxSizing: 'border-box',
                  boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)',
                  transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                }}
                onFocus={(e) => {
                  e.currentTarget.style.borderColor = '#0284c7';
                  e.currentTarget.style.boxShadow = '0 0 0 2px rgba(2, 132, 199, 0.15)';
                }}
                onBlur={(e) => {
                  e.currentTarget.style.borderColor = '#cbd5e1';
                  e.currentTarget.style.boxShadow = '0 1px 2px rgba(0, 0, 0, 0.02)';
                }}
              />
              {routeSearchTerm && (
                <button
                  type="button"
                  onClick={() => setRouteSearchTerm('')}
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
                  <X size={14} />
                </button>
              )}
            </div>
            {deliveryMode && <button type="button" className="erp-button erp-button-primary" disabled={!canEditCustomer} onClick={handleOpenCreateRouteView} aria-label="New Delivery Route"><Plus size={16}/>New Delivery Route</button>}


            {/* Right Controls: Group Status Filter & Icon Buttons (Export CSV, Print, Download PDF, Refresh) */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, flexWrap: 'wrap' }}>
              <FilterSelect
                value={groupStatusFilter}
                onChange={(e) => setGroupStatusFilter(e.target.value)}
                aria-label={deliveryMode ? 'Route status filter' : 'Group status filter'}
                style={{ width: 140 }}
              >
                <option value="all">All Statuses</option>
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </FilterSelect>

              {/* Print Groups Directory A4 (Icon Only) */}
              <button
                type="button"
                onClick={handlePrintCustomerGroupsReport}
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
                title={deliveryMode ? 'Print Delivery Routes Directory (A4)' : groupText('Print Customer Groups Directory (A4)')}
                aria-label={deliveryMode ? 'Print Delivery Routes Directory (A4)' : groupText('Print Customer Groups Directory (A4)')}
              >
                <Printer size={15} />
              </button>

              {/* Refresh Groups (Icon Only) */}
              <button
                type="button"
                className="customers-icon-button"
                onClick={() => loadInitialData({manual:true})}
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
                title={deliveryMode ? 'Refresh delivery routes' : groupText('Refresh customer groups')}
                aria-label={deliveryMode ? 'Refresh delivery routes' : groupText('Refresh customer groups')}
                disabled={loading}
              >
                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {/* Routes Cards Grid Scroll Container (Only cards scroll) */}
          <div
            aria-busy={deliveryMode ? loading : undefined}
            aria-label={deliveryMode ? 'Delivery routes' : undefined}
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              paddingRight: '4px',
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
                gap: '14px',
                paddingBottom: '16px',
              }}
            >
              {deliveryMode && loading ? (
                <div className="route-directory-loading" role="status">Loading delivery routes...</div>
              ) : filteredRoutes.length === 0 ? (
                <div
                  style={{
                    gridColumn: '1 / -1',
                    textAlign: 'center',
                    padding: '48px 20px',
                    color: '#64748b',
                    backgroundColor: '#ffffff',
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    fontSize: 'var(--erp-text-description)',
                  }}
                >
                  {groupText('No customer groups found matching current search.')}
                </div>
              ) : (
                filteredRoutes.map((route) => {
                  const count = route.customerIds?.length || 0;
                  const assignedSalesman = salesmen.find((s) => String(s.id) === String(route.assignedStaffId || route.salesmanId));
                  const repName = route.assignedStaffName || route.salesmanName || assignedSalesman?.name;
                  const isGroupActive = route.isActive !== false;

                  return (
                    <div
                      key={route.id}
                      className="customer-group-card"
                      onClick={() => handleOpenRouteView(route)}
                      style={{
                        backgroundColor: '#ffffff',
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0',
                        padding: '16px 18px',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                        transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                        minHeight: '140px',
                        cursor: 'pointer',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.borderColor = '#0284c7';
                        e.currentTarget.style.boxShadow = '0 4px 14px rgba(2, 132, 199, 0.12)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.borderColor = '#e2e8f0';
                        e.currentTarget.style.boxShadow = '0 1px 3px rgba(0,0,0,0.04)';
                      }}
                    >
                      <div>
                        {/* Card Top: Route Name & Status / Count Badges */}
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'flex-start',
                            gap: '8px',
                            marginBottom: '8px',
                          }}
                        >
                          <div>
                            <h3 style={{ fontSize: 'var(--erp-text-nav)', fontWeight: 700, color: '#0f172a', margin: '0 0 3px 0' }}>
                              {route.name}
                            </h3>
                            {(route.groupCode || route.routeCode) && (
                              <span style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', fontFamily: 'monospace', backgroundColor: '#f1f5f9', padding: '1px 6px', borderRadius: '4px' }}>
                                {route.groupCode || route.routeCode}
                              </span>
                            )}
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                            {/* Status Badge */}
                            {deliveryMode ? (
                              <StatusBadge status={route.status === 'DRAFT' || route.isDraft ? 'DRAFT' : isGroupActive ? 'ACTIVE' : 'INACTIVE'} label={route.status === 'DRAFT' || route.isDraft ? 'Draft' : undefined} title={`Status: ${route.status === 'DRAFT' || route.isDraft ? 'Draft' : isGroupActive ? 'Active' : 'Inactive'}`} />
                            ) : (route.status === 'DRAFT' || route.isDraft) ? (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '3px 10px',
                                  borderRadius: '9999px',
                                  fontSize: 'var(--erp-text-caption)',
                                  fontWeight: 700,
                                  backgroundColor: '#f1f5f9',
                                  color: '#475569',
                                  border: '1px solid #cbd5e1',
                                  boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
                                }}
                                title="Status: Draft"
                              >
                                <span
                                  style={{
                                    width: '6px',
                                    height: '6px',
                                    borderRadius: '50%',
                                    backgroundColor: '#64748b',
                                    display: 'inline-block',
                                  }}
                                />
                                Draft
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => handleToggleRouteActive(route, e)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '3px 10px',
                                  borderRadius: '9999px',
                                  fontSize: 'var(--erp-text-caption)',
                                  fontWeight: 700,
                                  backgroundColor: isGroupActive ? '#dcfce7' : '#fee2e2',
                                  color: isGroupActive ? '#15803d' : '#b91c1c',
                                  border: `1px solid ${isGroupActive ? '#86efac' : '#fca5a5'}`,
                                  cursor: 'pointer',
                                  transition: 'all 0.15s ease',
                                  boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
                                }}
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.backgroundColor = isGroupActive ? '#bbf7d0' : '#fecaca';
                                  e.currentTarget.style.transform = 'scale(1.03)';
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.backgroundColor = isGroupActive ? '#dcfce7' : '#fee2e2';
                                  e.currentTarget.style.transform = 'scale(1)';
                                }}
                                title={`Status: ${isGroupActive ? 'Active' : 'Inactive'} (Click to set as ${isGroupActive ? 'Inactive' : 'Active'})`}
                              >
                                <span
                                  style={{
                                    width: '6px',
                                    height: '6px',
                                    borderRadius: '50%',
                                    backgroundColor: isGroupActive ? '#16a34a' : '#dc2626',
                                    display: 'inline-block',
                                  }}
                                />
                                {isGroupActive ? 'Active' : 'Inactive'}
                              </button>
                            )}

                            {/* Customer Count */}
                            <div
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                backgroundColor: '#f0f9ff',
                                color: '#0284c7',
                                border: '1px solid #bae6fd',
                                borderRadius: '9999px',
                                padding: '2px 8px',
                                fontSize: 'var(--erp-text-caption)',
                                fontWeight: 600,
                              }}
                            >
                              <Users size={11} />
                              {count}
                            </div>
                          </div>
                        </div>

                        {/* Description */}
                        <p style={{ color: '#64748b', fontSize: 'var(--erp-text-body)', margin: '0 0 10px 0', lineHeight: 1.4 }}>
                          {route.description || 'No description added'}
                        </p>

                        {/* Responsible Staff */}
                        {!deliveryMode && <p
                          style={{
                            color: repName ? '#0369a1' : '#64748b',
                            fontSize: 'var(--erp-text-small)',
                            fontWeight: 500,
                            margin: '0 0 12px 0',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                          }}
                        >
                          <UserCheck size={13} color={repName ? '#0284c7' : '#94a3b8'} />
                          {repName ? `Assigned Staff: ${repName}` : 'No staff member assigned'}
                        </p>}
                      </div>

                      {/* Card Footer: View link & Print/Download icons */}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          paddingTop: '10px',
                          borderTop: '1px solid #f1f5f9',
                        }}
                      >
                        <span style={{ fontSize: 'var(--erp-text-body)', color: '#0284c7', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          {!deliveryMode && <Eye size={13} />}
                          {groupText('View Group Details →')}
                        </span>

                        <div className={deliveryMode ? 'erp-row-actions grn-style-actions' : undefined} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          {deliveryMode && canEditCustomer && <button className="erp-table-icon-action" data-tone="danger" type="button" aria-label={`Delete route ${route.name}`} title="Delete delivery route" onClick={event=>{event.stopPropagation();routeDeletion.requestDeletion(route);}}><Trash2 size={13}/></button>}
                          <button
                            className={deliveryMode ? 'erp-table-icon-action' : undefined}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePrintCustomerGroup(route);
                            }}
                            style={{
                              width: '30px',
                              height: '30px',
                              minWidth: '30px',
                              borderRadius: '6px',
                              border: '1px solid #e2e8f0',
                              backgroundColor: '#ffffff',
                              color: '#334155',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                              padding: 0,
                              boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)',
                              transition: 'all 0.15s ease',
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.backgroundColor = '#f8fafc';
                              e.currentTarget.style.borderColor = '#94a3b8';
                              e.currentTarget.style.color = '#0f172a';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.backgroundColor = '#ffffff';
                              e.currentTarget.style.borderColor = '#e2e8f0';
                              e.currentTarget.style.color = '#334155';
                            }}
                            title={groupText('Print Customer Group (A4)')}
                          >
                            <Printer size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                }))}
            </div>
          </div>
        </div>
      
        ))}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: Customer Group & Route View Popup (Split 2 Columns)   */}
      {/* ------------------------------------------------------------- */}
      {routeDeletion.deletionDialog}
      {routeStatusDialog}
      {((selectedRoute && routeModalMode === 'view') || (!deliveryMode && (selectedRoute || isCreatingRoute))) && (
        <div
          className="modal-backdrop"
          style={{ padding: '12px', zIndex: 1100, overflowY: 'auto' }}
        >
          <div
            className="glass-modal customer-group-dialog"
            ref={groupDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={groupText(isCreatingRoute ? 'Create Customer Group' : 'Customer Group Details')}
            style={{
              width: '100%',
              maxWidth: '1040px',
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 20px 35px -8px rgba(15, 23, 42, 0.2), 0 10px 15px -6px rgba(15, 23, 42, 0.08)',
              height: 'min(640px, 86vh)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* ------------------------------------------------------------- */}
            {/* VIEW MODE: Read-Only Group View with "Update Group" button    */}
            {/* ------------------------------------------------------------- */}
            {routeModalMode === 'view' && !isCreatingRoute ? (
              <>
                {/* View Mode Header */}
                <div
                  style={{
                    padding: '14px 22px',
                    borderBottom: '1px solid #e2e8f0',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    backgroundColor: '#ffffff',
                    flexShrink: 0,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: 'var(--erp-text-section)', fontWeight: 700, color: '#0f172a' }}>
                      {selectedRoute?.name}
                    </h3>
                    {(selectedRoute?.groupCode || selectedRoute?.routeCode) && (
                      <span
                        style={{
                          fontSize: 'var(--erp-text-caption)',
                          fontFamily: 'monospace',
                          backgroundColor: '#f1f5f9',
                          color: '#475569',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontWeight: 600,
                        }}
                      >
                        {selectedRoute?.groupCode || selectedRoute?.routeCode}
                      </span>
                    )}

                    {/* Status Badge in View Popup Header */}
                    {deliveryMode ? (
                      <StatusBadge status={selectedRoute?.status === 'DRAFT' || selectedRoute?.isDraft ? 'DRAFT' : selectedRoute?.isActive === false ? 'INACTIVE' : 'ACTIVE'} />
                    ) : selectedRoute?.isDraft ? (
                      <span
                        style={{
                          fontSize: 'var(--erp-text-caption)',
                          fontWeight: 700,
                          padding: '3px 11px',
                          borderRadius: '9999px',
                          backgroundColor: '#f1f5f9',
                          color: '#475569',
                          border: '1px solid #cbd5e1',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
                        }}
                        title="Status: Draft"
                      >
                        <span
                          style={{
                            width: '6px',
                            height: '6px',
                            borderRadius: '50%',
                            backgroundColor: '#64748b',
                            display: 'inline-block',
                          }}
                        />
                        Draft
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => handleToggleRouteActive(selectedRoute, e)}
                        style={{
                          fontSize: 'var(--erp-text-caption)',
                          fontWeight: 700,
                          padding: '3px 11px',
                          borderRadius: '9999px',
                          backgroundColor: selectedRoute?.isActive !== false ? '#dcfce7' : '#fee2e2',
                          color: selectedRoute?.isActive !== false ? '#15803d' : '#b91c1c',
                          border: `1px solid ${selectedRoute?.isActive !== false ? '#86efac' : '#fca5a5'}`,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease',
                          boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = selectedRoute?.isActive !== false ? '#bbf7d0' : '#fecaca';
                          e.currentTarget.style.transform = 'scale(1.03)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = selectedRoute?.isActive !== false ? '#dcfce7' : '#fee2e2';
                          e.currentTarget.style.transform = 'scale(1)';
                        }}
                        title={`Status: ${selectedRoute?.isActive !== false ? 'Active' : 'Inactive'} (Click to set as ${selectedRoute?.isActive !== false ? 'Inactive' : 'Active'})`}
                      >
                        <span
                          style={{
                            width: '6px',
                            height: '6px',
                            borderRadius: '50%',
                            backgroundColor: selectedRoute?.isActive !== false ? '#16a34a' : '#dc2626',
                            display: 'inline-block',
                          }}
                        />
                        {selectedRoute?.isActive !== false ? 'Active' : 'Inactive'}
                      </button>
                    )}

                    {/* Count */}
                    <span
                      style={{
                        fontSize: 'var(--erp-text-caption)',
                        fontWeight: 600,
                        backgroundColor: '#f0f9ff',
                        color: '#0284c7',
                        border: '1px solid #bae6fd',
                        padding: '2px 8px',
                        borderRadius: '9999px',
                      }}
                    >
                      {assignedCustomerList.length} Assigned Customer{assignedCustomerList.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {deliveryMode && (
                      <button
                        type="button"
                        className="purchase-inspection-table-print"
                        aria-label="Print Delivery Route"
                        title="Print delivery route"
                        onClick={() => handlePrintCustomerGroup(selectedRoute)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                          height: '32px',
                          padding: '0 12px',
                          border: '1px solid var(--erp-accent, #0284c7)',
                          borderRadius: '6px',
                          background: 'var(--erp-accent, #0284c7)',
                          color: '#ffffff',
                          fontWeight: 500,
                          fontSize: 'var(--erp-text-caption, 12px)',
                          cursor: 'pointer',
                        }}
                      >
                        <Printer size={15} /> Print
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleCloseRouteView}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        color: '#64748b',
                        padding: '4px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      title="Close"
                      aria-label={deliveryMode ? 'Close delivery route details' : 'Close customer group details'}
                    >
                      <X size={20} />
                    </button>
                  </div>
                </div>

                {/* View Mode Body */}
                <div className="customer-group-dialog-body"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: deliveryMode ? 'minmax(0, 1fr) 5in' : 'minmax(280px, 340px) 1fr',
                    gap: '20px',
                    padding: '18px 22px',
                    overflow: 'hidden',
                    flex: 1,
                    minHeight: 0,
                  }}
                >
                  {/* Left Column: Read-Only Info Card */}
                  <div aria-label={deliveryMode ? "Route details" : "Customer group details"}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px',
                      overflowY: 'auto',
                      scrollbarWidth: 'none',
                    }}
                  >
                    <div style={{ backgroundColor: deliveryMode ? '#f5f9ff' : '#f8fafc', border: deliveryMode ? '1px solid #dbeafe' : '1px solid #e2e8f0', borderRadius: '10px', padding: '14px 16px' }}>
                      {deliveryMode ? <>
                        <h3 className="route-view-heading">Route Details</h3>
                        <dl className="route-view-notes">
                          {[
                            ['Remarks / notes', selectedRoute?.description],
                            ['Status change reason', selectedRoute?.statusReason]
                          ].map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value || '—'}</dd></div>)}
                        </dl>
                        <dl className="route-view-fields">
                          {[
                            ['Route name', selectedRoute?.name],
                            ['Route code', selectedRoute?.groupCode || selectedRoute?.routeCode || 'Auto-generated'],
                            ['Territory / Area', selectedRoute?.area]
                          ].map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value || '—'}</dd></div>)}
                        </dl>
                      </> : <>
                      <div style={{
                        fontWeight: 700,
                        fontSize: 'var(--erp-text-subtitle, 15px)',
                        color: deliveryMode ? '#1e3a8a' : '#0f172a',
                        paddingBottom: '10px',
                        marginBottom: '12px',
                        borderBottom: '1px solid #e2e8f0',
                      }}>
                        {groupText('Customer Group Details')}
                      </div>

                      {/* Route / Group Name */}
                      <div style={{ marginBottom: '12px', paddingBottom: '10px', borderBottom: '1px solid #f1f5f9' }}>
                        <div style={{ fontSize: 'var(--erp-text-caption)', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          {groupText('Group Name')}
                        </div>
                        <div style={{ fontSize: 'var(--erp-text-subtitle, 15px)', fontWeight: 700, color: '#0f172a', marginTop: '3px', wordBreak: 'break-word' }}>
                          {selectedRoute?.name || '—'}
                        </div>
                      </div>

                      {deliveryMode ? (
                        /* Delivery Mode: 2-column Route Code & Area (No duplicate status; delivery days removed) */
                        <div style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                          gap: '12px',
                          marginBottom: '12px',
                          paddingBottom: '10px',
                          borderBottom: '1px solid #f1f5f9',
                        }}>
                          <div>
                            <div style={{ fontSize: 'var(--erp-text-caption)', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                              Route Code
                            </div>
                            <div style={{
                              fontSize: 'var(--erp-text-field)',
                              color: '#334155',
                              fontFamily: 'monospace',
                              fontWeight: 600,
                              marginTop: '4px',
                              backgroundColor: '#ffffff',
                              border: '1px solid #e2e8f0',
                              borderRadius: '4px',
                              padding: '2px 8px',
                              display: 'inline-block',
                            }}>
                              {selectedRoute?.groupCode || selectedRoute?.routeCode || 'Auto-generated'}
                            </div>
                          </div>

                          <div>
                            <div style={{
                              fontSize: 'var(--erp-text-caption)',
                              fontWeight: 600,
                              color: '#64748b',
                              textTransform: 'uppercase',
                              letterSpacing: '0.05em',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}>
                              <MapPin size={12} color="#0284c7" />
                              <span>Area / Region</span>
                            </div>
                            <div style={{
                              fontSize: 'var(--erp-text-field)',
                              fontWeight: 600,
                              color: '#0369a1',
                              backgroundColor: '#f0f9ff',
                              border: '1px solid #bae6fd',
                              borderRadius: '4px',
                              padding: '2px 8px',
                              display: 'inline-block',
                              marginTop: '4px',
                              wordBreak: 'break-word',
                            }}>
                              {selectedRoute?.area || '—'}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <>
                          {/* Code & Status Row (Customer Groups mode) */}
                          <div style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                            gap: '12px',
                            marginBottom: '14px',
                            paddingBottom: '12px',
                            borderBottom: '1px solid #f1f5f9',
                          }}>
                            <div>
                              <div style={{ fontSize: 'var(--erp-text-caption)', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                {groupText('Group Code')}
                              </div>
                              <div style={{
                                fontSize: 'var(--erp-text-field)',
                                color: '#334155',
                                fontFamily: 'monospace',
                                fontWeight: 600,
                                marginTop: '4px',
                                backgroundColor: '#ffffff',
                                border: '1px solid #e2e8f0',
                                borderRadius: '4px',
                                padding: '2px 8px',
                                display: 'inline-block',
                              }}>
                                {selectedRoute?.groupCode || selectedRoute?.routeCode || 'Auto-generated'}
                              </div>
                            </div>

                            <div>
                              <div style={{ fontSize: 'var(--erp-text-caption)', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                Status
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', marginTop: '4px' }}>
                                {(selectedRoute?.status === 'DRAFT' || selectedRoute?.isDraft) ? (
                                  <span
                                    style={{
                                      fontSize: 'var(--erp-text-caption)',
                                      fontWeight: 700,
                                      padding: '3px 10px',
                                      borderRadius: '9999px',
                                      backgroundColor: '#f1f5f9',
                                      color: '#475569',
                                      border: '1px solid #cbd5e1',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '5px',
                                    }}
                                    title="Status: Draft"
                                  >
                                    <span
                                      style={{
                                        width: '6px',
                                        height: '6px',
                                        borderRadius: '50%',
                                        backgroundColor: '#64748b',
                                        display: 'inline-block',
                                      }}
                                    />
                                    Draft
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => handleToggleRouteActive(selectedRoute, e)}
                                    style={{
                                      fontSize: 'var(--erp-text-caption)',
                                      fontWeight: 700,
                                      padding: '3px 10px',
                                      borderRadius: '9999px',
                                      backgroundColor: selectedRoute?.isActive !== false ? '#dcfce7' : '#fee2e2',
                                      color: selectedRoute?.isActive !== false ? '#15803d' : '#b91c1c',
                                      border: `1px solid ${selectedRoute?.isActive !== false ? '#86efac' : '#fca5a5'}`,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '5px',
                                      cursor: 'pointer',
                                      transition: 'all 0.15s ease',
                                    }}
                                    title={`Status: ${selectedRoute?.isActive !== false ? 'Active' : 'Inactive'} (Click to toggle)`}
                                  >
                                    <span
                                      style={{
                                        width: '6px',
                                        height: '6px',
                                        borderRadius: '50%',
                                        backgroundColor: selectedRoute?.isActive !== false ? '#16a34a' : '#dc2626',
                                        display: 'inline-block',
                                      }}
                                    />
                                    {selectedRoute?.isActive !== false ? 'Active' : 'Inactive'}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Staff Member (Customer Group mode only) */}
                          <div style={{ marginBottom: '14px', paddingBottom: '12px', borderBottom: '1px solid #f1f5f9' }}>
                            <div style={{ fontSize: 'var(--erp-text-caption)', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                              Assigned Staff Member
                            </div>
                            <div style={{ fontSize: 'var(--erp-text-field)', color: '#0369a1', fontWeight: 600, marginTop: '3px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <UserCheck size={14} />
                              {selectedRoute?.assignedStaffName || selectedRoute?.salesmanName || 'No staff assigned'}
                            </div>
                          </div>
                        </>
                      )}

                      {/* Status Change Reason (Delivery Route mode when reason exists) */}
                      {deliveryMode && selectedRoute?.statusReason && (
                        <div style={{ marginBottom: '12px', paddingBottom: '10px', borderBottom: '1px solid #f1f5f9' }}>
                          <div style={{ fontSize: 'var(--erp-text-caption)', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '2px' }}>
                            Status change reason
                          </div>
                          <div style={{ fontSize: 'var(--erp-text-body, 13px)', color: '#334155', wordBreak: 'break-word', lineHeight: 1.45 }}>
                            {selectedRoute.statusReason}
                          </div>
                        </div>
                      )}

                      {/* Remarks & Notes - Dedicated legible card */}
                      <div>
                        <div style={{
                          fontSize: 'var(--erp-text-caption)',
                          fontWeight: 600,
                          color: '#64748b',
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          marginBottom: '6px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '5px',
                        }}>
                          <FileText size={12} color="#64748b" />
                          <span>{deliveryMode ? 'Route Remarks & Notes' : 'Description / Notes'}</span>
                        </div>
                        <div
                          style={{
                            backgroundColor: '#ffffff',
                            border: '1px solid #e2e8f0',
                            borderRadius: '8px',
                            padding: '10px 12px',
                            color: selectedRoute?.description ? '#0f172a' : '#94a3b8',
                            fontSize: 'var(--erp-text-body, 13px)',
                            lineHeight: 1.5,
                            whiteSpace: 'pre-wrap',
                            wordBreak: 'break-word',
                            fontStyle: selectedRoute?.description ? 'normal' : 'italic',
                            minHeight: '44px',
                            boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)',
                          }}
                        >
                          {selectedRoute?.description || (deliveryMode ? 'No remarks or notes recorded for this route.' : 'No description added.')}
                        </div>
                      </div>
                      </>}
                      {deliveryMode && canEditCustomer && <div className="route-details-actions">
<button
                        type="button"
                        className="btn btn-glass erp-button purchase-inspection-danger"
                        data-tone="danger"
                        aria-label="Delete Delivery Route"
                        title="Delete delivery route"
                        onClick={() => routeDeletion.requestDeletion(selectedRoute)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          color: '#e11d48',
                          backgroundColor: '#fff1f2',
                          borderColor: '#fecdd3',
                          padding: '8px 16px',
                          borderRadius: '6px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <Trash2 size={14} /> Delete Route
                      </button>
<button className="erp-button erp-button-primary"
                      type="button"
                      aria-label={deliveryMode ? 'Edit Route' : undefined}
                      onClick={() => {
                        const staffId = routeEditForm.salesmanId || selectedRoute?.assignedStaffId || selectedRoute?.salesmanId || '';
                        const st = salesmen.find((s) => String(s.id) === String(staffId));
                        setStaffSearchQuery(st ? st.name : '');
                        setIsStaffSearchOpen(false);
                        setInlineCustomerSearch('');
                        setIsInlineCustomerSearchOpen(false);
                        setRouteModalMode('edit');
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '8px 20px',
                        cursor: 'pointer',
                        transition: 'background-color 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#0369a1')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#0284c7')}
                    >
                      <Edit2 size={14} /> {deliveryMode ? 'Edit Route' : 'Update Customer Group'}
                    </button>
{!(selectedRoute.status === 'DRAFT' || selectedRoute.isDraft) && (selectedRoute.isActive === false ? (
                        <button
                          type="button"
                          className="btn btn-glass erp-button purchase-inspection-success"
                          data-tone="success"
                          aria-label="Reactivate Delivery Route"
                          title="Reactivate delivery route"
                          onClick={() => handleToggleRouteActive(selectedRoute)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            color: '#15803d',
                            backgroundColor: '#dcfce7',
                            borderColor: '#86efac',
                            padding: '8px 16px',
                            borderRadius: '6px',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          <CheckCircle size={14} /> Reactivate Route
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-glass erp-button purchase-inspection-warning"
                          data-tone="warning"
                          aria-label="Deactivate Delivery Route"
                          title="Deactivate delivery route"
                          onClick={() => handleToggleRouteActive(selectedRoute)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '8px 16px',
                            borderRadius: '6px',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          <Ban size={14} /> Deactivate Route
                        </button>
                      ))}
                      </div>}
                    </div>
                  </div>

                  {/* Right Column: Assigned Customers List */}
                  <div aria-label="Assigned customers"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                      minHeight: 0,
                      height: '100%',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 'var(--erp-text-body)', fontWeight: 700, color: '#0f172a' }}>
                        Assigned Customers ({assignedCustomerList.length})
                      </span>
                    </div>

                    <SearchBar value={customerSearchInRoute} onChange={event=>setCustomerSearchInRoute(event.target.value)} onClear={()=>setCustomerSearchInRoute('')} placeholder="Filter customers" ariaLabel={deliveryMode ? 'Search route customers' : 'Search assigned customers'} className="route-assigned-filter" style={{flex:'0 0 auto',minWidth:0,width:'100%'}} />

                    {/* Table of Assigned Customers */}
                    <div className="erp-table-frame"
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        overflow: 'hidden',
                        backgroundColor: '#ffffff',
                        flex: 1,
                        minHeight: 0,
                        display: 'flex',
                        flexDirection: 'column',
                      }}
                    >
                      <div className="erp-table-scroll" style={{ flex: 1, overflowY: 'auto' }}>
                        <table className="erp-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--erp-text-body)' }}>
                          <thead style={{ position: 'sticky', top: 0, zIndex: 2, backgroundColor: '#f8fafc' }}>
                            <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#475569', textAlign: 'left' }}>
                              <th className="erp-table-heading">Customer</th>
                              <th className="erp-table-heading">Contact / Phone</th>
                              <th className="erp-table-heading">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {assignedCustomerList.length === 0 ? (
                              <tr>
                                <td className="erp-table-cell route-customers-empty" colSpan="3" style={{ textAlign: 'center', color: '#94a3b8' }}>
                                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                                    <Users size={28} color="#cbd5e1" />
                                    <div style={{ fontWeight: 600, color: '#475569', fontSize: 'var(--erp-text-field)' }}>
                                      {customerSearchInRoute ? 'No matching assigned customers found' : 'No customers assigned yet'}
                                    </div>
                                    <div style={{ fontSize: 'var(--erp-text-small)', color: '#94a3b8' }}>
                                      {customerSearchInRoute
                                        ? 'Try adjusting your search query.'
                                        : groupText('Click the "Update Group" button below to add customers to this group.')}
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            ) : (
                              assignedCustomerList.map((c) => (
                                <tr
                                  key={c.id}
                                  style={{ borderBottom: '1px solid #f1f5f9' }}
                                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                                >
                                  <td className="erp-table-cell">
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                      <div
                                        style={{
                                          width: '26px',
                                          height: '26px',
                                          borderRadius: '50%',
                                          backgroundColor: '#e0f2fe',
                                          color: '#0284c7',
                                          border: '1px solid #bae6fd',
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          fontWeight: 600,
                                          fontSize: 'var(--erp-text-caption)',
                                        }}
                                      >
                                        {(c.name || 'C').slice(0, 1).toUpperCase()}
                                      </div>
                                      <div>
                                        <div style={{ fontWeight: 600, color: '#0f172a' }}>{c.name}</div>
                                        <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', fontFamily: 'monospace' }}>
                                          {c.code || c.customerCode}
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="erp-table-cell" style={{ color: '#334155' }}>
                                    <div>{c.contactPerson || '—'}</div>
                                    {c.phone && <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b' }}>{c.phone}</div>}
                                  </td>
                                  <td className="erp-table-cell">
                                    <StatusBadge status={isCustomerActive(c) ? 'Active' : 'Inactive'} />
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>

                {/* View Mode Footer */}
                <div
                  style={{
                    padding: '12px 22px',
                    borderTop: '1px solid #e2e8f0',
                    backgroundColor: '#ffffff',
                    display: 'flex',
                    justifyContent: 'flex-end',
                    gap: '8px',
                    alignItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <div className={deliveryMode ? 'grn-style-actions erp-row-actions' : undefined} style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {!deliveryMode && (
                      <button className="erp-button"
                        type="button"
                        onClick={() => handlePrintCustomerGroup(selectedRoute)}
                        style={{
                          padding: '8px 18px',
                          border: '1px solid #bae6fd',
                          backgroundColor: '#ffffff',
                          color: '#0284c7',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          transition: 'all 0.15s ease',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = '#f0f9ff';
                          e.currentTarget.style.borderColor = '#0284c7';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = '#ffffff';
                          e.currentTarget.style.borderColor = '#bae6fd';
                        }}
                        title={groupText('Print Customer Group (A4)')}
                      >
                        <Printer size={14} /> Print
                      </button>
                    )}

                    
                    <button className="erp-button"
                      type="button"
                      onClick={handleCloseRouteView}
                      style={{
                        padding: '8px 18px',
                        border: '1px solid #e2e8f0',
                        backgroundColor: '#ffffff',
                        color: '#475569',
                        cursor: 'pointer',
                      }}
                    >
                      Close
                    </button>
                  {/* Update Group Action in Footer */}
                  {!deliveryMode && canEditCustomer && (
                    <button className="erp-button erp-button-primary"
                      type="button"
                      aria-label={deliveryMode ? 'Edit Route' : undefined}
                      onClick={() => {
                        const staffId = routeEditForm.salesmanId || selectedRoute?.assignedStaffId || selectedRoute?.salesmanId || '';
                        const st = salesmen.find((s) => String(s.id) === String(staffId));
                        setStaffSearchQuery(st ? st.name : '');
                        setIsStaffSearchOpen(false);
                        setInlineCustomerSearch('');
                        setIsInlineCustomerSearchOpen(false);
                        setRouteModalMode('edit');
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '8px 20px',
                        cursor: 'pointer',
                        transition: 'background-color 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#0369a1')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#0284c7')}
                    >
                      <Edit2 size={14} /> {deliveryMode ? 'Edit Route' : 'Update Customer Group'}
                    </button>
                  )}
                  </div>
                </div>
              </>
            ) : (
              /* ------------------------------------------------------------- */
              /* EDIT MODE: Editable Form & Customer Assignment                */
              /* ------------------------------------------------------------- */
              <>
                {/* Edit Mode Header */}
                <div
                  style={{
                    padding: '14px 22px',
                    borderBottom: '1px solid #e2e8f0',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    backgroundColor: '#ffffff',
                    flexShrink: 0,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <h3 style={{ margin: 0, fontSize: 'var(--erp-text-section)', fontWeight: 700, color: '#0f172a' }}>
                      {groupText(isCreatingRoute ? 'Create Customer Group' : `Update Customer Group: ${routeEditForm.name || selectedRoute?.name}`)}
                    </h3>
                    <span
                      style={{
                        fontSize: 'var(--erp-text-caption)',
                        fontWeight: 600,
                        backgroundColor: '#f0f9ff',
                        color: '#0284c7',
                        border: '1px solid #bae6fd',
                        padding: '2px 8px',
                        borderRadius: '9999px',
                      }}
                    >
                      {routeEditForm.selectedCustomerIds.length} Assigned
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {selectedRoute && (
                      <button className="erp-button"
                        type="button"
                        onClick={() => setRouteModalMode('view')}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          padding: '5px 12px',
                          border: '1px solid #e2e8f0',
                          backgroundColor: '#ffffff',
                          color: '#475569',
                          cursor: 'pointer',
                        }}
                      >
                        <ArrowLeft size={13} /> Back to View
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleCloseRouteView}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        color: '#64748b',
                        padding: '4px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      title="Close"
                    >
                      <X size={20} />
                    </button>
                  </div>
                </div>

                {/* Edit Mode Body */}
                <div className="customer-group-dialog-body"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(280px, 340px) 1fr',
                    gap: '20px',
                    padding: '18px 22px',
                    overflow: 'hidden',
                    flex: 1,
                    minHeight: 0,
                  }}
                >
                  {/* Left Column: Form Fields */}
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '14px',
                      overflowY: 'auto',
                    }}
                  >
                    <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '16px' }}>
                      <div style={{ fontWeight: 700, fontSize: 'var(--erp-text-button)', color: '#0f172a', marginBottom: '14px' }}>
                        {groupText('Customer Group Details')}
                      </div>

                      {/* Route Name Input */}
                      <div style={{ marginBottom: '14px' }}>
                        <label style={{ display: 'block', fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>
                          {groupText('Customer Group Name *')}
                        </label>
                        <input className="erp-field"
                          type="text"
                          placeholder={deliveryMode ? "e.g. Colombo Western Corridor" : "e.g. Wholesale Tier A, Corporate Accounts"}
                          value={routeEditForm.name}
                          onChange={(e) => setRouteEditForm({ ...routeEditForm, name: e.target.value })}
                          style={{
                            width: '100%',
                            height: '34px',
                            padding: '0 12px',
                            border: '1px solid #e2e8f0',
                            backgroundColor: '#ffffff',
                            boxSizing: 'border-box',
                          }}
                        />
                      </div>

                      {/* Responsible Staff Search Box with Autocomplete Dropdown */}
                      {!deliveryMode && <div ref={staffSearchRef} style={{ marginBottom: '14px', position: 'relative' }}>
                        <label style={{ display: 'block', fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>
                          Assigned Staff Member
                        </label>
                        <div style={{ position: 'relative' }}>
                          <Search
                            size={14}
                            style={{
                              position: 'absolute',
                              left: '10px',
                              top: '10px',
                              color: '#94a3b8',
                              pointerEvents: 'none',
                            }}
                          />
                          <input className="erp-field"
                            type="text"
                            placeholder="Search staff by name, code, role..."
                            value={
                              isStaffSearchOpen
                                ? staffSearchQuery
                                : (currentAssignedStaff ? `${currentAssignedStaff.name} (${currentAssignedStaff.role || currentAssignedStaff.salesmanCode})` : '')
                            }
                            onChange={(e) => {
                              setStaffSearchQuery(e.target.value);
                              setIsStaffSearchOpen(true);
                            }}
                            onFocus={() => {
                              setStaffSearchQuery(currentAssignedStaff?.name || '');
                              setIsStaffSearchOpen(true);
                            }}
                            style={{
                              width: '100%',
                              height: '34px',
                              padding: '0 30px 0 32px',
                              border: isStaffSearchOpen ? '1px solid #0284c7' : '1px solid #e2e8f0',
                              backgroundColor: '#ffffff',
                              boxSizing: 'border-box',
                              outline: 'none',
                              boxShadow: isStaffSearchOpen ? '0 0 0 2px rgba(2, 132, 199, 0.15)' : 'none',
                              transition: 'all 0.15s ease',
                            }}
                          />
                          {(routeEditForm.salesmanId || staffSearchQuery) && (
                            <button
                              type="button"
                              onClick={() => {
                                setRouteEditForm((prev) => ({ ...prev, salesmanId: '' }));
                                setStaffSearchQuery('');
                                setIsStaffSearchOpen(false);
                              }}
                              style={{
                                position: 'absolute',
                                right: '8px',
                                top: '8px',
                                background: 'transparent',
                                border: 'none',
                                cursor: 'pointer',
                                color: '#94a3b8',
                                padding: 0,
                              }}
                              title="Clear assigned staff"
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>

                        {/* Autocomplete Dropdown List */}
                        {isStaffSearchOpen && (
                          <div
                            style={{
                              position: 'absolute',
                              top: 'calc(100% + 4px)',
                              left: 0,
                              right: 0,
                              maxHeight: '220px',
                              overflowY: 'auto',
                              backgroundColor: '#ffffff',
                              borderRadius: '8px',
                              border: '1px solid #cbd5e1',
                              boxShadow: '0 12px 28px -4px rgba(15, 23, 42, 0.15), 0 4px 8px -2px rgba(15, 23, 42, 0.06)',
                              zIndex: 100,
                            }}
                          >
                            <div
                              onClick={() => {
                                setRouteEditForm((prev) => ({ ...prev, salesmanId: '' }));
                                setStaffSearchQuery('');
                                setIsStaffSearchOpen(false);
                              }}
                              style={{
                                padding: '8px 12px',
                                fontSize: 'var(--erp-text-body)',
                                color: '#64748b',
                                cursor: 'pointer',
                                borderBottom: '1px solid #f1f5f9',
                                fontStyle: 'italic',
                                backgroundColor: !routeEditForm.salesmanId ? '#f0f9ff' : '#ffffff',
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = !routeEditForm.salesmanId ? '#f0f9ff' : '#ffffff')}
                            >
                              — None (Unassigned) —
                            </div>

                            {filteredStaffList.length === 0 ? (
                              <div style={{ padding: '12px', textAlign: 'center', color: '#94a3b8', fontSize: 'var(--erp-text-small)' }}>
                                No staff members found matching "{staffSearchQuery}"
                              </div>
                            ) : (
                              filteredStaffList.map((s) => {
                                const isSelected = String(routeEditForm.salesmanId) === String(s.id);
                                return (
                                  <div
                                    key={s.id}
                                    onClick={() => {
                                      setRouteEditForm((prev) => ({ ...prev, salesmanId: String(s.id) }));
                                      setStaffSearchQuery(s.name);
                                      setIsStaffSearchOpen(false);
                                    }}
                                    style={{
                                      padding: '8px 12px',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      gap: '8px',
                                      cursor: 'pointer',
                                      backgroundColor: isSelected ? '#f0f9ff' : '#ffffff',
                                      borderBottom: '1px solid #f1f5f9',
                                      transition: 'background-color 0.1s ease',
                                    }}
                                    onMouseEnter={(e) => {
                                      if (!isSelected) e.currentTarget.style.backgroundColor = '#f8fafc';
                                    }}
                                    onMouseLeave={(e) => {
                                      if (!isSelected) e.currentTarget.style.backgroundColor = isSelected ? '#f0f9ff' : '#ffffff';
                                    }}
                                  >
                                    <div style={{ minWidth: 0 }}>
                                      <div style={{ fontWeight: 600, fontSize: 'var(--erp-text-body)', color: '#0f172a' }}>
                                        {s.name}
                                      </div>
                                      <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', display: 'flex', gap: '6px', alignItems: 'center' }}>
                                        <span style={{ fontFamily: 'monospace' }}>{s.salesmanCode}</span>
                                        {s.phone && <span>• {s.phone}</span>}
                                      </div>
                                    </div>
                                    <span
                                      style={{
                                        fontSize: 'var(--erp-text-badge)',
                                        fontWeight: 600,
                                        padding: '1px 6px',
                                        borderRadius: '4px',
                                        backgroundColor: '#e0f2fe',
                                        color: '#0284c7',
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      {s.role || 'Staff'}
                                    </span>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>}

                      {deliveryMode && <>
                        <label className="erp-form-field">Area<input className="erp-field" aria-label="Route area" value={routeEditForm.area || ''} onChange={e=>setRouteEditForm({...routeEditForm,area:e.target.value})}/></label>
                      </>}
                      {/* Description Input */}
                      <div>
                        <label style={{ display: 'block', fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>
                          {groupText('Group Description / Notes')}
                        </label>
                        <textarea className="erp-field"
                          rows="3"
                          placeholder={deliveryMode ? 'e.g. Customers along the western delivery route' : 'e.g. Group of wholesale and corporate client accounts'}
                          value={routeEditForm.description}
                          onChange={(e) => setRouteEditForm({ ...routeEditForm, description: e.target.value })}
                          style={{
                            width: '100%',
                            padding: '8px 12px',
                            border: '1px solid #e2e8f0',
                            backgroundColor: '#ffffff',
                            boxSizing: 'border-box',
                            resize: 'vertical',
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Customer Management with Assign and Remove */}
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                      minHeight: 0,
                      height: '100%',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155' }}>
                          Customer Members:
                        </span>
                        <span
                          style={{
                            fontSize: 'var(--erp-text-caption)',
                            fontWeight: 700,
                            backgroundColor: '#f0f9ff',
                            color: '#0284c7',
                            padding: '2px 8px',
                            borderRadius: '9999px',
                            border: '1px solid #bae6fd',
                          }}
                        >
                          {routeEditForm.selectedCustomerIds.length} Assigned
                        </span>
                      </div>
                    </div>

                    {/* Customer Assign Search matching StaffSearch dropdown way */}
                    <div
                      ref={inlineCustomerSearchRef}
                      className="purchase-product-search"
                      style={{ position: 'relative', width: '100%', marginBottom: '10px' }}
                    >
                      <div className="purchase-search-input">
                        <Search size={16} />
                        <input
                          className="erp-field"
                          type="text"
                          aria-label={deliveryMode ? 'Search customers to add to route' : 'Search customers to add to group'}
                          placeholder={groupText('Search customer by name, code, phone to add to group...')}
                          value={inlineCustomerSearch}
                          onChange={(e) => {
                            setInlineCustomerSearch(e.target.value);
                            setIsInlineCustomerSearchOpen(true);
                          }}
                          onFocus={() => setIsInlineCustomerSearchOpen(true)}
                        />
                        {inlineCustomerSearch && (
                          <button
                            type="button"
                            aria-label="Clear customer search"
                            onClick={() => {
                              setInlineCustomerSearch('');
                              setIsInlineCustomerSearchOpen(false);
                            }}
                          >
                            <X size={15} />
                          </button>
                        )}
                      </div>

                      {/* Dropdown with matching customers to add - styled matching StaffSearch */}
                      {isInlineCustomerSearchOpen && (
                        <div
                          className="purchase-product-results"
                          role="listbox"
                          aria-label="Customer search results"
                          style={{
                            position: 'absolute',
                            top: '100%',
                            left: 0,
                            right: 0,
                            marginTop: '4px',
                            maxHeight: '260px',
                            overflowY: 'auto',
                            zIndex: 100,
                          }}
                        >
                          {inlineCustomerSearchResults.length === 0 ? (
                            <p style={{ padding: '14px 12px', margin: 0, textAlign: 'center', color: '#64748b' }}>
                              {inlineCustomerSearch ? `No active customers found matching "${inlineCustomerSearch}"` : 'Type customer name, code, phone or address to search'}
                            </p>
                          ) : (
                            inlineCustomerSearchResults.map((c) => {
                              const isAlreadyAssigned = (routeEditForm.selectedCustomerIds || []).some(
                                (id) => String(id) === String(c.id)
                              );
                              return (
                                <div
                                  role="option"
                                  key={c.id}
                                  tabIndex={isAlreadyAssigned ? -1 : 0}
                                  onClick={() => {
                                    if (isAlreadyAssigned) return;
                                    setRouteEditForm((prev) => ({
                                      ...prev,
                                      selectedCustomerIds: [...prev.selectedCustomerIds, String(c.id)],
                                    }));
                                    addToast(groupText(`Added "${c.name}" to ${deliveryMode ? 'route' : 'group'}`), 'success');
                                    setInlineCustomerSearch('');
                                    setIsInlineCustomerSearchOpen(false);
                                  }}
                                  style={{
                                    cursor: isAlreadyAssigned ? 'default' : 'pointer',
                                    backgroundColor: isAlreadyAssigned ? '#f8fafc' : undefined,
                                    opacity: isAlreadyAssigned ? 0.75 : 1,
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '12px',
                                    padding: '9px 12px',
                                    textAlign: 'left',
                                    border: 'none',
                                    borderBottom: '1px solid #f1f5f9',
                                    boxSizing: 'border-box',
                                  }}
                                  onMouseEnter={(e) => {
                                    if (!isAlreadyAssigned) e.currentTarget.style.backgroundColor = '#eff6ff';
                                  }}
                                  onMouseLeave={(e) => {
                                    if (!isAlreadyAssigned) e.currentTarget.style.backgroundColor = isAlreadyAssigned ? '#f8fafc' : '#ffffff';
                                  }}
                                >
                                  <span className="purchase-result-product" style={{ minWidth: 0, flex: 1 }}>
                                    <span className="purchase-result-title" style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                                      {(c.code || c.customerCode) && (
                                        <span className="purchase-result-code" style={{ fontFamily: 'monospace', fontWeight: 600, color: 'var(--erp-accent)' }}>
                                          {c.code || c.customerCode}
                                        </span>
                                      )}
                                      <div className="purchase-result-name" style={{ fontWeight: 600, color: '#0f172a', display: 'inline' }}>
                                        {c.name}
                                      </div>
                                    </span>
                                  </span>

                                  {/* Right side: Address & assigned badge without icons */}
                                  <span
                                    className="purchase-result-stock"
                                    style={{
                                      color: '#64748b',
                                      fontWeight: 500,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '8px',
                                      maxWidth: '220px',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                      flexShrink: 0,
                                      marginLeft: 'auto',
                                      textAlign: 'right',
                                    }}
                                  >
                                    {c.address ? (
                                      <span title={c.address} style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                        {c.address}
                                      </span>
                                    ) : (
                                      <span style={{ color: '#94a3b8' }}>—</span>
                                    )}
                                    {isAlreadyAssigned && (
                                      <span
                                        style={{
                                          fontSize: 'var(--erp-text-badge)',
                                          fontWeight: 600,
                                          color: '#15803d',
                                          backgroundColor: '#dcfce7',
                                          padding: '2px 8px',
                                          borderRadius: '9999px',
                                          border: '1px solid #bbf7d0',
                                          flexShrink: 0,
                                        }}
                                      >
                                        Assigned
                                      </span>
                                    )}
                                  </span>
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>

                    {/* Filter already assigned table */}
                    <div style={{ position: 'relative', width: '100%' }}>
                      <Search
                        size={13}
                        style={{
                          position: 'absolute',
                          left: '10px',
                          top: '10px',
                          color: '#94a3b8',
                          pointerEvents: 'none',
                        }}
                      />
                      <input className="erp-field"
                        type="text"
                        placeholder="Filter assigned members below..."
                        value={customerSearchInRoute}
                        onChange={(e) => setCustomerSearchInRoute(e.target.value)}
                        style={{
                          width: '100%',
                          height: '32px',
                          padding: '0 28px 0 30px',
                          border: '1px solid #e2e8f0',
                          backgroundColor: '#f8fafc',
                          boxSizing: 'border-box',
                        }}
                      />
                      {customerSearchInRoute && (
                        <button
                          type="button"
                          onClick={() => setCustomerSearchInRoute('')}
                          style={{
                            position: 'absolute',
                            right: '8px',
                            top: '7px',
                            background: 'transparent',
                            border: 'none',
                            cursor: 'pointer',
                            color: '#94a3b8',
                            padding: 0,
                          }}
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>

                    {/* Assigned Customers Table with Remove button */}
                    <div className="erp-table-frame"
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        overflow: 'hidden',
                        backgroundColor: '#ffffff',
                        flex: 1,
                        minHeight: 0,
                        display: 'flex',
                        flexDirection: 'column',
                      }}
                    >
                      <div className="erp-table-scroll" style={{ flex: 1, overflowY: 'auto' }}>
                        <table className="erp-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--erp-text-body)' }}>
                          <thead style={{ position: 'sticky', top: 0, zIndex: 2, backgroundColor: '#f8fafc' }}>
                            <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#475569', textAlign: 'left' }}>
                              <th className="erp-table-heading">Customer</th>
                              <th className="erp-table-heading">Contact / Phone</th>
                              <th className="erp-table-heading">Status</th>
                              <th className="erp-table-heading erp-table-actions" style={{ textAlign: 'right' }}>Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {assignedCustomerList.length === 0 ? (
                              <tr>
                                <td className="erp-table-cell" colSpan="4" style={{ textAlign: 'center', color: '#94a3b8' }}>
                                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                                    <Users size={28} color="#cbd5e1" />
                                    <div style={{ fontWeight: 600, color: '#475569', fontSize: 'var(--erp-text-field)' }}>
                                      {customerSearchInRoute ? 'No matching assigned customers found' : 'No customers assigned yet'}
                                    </div>
                                    <div style={{ fontSize: 'var(--erp-text-small)', color: '#94a3b8' }}>
                                      {customerSearchInRoute
                                        ? 'Try adjusting your search query above.'
                                        : 'Click the "Assign Customer" button above to search and assign customers.'}
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            ) : (
                              assignedCustomerList.map((c) => (
                                <tr
                                  key={c.id}
                                  style={{ borderBottom: '1px solid #f1f5f9' }}
                                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                                >
                                  <td className="erp-table-cell">
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                      <div
                                        style={{
                                          width: '26px',
                                          height: '26px',
                                          borderRadius: '50%',
                                          backgroundColor: '#e0f2fe',
                                          color: '#0284c7',
                                          border: '1px solid #bae6fd',
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          fontWeight: 600,
                                          fontSize: 'var(--erp-text-caption)',
                                        }}
                                      >
                                        {(c.name || 'C').slice(0, 1).toUpperCase()}
                                      </div>
                                      <div>
                                        <div style={{ fontWeight: 600, color: '#0f172a' }}>{c.name}</div>
                                        <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', fontFamily: 'monospace' }}>
                                          {c.code || c.customerCode}
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="erp-table-cell" style={{ color: '#334155' }}>
                                    <div>{c.contactPerson || '—'}</div>
                                    {c.phone && <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b' }}>{c.phone}</div>}
                                  </td>
                                  <td className="erp-table-cell">
                                    <StatusBadge status={isCustomerActive(c) ? 'Active' : 'Inactive'} />
                                  </td>
                                  <td className="erp-table-cell erp-table-actions" style={{ textAlign: 'right' }}>
                                    <button data-tone="danger" aria-label={groupText('Remove customer from group')} className="erp-button erp-table-icon-action"
                                      type="button"
                                      onClick={() => {
                                        setRouteEditForm({
                                          ...routeEditForm,
                                          selectedCustomerIds: routeEditForm.selectedCustomerIds.filter((id) => id !== String(c.id)),
                                        });
                                      }}
                                      style={{
                                        border: 'none',
                                        backgroundColor: 'transparent',
                                        color: '#dc2626',
                                        cursor: 'pointer',
                                        padding: '3px 6px',
                                      }}
                                      title={groupText('Remove customer from group')}
                                    ><Trash2 size={13}/></button>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Edit Mode Footer */}
                <div
                  style={{
                    padding: '12px 22px',
                    borderTop: '1px solid #e2e8f0',
                    backgroundColor: '#ffffff',
                    display: 'flex',
                    justifyContent: 'flex-end',
                    gap: '10px',
                    flexShrink: 0,
                  }}
                >
                  <button className="erp-button"
                    type="button"
                    onClick={() => {
                      if (selectedRoute) {
                        setRouteModalMode('view');
                      } else {
                        handleCloseRouteView();
                      }
                    }}
                    style={{
                      padding: '8px 18px',
                      border: '1px solid #e2e8f0',
                      backgroundColor: '#ffffff',
                      color: '#475569',
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                  {isCreatingRoute && (
                    <button
                      type="button"
                      onClick={(e) => handleSaveRouteView(e, { isDraft: true })}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '8px 18px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        backgroundColor: '#f8fafc',
                        color: '#334155',
                        fontSize: 'var(--erp-text-field)',
                        fontWeight: 600,
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f1f5f9')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                    >
                      Save as Draft
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveRouteView}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '8px 20px',
                      borderRadius: '6px',
                      border: 'none',
                      backgroundColor: '#0284c7',
                      color: '#ffffff',
                      fontSize: 'var(--erp-text-field)',
                      fontWeight: 600,
                      cursor: 'pointer',
                      boxShadow: '0 2px 6px rgba(2, 132, 199, 0.25)',
                      transition: 'background-color 0.15s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#0369a1')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#0284c7')}
                  >
                    <Check size={16} /> {groupText(isCreatingRoute ? 'Save New Customer Group' : 'Save Changes')}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}


      {/* ------------------------------------------------------------- */}
      {/* TAB 3: Customer History (Dedicated Multi-Table & Search)      */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'history' && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
            width: '100%',
            maxWidth: '100%',
            minWidth: 0,
            boxSizing: 'border-box',
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            paddingBottom: '24px',
          }}
        >
          {loading ? (
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '10px',
                border: '1px solid #e2e8f0',
                padding: '60px 24px',
                textAlign: 'center',
              }}
            >
              <Users size={48} color="#94a3b8" style={{ margin: '0 auto 16px auto', display: 'block' }} />
              <p style={{ color: '#64748b', fontSize: 'var(--erp-text-nav)', margin: 0, fontWeight: 500 }}>
                Loading customer records...
              </p>
            </div>
          ) : customers.length === 0 ? (
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '10px',
                border: '1px solid #e2e8f0',
                padding: '60px 24px',
                textAlign: 'center',
              }}
            >
              <Users size={48} color="#94a3b8" style={{ margin: '0 auto 16px auto', display: 'block' }} />
              <h3 style={{ fontSize: 'var(--erp-text-dialog)', fontWeight: 700, color: '#0f172a', marginBottom: '8px' }}>
                No Customers in System
              </h3>
              <p style={{ color: '#64748b', fontSize: 'var(--erp-text-button)', marginBottom: '16px' }}>
                Create customer accounts first to access their financial history and transactions.
              </p>
              <button className="erp-button erp-button-primary"
                type="button"
                onClick={handleOpenAddCustomer}
                style={{
                  padding: '9px 18px',
                  cursor: 'pointer',
                }}
              >
                Add Customer
              </button>
            </div>
          ) : (
            <>
              {/* TOP CUSTOMER HISTORY HEADER (2 EQUAL HALVES: Left = Search + Customer Details, Right = 3-KPI Card) */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'stretch',
                  gap: '12px',
                  width: '100%',
                  maxWidth: '100%',
                  boxSizing: 'border-box',
                  flexShrink: 0,
                  flexWrap: 'wrap',
                }}
              >
                {/* LEFT HALF (50% of window): Search bar on top, Customer Details on bottom (both same width) */}
                <div
                  style={{
                    flex: selectedHistoryCustomer ? '1 1 360px' : 1,
                    width: selectedHistoryCustomer ? 'calc(50% - 6px)' : '100%',
                    minWidth: '300px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    justifyContent: 'space-between',
                    boxSizing: 'border-box',
                  }}
                >
                  {/* Search Bar with Autocomplete Suggestions Dropdown */}
                  <div
                    ref={searchContainerRef}
                    style={{
                      position: 'relative',
                      width: '100%',
                    }}
                  >
                    <Search
                      size={16}
                      style={{
                        position: 'absolute',
                        left: '12px',
                        top: '10px',
                        color: '#94a3b8',
                        pointerEvents: 'none',
                      }}
                    />
                    <input className="erp-field"
                      type="text"
                      placeholder="Search customer by code, name, phone, or route to view history..."
                      value={customerSearchInput}
                      onChange={(e) => {
                        setCustomerSearchInput(e.target.value);
                        setIsCustomerSearchOpen(true);
                      }}
                      onFocus={() => setIsCustomerSearchOpen(true)}
                      style={{
                        width: '100%',
                        height: '35px',
                        padding: '0 32px 0 36px',
                        border: isCustomerSearchOpen ? '1px solid #0284c7' : '1px solid #cbd5e1',
                        outline: 'none',
                        backgroundColor: '#ffffff',
                        color: '#0f172a',
                        boxSizing: 'border-box',
                        boxShadow: isCustomerSearchOpen ? '0 0 0 2px rgba(2, 132, 199, 0.15)' : '0 1px 2px rgba(0, 0, 0, 0.02)',
                        transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                      }}
                    />
                    {customerSearchInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedHistoryCustomerId('');
                          setCustomerSearchInput('');
                          setIsCustomerSearchOpen(true);
                        }}
                        style={{
                          position: 'absolute',
                          right: '10px',
                          top: '9px',
                          background: 'transparent',
                          border: 'none',
                          cursor: 'pointer',
                          color: '#94a3b8',
                          padding: '2px',
                        }}
                        title="Clear customer selection"
                      >
                        <X size={14} />
                      </button>
                    )}

                    {/* Floating Autocomplete Suggestions Dropdown */}
                    {isCustomerSearchOpen && (
                      <div
                        style={{
                          position: 'absolute',
                          top: 'calc(100% + 4px)',
                          left: 0,
                          right: 0,
                          maxHeight: '280px',
                          overflowY: 'auto',
                          backgroundColor: '#ffffff',
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                          boxShadow: '0 12px 28px -4px rgba(15, 23, 42, 0.15), 0 4px 8px -2px rgba(15, 23, 42, 0.06)',
                          zIndex: 100,
                        }}
                      >
                        {filteredHistoryCustomerOptions.length === 0 ? (
                          <div style={{ padding: '16px', textAlign: 'center', color: '#94a3b8', fontSize: 'var(--erp-text-field)' }}>
                            No matching customers found for "{customerSearchInput}"
                          </div>
                        ) : (
                          filteredHistoryCustomerOptions.map((c) => {
                            const isSelected = selectedHistoryCustomerId === String(c.id);
                            const route = getCustomerRoute(c.id);
                            return (
                              <div
                                key={c.id}
                                onClick={() => handleSelectCustomerForHistory(c)}
                                style={{
                                  padding: '9px 14px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '10px',
                                  cursor: 'pointer',
                                  backgroundColor: isSelected ? '#f0f9ff' : '#ffffff',
                                  borderBottom: '1px solid #f1f5f9',
                                  transition: 'background-color 0.1s ease',
                                }}
                                onMouseEnter={(e) => {
                                  if (!isSelected) e.currentTarget.style.backgroundColor = '#f8fafc';
                                }}
                                onMouseLeave={(e) => {
                                  if (!isSelected) e.currentTarget.style.backgroundColor = '#ffffff';
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                                  <span style={{ fontWeight: 600, color: '#0f172a', fontSize: 'var(--erp-text-button)' }}>
                                    {c.name}
                                  </span>
                                  <span
                                    style={{
                                      fontFamily: 'monospace',
                                      fontSize: 'var(--erp-text-caption)',
                                      fontWeight: 700,
                                      backgroundColor: '#f1f5f9',
                                      color: '#475569',
                                      padding: '1px 6px',
                                      borderRadius: '4px',
                                      border: '1px solid #e2e8f0',
                                    }}
                                  >
                                    {c.code || c.customerCode || 'NO CODE'}
                                  </span>
                                  {c.phone && (
                                    <span style={{ fontSize: 'var(--erp-text-small)', color: '#64748b' }}>
                                      📞 {c.phone}
                                    </span>
                                  )}
                                  {route?.name && (
                                    <span
                                      style={{
                                        fontSize: 'var(--erp-text-caption)',
                                        color: '#0284c7',
                                        backgroundColor: '#e0f2fe',
                                        padding: '1px 6px',
                                        borderRadius: '4px',
                                      }}
                                    >
                                      👥 {route.name}
                                    </span>
                                  )}
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                                  <span
                                    style={{
                                      fontSize: 'var(--erp-text-badge)',
                                      fontWeight: 600,
                                      padding: '1px 6px',
                                      borderRadius: '9999px',
                                      backgroundColor: isCustomerActive(c) ? '#dcfce7' : '#fee2e2',
                                      color: isCustomerActive(c) ? '#15803d' : '#b91c1c',
                                    }}
                                  >
                                    {isCustomerActive(c) ? 'Active' : 'Inactive'}
                                  </span>
                                  {isSelected && <Check size={13} color="#0284c7" />}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>

                  {/* Customer Details Line (Same width as Search Bar = half the window) */}
                  {selectedHistoryCustomer && (
                    <div
                      style={{
                        width: '100%',
                        height: '35px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        padding: '0 12px',
                        backgroundColor: '#ffffff',
                        borderRadius: '6px',
                        border: '1px solid #e2e8f0',
                        fontSize: 'var(--erp-text-body)',
                        boxSizing: 'border-box',
                        boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)',
                        overflow: 'hidden',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, overflow: 'hidden' }}>
                        <span
                          style={{
                            fontFamily: 'monospace',
                            fontSize: 'var(--erp-text-caption)',
                            fontWeight: 700,
                            padding: '2px 8px',
                            backgroundColor: '#f1f5f9',
                            color: '#1e293b',
                            borderRadius: '4px',
                            border: '1px solid #cbd5e1',
                            whiteSpace: 'nowrap',
                            flexShrink: 0,
                          }}
                        >
                          {selectedHistoryCustomer.code || selectedHistoryCustomer.customerCode || 'NO CODE'}
                        </span>
                        <span
                          style={{
                            fontSize: 'var(--erp-text-badge)',
                            fontWeight: 600,
                            padding: '1px 6px',
                            borderRadius: '9999px',
                            backgroundColor: isCustomerActive(selectedHistoryCustomer) ? '#dcfce7' : '#fee2e2',
                            color: isCustomerActive(selectedHistoryCustomer) ? '#15803d' : '#b91c1c',
                            border: isCustomerActive(selectedHistoryCustomer) ? '1px solid #bbf7d0' : '1px solid #fecaca',
                            whiteSpace: 'nowrap',
                            flexShrink: 0,
                          }}
                        >
                          {isCustomerActive(selectedHistoryCustomer) ? 'Active' : 'Inactive'}
                        </span>
                        <span
                          style={{
                            color: '#475569',
                            fontSize: 'var(--erp-text-small)',
                            whiteSpace: 'nowrap',
                            textOverflow: 'ellipsis',
                            overflow: 'hidden',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                          title={selectedHistoryCustomer.address || 'No address registered'}
                        >
                          <MapPin size={12} color="#64748b" style={{ flexShrink: 0 }} />
                          {selectedHistoryCustomer.address || 'No address'}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                        {selectedHistoryCustomer.phone && (
                          <span style={{ color: '#64748b', fontSize: 'var(--erp-text-small)', whiteSpace: 'nowrap' }}>
                            📞 {selectedHistoryCustomer.phone}
                          </span>
                        )}
                        {getCustomerRoute(selectedHistoryCustomer.id)?.name && (
                          <span
                            style={{
                              fontSize: 'var(--erp-text-caption)',
                              fontWeight: 600,
                              color: '#0284c7',
                              backgroundColor: '#e0f2fe',
                              padding: '1px 6px',
                              borderRadius: '4px',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            👥 {getCustomerRoute(selectedHistoryCustomer.id)?.name}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* RIGHT HALF (50% of window): Card with 3 equal columns matching left side height */}
                {selectedHistoryCustomer && (
                  <div
                    style={{
                      flex: '1 1 360px',
                      width: 'calc(50% - 6px)',
                      minWidth: '300px',
                      backgroundColor: '#ffffff',
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)',
                      padding: '8px 12px',
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, 1fr)',
                      alignItems: 'center',
                      boxSizing: 'border-box',
                    }}
                  >
                    {/* Column 1: Total Invoiced (equal 1/3 of the right half) */}
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        alignItems: 'center',
                        textAlign: 'center',
                        padding: '0 8px',
                        borderRight: '1px solid #e2e8f0',
                      }}
                    >
                      <span style={{ fontSize: 'var(--erp-text-badge)', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '2px' }}>
                        Total Invoiced
                      </span>
                      <span style={{ fontSize: 'var(--erp-text-nav)', fontWeight: 700, color: '#0f172a', fontFamily: 'monospace' }}>
                        LKR {customerHistoryMetrics.totalInvoiced.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>

                    {/* Column 2: Outstanding (equal 1/3 of the right half) */}
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        alignItems: 'center',
                        textAlign: 'center',
                        padding: '0 8px',
                        borderRight: '1px solid #e2e8f0',
                      }}
                    >
                      <span style={{ fontSize: 'var(--erp-text-badge)', fontWeight: 600, color: '#dc2626', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '2px' }}>
                        {customerHistoryMetrics.accountPosition?.label || 'Outstanding Balance'}
                      </span>
                      <span style={{ fontSize: 'var(--erp-text-nav)', fontWeight: 700, color: '#dc2626', fontFamily: 'monospace' }}>
                        LKR {(customerHistoryMetrics.accountPosition?.amount ?? customerHistoryMetrics.outstandingBalance).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>

                    {/* Column 3: Credit Limit (equal 1/3 of the right half) */}
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        alignItems: 'center',
                        textAlign: 'center',
                        padding: '0 8px',
                      }}
                    >
                      <span style={{ fontSize: 'var(--erp-text-badge)', fontWeight: 600, color: '#16a34a', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '2px' }}>
                        Credit Limit
                      </span>
                      <span style={{ fontSize: 'var(--erp-text-nav)', fontWeight: 700, color: '#16a34a', fontFamily: 'monospace' }}>
                        LKR {Number(selectedHistoryCustomer.creditLimit || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* IF NO CUSTOMER SELECTED YET: SHOW SEARCH PROMPT */}
              {!selectedHistoryCustomer ? (
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: '8px',
                    border: '1px dashed #cbd5e1',
                    padding: '48px 24px',
                    textAlign: 'center',
                    marginTop: '4px',
                  }}
                >
                  <Search size={36} color="#94a3b8" style={{ margin: '0 auto 12px auto', display: 'block' }} />
                  <h3 style={{ margin: '0 0 6px 0', fontSize: 'var(--erp-text-section)', fontWeight: 600, color: '#0f172a' }}>
                    Select a Customer to View History
                  </h3>
                  <p style={{ margin: 0, fontSize: 'var(--erp-text-field)', color: '#64748b' }}>
                    Type a customer name, code, phone, or route in the search bar above and click to view their transactions, invoices, and financial statement.
                  </p>
                </div>
              ) : (
                <>
                  {/* UNIFIED SUB-NAV TABS & TABLE TOOLBAR (All in one line, responsive) */}
                  {(() => {
                    const currentSearchVal =
                      historyTableTab === 'invoices' ? invoiceSearchQuery :
                      historyTableTab === 'advances' ? advanceSearchQuery :
                      historyTableTab === 'payments' ? paymentSearchQuery :
                      historyTableTab === 'cheques' ? chequeSearchQuery :
                      outstandingSearchQuery;

                    const currentSearchSetter =
                      historyTableTab === 'invoices' ? setInvoiceSearchQuery :
                      historyTableTab === 'advances' ? setAdvanceSearchQuery :
                      historyTableTab === 'payments' ? setPaymentSearchQuery :
                      historyTableTab === 'cheques' ? setChequeSearchQuery :
                      setOutstandingSearchQuery;

                    const currentSearchPlaceholder =
                      historyTableTab === 'invoices' ? 'Search invoice #...' :
                      historyTableTab === 'advances' ? 'Search voucher #...' :
                      historyTableTab === 'payments' ? 'Search receipt # or invoice #...' :
                      historyTableTab === 'cheques' ? 'Search cheque #, bank...' :
                      'Search outstanding invoice #...';

                    const currentStatusVal =
                      historyTableTab === 'invoices' ? invoiceStatusFilter :
                      historyTableTab === 'advances' ? advanceStatusFilter :
                      historyTableTab === 'payments' ? paymentStatusFilter :
                      historyTableTab === 'cheques' ? chequeStatusFilter :
                      outstandingStatusFilter;

                    const currentStatusSetter =
                      historyTableTab === 'invoices' ? setInvoiceStatusFilter :
                      historyTableTab === 'advances' ? setAdvanceStatusFilter :
                      historyTableTab === 'payments' ? setPaymentStatusFilter :
                      historyTableTab === 'cheques' ? setChequeStatusFilter :
                      setOutstandingStatusFilter;

                    const currentStatusOptions =
                      historyTableTab === 'invoices' ? [
                        { value: 'ALL', label: 'All Statuses' },
                        { value: 'PAID', label: 'Paid' },
                        { value: 'PARTIAL', label: 'Partial' },
                        { value: 'UNPAID', label: 'Unpaid' },
                      ] :
                      historyTableTab === 'advances' ? [
                        { value: 'ALL', label: 'All Statuses' },
                        { value: 'ACTIVE', label: 'Active' },
                        { value: 'UTILIZED', label: 'Utilized' },
                      ] :
                      historyTableTab === 'payments' ? [
                        { value: 'ALL', label: 'All Statuses' },
                        { value: 'CLEARED', label: 'Cleared' },
                        { value: 'RECEIVED', label: 'Received' },
                      ] :
                      historyTableTab === 'cheques' ? [
                        { value: 'ALL', label: 'All Statuses' },
                        { value: 'CLEARED', label: 'Cleared' },
                        { value: 'PENDING', label: 'Pending' },
                        { value: 'DEPOSITED', label: 'Deposited' },
                        { value: 'BOUNCED', label: 'Bounced' },
                      ] : [
                        { value: 'ALL', label: 'All Statuses' },
                        { value: 'PARTIAL', label: 'Partial' },
                        { value: 'UNPAID', label: 'Unpaid' },
                      ];

                    const hasActiveFilter = Boolean(currentSearchVal || currentStatusVal !== 'ALL');

                    return (
                      <div className="customers-history-toolbar"
                        style={{
                          backgroundColor: '#ffffff',
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                          padding: '8px 12px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          width: '100%',
                          boxSizing: 'border-box',
                          flexWrap: 'wrap',
                          flexShrink: 0,
                          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
                          overflowX: 'visible',
                        }}
                      >
                        {/* Sub-nav tabs */}
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '3px',
                            flexShrink: 0,
                            padding: '2px',
                            backgroundColor: '#f1f5f9',
                            borderRadius: '6px',
                          }}
                        >
                          {[
                            { id: 'invoices', label: 'Invoices', count: rawCustomerInvoices.length },
                            { id: 'advances', label: 'Advance Payments', count: rawCustomerAdvances.length },
                            { id: 'payments', label: 'Payments', count: rawCustomerPayments.length },
                            { id: 'cheques', label: 'Cheques', count: rawCustomerCheques.length },
                            { id: 'outstanding', label: 'Outstanding', count: rawCustomerOutstanding.length },
                          ].map((tab) => {
                            const isSel = historyTableTab === tab.id;
                            return (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => setHistoryTableTab(tab.id)}
                                style={{
                                  backgroundColor: isSel ? '#ffffff' : 'transparent',
                                  border: 'none',
                                  borderRadius: '5px',
                                  padding: '4px 8px',
                                  fontSize: 'var(--erp-text-small)',
                                  fontWeight: isSel ? 600 : 500,
                                  color: isSel ? '#0284c7' : '#64748b',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  boxShadow: isSel ? '0 1px 2px rgba(0, 0, 0, 0.06)' : 'none',
                                  transition: 'all 0.15s ease',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                <span>{tab.label}</span>
                                <span
                                  style={{
                                    fontSize: 'var(--erp-text-badge)',
                                    fontWeight: 600,
                                    padding: '1px 5px',
                                    borderRadius: '9999px',
                                    backgroundColor: isSel ? '#e0f2fe' : '#e2e8f0',
                                    color: isSel ? '#0284c7' : '#64748b',
                                  }}
                                >
                                  {tab.count}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {/* Search, Filter, Reset, Export (Single-line right-aligned) */}
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            flexShrink: 1,
                            flexWrap: 'wrap',
                            minWidth: 0,
                            marginLeft: 'auto',
                          }}
                        >
                          <SearchBar value={currentSearchVal} onChange={e => currentSearchSetter(e.target.value)} onClear={() => currentSearchSetter('')}
                            placeholder={currentSearchPlaceholder} ariaLabel="Search customer history" style={{width: 250, minWidth: 180}}/>
                          <FilterSelect value={currentStatusVal} onChange={e => currentStatusSetter(e.target.value)} aria-label="History status filter" style={{width: 140}}>
                            {currentStatusOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                          </FilterSelect>

                          {/* Reset Button */}
                          {hasActiveFilter && (
                            <button className="erp-button"
                              type="button"
                              onClick={() => {
                                currentSearchSetter('');
                                currentStatusSetter('ALL');
                              }}
                              style={{
                                height: '38px',
                                padding: '0 8px',
                                border: '1px solid #e2e8f0',
                                backgroundColor: '#f1f5f9',
                                color: '#64748b',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px',
                                whiteSpace: 'nowrap',
                              }}
                              title="Reset filter and search"
                            >
                              <X size={12} /> Reset
                            </button>
                          )}

                          {/* Print Customer Ledger / History A4 (Icon Only) */}
                          <button
                            type="button"
                            onClick={() => {
                              if (selectedHistoryCustomer?.id) {
                                handlePrintCustomerLedger(selectedHistoryCustomer);
                              } else {
                                addToast('Please select a customer first', 'warning');
                              }
                            }}
                            style={{
                              height: '38px',
                              width: '38px',
                              minWidth: '38px',
                              backgroundColor: '#ffffff',
                              border: '1px solid #e2e8f0',
                              borderRadius: '6px',
                              padding: 0,
                              color: '#334155',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                              boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)',
                              transition: 'all 0.15s ease',
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.backgroundColor = '#f8fafc';
                              e.currentTarget.style.borderColor = '#94a3b8';
                              e.currentTarget.style.color = '#0f172a';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.backgroundColor = '#ffffff';
                              e.currentTarget.style.borderColor = '#e2e8f0';
                              e.currentTarget.style.color = '#334155';
                            }}
                            aria-label="Print customer history" title="Print Customer Ledger History (A4)"
                          >
                            <Printer size={13} />
                          </button>

                          {/* Refresh Customer History (Icon Only) */}
                          <button
                            type="button"
                            onClick={loadInitialData}
                            style={{
                              height: '38px',
                              width: '38px',
                              minWidth: '38px',
                              backgroundColor: '#ffffff',
                              border: '1px solid #e2e8f0',
                              borderRadius: '6px',
                              padding: 0,
                              color: '#334155',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                              boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)',
                              transition: 'all 0.15s ease',
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.backgroundColor = '#f8fafc';
                              e.currentTarget.style.borderColor = '#94a3b8';
                              e.currentTarget.style.color = '#0f172a';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.backgroundColor = '#ffffff';
                              e.currentTarget.style.borderColor = '#e2e8f0';
                              e.currentTarget.style.color = '#334155';
                            }}
                            aria-label="Refresh customer history" title="Refresh Customer Records" disabled={loading}
                          >
                            <RefreshCw size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {/* TAB 1: INVOICES TABLE (Matches User Screenshot!) */}
                  {historyTableTab === 'invoices' && (
                    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>

                      {/* Invoices Table */}
                      <div className="erp-table-frame"
                        style={{
                          backgroundColor: '#ffffff',
                          border: '1px solid #e2e8f0',
                          borderRadius: '8px',
                          overflow: 'hidden',
                          width: '100%',
                          boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)',
                          display: 'flex',
                          flexDirection: 'column',
                          flex: 1,
                          minHeight: 0,
                        }}
                      >
                        <div className="erp-table-scroll" style={{ width: '100%', overflowY: 'auto', overflowX: 'auto', flex: 1, minHeight: 0 }}>
                          <table className={`erp-table${!filteredCustomerInvoices.length ? ' sales-table-is-empty' : ''}`} style={{ width: '100%', minWidth: '820px', borderCollapse: 'collapse', textAlign: 'left' }}>
                            <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                              <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#fafbfc' }}>
                                <th className="erp-table-heading">INVOICE #</th>
                                <th className="erp-table-heading">DATE</th>
                                <th className="erp-table-heading">PAYMENT TYPE</th>
                                <th className="erp-table-heading" style={{ textAlign: 'right' }}>TOTAL AMOUNT</th>
                                <th className="erp-table-heading" style={{ textAlign: 'right' }}>PAID AMOUNT</th>
                                <th className="erp-table-heading" style={{ textAlign: 'right' }}>BALANCE</th>
                                <th className="erp-table-heading" style={{ textAlign: 'center' }}>TAGS</th>
                                <th className="erp-table-heading erp-table-actions" style={{ textAlign: 'center' }}>ACTIONS</th>
                              </tr>
                            </thead>
                            <tbody>
                              {filteredCustomerInvoices.length === 0 ? (
                                <SalesTableEmptyState
                                  colSpan={8}
                                  title={customerInvoices?.length ? 'No Invoices Match Your Filters' : 'No Invoices Found'}
                                  description={customerInvoices?.length ? 'Try adjusting your search query or status filter.' : `No invoices recorded for ${selectedHistoryCustomer?.name || 'this customer'}.`}
                                />
                              ) : (
                                filteredCustomerInvoices.map((inv) => {
                                  const bal = Number(inv.balanceAmount || 0);
                                  const isPaid = (inv.status || '').toUpperCase() === 'PAID' || bal === 0;
                                  const isPartial = (inv.status || '').toUpperCase() === 'PARTIAL' || (bal > 0 && Number(inv.paidAmount || 0) > 0);
                                  return (
                                    <tr
                                      key={inv.id || inv.invoiceNumber}
                                      tabIndex={0}
                                      aria-label={`View invoice ${historyDocumentReference(inv)}`}
                                      onClick={() => openHistoryDocument('Invoice', inv)}
                                      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openHistoryDocument('Invoice', inv); } }}
                                      style={{ borderBottom: '1px solid #f1f5f9', cursor: 'pointer', transition: 'background-color 0.12s ease' }}
                                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                                    >
                                      <td className="erp-table-cell erp-table-code" style={{ fontFamily: 'monospace', fontWeight: 600, color: '#0284c7', cursor: 'pointer' }} >
                                        {inv.invoiceNumber || inv.id}
                                      </td>
                                      <td className="erp-table-cell" style={{ color: '#334155', whiteSpace: 'nowrap' }}>
                                        {inv.displayDate || inv.invoiceDate}
                                      </td>
                                      <td className="erp-table-cell">
                                        <span style={{ fontSize: 'var(--erp-text-caption)', fontWeight: 600, padding: '3px 9px', borderRadius: '9999px', backgroundColor: '#e0f2fe', color: '#0369a1', border: '1px solid #bae6fd', textTransform: 'lowercase' }}>
                                          {inv.paymentType || 'standard'}
                                        </span>
                                      </td>
                                      <td className="erp-table-cell" style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600, color: '#0f172a' }}>
                                        LKR {Number(inv.totalAmount || 0).toFixed(2)}
                                      </td>
                                      <td className="erp-table-cell" style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600, color: '#16a34a' }}>
                                        LKR {Number(inv.paidAmount || 0).toFixed(2)}
                                      </td>
                                      <td className="erp-table-cell" style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: bal > 0 ? '#0f172a' : '#64748b' }}>
                                        LKR {bal.toFixed(2)}
                                      </td>
                                      <td className="erp-table-cell" style={{ textAlign: 'center' }}>
                                        <span
                                          style={{
                                            fontSize: 'var(--erp-text-caption)',
                                            fontWeight: 600,
                                            padding: '2px 8px',
                                            borderRadius: '9999px',
                                            backgroundColor: isPaid ? '#dcfce7' : isPartial ? '#e0f2fe' : '#fee2e2',
                                            color: isPaid ? '#15803d' : isPartial ? '#0284c7' : '#b91c1c',
                                            border: isPaid ? '1px solid #bbf7d0' : isPartial ? '1px solid #bae6fd' : '1px solid #fecaca',
                                            textTransform: 'lowercase',
                                          }}
                                        >
                                          {isPaid ? 'paid' : isPartial ? 'partial' : 'unpaid'}
                                        </span>
                                      </td>
                                      <td className="erp-table-cell erp-table-actions" style={{ textAlign: 'center' }}>
                                        <button aria-label="Print invoice" className="erp-table-icon-action"
                                          type="button"
                                          onClick={(e) => { e.stopPropagation(); printHistoryDocument('Invoice', inv); }}
                                          style={{
                                            border: '1px solid #e2e8f0',
                                            backgroundColor: '#ffffff',
                                            borderRadius: '5px',
                                            padding: '4px 8px',
                                            cursor: 'pointer',
                                            color: '#64748b',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                          }}
                                          title="Print invoice"
                                        >
                                          <Printer size={14} />
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: ADVANCE PAYMENTS TABLE */}
                  {historyTableTab === 'advances' && (
                    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
                      <div className="erp-table-frame" style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden', width: '100%', boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)', display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
                        <div className="erp-table-scroll" style={{ width: '100%', overflowY: 'auto', overflowX: 'auto', flex: 1, minHeight: 0 }}>
                          <table className={`erp-table${!filteredCustomerAdvances.length ? ' sales-table-is-empty' : ''}`} style={{ width: '100%', minWidth: '780px', borderCollapse: 'collapse', textAlign: 'left' }}>
                            <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                              <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#fafbfc' }}>
                                <th className="erp-table-heading">VOUCHER #</th>
                                <th className="erp-table-heading">DATE</th>
                                <th className="erp-table-heading">PAYMENT METHOD</th>
                                <th className="erp-table-heading" style={{ textAlign: 'right' }}>DEPOSIT AMOUNT</th>
                                <th className="erp-table-heading" style={{ textAlign: 'right' }}>AVAILABLE BALANCE</th>
                                <th className="erp-table-heading" style={{ textAlign: 'center' }}>STATUS</th>
                                <th className="erp-table-heading erp-table-actions" style={{ textAlign: 'center' }}>ACTIONS</th>
                              </tr>
                            </thead>
                            <tbody>
                              {filteredCustomerAdvances.length === 0 ? (
                                <SalesTableEmptyState
                                  colSpan={7}
                                  title={customerAdvances?.length ? 'No Advances Match Your Filters' : 'No Advance Payments Found'}
                                  description={customerAdvances?.length ? 'Try adjusting your search query.' : `No advance payments recorded for ${selectedHistoryCustomer?.name || 'this customer'}.`}
                                />
                              ) : (
                                filteredCustomerAdvances.map((adv) => {
                                  const isActive = (adv.status || '').toUpperCase() === 'ACTIVE';
                                  return (
                                    <tr
                                      key={adv.id || adv.voucherNo}
                                      tabIndex={0}
                                      aria-label={`View advance payment ${historyDocumentReference(adv)}`}
                                      onClick={() => openHistoryDocument('Advance Payment', adv)}
                                      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openHistoryDocument('Advance Payment', adv); } }}
                                      style={{ borderBottom: '1px solid #f1f5f9', cursor: 'pointer', transition: 'background-color 0.12s ease' }}
                                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                                    >
                                      <td className="erp-table-cell erp-table-code" style={{ fontFamily: 'monospace', fontWeight: 600, color: '#0284c7', cursor: 'pointer' }} >
                                        {adv.voucherNo || adv.id}
                                      </td>
                                      <td className="erp-table-cell" style={{ color: '#334155', whiteSpace: 'nowrap' }}>
                                        {adv.displayDate || adv.date}
                                      </td>
                                      <td className="erp-table-cell" style={{ color: '#475569' }}>
                                        {adv.paymentMethod || 'Bank Transfer'}
                                      </td>
                                      <td className="erp-table-cell" style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600, color: '#0f172a' }}>
                                        LKR {Number(adv.amount || 0).toFixed(2)}
                                      </td>
                                      <td className="erp-table-cell" style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: Number(adv.balance || 0) > 0 ? '#16a34a' : '#64748b' }}>
                                        LKR {Number(adv.balance || 0).toFixed(2)}
                                      </td>
                                      <td className="erp-table-cell" style={{ textAlign: 'center' }}>
                                        <StatusBadge status={adv.status || 'ACTIVE'}/>
                                      </td>
                                      <td className="erp-table-cell erp-table-actions" style={{ textAlign: 'center' }}>
                                        <button aria-label="Print advance voucher" className="erp-table-icon-action"
                                          type="button"
                                          onClick={(e) => { e.stopPropagation(); printHistoryDocument('Advance Payment', adv); }}
                                          style={{ border: '1px solid #e2e8f0', backgroundColor: '#ffffff', borderRadius: '5px', padding: '4px 8px', cursor: 'pointer', color: '#64748b', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                                          title="Print advance voucher"
                                        >
                                          <Printer size={14} />
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 3: PAYMENTS TABLE */}
                  {historyTableTab === 'payments' && (
                    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
                      <div className="erp-table-frame" style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden', width: '100%', boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)', display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
                        <div className="erp-table-scroll" style={{ width: '100%', overflowY: 'auto', overflowX: 'auto', flex: 1, minHeight: 0 }}>
                          <table className={`erp-table${!filteredCustomerPayments.length ? ' sales-table-is-empty' : ''}`} style={{ width: '100%', minWidth: '780px', borderCollapse: 'collapse', textAlign: 'left' }}>
                            <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                              <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#fafbfc' }}>
                                <th className="erp-table-heading">RECEIPT #</th>
                                <th className="erp-table-heading">DATE</th>
                                <th className="erp-table-heading">INVOICE #</th>
                                <th className="erp-table-heading">PAYMENT METHOD</th>
                                <th className="erp-table-heading" style={{ textAlign: 'right' }}>AMOUNT PAID</th>
                                <th className="erp-table-heading" style={{ textAlign: 'center' }}>STATUS</th>
                                <th className="erp-table-heading erp-table-actions" style={{ textAlign: 'center' }}>ACTIONS</th>
                              </tr>
                            </thead>
                            <tbody>
                              {filteredCustomerPayments.length === 0 ? (
                                <SalesTableEmptyState
                                  colSpan={7}
                                  title={customerPayments?.length ? 'No Payments Match Your Filters' : 'No Payment Receipts Found'}
                                  description={customerPayments?.length ? 'Try adjusting your search query.' : `No payments recorded for ${selectedHistoryCustomer?.name || 'this customer'}.`}
                                />
                              ) : (
                                filteredCustomerPayments.map((pmt) => (
                                  <tr
                                    key={pmt.id || pmt.receiptNo}
                                      tabIndex={0}
                                      aria-label={`View payment receipt ${historyDocumentReference(pmt)}`}
                                      onClick={() => openHistoryDocument('Payment Receipt', pmt)}
                                      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openHistoryDocument('Payment Receipt', pmt); } }}
                                    style={{ borderBottom: '1px solid #f1f5f9', cursor: 'pointer', transition: 'background-color 0.12s ease' }}
                                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                                  >
                                    <td className="erp-table-cell erp-table-code" style={{ fontFamily: 'monospace', fontWeight: 600, color: '#0284c7', cursor: 'pointer' }} >
                                      {pmt.receiptNo || pmt.id}
                                    </td>
                                    <td className="erp-table-cell" style={{ color: '#334155', whiteSpace: 'nowrap' }}>
                                      {pmt.displayDate || pmt.paymentDate}
                                    </td>
                                    <td className="erp-table-cell erp-table-code" style={{ fontFamily: 'monospace', color: '#475569' }}>
                                      {pmt.invoiceNo || '—'}
                                    </td>
                                    <td className="erp-table-cell" style={{ color: '#475569' }}>
                                      {pmt.paymentMethod || 'Cash'}
                                    </td>
                                    <td className="erp-table-cell" style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#16a34a' }}>
                                      LKR {Number(pmt.amount || 0).toFixed(2)}
                                    </td>
                                    <td className="erp-table-cell" style={{ textAlign: 'center' }}>
                                      <StatusBadge status={pmt.status || 'CLEARED'}/>
                                    </td>
                                    <td className="erp-table-cell erp-table-actions" style={{ textAlign: 'center' }}>
                                      <button aria-label="Print receipt" className="erp-table-icon-action"
                                        type="button"
                                        onClick={(e) => { e.stopPropagation(); printHistoryDocument('Payment Receipt', pmt); }}
                                        style={{ border: '1px solid #e2e8f0', backgroundColor: '#ffffff', borderRadius: '5px', padding: '4px 8px', cursor: 'pointer', color: '#64748b', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                                        title="Print receipt"
                                      >
                                        <Printer size={14} />
                                      </button>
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

                  {/* TAB 4: CHEQUES TABLE */}
                  {historyTableTab === 'cheques' && (
                    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
                      <div className="erp-table-frame" style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden', width: '100%', boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)', display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
                        <div className="erp-table-scroll" style={{ width: '100%', overflowY: 'auto', overflowX: 'auto', flex: 1, minHeight: 0 }}>
                          <table className={`erp-table${!filteredCustomerCheques.length ? ' sales-table-is-empty' : ''}`} style={{ width: '100%', minWidth: '820px', borderCollapse: 'collapse', textAlign: 'left' }}>
                            <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                              <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#fafbfc' }}>
                                <th className="erp-table-heading">CHEQUE #</th>
                                <th className="erp-table-heading">CHEQUE DATE</th>
                                <th className="erp-table-heading">BANK NAME</th>
                                <th className="erp-table-heading">INVOICE / REF #</th>
                                <th className="erp-table-heading" style={{ textAlign: 'right' }}>AMOUNT</th>
                                <th className="erp-table-heading" style={{ textAlign: 'center' }}>STATUS</th>
                                <th className="erp-table-heading erp-table-actions" style={{ textAlign: 'center' }}>ACTIONS</th>
                              </tr>
                            </thead>
                            <tbody>
                              {filteredCustomerCheques.length === 0 ? (
                                <SalesTableEmptyState
                                  colSpan={7}
                                  title={customerCheques?.length ? 'No Cheques Match Your Filters' : 'No Cheques Found'}
                                  description={customerCheques?.length ? 'Try adjusting your search query.' : `No cheques recorded for ${selectedHistoryCustomer?.name || 'this customer'}.`}
                                />
                              ) : (
                                filteredCustomerCheques.map((chq) => {
                                  const st = (chq.status || '').toUpperCase();
                                  const isCleared = st === 'CLEARED';
                                  const isPending = st === 'PENDING';
                                  const isBounced = st === 'BOUNCED';
                                  return (
                                    <tr
                                      key={chq.id || chq.chequeNo}
                                      tabIndex={0}
                                      aria-label={`View cheque ${historyDocumentReference(chq)}`}
                                      onClick={() => openHistoryDocument('Cheque', chq)}
                                      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openHistoryDocument('Cheque', chq); } }}
                                      style={{ borderBottom: '1px solid #f1f5f9', cursor: 'pointer', transition: 'background-color 0.12s ease' }}
                                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                                    >
                                      <td className="erp-table-cell erp-table-code" style={{ fontFamily: 'monospace', fontWeight: 600, color: '#0284c7', cursor: 'pointer' }} >
                                        {chq.chequeNo || chq.referenceNumber || chq.paymentNumber || chq.id}
                                      </td>
                                      <td className="erp-table-cell" style={{ color: '#334155', whiteSpace: 'nowrap' }}>
                                        {chq.displayDate || chq.chequeDate || chq.paymentDate || '—'}
                                      </td>
                                      <td className="erp-table-cell" style={{ color: '#0f172a', fontWeight: 500 }}>
                                        {chq.bankName || '—'}
                                      </td>
                                      <td className="erp-table-cell erp-table-code" style={{ fontFamily: 'monospace', color: '#475569' }}>
                                        {chq.invoiceNo || '—'}
                                      </td>
                                      <td className="erp-table-cell" style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#0f172a' }}>
                                        LKR {Number(chq.amount || 0).toFixed(2)}
                                      </td>
                                      <td className="erp-table-cell" style={{ textAlign: 'center' }}>
                                        <StatusBadge status={chq.status || 'PENDING'}/>
                                      </td>
                                      <td className="erp-table-cell erp-table-actions" style={{ textAlign: 'center' }}>
                                        <button aria-label="Print cheque" className="erp-table-icon-action"
                                          type="button"
                                          onClick={(e) => { e.stopPropagation(); printHistoryDocument('Cheque', chq); }}
                                          style={{ border: '1px solid #e2e8f0', backgroundColor: '#ffffff', borderRadius: '5px', padding: '4px 8px', cursor: 'pointer', color: '#64748b', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                                          title="Print cheque"
                                        >
                                          <Printer size={14} />
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 5: OUTSTANDING PAYMENTS TABLE */}
                  {historyTableTab === 'outstanding' && (
                    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
                      <div className="erp-table-frame" style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden', width: '100%', boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)', display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
                        <div className="erp-table-scroll" style={{ width: '100%', overflowY: 'auto', overflowX: 'auto', flex: 1, minHeight: 0 }}>
                          <CustomerOutstandingTable invoices={filteredCustomerOutstanding} customerName={selectedHistoryCustomer?.name}
                            onView={invoice=>openHistoryDocument('Outstanding Invoice',invoice)} onPrint={invoice=>printHistoryDocument('Outstanding Invoice',invoice)}/>

                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 4: Customer Range & Targets                               */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'targets' && (
        <CustomerMonthlyRangeHub
          customers={customers}
          salesmen={salesmen}
          routes={routes}
          canEdit={canEditModule(user,'CUSTOMER_TARGET')}
          addToast={addToast}
        />
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: Customer Profile View Popup (When clicking any row)   */}
      {/* ------------------------------------------------------------- */}
      {viewingCustomer && <CustomerDetailsModal customer={viewingCustomer} status={customerStatus(viewingCustomer)} groups={getCustomerRoutes(viewingCustomer.id)} canManage={canEditCustomer}
        onClose={handleCloseCustomerModal}
        onEdit={() => {const customer = viewingCustomer; setViewingCustomer(null); handleOpenEditCustomer(customer);}}
        onStatusChange={() => {setConfirmStatusModal({isOpen:true,customer:viewingCustomer});setViewingCustomer(null);}}
        onHistory={() => {const customer = viewingCustomer; setViewingCustomer(null); handleViewCustomerHistory(customer);}}
        onPrint={() => handlePrintSingleCustomer(viewingCustomer)}/>}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: Customer History Document Preview Modal                */}
      {/* ------------------------------------------------------------- */}
      {previewModalDoc && (
        <div className="modal-backdrop" style={{ zIndex: 1200 }} onClick={() => setPreviewModalDoc(null)}>
          <div className="erp-table-scroll erp-table-frame" role="dialog" aria-modal="true" aria-label={`${previewModalDoc.docType} details`} onClick={(e) => e.stopPropagation()}
            style={{ background: '#fff', borderRadius: '12px', padding: '24px', width: 'min(850px, 94vw)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div><h3>{previewModalDoc.docType} Details</h3><p>Ref: {historyDocumentReference(previewModalDoc.data)}</p></div>
              <button type="button" aria-label="Close details" onClick={() => setPreviewModalDoc(null)}><X size={20} /></button>
            </div>
            {previewModalDoc.loading && <p role="status">Loading full details…</p>}
            {previewModalDoc.error && <p role="alert">{previewModalDoc.error}</p>}
            {!previewModalDoc.loading && !previewModalDoc.error && (
              <table className="erp-table" style={{ width: '100%', borderCollapse: 'collapse' }}><tbody>
                {historyDetailRows(previewModalDoc.data).map((field) => (
                  <tr key={field.label} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <th className="erp-table-heading" style={{ textAlign: 'left', width: '40%' }}>{field.label}</th>
                    <td className="erp-table-cell" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{field.value}</td>
                  </tr>
                ))}
              </tbody></table>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
              <button type="button" disabled={previewModalDoc.loading || Boolean(previewModalDoc.error)} onClick={() => printHistoryDocument(previewModalDoc.docType, previewModalDoc.data)}><Printer size={14} /> Print</button>
              <button type="button" onClick={() => setPreviewModalDoc(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

        </>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: Customer Status Change Confirmation Modal             */}
      {/* ------------------------------------------------------------- */}
      {confirmStatusModal.isOpen && confirmStatusModal.customer && (
        <div
          className="modal-backdrop"
          style={{ padding: '16px', zIndex: 1200, backgroundColor: 'rgba(15, 23, 42, 0.6)' }}
          onClick={() => setConfirmStatusModal({ isOpen: false, customer: null })}
        >
          <div
            className="glass-modal"
            style={{
              width: '100%',
              maxWidth: '460px',
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.25)',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '10px',
                  backgroundColor: isCustomerActive(confirmStatusModal.customer) ? '#fee2e2' : '#dcfce7',
                  color: isCustomerActive(confirmStatusModal.customer) ? '#dc2626' : '#16a34a',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {isCustomerActive(confirmStatusModal.customer) ? (
                  <AlertTriangle size={22} />
                ) : (
                  <CheckCircle size={22} />
                )}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3 style={{ margin: '0 0 6px 0', fontSize: 'var(--erp-text-section)', fontWeight: 700, color: '#0f172a' }}>
                  {isCustomerActive(confirmStatusModal.customer)
                    ? 'Deactivate Customer?'
                    : 'Activate Customer?'}
                </h3>
                <p style={{ margin: 0, fontSize: 'var(--erp-text-field)', color: '#475569', lineHeight: 1.5 }}>
                  Are you sure you want to change the status of customer{' '}
                  <strong style={{ color: '#0f172a' }}>
                    {confirmStatusModal.customer.name}
                  </strong>{' '}
                  ({confirmStatusModal.customer.code || confirmStatusModal.customer.customerCode || `#${confirmStatusModal.customer.id}`}) to{' '}
                  <strong
                    style={{
                      color: isCustomerActive(confirmStatusModal.customer) ? '#dc2626' : '#16a34a',
                    }}
                  >
                    {isCustomerActive(confirmStatusModal.customer) ? 'Inactive' : 'Active'}
                  </strong>
                  ?
                </p>
                <div
                  style={{
                    marginTop: '12px',
                    padding: '10px 12px',
                    borderRadius: '6px',
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    fontSize: 'var(--erp-text-small)',
                    color: '#64748b',
                    lineHeight: 1.4,
                  }}
                >
                  {isCustomerActive(confirmStatusModal.customer)
                    ? '⚠️ When marked Inactive, this customer will be hidden throughout the system and cannot be used for operations.'
                    : '✓ When marked Active, this customer will be visible and available across all transactions and modules.'}
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '10px',
                borderTop: '1px solid #f1f5f9',
                paddingTop: '14px',
              }}
            >
              <button className="erp-button"
                type="button"
                onClick={() => setConfirmStatusModal({ isOpen: false, customer: null })}
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  padding: '8px 16px',
                  color: '#475569',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const cust = confirmStatusModal.customer;
                  setConfirmStatusModal({ isOpen: false, customer: null });
                  if (cust) {
                    await handleToggleCustomerActive(cust.id, isCustomerActive(cust));
                  }
                }}
                style={{
                  backgroundColor: isCustomerActive(confirmStatusModal.customer) ? '#dc2626' : '#16a34a',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '6px',
                  padding: '8px 18px',
                  fontSize: 'var(--erp-text-body)',
                  fontWeight: 600,
                  cursor: 'pointer',
                  boxShadow: isCustomerActive(confirmStatusModal.customer)
                    ? '0 2px 6px rgba(220, 38, 38, 0.25)'
                    : '0 2px 6px rgba(22, 163, 74, 0.25)',
                  transition: 'all 0.15s ease',
                }}
              >
                {isCustomerActive(confirmStatusModal.customer)
                  ? 'Yes, Deactivate'
                  : 'Yes, Activate'}
              </button>
            </div>
          </div>
        </div>
      )}
      {customerDeletion.deletionDialog}
    </div>
  );
}
