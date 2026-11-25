import {useDataSync} from '../hooks/useDataSync';
import StatusBadge from '../components/StatusBadge';
import CustomerRangeBadge,{useCustomerBadgeRanges} from '../components/CustomerRangeBadge';
import {getRangeBadgeAppearance} from '../utils/customerRangeBadges';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  customerMonthlyRangeApi,
  salesmanApi,
} from '../api/apiClient';
import {
  Plus,
  Edit2,
  RefreshCw,
  X,
  Sliders,
  Check,
  Eye,
  Clock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import CustomerRangeCalculationModal from '../components/CustomerRangeCalculationModal';
import EmployeeDirectoryToolbar from '../components/EmployeeDirectoryToolbar';
import DateRangePicker, { matchesDateRange } from '../components/DateRangePicker';
import FilterSelect from '../components/FilterSelect';
import SalesTableEmptyState from '../components/SalesTableEmptyState';
import { printA4Report } from '../utils/printReport';

const escapeText = (value) => String(value ?? '—').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

export default function CustomerMonthlyRangeHub({
  customers = [],
  salesmen = [],
  routes = [],
  canEdit = true,
  addToast,
  activeView,
}) {
  // Navigation controlled from Customers main nav dropdown ('dashboard' = Customer Range, 'setup' = Range Tiers)
  const [internalTab] = useState('dashboard');
  const subTab = activeView === 'setup' ? 'setup' : (activeView || internalTab);

  // Month selector (format YYYY-MM)
  const currentYearMonth = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }, []);

  const [selectedMonth, setSelectedMonth] = useState(currentYearMonth);

  // =========================================================================
  // State: Customer Range Directory
  // =========================================================================
  const [dashboardData, setDashboardData] = useState(null);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [dashboardError,setDashboardError]=useState('');
  const [syncingMonth,setSyncingMonth]=useState(false);
  const [dashSearch, setDashSearch] = useState('');
  const [dashRangeFilter, setDashRangeFilter] = useState('ALL');
  const [dashStatusFilter, setDashStatusFilter] = useState('ALL');
  const [dashFromDate, setDashFromDate] = useState('');
  const [dashToDate, setDashToDate] = useState('');
  const [dashPage, setDashPage] = useState(0);
  const [dashPageSize] = useState(25);

  useEffect(()=>{setDashPage(0);},[selectedMonth,dashSearch,dashRangeFilter,dashStatusFilter,dashFromDate,dashToDate]);

  // Customer History Modal
  const [historyCustomer, setHistoryCustomer] = useState(null);
  const [calculationCustomer,setCalculationCustomer]=useState(null);
  const [customerHistory, setCustomerHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Assign Staff Modal
  const [assigningCustomer, setAssigningCustomer] = useState(null);
  const [selectedNewStaffId, setSelectedNewStaffId] = useState('');
  const [savingAssignStaff, setSavingAssignStaff] = useState(false);

  // =========================================================================
  // State: Range Tiers Setup & Audit
  // =========================================================================
  const [ranges, setRanges] = useState([]);
  const [loadingRanges, setLoadingRanges] = useState(false);
  const [tierSearch, setTierSearch] = useState('');
  const [tierStatusFilter, setTierStatusFilter] = useState('ALL');
  const [tierFromDate, setTierFromDate] = useState('');
  const [tierToDate, setTierToDate] = useState('');
  const [showRangeModal, setShowRangeModal] = useState(false);
  const [editingRange, setEditingRange] = useState(null);
  const [savingRange, setSavingRange] = useState(false);
  const [rangeForm, setRangeForm] = useState({
    rangeCode: '',
    name: '',
    minSpend: '',
    displayOrder: 0,
    isActive: true,
    description: '',
  });
  const [auditLogs, setAuditLogs] = useState([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [showAuditModal, setShowAuditModal] = useState(false);

  // Sales staff options
  const [staffList, setStaffList] = useState(salesmen || []);

  useEffect(() => {
    if ((!salesmen || salesmen.length === 0)) {
      salesmanApi
        .getAll()
        .then((res) => {
          const list = res?.data?.data || res?.data || [];
          if (Array.isArray(list)) setStaffList(list);
        })
        .catch(() => {});
    } else {
      setStaffList(salesmen);
    }
  }, [salesmen]);

  // =========================================================================
  // Load Customer Range Directory
  // =========================================================================
  const loadDashboard = useCallback(async () => {
    setLoadingDashboard(true);
    setDashboardError('');
    try {
      const params = {
        yearMonth: selectedMonth,
        page: dashPage,
        size: dashPageSize,
      };
      if (dashRangeFilter !== 'ALL') params.rangeId = dashRangeFilter;
      if (dashSearch.trim()) params.search = dashSearch.trim();

      const res = await customerMonthlyRangeApi.getManagerDashboard(params);
      const data = res?.data?.data || res?.data;
      setDashboardData(data);
    } catch (err) {
      console.error('Error loading range dashboard:', err);
      setDashboardError(err.response?.data?.message || err.message || 'Unable to load customer ranges. Please retry.');
    } finally {
      setLoadingDashboard(false);
    }
  }, [selectedMonth, dashPage, dashPageSize, dashRangeFilter, dashSearch]);

  useEffect(() => {
    if (subTab === 'dashboard') {
      loadDashboard();
    }
  }, [subTab, loadDashboard]);

  // =========================================================================
  // Load Range Tiers
  // =========================================================================
  const loadRanges = useCallback(async () => {
    setLoadingRanges(true);
    try {
      const res = await customerMonthlyRangeApi.getAllRanges();
      const list = res?.data?.data || res?.data || [];
      setRanges(Array.isArray(list) ? list : []);
    } catch (err) {
      console.error('Error loading ranges:', err);
      if (addToast) addToast('Failed to load range configurations', 'error');
    } finally {
      setLoadingRanges(false);
    }
  }, [addToast]);

  const loadAuditLogs = async () => {
    setLoadingAudit(true);
    try {
      const res = await customerMonthlyRangeApi.getAuditTrail();
      const logs = res?.data?.data || res?.data || [];
      setAuditLogs(Array.isArray(logs) ? logs : []);
      setShowAuditModal(true);
    } catch (err) {
      if (addToast) addToast('Unable to load range audit trail', 'error');
    } finally {
      setLoadingAudit(false);
    }
  };

  useEffect(() => {
    if (subTab === 'setup') {
      loadRanges();
    }
  }, [subTab, loadRanges]);

  useDataSync(() => {
    if (subTab === 'dashboard') return loadDashboard();
    if (subTab === 'setup') return loadRanges();
  }, ['erp:sales_updated','erp:targets_updated'], [], ['sales','returns','targets','customers','users']);

  // =========================================================================
  // Range Tiers Actions: Range CRUD & Status Toggle
  // =========================================================================
  const handleOpenCreateRange = () => {
    setEditingRange(null);
    setRangeForm({
      rangeCode: `RANGE_${ranges.length}`,
      name: `Range ${ranges.length}`,
      minSpend: '',
      displayOrder: ranges.length,
      isActive: true,
      description: '',
    });
    setShowRangeModal(true);
  };

  const handleOpenEditRange = (r) => {
    setEditingRange(r);
    setRangeForm({
      rangeCode: r.rangeCode,
      name: r.name,
      minSpend: String(r.minSpend),
      displayOrder: r.displayOrder,
      isActive: r.isActive,
      description: r.description || '',
    });
    setShowRangeModal(true);
  };

  const handleSaveRange = async (e) => {
    e.preventDefault();
    if (!rangeForm.name.trim()) {
      if (addToast) addToast('Range name is required', 'warning');
      return;
    }
    const spendNum = parseFloat(rangeForm.minSpend);
    if (isNaN(spendNum) || spendNum < 0) {
      if (addToast) addToast('Monthly threshold must be a non-negative number', 'warning');
      return;
    }

    setSavingRange(true);
    try {
      if (editingRange) {
        await customerMonthlyRangeApi.updateRange(editingRange.id, {
          name: rangeForm.name.trim(),
          minSpend: spendNum,
          displayOrder: Number(rangeForm.displayOrder),
          isActive: rangeForm.isActive,
          description: rangeForm.description.trim(),
        });
        if (addToast) addToast(`Range '${rangeForm.name}' updated successfully!`, 'success');
      } else {
        await customerMonthlyRangeApi.createRange({
          rangeCode: rangeForm.rangeCode.trim(),
          name: rangeForm.name.trim(),
          minSpend: spendNum,
          displayOrder: Number(rangeForm.displayOrder),
          isActive: rangeForm.isActive,
          description: rangeForm.description.trim(),
        });
        if (addToast) addToast(`Range '${rangeForm.name}' created successfully!`, 'success');
      }
      setShowRangeModal(false);
      loadRanges();
    } catch (err) {
      const msg = err?.response?.data?.message || err.message || 'Error saving range configuration';
      if (addToast) addToast(msg, 'error');
    } finally {
      setSavingRange(false);
    }
  };

  const handleToggleRangeStatus = async (r) => {
    if (r.rangeCode === 'RANGE_0' || r.displayOrder === 0) {
      if (addToast) addToast('Baseline Range 0 cannot be deactivated', 'warning');
      return;
    }
    try {
      await customerMonthlyRangeApi.toggleStatus(r.id, !r.isActive);
      if (addToast) addToast(`Range '${r.name}' is now ${!r.isActive ? 'Active' : 'Inactive'}`, 'success');
      loadRanges();
    } catch (err) {
      const msg = err?.response?.data?.message || err.message || 'Failed to update range status';
      if (addToast) addToast(msg, 'error');
    }
  };

  // =========================================================================
  // Customer Range Actions: History View & Assign Staff
  // =========================================================================
  const handleViewCustomerHistory = async (customer) => {
    setHistoryCustomer(customer);
    setLoadingHistory(true);
    try {
      const res = await customerMonthlyRangeApi.getCustomerHistory(customer.customerId);
      const list = res?.data?.data || res?.data || [];
      setCustomerHistory(Array.isArray(list) ? list : []);
    } catch (err) {
      if (addToast) addToast('Unable to load customer range history', 'error');
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleOpenAssignStaff = (customer) => {
    setAssigningCustomer(customer);
    setSelectedNewStaffId(customer.assignedStaffId ? String(customer.assignedStaffId) : '');
  };

  const handleSaveAssignStaff = async () => {
    if (!assigningCustomer) return;
    setSavingAssignStaff(true);
    try {
      await customerMonthlyRangeApi.assignStaff(
        assigningCustomer.customerId,
        selectedNewStaffId ? Number(selectedNewStaffId) : null
      );
      if (addToast) addToast('Assigned staff updated successfully!', 'success');
      setAssigningCustomer(null);
      loadDashboard();
    } catch (err) {
      const msg = err?.response?.data?.message || err.message || 'Failed to assign staff';
      if (addToast) addToast(msg, 'error');
    } finally {
      setSavingAssignStaff(false);
    }
  };

  const handleSyncMonth = async () => {
    if(syncingMonth)return;
    setSyncingMonth(true);
    try {
      await customerMonthlyRangeApi.syncMonth(selectedMonth);
      if (addToast) addToast(`Month ${selectedMonth} ranges synchronized!`, 'success');
      loadDashboard();
    } catch (err) {
      if (addToast) addToast(err.response?.data?.message || err.message || 'Failed to synchronize monthly ranges', 'error');
    } finally {setSyncingMonth(false);}
  };

  const customerActiveLookup = useMemo(() => {
    const map = new Map();
    customers.forEach((c) => {
      if (c?.id != null) {
        map.set(String(c.id), (c.isActive ?? c.active) !== false && c.status !== 'INACTIVE');
      }
    });
    return map;
  }, [customers]);

  const displayedCustomers = useMemo(() => {
    const rows = dashboardData?.customers || [];
    const q = dashSearch.trim().toLowerCase();
    return rows.filter((c) => {
      if (q) {
        const matchedSearch =
          (c.customerName && c.customerName.toLowerCase().includes(q)) ||
          (c.customerCode && c.customerCode.toLowerCase().includes(q)) ||
          (c.customerPhone && c.customerPhone.toLowerCase().includes(q));
        if (!matchedSearch) return false;
      }
      if (dashStatusFilter !== 'ALL') {
        const resolvedActive = c.isActive !== undefined
          ? c.isActive !== false && c.status !== 'INACTIVE'
          : customerActiveLookup.has(String(c.customerId))
            ? customerActiveLookup.get(String(c.customerId))
            : true;
        if (dashStatusFilter === 'ACTIVE' && !resolvedActive) return false;
        if (dashStatusFilter === 'INACTIVE' && resolvedActive) return false;
      }
      if (dashFromDate || dashToDate) {
        const rowDate = c.lastPurchaseDate || c.updatedAt || c.createdAt;
        if (rowDate && !matchesDateRange(rowDate, dashFromDate, dashToDate)) return false;
      }
      return true;
    });
  }, [dashboardData, dashSearch, dashStatusFilter, dashFromDate, dashToDate, customerActiveLookup]);

  const filteredRanges = useMemo(() => {
    const q = tierSearch.trim().toLowerCase();
    return ranges.filter((r) => {
      if (q) {
        const matched =
          (r.name && r.name.toLowerCase().includes(q)) ||
          (r.rangeCode && r.rangeCode.toLowerCase().includes(q)) ||
          (r.description && r.description.toLowerCase().includes(q));
        if (!matched) return false;
      }
      if (tierStatusFilter === 'ACTIVE' && !r.isActive) return false;
      if (tierStatusFilter === 'INACTIVE' && r.isActive) return false;
      if (tierFromDate || tierToDate) {
        const rowDate = r.updatedAt || r.createdAt;
        if (rowDate && !matchesDateRange(rowDate, tierFromDate, tierToDate)) return false;
      }
      return true;
    });
  }, [ranges, tierSearch, tierStatusFilter, tierFromDate, tierToDate]);

  const handlePrintDashboard = () => {
    if (!displayedCustomers.length) {
      if (addToast) addToast('No customer range records available to print', 'info');
      return;
    }
    printA4Report({
      title: `Customer Range Report (${escapeText(dashboardData?.monthLabel || selectedMonth)})`,
      metaItems: [
        { label: 'Period', value: escapeText(dashFromDate && dashToDate ? `${dashFromDate} to ${dashToDate}` : selectedMonth) },
        { label: 'Status Filter', value: escapeText(dashStatusFilter) },
        { label: 'Records', value: String(displayedCustomers.length) },
      ],
      columns: [
        { header: 'Customer Code', accessor: 'code' },
        { header: 'Customer Name', accessor: 'name' },
        { header: 'Assigned Staff', accessor: 'staff' },
        { header: 'Qualifying Amount (LKR)', accessor: 'amount', align: 'right' },
        { header: 'Current Range', accessor: 'range' },
        { header: 'Target Left (LKR)', accessor: 'remaining', align: 'right' },
      ],
      data: displayedCustomers.map((c) => ({
        code: escapeText(c.customerCode || '—'),
        name: escapeText(c.customerName),
        staff: escapeText(c.assignedStaffName || 'Unassigned'),
        amount: Number(c.monthlyPurchases || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        range: escapeText(c.currentRangeName || '—'),
        remaining: c.isHighestRange ? 'Highest range' : Number(c.remainingAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      })),
    });
  };

  const handlePrintRanges = () => {
    if (!filteredRanges.length) {
      if (addToast) addToast('No range tiers available to print', 'info');
      return;
    }
    printA4Report({
      title: 'Range Tiers Directory',
      metaItems: [
        { label: 'Status Filter', value: escapeText(tierStatusFilter) },
        { label: 'Total Tiers', value: String(filteredRanges.length) },
      ],
      columns: [
        { header: 'Order', accessor: 'order' },
        { header: 'Range Code', accessor: 'code' },
        { header: 'Name', accessor: 'name' },
        { header: 'Monthly Threshold (LKR)', accessor: 'threshold', align: 'right' },
        { header: 'Status', accessor: 'status' },
        { header: 'Description', accessor: 'description' },
      ],
      data: filteredRanges.map((r) => ({
        order: `#${r.displayOrder}`,
        code: escapeText(r.rangeCode),
        name: escapeText(r.name),
        threshold: Number(r.minSpend || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        status: r.isActive ? 'Active' : 'Inactive',
        description: escapeText(r.description),
      })),
    });
  };

  const isDashFiltered = Boolean(dashSearch.trim() || dashRangeFilter !== 'ALL' || dashStatusFilter !== 'ALL' || dashFromDate || dashToDate);
  const isTierFiltered = Boolean(tierSearch.trim() || tierStatusFilter !== 'ALL' || tierFromDate || tierToDate);

  const sharedBadgeRanges=useCustomerBadgeRanges();
  const badgeRanges=ranges.length?ranges:dashboardData?.configuredRanges?.length?dashboardData.configuredRanges:sharedBadgeRanges;

  return (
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
      {subTab === 'dashboard' && (
        <EmployeeDirectoryToolbar
          className="customer-list-toolbar customer-range-toolbar"
          value={dashSearch}
          onChange={(e) => {
            setDashSearch(e.target.value);
            setDashPage(0);
          }}
          onClear={() => {
            setDashSearch('');
            setDashPage(0);
          }}
          placeholder="Search customers by code, name, phone..."
          ariaLabel="Search customer ranges"
          controls={<>
            <DateRangePicker
              documentType="Customer range"
              placeholder="Date Range"
              from={dashFromDate}
              to={dashToDate}
              onChange={(from, to) => {
                setDashFromDate(from);
                setDashToDate(to);
                setSelectedMonth(from ? from.slice(0, 7) : currentYearMonth);
                setDashPage(0);
              }}
            />
            <FilterSelect
              searchable={false}
              value={dashRangeFilter}
              onChange={(e) => {
                setDashRangeFilter(e.target.value);
                setDashPage(0);
              }}
              aria-label="Range tier filter"
              title="Filter by range tier"
              style={{ width: 150 }}
            >
              <option value="ALL">All Ranges</option>
              {(dashboardData?.configuredRanges || ranges || []).map((r) => (
                <option key={r.id} value={String(r.id)}>
                  {r.name}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              searchable={false}
              value={dashStatusFilter}
              onChange={(e) => {
                setDashStatusFilter(e.target.value);
                setDashPage(0);
              }}
              aria-label="Customer status filter"
              title="Filter by status"
              style={{ width: 140 }}
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </FilterSelect>
            {isDashFiltered && (
              <button
                type="button"
                className="erp-button customers-reset"
                onClick={() => {
                  setDashSearch('');
                  setDashRangeFilter('ALL');
                  setDashStatusFilter('ALL');
                  setDashFromDate('');
                  setDashToDate('');
                  setSelectedMonth(currentYearMonth);
                  setDashPage(0);
                }}
                title="Reset all filters to default"
              >
                <X size={13} /> Reset
              </button>
            )}
          </>}
          onPrint={handlePrintDashboard}
          onRefresh={canEdit ? handleSyncMonth : loadDashboard}
          loading={loadingDashboard || syncingMonth}
          printTitle="Print Customer Range Report (A4)"
          refreshTitle={canEdit ? 'Synchronize & Recalculate Month' : 'Refresh customer ranges'}
        />
      )}

      {subTab === 'setup' && (
        <EmployeeDirectoryToolbar
          className="customer-list-toolbar range-tiers-toolbar"
          value={tierSearch}
          onChange={(e) => setTierSearch(e.target.value)}
          onClear={() => setTierSearch('')}
          placeholder="Search range tiers by code, name, description..."
          ariaLabel="Search range tiers"
          searchSibling={
            canEdit && (
              <button
                type="button"
                className="btn btn-primary erp-button erp-button-primary"
                onClick={handleOpenCreateRange}
                style={{ height: '38px', padding: '0 16px', gap: '6px', whiteSpace: 'nowrap', flexShrink: 0 }}
              >
                <Plus size={17} /> New Range Tier
              </button>
            )
          }
          controls={<>
            <DateRangePicker
              documentType="Range tier"
              placeholder="Date Range"
              from={tierFromDate}
              to={tierToDate}
              onChange={(from, to) => {
                setTierFromDate(from);
                setTierToDate(to);
              }}
            />
            <FilterSelect
              searchable={false}
              value={tierStatusFilter}
              onChange={(e) => setTierStatusFilter(e.target.value)}
              aria-label="Range tier status filter"
              title="Filter tiers by status"
              style={{ width: 140 }}
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </FilterSelect>
            <button
              className="erp-button"
              type="button"
              onClick={loadAuditLogs}
              disabled={loadingAudit}
              style={{
                height: '38px',
                padding: '0 12px',
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                color: '#334155',
                whiteSpace: 'nowrap',
              }}
            >
              <ShieldCheck size={14} color="#0284c7" /> Audit Trail
            </button>
            {isTierFiltered && (
              <button
                type="button"
                className="erp-button customers-reset"
                onClick={() => {
                  setTierSearch('');
                  setTierStatusFilter('ALL');
                  setTierFromDate('');
                  setTierToDate('');
                }}
                title="Reset all filters to default"
              >
                <X size={13} /> Reset
              </button>
            )}
          </>}
          onPrint={handlePrintRanges}
          onRefresh={loadRanges}
          loading={loadingRanges}
          printTitle="Print Range Tiers Report (A4)"
          refreshTitle="Refresh Ranges"
        />
      )}

      {/* ─────────────────────────────────────────────────────────────
          SUB-TAB 1: CUSTOMER RANGES TABLE (SCREEN C)
         ───────────────────────────────────────────────────────────── */}
      {subTab === 'dashboard' && (
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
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
              <table className={`erp-table${!loadingDashboard && !dashboardError && !displayedCustomers.length ? ' sales-table-is-empty' : ''}`} style={{ width: '100%', minWidth: '860px', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#fafbfc' }}>
                    <th className="erp-table-heading">CUSTOMER</th>
                    <th className="erp-table-heading">ASSIGNED STAFF</th>
                    <th className="erp-table-heading" style={{ textAlign: 'right' }}>QUALIFYING MONTHLY AMOUNT</th>
                    <th className="erp-table-heading" style={{ textAlign: 'center' }}>CURRENT RANGE</th>
                    <th className="erp-table-heading">PROGRESS TO NEXT TARGET</th>
                    <th className="erp-table-heading" style={{ textAlign: 'right' }}>TARGET LEFT</th>
                    <th className="erp-table-heading erp-table-actions" style={{ textAlign: 'center' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingDashboard ? (
                    <tr>
                      <td className="erp-table-cell" colSpan={7} style={{ textAlign: 'center', color: '#94a3b8' }}>
                        <RefreshCw size={28} className="spin" style={{ margin: '0 auto 10px auto', display: 'block', color: '#0284c7' }} />
                        Loading customer monthly ranges...
                      </td>
                    </tr>
                  ) : dashboardError ? (
                    <tr><td colSpan={7}><div role="alert" style={{padding:'24px',textAlign:'center'}}><p>{dashboardError}</p><button type="button" className="btn btn-glass erp-button" onClick={loadDashboard}>Retry loading customer ranges</button></div></td></tr>
                  ) : displayedCustomers.length === 0 ? (
                    <SalesTableEmptyState
                      colSpan={7}
                      title={isDashFiltered ? 'No Customer Ranges Match Your Filters' : 'No Customer Ranges Found'}
                      description={
                        isDashFiltered
                          ? 'Try a different search or clear the filters to see more customer ranges.'
                          : 'No customer range records available for the selected period.'
                      }
                    />
                  ) : (
                    displayedCustomers.map((c) => {
                      const purchases = Number(c.monthlyPurchases || 0);
                      const remaining = Number(c.remainingAmount || 0);
                      const nextTarget = Number(c.nextTargetAmount || 0);
                      const pct = Number(c.progressPercentage || 0);

                      return (
                        <tr
                          key={c.customerId}
                          style={{ borderBottom: '1px solid #f1f5f9', transition: 'background-color 0.12s ease' }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                        >
                          {/* Customer Name & Code */}
                          <td className="erp-table-cell">
                            <div style={{ fontWeight: 600, color: '#0f172a', fontSize: 'var(--erp-text-button)' }}>
                              {c.customerName}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                              <span className="erp-table-code"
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
                                {c.customerCode || 'NO CODE'}
                              </span>
                              {c.customerPhone && (
                                <span style={{ fontSize: 'var(--erp-text-small)', color: '#64748b' }}>
                                  📞 {c.customerPhone}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Assigned Staff */}
                          <td className="erp-table-cell erp-table-actions">
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span
                                style={{
                                  fontSize: 'var(--erp-text-body)',
                                  fontWeight: 500,
                                  color: c.assignedStaffName && c.assignedStaffName !== 'Unassigned' ? '#334155' : '#94a3b8',
                                }}
                              >
                                {c.assignedStaffName || 'Unassigned'}
                              </span>
                              {canEdit && (
                                <button aria-label="Change assigned staff" className="erp-table-icon-action"
                                  type="button"
                                  onClick={() => handleOpenAssignStaff(c)}
                                  title="Change assigned staff"
                                  style={{
                                    border: 'none',
                                    background: 'none',
                                    cursor: 'pointer',
                                    padding: '2px',
                                    color: '#0284c7',
                                    display: 'inline-flex',
                                  }}
                                >
                                  <Edit2 size={12} />
                                </button>
                              )}
                            </div>
                          </td>

                          {/* Month Net Purchases */}
                          <td className="erp-table-cell" style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600, color: purchases > 0 ? '#0f172a' : '#94a3b8' }}>
                            <button type="button" className="range-calculation-link" aria-label={`View monthly calculation for ${c.customerName}`} onClick={()=>setCalculationCustomer(c)}>LKR {purchases.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</button>
                          </td>

                          {/* Current Range Badge */}
                          <td className="erp-table-cell" style={{ textAlign: 'center' }}>
                            <CustomerRangeBadge name={c.currentRangeName} code={c.currentRangeCode} ranges={badgeRanges}/>
                          </td>

                          {/* Progress to Next Target */}
                          <td className="erp-table-cell" style={{ minWidth: '170px' }}>
                            {c.isHighestRange ? (
                              <div style={{ fontSize: 'var(--erp-text-caption)', fontWeight: 600, color: '#86198f', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                <CustomerRangeBadge name={c.currentRangeName} code={c.currentRangeCode} ranges={badgeRanges}/> Highest range
                              </div>
                            ) : (
                              <div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--erp-text-caption)', marginBottom: '3px' }}>
                                  <span style={{ color: '#64748b', fontWeight: 500 }}>
                                    Next: <strong style={{ color: '#334155' }}>{c.nextRangeName}</strong>
                                  </span>
                                  <span style={{ fontWeight: 700, color: '#0284c7', fontFamily: 'monospace' }}>
                                    {pct}%
                                  </span>
                                </div>
                                <div
                                  style={{
                                    height: '6px',
                                    width: '100%',
                                    background: '#f1f5f9',
                                    borderRadius: '9999px',
                                    overflow: 'hidden',
                                    border: '1px solid #e2e8f0',
                                  }}
                                >
                                  <div
                                    style={{
                                      height: '100%',
                                      width: `${Math.min(100, Math.max(0, pct))}%`,
                                      background: '#0284c7',
                                      borderRadius: '9999px',
                                    }}
                                  />
                                </div>
                                <div style={{ fontSize: 'var(--erp-text-badge)', color: '#94a3b8', marginTop: '2px', fontFamily: 'monospace' }}>
                                  Target: LKR {nextTarget.toLocaleString()}
                                </div>
                              </div>
                            )}
                          </td>

                          {/* Remaining Amount */}
                          <td className="erp-table-cell" style={{ textAlign: 'right' }}>
                            {c.isHighestRange ? (
                              <span style={{ fontSize: 'var(--erp-text-caption)', color: '#94a3b8' }}>—</span>
                            ) : (
                              <div>
                                <div style={{ fontWeight: 700, color: '#dc2626', fontSize: 'var(--erp-text-field)', fontFamily: 'monospace' }}>
                                  LKR {remaining.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </div>
                                {c.isCloseToTarget && (
                                  <span
                                    style={{
                                      fontSize: 'var(--erp-text-badge)',
                                      fontWeight: 600,
                                      padding: '1px 6px',
                                      borderRadius: '9999px',
                                      background: '#e0f2fe',
                                      color: '#0284c7',
                                      border: '1px solid #bae6fd',
                                      display: 'inline-block',
                                      marginTop: '2px',
                                    }}
                                  >
                                    ⚡ Near Target
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          {/* Actions: View History */}
                          <td className="erp-table-cell erp-table-actions" style={{ textAlign: 'center' }}>
                            <button type="button" className="erp-table-icon-action" aria-label={`View calculation details for ${c.customerName}`} title="View monthly calculation" onClick={()=>setCalculationCustomer(c)}><Eye size={14}/></button>
                            <button aria-label="View monthly range progression history" className="erp-button erp-table-icon-action"
                              type="button"
                              onClick={() => handleViewCustomerHistory(c)}
                              style={{
                                height: '28px',
                                padding: '0 8px',
                                border: '1px solid #e2e8f0',
                                backgroundColor: '#ffffff',
                                color: '#334155',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.backgroundColor = '#f8fafc';
                                e.currentTarget.style.borderColor = '#cbd5e1';
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.backgroundColor = '#ffffff';
                                e.currentTarget.style.borderColor = '#e2e8f0';
                              }}
                              title="View monthly range progression history"
                            ><Clock size={12} color="#0284c7" /></button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {dashboardData?.totalPages > 1 && (
              <div
                style={{
                  padding: '8px 16px',
                  borderTop: '1px solid #e2e8f0',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  background: '#fafbfc',
                  fontSize: 'var(--erp-text-small)',
                }}
              >
                <div style={{ color: '#64748b' }}>
                  Showing {dashPage * dashPageSize + 1} to{' '}
                  {Math.min((dashPage + 1) * dashPageSize, dashboardData.totalElements)} of{' '}
                  {dashboardData.totalElements} customers
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <button className="erp-button"
                    type="button"
                    disabled={dashPage === 0}
                    onClick={() => setDashPage(dashPage - 1)}
                    style={{
                      height: '28px',
                      padding: '0 10px',
                      border: '1px solid #e2e8f0',
                      backgroundColor: '#ffffff',
                      color: dashPage === 0 ? '#94a3b8' : '#334155',
                      cursor: dashPage === 0 ? 'not-allowed' : 'pointer',
                    }}
                  >
                    Previous
                  </button>
                  <span style={{ padding: '0 6px', fontWeight: 600, color: '#334155', fontSize: 'var(--erp-text-small)' }}>
                    {dashPage + 1} / {dashboardData.totalPages}
                  </span>
                  <button className="erp-button"
                    type="button"
                    disabled={dashPage >= dashboardData.totalPages - 1}
                    onClick={() => setDashPage(dashPage + 1)}
                    style={{
                      height: '28px',
                      padding: '0 10px',
                      border: '1px solid #e2e8f0',
                      backgroundColor: '#ffffff',
                      color: dashPage >= dashboardData.totalPages - 1 ? '#94a3b8' : '#334155',
                      cursor: dashPage >= dashboardData.totalPages - 1 ? 'not-allowed' : 'pointer',
                    }}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          SUB-TAB 2: RANGE SETUP & CONFIGURATION (SCREEN A)
         ───────────────────────────────────────────────────────────── */}
      {subTab === 'setup' && (
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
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
              <table className={`erp-table${!loadingRanges && !filteredRanges.length ? ' sales-table-is-empty' : ''}`} style={{ width: '100%', minWidth: '820px', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#fafbfc' }}>
                    <th className="erp-table-heading" style={{ width: '60px', textAlign: 'center' }}>ORDER</th>
                    <th className="erp-table-heading">RANGE CODE</th>
                    <th className="erp-table-heading">NAME</th>
                    <th className="erp-table-heading" style={{ textAlign: 'right' }}>MONTHLY THRESHOLD</th>
                    <th className="erp-table-heading" style={{ textAlign: 'center' }}>STATUS</th>
                    <th className="erp-table-heading" style={{ textAlign: 'center' }}>CUSTOMERS (THIS MONTH)</th>
                    <th className="erp-table-heading">DESCRIPTION</th>
                    {canEdit && <th className="erp-table-heading erp-table-actions" style={{ textAlign: 'center' }}>ACTIONS</th>}
                  </tr>
                </thead>
                <tbody>
                  {loadingRanges ? (
                    <tr>
                      <td className="erp-table-cell" colSpan={canEdit ? 8 : 7} style={{ textAlign: 'center', color: '#94a3b8' }}>
                        <RefreshCw size={28} className="spin" style={{ margin: '0 auto 10px auto', display: 'block', color: '#0284c7' }} />
                        Loading range definitions...
                      </td>
                    </tr>
                  ) : filteredRanges.length === 0 ? (
                    <SalesTableEmptyState
                      colSpan={canEdit ? 8 : 7}
                      title={isTierFiltered ? 'No Range Tiers Match Your Filters' : 'No Range Tiers Defined Yet'}
                      description={
                        isTierFiltered
                          ? 'Try a different search or clear the filters to see more range tiers.'
                          : 'Click "+ New Range Tier" above to create one.'
                      }
                    />
                  ) : (
                    filteredRanges.map((r) => {
                      const isBaseline = r.rangeCode === 'RANGE_0' || r.displayOrder === 0;

                      return (
                        <tr
                          key={r.id}
                          style={{
                            borderBottom: '1px solid #f1f5f9',
                            opacity: r.isActive ? 1 : 0.6,
                            transition: 'background-color 0.12s ease',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                        >
                          {/* Display Order */}
                          <td className="erp-table-cell" style={{ textAlign: 'center', fontWeight: 600, color: '#64748b' }}>
                            #{r.displayOrder}
                          </td>

                          {/* Range Code */}
                          <td className="erp-table-cell erp-table-code" style={{ fontFamily: 'monospace', fontWeight: 600, color: '#0284c7' }}>
                            {r.rangeCode}
                          </td>

                          {/* Range Name */}
                          <td className="erp-table-cell">
                            <CustomerRangeBadge name={r.name} code={r.rangeCode} ranges={badgeRanges}/>
                          </td>

                          {/* Monthly Spend Threshold */}
                          <td className="erp-table-cell" style={{ textAlign: 'right' }}>
                            <div style={{ fontWeight: 700, fontSize: 'var(--erp-text-button)', color: '#0f172a', fontFamily: 'monospace' }}>
                              LKR {Number(r.minSpend).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                            <div style={{ fontSize: 'var(--erp-text-badge)', color: '#64748b' }}>
                              {isBaseline ? 'Base threshold' : 'Qualifying spend'}
                            </div>
                          </td>

                          {/* Status */}
                          <td className="erp-table-cell" style={{ textAlign: 'center' }}>
                            <StatusBadge status={r.isActive ? 'Active' : 'Inactive'} />
                          </td>

                          {/* Customer Count */}
                          <td className="erp-table-cell" style={{ textAlign: 'center' }}>
                            <span
                              style={{
                                padding: '1px 6px',
                                borderRadius: '4px',
                                background: '#f1f5f9',
                                border: '1px solid #e2e8f0',
                                fontWeight: 600,
                                fontSize: 'var(--erp-text-caption)',
                                color: '#334155',
                                fontFamily: 'monospace',
                              }}
                            >
                              {r.currentMonthCustomerCount ?? 0} customers
                            </span>
                          </td>

                          {/* Description */}
                          <td className="erp-table-cell" style={{ color: '#64748b', maxWidth: '240px' }}>
                            {r.description || '—'}
                          </td>

                          {/* Action Buttons */}
                          {canEdit && (
                            <td className="erp-table-cell erp-table-actions" style={{ textAlign: 'center' }}>
                              <div style={{ display: 'inline-flex', gap: '4px' }}>
                                <button aria-label="Edit range details" className="erp-button erp-table-icon-action"
                                  type="button"
                                  onClick={() => handleOpenEditRange(r)}
                                  style={{
                                    height: '28px',
                                    padding: '0 8px',
                                    border: '1px solid #e2e8f0',
                                    backgroundColor: '#ffffff',
                                    color: '#334155',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px',
                                  }}
                                  title="Edit range details"
                                ><Edit2 size={11} /></button>

                                {!isBaseline && (
                                  <button className="erp-table-icon-action" data-tone={r.isActive ? 'danger' : undefined}
                                    aria-label={r.isActive ? 'Deactivate range' : 'Activate range'}
                                    title={r.isActive ? 'Deactivate range' : 'Activate range'}
                                    type="button"
                                    onClick={() => handleToggleRangeStatus(r)}
                                    style={{
                                      height: '28px',
                                      padding: '0 8px',
                                      borderRadius: '5px',
                                      border: '1px solid',
                                      borderColor: r.isActive ? '#fecaca' : '#bbf7d0',
                                      background: r.isActive ? '#fee2e2' : '#dcfce7',
                                      color: r.isActive ? '#b91c1c' : '#15803d',
                                      fontSize: 'var(--erp-text-caption)',
                                      fontWeight: 600,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    {r.isActive ? <X size={13}/> : <Check size={13}/>}
                                  </button>
                                )}
                              </div>
                            </td>
                          )}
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

      {/* ─────────────────────────────────────────────────────────────
          MODAL: CREATE / EDIT RANGE TIER (SCREEN A)
         ───────────────────────────────────────────────────────────── */}
      {showRangeModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1200,
            padding: '16px',
          }}
          onClick={() => setShowRangeModal(false)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '10px',
              maxWidth: '500px',
              width: '100%',
              padding: '20px 24px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Sliders size={18} color="#0284c7" />
                <h3 style={{ margin: 0, fontSize: 'var(--erp-text-section)', fontWeight: 700, color: '#0f172a' }}>
                  {editingRange ? 'Edit Range Tier' : 'New Range Tier'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRangeModal(false)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveRange} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: 'var(--erp-text-small)', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                  Range Code *
                </label>
                <input className="erp-field"
                  type="text"
                  style={{
                    width: '100%',
                    height: '34px',
                    padding: '0 10px',
                    border: '1px solid #cbd5e1',
                    textTransform: 'uppercase',
                    boxSizing: 'border-box',
                    backgroundColor: editingRange ? '#f8fafc' : '#ffffff',
                  }}
                  disabled={!!editingRange}
                  value={rangeForm.rangeCode}
                  onChange={(e) => setRangeForm({ ...rangeForm, rangeCode: e.target.value.toUpperCase() })}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 'var(--erp-text-small)', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                  Range Display Name * (e.g. Range 1, Bronze, Silver)
                </label>
                <input className="erp-field"
                  type="text"
                  style={{
                    width: '100%',
                    height: '34px',
                    padding: '0 10px',
                    border: '1px solid #cbd5e1',
                    boxSizing: 'border-box',
                  }}
                  value={rangeForm.name}
                  onChange={(e) => setRangeForm({ ...rangeForm, name: e.target.value })}
                  placeholder="e.g. Range 1"
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 'var(--erp-text-small)', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                  Monthly Purchase Threshold (LKR) *
                </label>
                <input className="erp-field"
                  type="number"
                  step="0.01"
                  min="0"
                  style={{
                    width: '100%',
                    height: '34px',
                    padding: '0 10px',
                    border: '1px solid #cbd5e1',
                    fontWeight: 600,
                    boxSizing: 'border-box',
                    backgroundColor: editingRange && editingRange.rangeCode === 'RANGE_0' ? '#f8fafc' : '#ffffff',
                  }}
                  value={rangeForm.minSpend}
                  disabled={editingRange && editingRange.rangeCode === 'RANGE_0'}
                  onChange={(e) => setRangeForm({ ...rangeForm, minSpend: e.target.value })}
                  placeholder="e.g. 50000"
                  required
                />
                {editingRange && editingRange.rangeCode === 'RANGE_0' && (
                  <span style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', marginTop: '2px', display: 'block' }}>
                    Range 0 is the starting base tier and must always remain at LKR 0.00.
                  </span>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: 'var(--erp-text-small)', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                    Display Order
                  </label>
                  <input className="erp-field"
                    type="number"
                    min="0"
                    style={{
                      width: '100%',
                      height: '34px',
                      padding: '0 10px',
                      border: '1px solid #cbd5e1',
                      boxSizing: 'border-box',
                    }}
                    value={rangeForm.displayOrder}
                    onChange={(e) => setRangeForm({ ...rangeForm, displayOrder: e.target.value })}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 'var(--erp-text-small)', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                    Active Status
                  </label>
                  <select className="erp-field"
                    style={{
                      width: '100%',
                      height: '34px',
                      padding: '0 10px',
                      border: '1px solid #cbd5e1',
                      boxSizing: 'border-box',
                      backgroundColor: '#ffffff',
                    }}
                    value={rangeForm.isActive ? 'true' : 'false'}
                    disabled={editingRange && editingRange.rangeCode === 'RANGE_0'}
                    onChange={(e) => setRangeForm({ ...rangeForm, isActive: e.target.value === 'true' })}
                  >
                    <option value="true">Active</option>
                    <option value="false">Inactive</option>
                  </select>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 'var(--erp-text-small)', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                  Description (Optional)
                </label>
                <textarea className="erp-field"
                  rows={2}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    border: '1px solid #cbd5e1',
                    boxSizing: 'border-box',
                    resize: 'none',
                  }}
                  value={rangeForm.description}
                  onChange={(e) => setRangeForm({ ...rangeForm, description: e.target.value })}
                  placeholder="Notes about this customer range milestone..."
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button className="erp-button"
                  type="button"
                  onClick={() => setShowRangeModal(false)}
                  disabled={savingRange}
                  style={{
                    height: '32px',
                    padding: '0 14px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#475569',
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRange}
                  style={{
                    height: '32px',
                    padding: '0 16px',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: '#0284c7',
                    color: '#ffffff',
                    fontSize: 'var(--erp-text-small)',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  {savingRange ? <RefreshCw size={13} className="spin" /> : <Check size={13} />}
                  {editingRange ? 'Update Range' : 'Save Range'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          MODAL: AUDIT TRAIL LOGS (SCREEN A)
         ───────────────────────────────────────────────────────────── */}
      {showAuditModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1200,
            padding: '16px',
          }}
          onClick={() => setShowAuditModal(false)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '10px',
              maxWidth: '640px',
              width: '100%',
              padding: '20px 24px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
              maxHeight: '80vh',
              overflowY: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ShieldCheck size={18} color="#0284c7" />
                <h3 style={{ margin: 0, fontSize: 'var(--erp-text-section)', fontWeight: 700, color: '#0f172a' }}>
                  Range Configuration Audit Trail
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAuditModal(false)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ margin: '0 0 12px', fontSize: 'var(--erp-text-small)', color: '#64748b' }}>
              Maintains an immutable record of changes to ranges, threshold edits, and tier promotions.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {auditLogs.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: '#94a3b8', fontSize: 'var(--erp-text-field)' }}>
                  No audit logs recorded yet.
                </div>
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '6px',
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      fontSize: 'var(--erp-text-body)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                      <span
                        style={{
                          fontWeight: 600,
                          fontSize: 'var(--erp-text-caption)',
                          padding: '1px 6px',
                          borderRadius: '4px',
                          background: log.actionType?.includes('CREATE') ? '#dcfce7' : '#e0f2fe',
                          color: log.actionType?.includes('CREATE') ? '#15803d' : '#0284c7',
                        }}
                      >
                        {log.actionType}
                      </span>
                      <span style={{ fontSize: 'var(--erp-text-caption)', color: '#94a3b8', fontFamily: 'monospace' }}>
                        {new Date(log.performedAt).toLocaleString()}
                      </span>
                    </div>
                    <div style={{ color: '#1e293b', fontWeight: 500 }}>{log.details}</div>
                    <div style={{ fontSize: 'var(--erp-text-badge)', color: '#64748b', marginTop: '3px' }}>
                      By: <strong>{log.performedBy || 'SYSTEM'}</strong>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          MODAL: CUSTOMER MONTHLY RANGE HISTORY (SCREEN C)
         ───────────────────────────────────────────────────────────── */}
      {calculationCustomer && <CustomerRangeCalculationModal customer={calculationCustomer} month={selectedMonth} onClose={()=>setCalculationCustomer(null)}/>}
      {historyCustomer && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1200,
            padding: '16px',
          }}
          onClick={() => setHistoryCustomer(null)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '10px',
              maxWidth: '600px',
              width: '100%',
              padding: '20px 24px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
              maxHeight: '85vh',
              overflowY: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Clock size={18} color="#0284c7" />
                <div>
                  <h3 style={{ margin: 0, fontSize: 'var(--erp-text-section)', fontWeight: 700, color: '#0f172a' }}>
                    Monthly Range History
                  </h3>
                  <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b' }}>
                    {historyCustomer.customerName} ({historyCustomer.customerCode})
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHistoryCustomer(null)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ margin: '0 0 12px', fontSize: 'var(--erp-text-small)', color: '#64748b' }}>
              Historical record of qualifying purchases and achieved range milestones across past calculation cycles.
            </p>

            {loadingHistory ? (
              <div style={{ padding: '30px', textAlign: 'center', color: '#94a3b8' }}>
                <RefreshCw size={24} className="spin" style={{ margin: '0 auto 8px', display: 'block', color: '#0284c7' }} />
                Loading history...
              </div>
            ) : customerHistory.length === 0 ? (
              <div style={{ padding: '30px', textAlign: 'center', color: '#94a3b8', fontSize: 'var(--erp-text-field)' }}>
                No past monthly range records found for this customer.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {customerHistory.map((h) => {
                  return (
                    <div
                      key={h.yearMonth}
                      style={{
                        padding: '10px 14px',
                        borderRadius: '6px',
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '8px',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 'var(--erp-text-field)', color: '#0f172a' }}>
                          {h.monthLabel || h.yearMonth}
                        </div>
                        <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b' }}>
                          Invoices: {h.invoiceCount || 0} • Last Purchase: {h.lastPurchaseDate || 'None'}
                        </div>
                      </div>

                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontWeight: 700, fontSize: 'var(--erp-text-button)', color: '#0f172a', fontFamily: 'monospace' }}>
                          LKR {Number(h.qualifyingPurchases || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                        <CustomerRangeBadge name={h.finalRangeName} code={h.finalRangeCode} ranges={badgeRanges}/>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          MODAL: ASSIGN STAFF TO CUSTOMER (SCREEN C - RT-11)
         ───────────────────────────────────────────────────────────── */}
      {assigningCustomer && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1200,
            padding: '16px',
          }}
          onClick={() => setAssigningCustomer(null)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '10px',
              maxWidth: '420px',
              width: '100%',
              padding: '20px 24px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <UserCheck size={18} color="#0284c7" />
                <h3 style={{ margin: 0, fontSize: 'var(--erp-text-section)', fontWeight: 700, color: '#0f172a' }}>
                  Assign Customer to Staff
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAssigningCustomer(null)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ marginBottom: '14px', padding: '10px 12px', background: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
              <div style={{ fontWeight: 600, fontSize: 'var(--erp-text-button)', color: '#0f172a' }}>
                {assigningCustomer.customerName}
              </div>
              <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', marginTop: '2px' }}>
                Code: <span style={{ fontFamily: 'monospace' }}>{assigningCustomer.customerCode}</span> • Current: {assigningCustomer.assignedStaffName || 'Unassigned'}
              </div>
            </div>

            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: 'var(--erp-text-small)', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                Select Sales Representative:
              </label>
              <select className="erp-field"
                style={{
                  width: '100%',
                  height: '35px',
                  padding: '0 10px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  boxSizing: 'border-box',
                }}
                value={selectedNewStaffId}
                onChange={(e) => setSelectedNewStaffId(e.target.value)}
              >
                <option value="">Unassigned (No staff)</option>
                {staffList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName || s.username} ({s.username})
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button className="erp-button"
                type="button"
                onClick={() => setAssigningCustomer(null)}
                disabled={savingAssignStaff}
                style={{
                  height: '32px',
                  padding: '0 14px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  color: '#475569',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button className="erp-button erp-button-primary"
                type="button"
                onClick={handleSaveAssignStaff}
                disabled={savingAssignStaff}
                style={{
                  height: '32px',
                  padding: '0 16px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                {savingAssignStaff ? <RefreshCw size={13} className="spin" /> : <Check size={13} />}
                Confirm Assignment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
