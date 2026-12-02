import {useDataSync} from '../hooks/useDataSync';
import CustomerRangeBadge,{useCustomerBadgeRanges} from '../components/CustomerRangeBadge';
import {getRangeBadgeAppearance} from '../utils/customerRangeBadges';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  customerMonthlyRangeApi,
  salesApi,
  salesmanApi,
} from '../api/apiClient';
import {
  Plus,
  Edit2,
  RefreshCw,
  X,
  Users,
  Printer,
  Trash2,
} from 'lucide-react';
import useRecordDeletion from '../hooks/useRecordDeletion';
import { usePurchasingStatusChange } from '../hooks/usePurchasingStatusChange';
import PosRangeProgress from '../components/PosRangeProgress';
import RangeTierEditorWorkspace from '../components/RangeTierEditorWorkspace';
import RangeTierDetailsModal from '../components/RangeTierDetailsModal';
import StatusBadge from '../components/StatusBadge';
import DirectoryEmptyState from '../components/DirectoryEmptyState';
import '../components/ErpTables.css';
import './CustomersHub.css';
import EmployeeDirectoryToolbar from '../components/EmployeeDirectoryToolbar';
import MonthFilter, { currentBusinessMonth } from '../components/MonthFilter';
import FilterSelect from '../components/FilterSelect';
import SalesTableEmptyState from '../components/SalesTableEmptyState';
import { printA4Report } from '../utils/printReport';
import { staffCode } from '../utils/staffCode';

const escapeText = (value) => String(value ?? '—').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

const getRangeSetStatus = (set) => {
  if (set?.draft || set?.status === 'DRAFT') return 'DRAFT';
  if (set?.isActive || set?.status === 'ACTIVE') return 'ACTIVE';
  return 'INACTIVE';
};

const getRangeSetDisplayName = (set) => {
  const raw = String(set?.name || '').trim();
  const code = String(set?.setCode || '').trim();
  if (raw && raw !== code) return raw;
  if (set?.draft || set?.status === 'DRAFT') return 'Untitled Draft';
  return 'Monthly Range';
};

const toPosProgressPayload = (dto, configuredRanges = [], fallbackMonth = '') => {
  const ym = dto?.yearMonth || fallbackMonth;
  let periodEnd = '';
  if (/^\d{4}-\d{2}$/.test(ym)) {
    const [year, mon] = ym.split('-').map(Number);
    periodEnd = `${ym}-${String(new Date(year, mon, 0).getDate()).padStart(2, '0')}`;
  }
  const periodStart = /^\d{4}-\d{2}$/.test(ym) ? `${ym}-01` : '';
  const completed = Number(dto?.monthlyPurchases || 0);
  const makeMilestone = (name, goal) => {
    const g = Number(goal || 0);
    const pct = g <= 0 ? 100 : Math.min(100, Math.max(0, Math.round((completed * 10000) / g) / 100));
    return {
      name,
      goal: g,
      completedAmount: completed,
      projectedAmount: completed,
      completedPercent: pct,
      billPercent: 0,
      remaining: Math.max(0, g - completed),
      state: completed >= g ? 'ACHIEVED' : 'IN_PROGRESS',
      reward: '',
    };
  };
  const sortedRanges = [...(configuredRanges || [])]
    .filter((r) => r && r.isActive !== false)
    .sort((a, b) => Number(a.minSpend || 0) - Number(b.minSpend || 0));
  const milestones = sortedRanges.map((r) => makeMilestone(r.name, r.minSpend));
  if (!milestones.length) {
    if (dto?.currentRangeThreshold != null && Number(dto.currentRangeThreshold) > 0 && dto?.currentRangeName) {
      milestones.push(makeMilestone(dto.currentRangeName, dto.currentRangeThreshold));
    }
    if (!dto?.isHighestRange && dto?.nextRangeName && dto?.nextRangeThreshold != null) {
      milestones.push(makeMilestone(dto.nextRangeName, dto.nextRangeThreshold));
    }
  }
  const nextGoal = milestones.find((m) => m.completedAmount < m.goal)
    || (!dto?.isHighestRange && dto?.nextRangeName
      ? makeMilestone(dto.nextRangeName, dto.nextRangeThreshold ?? completed + Number(dto.remainingAmount || 0))
      : null);
  return {
    currentRangeName: dto?.currentRangeName || 'Standard',
    nextRangeName: dto?.nextRangeName || '',
    highestRange: Boolean(dto?.isHighestRange),
    periodStart,
    periodEnd,
    monthlyPurchases: completed,
    currentBillAmount: 0,
    projectedMonthlyPurchases: completed,
    nextRange: nextGoal,
    ranges: milestones,
    targets: [],
    calculation: dto,
  };
};

export default function CustomerMonthlyRangeHub({
  customers = [],
  salesmen = [],
  routes = [],
  canEdit = true,
  addToast,
  activeView,
  onViewChange,
  onEditorOpenChange,
}) {
  // Sub-views: 'setup' = Range Tiers, 'dashboard' = Customer Range
  const [internalTab, setInternalTab] = useState(activeView || 'dashboard');
  useEffect(() => {
    if (activeView) {
      setInternalTab(activeView);
    }
  }, [activeView]);
  const subTab = onViewChange && activeView ? activeView : internalTab;
  const switchSubTab = (nextView) => {
    setInternalTab(nextView);
    if (onViewChange) {
      onViewChange(nextView);
    }
  };

  // Month selector (format YYYY-MM)
  const currentYearMonth = useMemo(() => currentBusinessMonth(), []);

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
  const [dashPage, setDashPage] = useState(0);
  const [dashPageSize] = useState(25);

  useEffect(()=>{setDashPage(0);},[selectedMonth,dashSearch,dashRangeFilter]);

  const [calculationCustomer, setCalculationCustomer] = useState(null);
  const [rangePopupProgress, setRangePopupProgress] = useState(null);
  const [loadingRangePopup, setLoadingRangePopup] = useState(false);
  const [rangePopupError, setRangePopupError] = useState('');
  const rangePopupRequestRef = useRef(0);
  const dashboardRequestRef = useRef(0);

  // =========================================================================
  // State: Range Sets Setup
  // =========================================================================
  const [ranges, setRanges] = useState([]);
  const [rangeSets, setRangeSets] = useState([]);
  const [loadingRanges, setLoadingRanges] = useState(false);
  const [tierSearch, setTierSearch] = useState('');
  const [rangeStatusFilter, setRangeStatusFilter] = useState('ALL');
  const [showRangeModal, setShowRangeModal] = useState(false);
  const [editingRange, setEditingRange] = useState(null);
  const [viewingRange, setViewingRange] = useState(null);
  const [savingRange, setSavingRange] = useState(false);
  const [togglingSetId, setTogglingSetId] = useState(null);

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
    const requestId = ++dashboardRequestRef.current;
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
      if (requestId !== dashboardRequestRef.current) return;
      const data = res?.data?.data || res?.data;
      setDashboardData(data);
    } catch (err) {
      if (requestId !== dashboardRequestRef.current) return;
      console.error('Error loading range dashboard:', err);
      setDashboardError(err.response?.data?.message || err.message || 'Unable to load customer ranges. Please retry.');
    } finally {
      if (requestId === dashboardRequestRef.current) {
        setLoadingDashboard(false);
      }
    }
  }, [selectedMonth, dashPage, dashPageSize, dashRangeFilter, dashSearch]);

  useEffect(() => {
    if (subTab === 'dashboard') {
      loadDashboard();
    }
  }, [subTab, loadDashboard]);

  // =========================================================================
  // Load Range Sets & Active Range Tiers
  // =========================================================================
  const loadRanges = useCallback(async () => {
    setLoadingRanges(true);
    try {
      const [setsRes, activeRes] = await Promise.all([
        customerMonthlyRangeApi.getRangeSets(),
        customerMonthlyRangeApi.getAllRanges().catch(() => null),
      ]);
      const setList = setsRes?.data?.data || setsRes?.data || [];
      setRangeSets(Array.isArray(setList) ? setList : []);
      const activeList = activeRes?.data?.data || activeRes?.data || [];
      if (Array.isArray(activeList) && activeList.length) {
        setRanges(activeList);
      } else {
        const activeSet = (Array.isArray(setList) ? setList : []).find((s) => s.isActive);
        setRanges(activeSet?.tiers || []);
      }
    } catch (err) {
      console.error('Error loading ranges:', err);
      if (addToast) addToast('Failed to load range configurations', 'error');
    } finally {
      setLoadingRanges(false);
    }
  }, [addToast]);

  useEffect(() => {
    if (subTab === 'setup') {
      loadRanges();
    }
  }, [subTab, loadRanges]);

  useDataSync(() => {
    if (subTab === 'dashboard') return loadDashboard();
    if (subTab === 'setup') return loadRanges();
  }, ['erp:sales_updated','erp:targets_updated'], [], ['sales','returns','targets','customers','users']);

  useEffect(() => {
    onEditorOpenChange?.(showRangeModal);
  }, [showRangeModal, onEditorOpenChange]);

  useEffect(() => () => {
    onEditorOpenChange?.(false);
  }, [onEditorOpenChange]);

  // =========================================================================
  // Range Set Actions: Create, Edit, Activate, Delete, Print
  // =========================================================================
  const notifyTargetsUpdated = () => {
    const EventCtor = typeof window !== 'undefined' ? (window.CustomEvent || globalThis.CustomEvent) : null;
    if (EventCtor) {
      window.dispatchEvent(new EventCtor('erp:targets_updated', { detail: { topics: ['targets'] } }));
    }
  };

  const handleOpenCreateRange = () => {
    setEditingRange(null);
    setShowRangeModal(true);
  };

  const handleOpenEditRange = (rangeSet) => {
    setEditingRange(rangeSet);
    setShowRangeModal(true);
  };

  const handleSaveRange = async (payload) => {
    setSavingRange(true);
    try {
      const isDraftPayload = Boolean(payload?.draft);
      const wasDraft = Boolean(editingRange?.draft || editingRange?.status === 'DRAFT');
      const rangeLabel = payload?.name || editingRange?.name || editingRange?.setCode || '';
      if (editingRange?.id) {
        await customerMonthlyRangeApi.updateRangeSet(editingRange.id, payload);
        if (addToast) {
          addToast(
            isDraftPayload
              ? `Range ${rangeLabel} draft saved!`
              : wasDraft
              ? `Range ${rangeLabel} finalized as Inactive. Activate it when ready!`
              : `Range ${rangeLabel} updated successfully!`,
            'success'
          );
        }
      } else {
        const res = await customerMonthlyRangeApi.createRangeSet(payload);
        const created = res?.data?.data || res?.data;
        const createdLabel = created?.name || payload?.name || created?.setCode || '';
        if (addToast) {
          addToast(
            isDraftPayload
              ? `Range ${createdLabel} saved as Draft!`.trim()
              : `Range ${createdLabel} created as Inactive. Activate it when ready!`.trim(),
            'success'
          );
        }
      }
      setShowRangeModal(false);
      notifyTargetsUpdated();
      await loadRanges();
    } catch (err) {
      const msg = err?.response?.data?.message || err.message || 'Error saving range configuration';
      if (addToast) addToast(msg, 'error');
    } finally {
      setSavingRange(false);
    }
  };

  const handleActivateRangeSet = (rangeSet) => {
    if (!rangeSet?.id || togglingSetId) return;
    const displayLabel = getRangeSetDisplayName(rangeSet);
    requestRangeStatusChange({
      type: 'Customer Range',
      number: `${displayLabel} (${rangeSet.setCode})`,
      current: 'INACTIVE',
      target: 'ACTIVE',
      description: 'Enter the reason for activating this customer range. Any currently active range will automatically become Inactive.',
      onConfirm: async (reason) => {
        setTogglingSetId(rangeSet.id);
        try {
          const res = await customerMonthlyRangeApi.activateRangeSet(rangeSet.id, reason);
          const updated = res?.data?.data || res?.data;
          if (viewingRange?.id === rangeSet.id && updated) {
            setViewingRange(updated);
          }
          if (addToast) {
            addToast(`Range ${displayLabel} is now Active. All other ranges are Inactive.`, 'success');
          }
          notifyTargetsUpdated();
          await loadRanges();
        } finally {
          setTogglingSetId(null);
        }
      },
    });
  };

  const handleDeactivateRangeSet = (rangeSet) => {
    if (!rangeSet?.id || togglingSetId) return;
    const displayLabel = getRangeSetDisplayName(rangeSet);
    requestRangeStatusChange({
      type: 'Customer Range',
      number: `${displayLabel} (${rangeSet.setCode})`,
      current: 'ACTIVE',
      target: 'INACTIVE',
      description: 'Enter the reason for deactivating this customer range. Customers will revert to Range 0 unless another range is activated.',
      onConfirm: async (reason) => {
        setTogglingSetId(rangeSet.id);
        try {
          const res = await customerMonthlyRangeApi.deactivateRangeSet(rangeSet.id, reason);
          const updated = res?.data?.data || res?.data;
          if (viewingRange?.id === rangeSet.id && updated) {
            setViewingRange(updated);
          }
          if (addToast) {
            addToast(`Range ${displayLabel} deactivated.`, 'info');
          }
          notifyTargetsUpdated();
          await loadRanges();
        } finally {
          setTogglingSetId(null);
        }
      },
    });
  };

  const { requestStatusChange: requestRangeStatusChange, statusChangeDialog: rangeStatusDialog } =
    usePurchasingStatusChange({ addToast });

  const rangeDeletion = useRecordDeletion('CUSTOMER_RANGE_SET', 'Customer range', async () => {
    setViewingRange(null);
    notifyTargetsUpdated();
    await customerMonthlyRangeApi.syncMonth().catch(() => {});
    await loadRanges();
  }, { addToast });

  const handlePrintSingleRange = (rangeSet) => {
    if (!rangeSet) return;
    const tiers = Array.isArray(rangeSet.tiers) ? rangeSet.tiers : [];
    const statusText = getRangeSetStatus(rangeSet);
    printA4Report({
      title: `Customer Range: ${escapeText(rangeSet.name || rangeSet.setCode)}`,
      metaItems: [
        { label: 'Range Name', value: escapeText(rangeSet.name || '—') },
        { label: 'Range Code', value: escapeText(rangeSet.setCode) },
        { label: 'Status', value: statusText },
        { label: 'Levels', value: String(tiers.length) },
        { label: 'Generated', value: new Date().toLocaleDateString() },
      ],
      columns: [
        { header: 'Range', accessor: 'name' },
        { header: 'Threshold (LKR)', accessor: 'threshold', align: 'right' },
        { header: 'Description', accessor: 'description' },
      ],
      data: [
        {
          name: 'Range 0',
          threshold: '0.00',
          description: 'Implicit starting level below Range 1',
        },
        ...tiers.map((t) => ({
          name: escapeText(t.name),
          threshold: t.minSpend != null && t.minSpend !== ''
            ? Number(t.minSpend).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
            : 'Pending',
          description: escapeText(t.description || '—'),
        })),
      ],
    });
  };

  // =========================================================================
  // Customer Range Actions: Assign Staff & Sync Month
  // =========================================================================

  const fetchCustomerRangePopupData = useCallback(async (customer, month) => {
    try {
      const posRes = await salesApi.getPosProgress({ customerId: customer.customerId, month });
      const posData = posRes?.data?.data || posRes?.data;
      if (posData && posData.calculation) {
        return posData;
      }
    } catch {
      // Fallback to customer monthly progress endpoint when POS progress endpoint is unavailable
    }
    const res = await customerMonthlyRangeApi.getCustomerProgress(customer.customerId, null, month);
    const dto = res?.data?.data || res?.data;
    if (!dto) {
      throw new Error('Unable to load the monthly calculation. Please retry.');
    }
    return toPosProgressPayload(dto, dashboardData?.configuredRanges || ranges, month);
  }, [dashboardData, ranges]);

  const loadBaseRangePopup = useCallback(async (customer, month) => {
    if (!customer) return;
    const reqId = ++rangePopupRequestRef.current;
    setLoadingRangePopup(true);
    setRangePopupProgress(null);
    setRangePopupError('');
    try {
      const data = await fetchCustomerRangePopupData(customer, month);
      if (rangePopupRequestRef.current !== reqId) return;
      setRangePopupProgress(data);
    } catch (err) {
      if (rangePopupRequestRef.current !== reqId) return;
      setRangePopupError(err?.response?.data?.message || err?.message || 'Unable to load the monthly calculation. Please retry.');
    } finally {
      if (rangePopupRequestRef.current === reqId) {
        setLoadingRangePopup(false);
      }
    }
  }, [fetchCustomerRangePopupData]);

  const openCustomerRangePopup = (customer) => {
    setCalculationCustomer(customer);
    loadBaseRangePopup(customer, selectedMonth);
  };

  const closeCustomerRangePopup = () => {
    rangePopupRequestRef.current += 1;
    setCalculationCustomer(null);
    setRangePopupProgress(null);
    setRangePopupError('');
    setLoadingRangePopup(false);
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

  const displayedCustomers = useMemo(() => {
    const seenIds = new Set();
    const rows = (dashboardData?.customers || []).filter((c) => {
      if (c?.customerId == null) return true;
      const idKey = String(c.customerId);
      if (seenIds.has(idKey)) return false;
      seenIds.add(idKey);
      return true;
    });
    const q = dashSearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((c) => (
      (c.customerName && c.customerName.toLowerCase().includes(q)) ||
      (c.customerCode && c.customerCode.toLowerCase().includes(q)) ||
      (c.customerPhone && c.customerPhone.toLowerCase().includes(q))
    ));
  }, [dashboardData, dashSearch]);

  const filteredRangeSets = useMemo(() => {
    const q = tierSearch.trim().toLowerCase();
    return rangeSets.filter((set) => {
      const status = getRangeSetStatus(set);
      if (rangeStatusFilter !== 'ALL' && status !== rangeStatusFilter) return false;
      if (!q) return true;
      if (set.name && set.name.toLowerCase().includes(q)) return true;
      if (set.setCode && set.setCode.toLowerCase().includes(q)) return true;
      if (status.toLowerCase().includes(q)) return true;
      return (set.tiers || []).some((t) =>
        (t.name && t.name.toLowerCase().includes(q)) ||
        (t.description && t.description.toLowerCase().includes(q)) ||
        (t.minSpend != null && String(t.minSpend).includes(q))
      );
    });
  }, [rangeSets, tierSearch, rangeStatusFilter]);

  const resolveCustomerStaffDisplay = (c) => {
    const matchedStaff = c?.assignedStaffId != null
      ? staffList.find((s) => String(s.id) === String(c.assignedStaffId))
      : null;
    const name = c?.assignedStaffName && c.assignedStaffName !== 'Unassigned'
      ? c.assignedStaffName
      : (matchedStaff?.fullName || matchedStaff?.name || matchedStaff?.username || '');
    const code = name
      ? String(
          c?.assignedStaffCode ||
          matchedStaff?.employeeCode ||
          matchedStaff?.salesmanCode ||
          matchedStaff?.code ||
          (c?.assignedStaffId != null ? staffCode({ id: c.assignedStaffId }) : '')
        ).trim()
      : '';
    return {
      name: name || 'Unassigned',
      code,
      isAssigned: Boolean(name),
    };
  };

  const handlePrintSingleCustomerRange = (c) => {
    if (!c) return;
    const periodLabel = dashboardData?.monthLabel || selectedMonth;
    const staffInfo = resolveCustomerStaffDisplay(c);
    const staffText = staffInfo.code ? `${staffInfo.name} (${staffInfo.code})` : staffInfo.name;
    const billedText = `LKR ${Number(c.monthlyPurchases || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const targetLeftText = c.isHighestRange
      ? 'Highest range'
      : `LKR ${Number(c.remainingAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    printA4Report({
      title: `Customer Range Report: ${escapeText(c.customerName)} (${escapeText(c.customerCode || '—')})`,
      metaItems: [
        { label: 'Period', value: escapeText(periodLabel) },
        { label: 'Customer', value: escapeText(c.customerName) },
        { label: 'Customer Code', value: escapeText(c.customerCode || '—') },
      ],
      columns: [
        { header: 'Field', accessor: 'field' },
        { header: 'Details', accessor: 'value' },
      ],
      data: [
        { field: 'Customer', value: escapeText(c.customerName) },
        { field: 'Customer Code', value: escapeText(c.customerCode || '—') },
        { field: 'Assigned Staff', value: escapeText(staffText) },
        { field: 'Billed Amount', value: billedText },
        { field: 'Target Left', value: targetLeftText },
        { field: 'Current Range', value: escapeText(c.currentRangeName || '—') },
        { field: 'Generated', value: new Date().toLocaleDateString() },
      ],
    });
  };

  const handlePrintDashboard = () => {
    if (!displayedCustomers.length) {
      if (addToast) addToast('No customer range records available to print', 'info');
      return;
    }
    printA4Report({
      title: `Customer Range Report (${escapeText(dashboardData?.monthLabel || selectedMonth)})`,
      metaItems: [
        { label: 'Period', value: escapeText(dashboardData?.monthLabel || selectedMonth) },
        { label: 'Records', value: String(displayedCustomers.length) },
      ],
      columns: [
        { header: 'Customer Code', accessor: 'code' },
        { header: 'Customer Name', accessor: 'name' },
        { header: 'Assigned Staff', accessor: 'staff' },
        { header: 'Billed Amount (LKR)', accessor: 'amount', align: 'right' },
        { header: 'Target Left (LKR)', accessor: 'remaining', align: 'right' },
        { header: 'Current Range', accessor: 'range' },
      ],
      data: displayedCustomers.map((c) => {
        const staffInfo = resolveCustomerStaffDisplay(c);
        return {
          code: escapeText(c.customerCode || '—'),
          name: escapeText(c.customerName),
          staff: escapeText(staffInfo.code ? `${staffInfo.name} (${staffInfo.code})` : staffInfo.name),
          amount: Number(c.monthlyPurchases || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          remaining: c.isHighestRange ? 'Highest range' : Number(c.remainingAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          range: escapeText(c.currentRangeName || '—'),
        };
      }),
    });
  };

  const handlePrintRanges = () => {
    if (!filteredRangeSets.length) {
      if (addToast) addToast('No ranges available to print', 'info');
      return;
    }
    printA4Report({
      title: 'Customer Ranges Directory',
      metaItems: [
        { label: 'Total Ranges', value: String(filteredRangeSets.length) },
      ],
      columns: [
        { header: 'Range Name', accessor: 'name' },
        { header: 'Range Code', accessor: 'code' },
        { header: 'Status', accessor: 'status' },
        { header: 'Levels', accessor: 'levels' },
        { header: 'Thresholds (LKR)', accessor: 'thresholds' },
      ],
      data: filteredRangeSets.map((set) => {
        const tiers = Array.isArray(set.tiers) ? set.tiers : [];
        const thresholdsText = tiers.length
          ? tiers.map((t) => `${t.name}: ${t.minSpend != null && t.minSpend !== '' ? Number(t.minSpend).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'Pending'}`).join(' | ')
          : '—';
        return {
          name: escapeText(set.name || set.setCode),
          code: escapeText(set.setCode),
          status: getRangeSetStatus(set),
          levels: `${tiers.length} ${tiers.length === 1 ? 'range' : 'ranges'}`,
          thresholds: escapeText(thresholdsText),
        };
      }),
    });
  };

  const isDashFiltered = Boolean(dashSearch.trim() || dashRangeFilter !== 'ALL' || selectedMonth !== currentYearMonth);
  const isTierFiltered = Boolean(tierSearch.trim() || rangeStatusFilter !== 'ALL');

  const sharedBadgeRanges=useCustomerBadgeRanges();
  const badgeRanges=ranges.length?ranges:dashboardData?.configuredRanges?.length?dashboardData.configuredRanges:sharedBadgeRanges;

  if (showRangeModal) {
    return (
      <RangeTierEditorWorkspace
        editing={editingRange}
        saving={savingRange}
        onClose={() => setShowRangeModal(false)}
        onSubmit={handleSaveRange}
      />
    );
  }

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
            <MonthFilter
              label="Customer range month"
              placeholder="Date Range"
              value={selectedMonth}
              onChange={(nextMonth) => {
                setSelectedMonth(nextMonth);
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
            {isDashFiltered && (
              <button
                type="button"
                className="erp-button customers-reset"
                onClick={() => {
                  setDashSearch('');
                  setDashRangeFilter('ALL');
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
          placeholder="Search ranges by name, code, status, description..."
          ariaLabel="Search ranges"
          searchSibling={
            canEdit ? (
              <button
                type="button"
                className="btn btn-primary erp-button erp-button-primary"
                onClick={handleOpenCreateRange}
                style={{ height: '38px', padding: '0 16px', gap: '6px', whiteSpace: 'nowrap', flexShrink: 0 }}
              >
                <Plus size={17} /> Create Range
              </button>
            ) : null
          }
          controls={<>
            <FilterSelect
              searchable={false}
              value={rangeStatusFilter}
              onChange={(event) => setRangeStatusFilter(event.target.value)}
              aria-label="Range status filter"
              style={{ width: 140 }}
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
              <option value="DRAFT">Draft</option>
            </FilterSelect>
            {isTierFiltered && (
              <button
                type="button"
                className="erp-button customers-reset"
                onClick={() => {
                  setTierSearch('');
                  setRangeStatusFilter('ALL');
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
          printTitle="Print Ranges Report (A4)"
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
              boxShadow: 'none',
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
                    <th className="erp-table-heading" style={{ textAlign: 'right' }}>BILLED AMOUNT</th>
                    <th className="erp-table-heading" style={{ textAlign: 'right' }}>TARGET LEFT</th>
                    <th className="erp-table-heading">CURRENT RANGE</th>
                    <th className="erp-table-heading erp-table-actions" style={{ textAlign: 'right' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingDashboard ? (
                    <tr>
                      <td className="erp-table-cell" colSpan={6} style={{ textAlign: 'center', color: '#94a3b8' }}>
                        <RefreshCw size={28} className="spin" style={{ margin: '0 auto 10px auto', display: 'block', color: '#0284c7' }} />
                        Loading customer monthly ranges...
                      </td>
                    </tr>
                  ) : dashboardError ? (
                    <tr><td colSpan={6}><div role="alert" style={{padding:'24px',textAlign:'center'}}><p>{dashboardError}</p><button type="button" className="btn btn-glass erp-button" onClick={loadDashboard}>Retry loading customer ranges</button></div></td></tr>
                  ) : displayedCustomers.length === 0 ? (
                    <SalesTableEmptyState
                      colSpan={6}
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
                      const staffInfo = resolveCustomerStaffDisplay(c);

                      return (
                        <tr
                          key={c.customerId}
                          onClick={() => openCustomerRangePopup(c)}
                          style={{ borderBottom: '1px solid #f1f5f9', cursor: 'pointer', transition: 'background-color 0.12s ease' }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                          title="Click row to view range & calculation details"
                        >
                          {/* Customer Name & Code */}
                          <td className="erp-table-cell">
                            <div style={{ fontWeight: 600, color: '#0f172a', fontSize: 'var(--erp-text-field)', lineHeight: '1.25' }}>
                              {c.customerName}
                            </div>
                            <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', fontFamily: 'monospace', fontWeight: 500, marginTop: '2px' }}>
                              {c.customerCode || 'NO CODE'}
                            </div>
                          </td>

                          {/* Assigned Staff & Code */}
                          <td className="erp-table-cell">
                            {staffInfo.isAssigned ? (
                              <div>
                                <div style={{ fontWeight: 600, color: '#0f172a', fontSize: 'var(--erp-text-field)', lineHeight: '1.25' }}>
                                  {staffInfo.name}
                                </div>
                                {staffInfo.code && (
                                  <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', fontFamily: 'monospace', fontWeight: 500, marginTop: '2px' }}>
                                    {staffInfo.code}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span style={{ color: '#94a3b8', fontSize: 'var(--erp-text-small)' }}>Unassigned</span>
                            )}
                          </td>

                          {/* Billed Amount */}
                          <td className="erp-table-cell" style={{ textAlign: 'right', fontWeight: 600, color: purchases > 0 ? '#0f172a' : '#94a3b8', whiteSpace: 'nowrap' }}>
                            <button
                              type="button"
                              aria-label={`View monthly calculation for ${c.customerName}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                openCustomerRangePopup(c);
                              }}
                              style={{ border: 0, background: 'transparent', padding: 0, margin: 0, font: 'inherit', color: 'inherit', cursor: 'pointer' }}
                            >
                              LKR {purchases.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </button>
                          </td>

                          {/* Target Left */}
                          <td className="erp-table-cell" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            {c.isHighestRange ? (
                              <span style={{ color: '#94a3b8' }}>—</span>
                            ) : (
                              <div>
                                <div style={{ fontWeight: 600, color: '#0f172a' }}>
                                  LKR {remaining.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </div>
                                {c.isCloseToTarget && (
                                  <span
                                    style={{
                                      fontSize: 'var(--erp-text-badge)',
                                      fontWeight: 600,
                                      padding: '1px 6px',
                                      borderRadius: '9999px',
                                      background: '#f0f9ff',
                                      color: '#0284c7',
                                      border: '1px solid #bae6fd',
                                      display: 'inline-block',
                                      marginTop: '2px',
                                    }}
                                  >
                                    Near Target
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          {/* Current Range Badge */}
                          <td className="erp-table-cell">
                            <CustomerRangeBadge name={c.currentRangeName} code={c.currentRangeCode} ranges={badgeRanges}/>
                          </td>

                          {/* Actions: Print */}
                          <td className="erp-table-cell erp-table-actions" style={{ textAlign: 'right' }}>
                            <div className="erp-row-actions">
                              <button
                                type="button"
                                className="erp-table-icon-action"
                                aria-label={`Print customer range report for ${c.customerName}`}
                                title="Print Customer Range Report (A4)"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePrintSingleCustomerRange(c);
                                }}
                              >
                                <Printer size={13} />
                              </button>
                            </div>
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
          SUB-TAB 2: RANGE SETUP & CONFIGURATION (CUSTOMER GROUP CARDS)
         ───────────────────────────────────────────────────────────── */}
      {subTab === 'setup' && (
        <div
          aria-busy={loadingRanges}
          aria-label="Customer ranges"
          className="customer-group-cards-scroll"
          style={!loadingRanges && filteredRangeSets.length === 0 ? {
            display: 'flex',
            overflowY: 'hidden',
            paddingRight: 0,
          } : undefined}
        >
          <div
            className="customer-group-cards"
            style={!loadingRanges && filteredRangeSets.length === 0 ? {
              display: 'flex',
              flex: 1,
              minHeight: 0,
              paddingBottom: 0,
            } : undefined}
          >
            {loadingRanges ? (
              <div className="route-directory-loading" role="status">Loading customer ranges...</div>
            ) : filteredRangeSets.length === 0 ? (
              <DirectoryEmptyState
                className="customer-groups-empty-state"
                title={isTierFiltered ? 'No Ranges Match Your Filters' : 'No Ranges Created Yet'}
                description={
                  isTierFiltered
                    ? 'Try a different search or clear the filters to see more ranges.'
                    : 'Click "+ Create Range" above to build one with Range 1, Range 2, and more.'
                }
              />
            ) : (
              filteredRangeSets.map((set) => {
                const status = getRangeSetStatus(set);
                const isDraft = status === 'DRAFT';
                const isActive = status === 'ACTIVE';
                const tiers = Array.isArray(set.tiers) ? set.tiers : [];
                const filledSpends = tiers.map((t) => t.minSpend).filter((v) => v != null && v !== '');
                const firstThreshold = filledSpends[0];
                const lastThreshold = filledSpends[filledSpends.length - 1];
                const thresholdSpan = !tiers.length
                  ? 'No levels added'
                  : !filledSpends.length
                  ? 'Draft — thresholds pending'
                  : filledSpends.length === 1
                  ? `LKR ${Number(firstThreshold || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                  : `LKR ${Number(firstThreshold || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} – LKR ${Number(lastThreshold || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

                return (
                  <article
                    key={set.id}
                    className="customer-group-card"
                    onClick={() => setViewingRange(set)}
                  >
                    <div className="customer-group-card-header">
                      <div className="customer-group-card-identity">
                        <h3>{getRangeSetDisplayName(set)}</h3>
                        <span className="customer-group-card-code">
                          {set.setCode}
                        </span>
                      </div>

                      <StatusBadge
                        status={status}
                        label={status}
                        title={`Status: ${status}`}
                      />
                    </div>

                    <p className="customer-group-card-description">
                      {thresholdSpan}
                    </p>

                    <div className="customer-group-card-footer">
                      <span className="customer-group-card-link">
                        View Range Details →
                      </span>

                      <div className="erp-row-actions grn-style-actions customer-group-card-actions">
                        {canEdit && (
                          <button
                            type="button"
                            className="erp-table-icon-action"
                            aria-label={`Edit ${set.setCode}`}
                            title={isDraft ? 'Continue Draft' : 'Edit Range'}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenEditRange(set);
                            }}
                          >
                            <Edit2 size={13} aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          className="erp-table-icon-action"
                          aria-label="Print Range Details (A4)"
                          title="Print Range Details (A4)"
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePrintSingleRange(set);
                          }}
                        >
                          <Printer size={13} aria-hidden="true" />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            className="erp-table-icon-action"
                            data-tone="danger"
                            aria-label={`Delete ${set.setCode}`}
                            title="Delete Range"
                            onClick={(e) => {
                              e.stopPropagation();
                              rangeDeletion.requestDeletion({
                                ...set,
                                code: set.setCode,
                                name: set.name || set.setCode,
                              });
                            }}
                          >
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          MODAL: POS-STYLE CUSTOMER RANGE & CALCULATION DETAILS
         ───────────────────────────────────────────────────────────── */}
      {calculationCustomer && (
        <PosRangeProgress
          key={`${calculationCustomer.customerId}-${selectedMonth}`}
          customer={{
            id: calculationCustomer.customerId,
            name: calculationCustomer.customerName,
            customerCode: calculationCustomer.customerCode,
          }}
          initialMonth={selectedMonth}
          progress={rangePopupProgress}
          loading={loadingRangePopup}
          baseError={rangePopupError}
          onRetryBase={() => loadBaseRangePopup(calculationCustomer, selectedMonth)}
          loadMonthProgress={(nextMonth) => fetchCustomerRangePopupData(calculationCustomer, nextMonth)}
          showSearch={false}
          onClose={closeCustomerRangePopup}
        />
      )}
      {rangeDeletion.deletionDialog}
      {rangeStatusDialog}
      {viewingRange && (
        <RangeTierDetailsModal
          rangeSet={viewingRange}
          ranges={badgeRanges}
          canManage={canEdit}
          onClose={() => setViewingRange(null)}
          onPrint={() => handlePrintSingleRange(viewingRange)}
          onActivate={() => handleActivateRangeSet(viewingRange)}
          onDeactivate={() => handleDeactivateRangeSet(viewingRange)}
          onEdit={() => {
            const setItem = viewingRange;
            setViewingRange(null);
            handleOpenEditRange(setItem);
          }}
          onDelete={() =>
            rangeDeletion.requestDeletion({
              ...viewingRange,
              code: viewingRange.setCode,
              name: viewingRange.name || viewingRange.setCode,
            })
          }
        />
      )}
    </div>
  );
}
