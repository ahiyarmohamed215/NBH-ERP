import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  TrendingUp,
  ShoppingCart,
  Boxes,
  AlertTriangle,
  Clock,
  Printer,
  PlusCircle,
  ArrowRight,
  RefreshCw,
  Wallet,
  CreditCard,
  Truck,
  UserCheck,
  Trophy,
  ClipboardCheck,
  LayoutDashboard,
  Users,
  Contact,
  FileText,
  Package,
  Lock,
  Sparkles,
  CheckCircle2,
  BarChart3,
} from 'lucide-react';
import { useDataSync } from '../hooks/useDataSync';
import { invoiceDocumentStatus } from '../utils/invoicePaymentDisplay';
import StatusBadge from '../components/StatusBadge';
import NoPermissionState from '../components/NoPermissionState';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { usePermissionGuard } from '../context/PermissionGuardContext';
import { getAssignedDashboards, canAccessModule, canPerformAction } from '../utils/moduleAccess';
import { dashboardApi, pdfApi } from '../api/apiClient';
import { documentDate } from '../utils/documentDateTime';
import './DashboardView.css';

const DASHBOARD_META = {
  ADMIN: {
    id: 'ADMIN',
    label: 'Admin Dashboard',
    shortLabel: 'Admin',
    kicker: 'Executive Overview',
    description: 'Enterprise revenue, balances, inventory valuation, staff performance, and pending approvals.',
  },
  POS: {
    id: 'POS',
    label: 'POS Dashboard',
    shortLabel: 'POS',
    kicker: 'Point of Sale Workspace',
    description: 'Your personal daily & monthly sales, performance rank, and onhold bill pipeline.',
  },
  STAFF: {
    id: 'STAFF',
    label: 'Staff Dashboard',
    shortLabel: 'Staff',
    kicker: 'Common Staff Workspace',
    description: 'Operational work queues and quick shortcuts tailored to your assigned role permissions.',
  },
};

const STAFF_SHORTCUTS = [
  { id: 'invoicing', label: 'Sales & Billing', icon: FileText },
  { id: 'customers', label: 'Customers', icon: Contact },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'purchasing', label: 'Purchasing', icon: Package },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'delivery', label: 'Delivery', icon: Truck },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
];

const formatLkr = (value) =>
  `LKR ${Number(value || 0).toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const statusFriendly = (status) => {
  if (!status) return '—';
  if (status === 'YET_TO_PRINT' || status === 'SENT_TO_WAREHOUSE') return 'Awaiting Warehouse';
  if (status === 'STOCK_ADJUSTED') return 'Warehouse Reviewed';
  if (status === 'MERGED') return 'Invoiced';
  return String(status).replaceAll('_', ' ');
};

export default function DashboardView({ onNavigate }) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { guardAction } = usePermissionGuard();

  const assignedDashboards = useMemo(() => getAssignedDashboards(user), [user]);
  const [selectedType, setSelectedType] = useState(() => assignedDashboards[0] || '');
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Keep selectedType aligned when user/roles change
  useEffect(() => {
    if (!assignedDashboards.length) {
      setSelectedType('');
      setWorkspace(null);
      setLoading(false);
      return;
    }
    setSelectedType((prev) => (prev && assignedDashboards.includes(prev) ? prev : assignedDashboards[0]));
  }, [assignedDashboards]);

  const loadWorkspace = useCallback(
    async (typeToLoad, isRefresh = false) => {
      if (!typeToLoad) {
        setLoading(false);
        return;
      }
      try {
        if (isRefresh) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }
        const res = await dashboardApi.getWorkspace(typeToLoad);
        const payload = res?.data?.data || res?.data || null;
        setWorkspace(payload);
      } catch (err) {
        addToast(err?.response?.data?.message || 'Unable to load dashboard metrics. Please try again.', 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [addToast]
  );

  useEffect(() => {
    if (selectedType) {
      loadWorkspace(selectedType, false);
    }
  }, [selectedType, loadWorkspace]);

  useDataSync(
    () => {
      if (selectedType) loadWorkspace(selectedType, true);
    },
    ['erp:data_changed', 'erp:sales_updated', 'erp:delivery_updated', 'erp:roles_updated'],
    [],
    ['dashboard']
  );

  if (!assignedDashboards.length) {
    return (
      <NoPermissionState
        title="No Dashboard Assigned"
        pageName="Dashboard"
        message="No dashboard (Admin, POS, or Staff) has been assigned to your role yet. Contact your administrator to enable dashboard access in Role Management."
        permission="DASHBOARD_ADMIN_VIEW / DASHBOARD_POS_VIEW / DASHBOARD_STAFF_VIEW"
      />
    );
  }

  const activeType = workspace?.activeDashboard || selectedType || assignedDashboards[0];
  const meta = DASHBOARD_META[activeType] || DASHBOARD_META.STAFF;
  const canOpenPos = canPerformAction(user, 'pos', 'create');
  const canCreateGrn = canPerformAction(user, 'grn', 'create');

  const handleOpenPos = () =>
    guardAction(
      canOpenPos,
      { action: 'open the POS terminal', moduleName: 'Sales / POS', permission: 'ONHOLD_CREATE or SALES_CREATE' },
      () => onNavigate?.('pos')
    );

  const handleNewGrn = () =>
    guardAction(
      canCreateGrn,
      { action: 'create a new Goods Received Note', moduleName: 'Purchasing (GRN)', permission: 'GRN_CREATE or GRN_PROCESS' },
      () => onNavigate?.('grn')
    );

  if (loading && !workspace) {
    return (
      <div className="erp-dashboard-page">
        <div className="erp-dashboard-loading" role="status">
          Loading {meta.label.toLowerCase()}...
        </div>
      </div>
    );
  }

  const admin = workspace?.admin;
  const pos = workspace?.pos;
  const staff = workspace?.staff;

  return (
    <div className="erp-page erp-dashboard-page" data-dashboard-type={activeType}>
      {/* Top Header & Dashboard Switcher */}
      <header className="erp-dashboard-header">
        <div className="erp-dashboard-title-wrap">
          <span className="erp-dashboard-kicker">
            <LayoutDashboard size={13} aria-hidden="true" /> {meta.kicker}
          </span>
          <h1 className="erp-page-title">
            {activeType === 'STAFF' && workspace?.staffName
              ? `Welcome back, ${workspace.staffName}`
              : meta.label}
          </h1>
          <p className="erp-page-description">
            {meta.description}
            {workspace?.businessDate ? ` · ${documentDate(workspace.businessDate)}` : ''}
          </p>
        </div>

        <div className="erp-dashboard-controls">
          {assignedDashboards.length > 1 && (
            <div className="erp-dashboard-switcher" role="group" aria-label="Switch dashboard view">
              {assignedDashboards.map((type) => (
                <button
                  key={type}
                  type="button"
                  className="erp-dashboard-switch-btn"
                  aria-pressed={activeType === type}
                  onClick={() => setSelectedType(type)}
                >
                  {DASHBOARD_META[type]?.label || type}
                </button>
              ))}
            </div>
          )}

          {activeType === 'ADMIN' && (
            <>
              <button
                type="button"
                className={`btn btn-primary erp-button${!canOpenPos ? ' erp-action-restricted' : ''}`}
                aria-disabled={!canOpenPos || undefined}
                onClick={handleOpenPos}
              >
                <ShoppingCart size={16} /> Open POS
              </button>
              <button
                type="button"
                className={`btn btn-glass erp-button${!canCreateGrn ? ' erp-action-restricted' : ''}`}
                aria-disabled={!canCreateGrn || undefined}
                onClick={handleNewGrn}
              >
                <PlusCircle size={16} /> New GRN
              </button>
            </>
          )}

          {activeType === 'POS' && (
            <>
              <button
                type="button"
                className={`btn btn-primary erp-button${!canOpenPos ? ' erp-action-restricted' : ''}`}
                aria-disabled={!canOpenPos || undefined}
                onClick={handleOpenPos}
              >
                <ShoppingCart size={16} /> Open POS
              </button>
              <button
                type="button"
                className="btn btn-glass erp-button"
                onClick={() => onNavigate?.('invoicing', 'hold-bills')}
              >
                <Clock size={16} /> My Onhold Bills
              </button>
            </>
          )}

          <button
            type="button"
            className="erp-dashboard-refresh-btn"
            aria-label="Refresh dashboard"
            title="Refresh dashboard"
            disabled={refreshing}
            onClick={() => loadWorkspace(activeType, true)}
          >
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : undefined} />
          </button>
        </div>
      </header>

      {/* ===================================================================== */}
      {/* 1. ADMIN DASHBOARD                                                    */}
      {/* ===================================================================== */}
      {activeType === 'ADMIN' && admin && (
        <>
          <section className="erp-dashboard-kpi-grid" aria-label="Executive financial metrics">
            <button
              type="button"
              className="erp-dashboard-kpi-card is-clickable"
              onClick={() => onNavigate?.('invoicing', 'sales')}
            >
              <div className="erp-dashboard-kpi-head">
                <span className="erp-dashboard-kpi-label">Today&apos;s Revenue</span>
                <span className="erp-dashboard-kpi-icon tone-blue"><TrendingUp size={18} /></span>
              </div>
              <div className="erp-dashboard-kpi-value">{formatLkr(admin.todaySales)}</div>
              <div className="erp-dashboard-kpi-sub">
                <span className="erp-dashboard-alert-pill ok">{admin.todayOrders || 0} completed invoices</span>
              </div>
            </button>

            <button
              type="button"
              className="erp-dashboard-kpi-card is-clickable"
              onClick={() => onNavigate?.('invoicing', 'sales')}
            >
              <div className="erp-dashboard-kpi-head">
                <span className="erp-dashboard-kpi-label">Monthly Revenue</span>
                <span className="erp-dashboard-kpi-icon tone-indigo"><Sparkles size={18} /></span>
              </div>
              <div className="erp-dashboard-kpi-value">{formatLkr(admin.monthlySales)}</div>
              <div className="erp-dashboard-kpi-sub">
                <span>{admin.monthlyOrders || 0} invoices this month</span>
              </div>
            </button>

            <button
              type="button"
              className="erp-dashboard-kpi-card is-clickable"
              onClick={() => onNavigate?.('payments', 'outstanding-payments')}
            >
              <div className="erp-dashboard-kpi-head">
                <span className="erp-dashboard-kpi-label">Outstanding Balance</span>
                <span className="erp-dashboard-kpi-icon tone-amber"><Wallet size={18} /></span>
              </div>
              <div className="erp-dashboard-kpi-value tone-warning">
                {formatLkr(admin.totalOutstandingBalance)}
              </div>
              <div className="erp-dashboard-kpi-sub">
                <span>Unpaid customer receivables</span>
              </div>
            </button>

            <button
              type="button"
              className="erp-dashboard-kpi-card is-clickable"
              onClick={() => onNavigate?.('payments', 'advance-payments')}
            >
              <div className="erp-dashboard-kpi-head">
                <span className="erp-dashboard-kpi-label">Advance Balance</span>
                <span className="erp-dashboard-kpi-icon tone-emerald"><CreditCard size={18} /></span>
              </div>
              <div className="erp-dashboard-kpi-value tone-success">
                {formatLkr(admin.totalAdvanceBalance)}
              </div>
              <div className="erp-dashboard-kpi-sub">
                <span>Available customer advance credit</span>
              </div>
            </button>
          </section>

          <section className="erp-dashboard-kpi-grid" aria-label="Operational metrics">
            <button
              type="button"
              className="erp-dashboard-kpi-card is-clickable"
              onClick={() => onNavigate?.('inventory', 'inventory-list')}
            >
              <div className="erp-dashboard-kpi-head">
                <span className="erp-dashboard-kpi-label">Inventory Valuation</span>
                <span className="erp-dashboard-kpi-icon tone-emerald"><Boxes size={18} /></span>
              </div>
              <div className="erp-dashboard-kpi-value">{formatLkr(admin.totalInventoryValue)}</div>
              <div className="erp-dashboard-kpi-sub">
                <span className={`erp-dashboard-alert-pill ${admin.lowStockCount > 0 ? 'danger' : 'ok'}`}>
                  {admin.lowStockCount > 0 ? `${admin.lowStockCount} low stock alerts` : 'All stock healthy'}
                </span>
              </div>
            </button>

            <button
              type="button"
              className="erp-dashboard-kpi-card is-clickable"
              onClick={() => onNavigate?.('invoicing', 'hold-bills')}
            >
              <div className="erp-dashboard-kpi-head">
                <span className="erp-dashboard-kpi-label">Warehouse Review Queue</span>
                <span className="erp-dashboard-kpi-icon tone-amber"><ClipboardCheck size={18} /></span>
              </div>
              <div className="erp-dashboard-kpi-value">{admin.pendingWarehouseReviewCount || 0}</div>
              <div className="erp-dashboard-kpi-sub">
                <span className="erp-dashboard-alert-pill info">
                  {admin.reviewedReadyToInvoiceCount || 0} ready to invoice
                </span>
              </div>
            </button>

            <button
              type="button"
              className="erp-dashboard-kpi-card is-clickable"
              onClick={() => onNavigate?.('delivery', 'deliveries')}
            >
              <div className="erp-dashboard-kpi-head">
                <span className="erp-dashboard-kpi-label">Delivery Operations</span>
                <span className="erp-dashboard-kpi-icon tone-blue"><Truck size={18} /></span>
              </div>
              <div className="erp-dashboard-kpi-value">{admin.inTransitDeliveriesCount || 0}</div>
              <div className="erp-dashboard-kpi-sub">
                <span>In transit · {admin.scheduledDeliveriesCount || 0} scheduled · {admin.pendingDeliveryInvoicesCount || 0} pending</span>
              </div>
            </button>

            <button
              type="button"
              className="erp-dashboard-kpi-card is-clickable"
              onClick={() => onNavigate?.('employees', 'pending-approvals')}
            >
              <div className="erp-dashboard-kpi-head">
                <span className="erp-dashboard-kpi-label">Staff Requests</span>
                <span className="erp-dashboard-kpi-icon tone-red"><UserCheck size={18} /></span>
              </div>
              <div className="erp-dashboard-kpi-value">
                {(admin.pendingApprovalsCount || 0) + (admin.pendingPasswordResetsCount || 0)}
              </div>
              <div className="erp-dashboard-kpi-sub">
                <span>{admin.pendingApprovalsCount || 0} approvals · {admin.pendingPasswordResetsCount || 0} password resets</span>
              </div>
            </button>
          </section>

          <section className="erp-dashboard-panels-grid" aria-label="Performance and stock watchlist">
            <article className="erp-dashboard-panel">
              <div className="erp-dashboard-panel-head">
                <div>
                  <h2 className="erp-dashboard-panel-title">
                    <Trophy size={16} color="#d97706" aria-hidden="true" /> Top Staff Performance (This Month)
                  </h2>
                  <p className="erp-dashboard-panel-sub">POS billed value, sales returns, and customer milestones</p>
                </div>
                <button
                  type="button"
                  className="btn btn-glass btn-sm erp-button"
                  onClick={() => onNavigate?.('invoicing', 'performance')}
                >
                  View All <ArrowRight size={14} />
                </button>
              </div>
              <div className="erp-dashboard-table-wrap" tabIndex={0} role="region" aria-label="Top staff performance">
                <table className="erp-dashboard-table">
                  <thead>
                    <tr>
                      <th scope="col">Rank</th>
                      <th scope="col">Staff</th>
                      <th scope="col" className="num">Bills</th>
                      <th scope="col" className="num">Sales</th>
                      <th scope="col" className="num">Returns</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!admin.topStaffPerformance?.length ? (
                      <tr>
                        <td colSpan={5} className="erp-dashboard-empty">No staff performance recorded this month</td>
                      </tr>
                    ) : (
                      admin.topStaffPerformance.map((row) => (
                        <tr key={row.username}>
                          <td>
                            <span className={`erp-dashboard-rank-pill${row.rank <= 3 ? ` rank-${row.rank}` : ''}`}>
                              #{row.rank}
                            </span>
                          </td>
                          <td>
                            <strong>{row.fullName || row.username}</strong>
                          </td>
                          <td className="num">{row.billCount}</td>
                          <td className="num" style={{ fontWeight: 700 }}>{formatLkr(row.salesAmount)}</td>
                          <td className="num" style={{ color: Number(row.salesReturnAmount) > 0 ? '#dc2626' : '#64748b' }}>
                            {formatLkr(row.salesReturnAmount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </article>

            <article className="erp-dashboard-panel">
              <div className="erp-dashboard-panel-head">
                <div>
                  <h2 className="erp-dashboard-panel-title">
                    <AlertTriangle size={16} color="#dc2626" aria-hidden="true" /> Low Stock Watchlist
                  </h2>
                  <p className="erp-dashboard-panel-sub">Products at or below their minimum reorder threshold</p>
                </div>
                <button
                  type="button"
                  className="btn btn-glass btn-sm erp-button"
                  onClick={() => onNavigate?.('inventory', 'inventory-list')}
                >
                  Inventory <ArrowRight size={14} />
                </button>
              </div>
              <div className="erp-dashboard-table-wrap" tabIndex={0} role="region" aria-label="Low stock items">
                <table className="erp-dashboard-table">
                  <thead>
                    <tr>
                      <th scope="col">Product</th>
                      <th scope="col">Warehouse</th>
                      <th scope="col" className="num">On Hand</th>
                      <th scope="col" className="num">Min Level</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!admin.lowStockItems?.length ? (
                      <tr>
                        <td colSpan={4} className="erp-dashboard-empty">All warehouse stock levels are healthy</td>
                      </tr>
                    ) : (
                      admin.lowStockItems.map((item, idx) => (
                        <tr key={`${item.productId}-${item.warehouseName}-${idx}`}>
                          <td>
                            <strong>{item.productName}</strong>
                            {item.sku && <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{item.sku}</div>}
                          </td>
                          <td>{item.warehouseName}</td>
                          <td className="num" style={{ color: '#dc2626', fontWeight: 700 }}>{Number(item.quantity || 0)}</td>
                          <td className="num">{Number(item.minStockLevel || 0)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </article>
          </section>

          <section className="erp-dashboard-panels-grid" aria-label="Recent transactions">
            <article className="erp-dashboard-panel">
              <div className="erp-dashboard-panel-head">
                <h2 className="erp-dashboard-panel-title">Recent Sales Invoices</h2>
                <button
                  type="button"
                  className="btn btn-glass btn-sm erp-button"
                  onClick={() => onNavigate?.('invoicing', 'sales')}
                >
                  View All <ArrowRight size={14} />
                </button>
              </div>
              <div className="erp-dashboard-table-wrap" tabIndex={0} role="region" aria-label="Recent sales invoices">
                <table className="erp-dashboard-table">
                  <thead>
                    <tr>
                      <th scope="col">Invoice #</th>
                      <th scope="col">Customer</th>
                      <th scope="col" className="num">Total</th>
                      <th scope="col">Status</th>
                      <th scope="col" className="num">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!admin.recentInvoices?.length ? (
                      <tr>
                        <td colSpan={5} className="erp-dashboard-empty">No sales invoices recorded yet</td>
                      </tr>
                    ) : (
                      admin.recentInvoices.map((inv) => (
                        <tr key={inv.id}>
                          <td style={{ fontWeight: 700, color: '#0284c7', fontFamily: 'monospace' }}>{inv.invoiceNumber}</td>
                          <td>{inv.customerName}</td>
                          <td className="num" style={{ fontWeight: 700 }}>{formatLkr(inv.netTotal)}</td>
                          <td><StatusBadge status={invoiceDocumentStatus(inv)} /></td>
                          <td className="num">
                            <button
                              type="button"
                              aria-label="Print Invoice PDF Directly"
                              title="Print Invoice PDF"
                              onClick={() => pdfApi.printInvoice(inv.id)}
                              className="erp-table-icon-action"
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
            </article>

            <article className="erp-dashboard-panel">
              <div className="erp-dashboard-panel-head">
                <h2 className="erp-dashboard-panel-title">Recent Stock Receipts (GRN)</h2>
                <button
                  type="button"
                  className="btn btn-glass btn-sm erp-button"
                  onClick={() => onNavigate?.('purchasing', 'grn')}
                >
                  View All <ArrowRight size={14} />
                </button>
              </div>
              <div className="erp-dashboard-table-wrap" tabIndex={0} role="region" aria-label="Recent GRNs">
                <table className="erp-dashboard-table">
                  <thead>
                    <tr>
                      <th scope="col">GRN #</th>
                      <th scope="col">Supplier</th>
                      <th scope="col">Warehouse</th>
                      <th scope="col">Status</th>
                      <th scope="col" className="num">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!admin.recentGrns?.length ? (
                      <tr>
                        <td colSpan={5} className="erp-dashboard-empty">No stock receipts recorded yet</td>
                      </tr>
                    ) : (
                      admin.recentGrns.map((grn) => (
                        <tr key={grn.id}>
                          <td style={{ fontWeight: 700, color: '#0d9488', fontFamily: 'monospace' }}>{grn.grnNumber}</td>
                          <td>{grn.supplierName}</td>
                          <td>{grn.warehouseName}</td>
                          <td><StatusBadge status={grn.status} /></td>
                          <td className="num">
                            <button
                              type="button"
                              aria-label="Print GRN PDF Directly"
                              title="Print GRN PDF"
                              onClick={() => pdfApi.printGrn(grn.id)}
                              className="erp-table-icon-action"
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
            </article>
          </section>
        </>
      )}

      {/* ===================================================================== */}
      {/* 2. POS USERS DASHBOARD                                                */}
      {/* ===================================================================== */}
      {activeType === 'POS' && pos && (
        <>
          <section className="erp-dashboard-kpi-grid" aria-label="My POS performance metrics">
            <div className="erp-dashboard-kpi-card">
              <div className="erp-dashboard-kpi-head">
                <span className="erp-dashboard-kpi-label">My Today&apos;s Sales</span>
                <span className="erp-dashboard-kpi-icon tone-blue"><TrendingUp size={18} /></span>
              </div>
              <div className="erp-dashboard-kpi-value">{formatLkr(pos.myTodaySales)}</div>
              <div className="erp-dashboard-kpi-sub">
                <span className="erp-dashboard-alert-pill info">{pos.myTodayBillsCount || 0} bills today</span>
              </div>
            </div>

            <div className="erp-dashboard-kpi-card">
              <div className="erp-dashboard-kpi-head">
                <span className="erp-dashboard-kpi-label">My Monthly Sales</span>
                <span className="erp-dashboard-kpi-icon tone-emerald"><Sparkles size={18} /></span>
              </div>
              <div className="erp-dashboard-kpi-value">{formatLkr(pos.myMonthlySales)}</div>
              <div className="erp-dashboard-kpi-sub">
                <span>{pos.myMonthlyBillsCount || 0} bills · Returns: {formatLkr(pos.myMonthlyReturns)}</span>
              </div>
            </div>

            <button
              type="button"
              className="erp-dashboard-kpi-card is-clickable"
              onClick={() => onNavigate?.('invoicing', 'performance')}
            >
              <div className="erp-dashboard-kpi-head">
                <span className="erp-dashboard-kpi-label">My Monthly Rank</span>
                <span className="erp-dashboard-kpi-icon tone-amber"><Trophy size={18} /></span>
              </div>
              <div className="erp-dashboard-kpi-value">
                {pos.myRank > 0 ? `#${pos.myRank}` : '—'}
                {pos.totalRankedStaff > 0 && (
                  <span style={{ fontSize: '0.88rem', fontWeight: 600, color: '#64748b', marginInlineStart: '6px' }}>
                    of {pos.totalRankedStaff}
                  </span>
                )}
              </div>
              <div className="erp-dashboard-kpi-sub">
                {pos.myRank === 1 ? (
                  <span className="erp-dashboard-alert-pill ok">Leading this month</span>
                ) : Number(pos.gapToNextRank || 0) > 0 ? (
                  <span>Gap to next rank: <strong>{formatLkr(pos.gapToNextRank)}</strong></span>
                ) : (
                  <span>{pos.myCustomerCount || 0} customers · {pos.myRangeMilestones || 0} milestones</span>
                )}
              </div>
            </button>

            <button
              type="button"
              className="erp-dashboard-kpi-card is-clickable"
              onClick={() => onNavigate?.('invoicing', 'hold-bills')}
            >
              <div className="erp-dashboard-kpi-head">
                <span className="erp-dashboard-kpi-label">My Onhold Bills</span>
                <span className="erp-dashboard-kpi-icon tone-indigo"><Clock size={18} /></span>
              </div>
              <div className="erp-dashboard-kpi-value">
                {(pos.myAwaitingWarehouseCount || 0) + (pos.myReviewedReadyCount || 0)}
              </div>
              <div className="erp-dashboard-kpi-sub">
                <span className="erp-dashboard-alert-pill warn">{pos.myAwaitingWarehouseCount || 0} awaiting review</span>
                <span className="erp-dashboard-alert-pill ok">{pos.myReviewedReadyCount || 0} reviewed</span>
              </div>
            </button>
          </section>

          <section className="erp-dashboard-panels-grid" aria-label="POS bills and customer highlights">
            <article className="erp-dashboard-panel">
              <div className="erp-dashboard-panel-head">
                <div>
                  <h2 className="erp-dashboard-panel-title">My Recent Onhold Bills</h2>
                  <p className="erp-dashboard-panel-sub">Latest POS bills you submitted and their warehouse status</p>
                </div>
                <button
                  type="button"
                  className="btn btn-glass btn-sm erp-button"
                  onClick={() => onNavigate?.('invoicing', 'hold-bills')}
                >
                  Onhold Bills <ArrowRight size={14} />
                </button>
              </div>
              <div className="erp-dashboard-table-wrap" tabIndex={0} role="region" aria-label="My recent onhold bills">
                <table className="erp-dashboard-table">
                  <thead>
                    <tr>
                      <th scope="col">Bill #</th>
                      <th scope="col">Customer</th>
                      <th scope="col">Date</th>
                      <th scope="col" className="num">Value</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!pos.myRecentHeldBills?.length ? (
                      <tr>
                        <td colSpan={5} className="erp-dashboard-empty">No POS onhold bills created yet — click Open POS to start</td>
                      </tr>
                    ) : (
                      pos.myRecentHeldBills.map((bill) => (
                        <tr key={bill.id}>
                          <td style={{ fontWeight: 700, color: '#0284c7', fontFamily: 'monospace' }}>{bill.heldNumber}</td>
                          <td>{bill.customerName}</td>
                          <td>{documentDate(bill.createdAt || bill.invoiceDate)}</td>
                          <td className="num" style={{ fontWeight: 700 }}>{formatLkr(bill.netTotal)}</td>
                          <td><StatusBadge status={bill.status} label={statusFriendly(bill.status)} /></td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </article>

            <article className="erp-dashboard-panel">
              <div className="erp-dashboard-panel-head">
                <div>
                  <h2 className="erp-dashboard-panel-title">My Top Customers (This Month)</h2>
                  <p className="erp-dashboard-panel-sub">Customer billing progress and active range tier</p>
                </div>
                <button
                  type="button"
                  className="btn btn-glass btn-sm erp-button"
                  onClick={() => onNavigate?.('customers', 'customer-range')}
                >
                  Customer Range <ArrowRight size={14} />
                </button>
              </div>
              <div className="erp-dashboard-table-wrap" tabIndex={0} role="region" aria-label="My top customers">
                <table className="erp-dashboard-table">
                  <thead>
                    <tr>
                      <th scope="col">Customer</th>
                      <th scope="col" className="num">Bills</th>
                      <th scope="col" className="num">Monthly Total</th>
                      <th scope="col">Range</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!pos.topCustomers?.length ? (
                      <tr>
                        <td colSpan={4} className="erp-dashboard-empty">No monthly customer activity recorded yet</td>
                      </tr>
                    ) : (
                      pos.topCustomers.map((c) => (
                        <tr key={c.customerId || c.customerName}>
                          <td>
                            <strong>{c.customerName}</strong>
                            {c.customerCode && <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{c.customerCode}</div>}
                          </td>
                          <td className="num">{c.billCount}</td>
                          <td className="num" style={{ fontWeight: 700 }}>{formatLkr(c.monthlyAmount)}</td>
                          <td>
                            {c.rangeName ? (
                              <span className="erp-dashboard-alert-pill info">{c.rangeName}</span>
                            ) : (
                              <span style={{ color: '#94a3b8' }}>—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </article>
          </section>
        </>
      )}

      {/* ===================================================================== */}
      {/* 3. COMMON STAFF DASHBOARD                                             */}
      {/* ===================================================================== */}
      {activeType === 'STAFF' && staff && (
        <>
          <section className="erp-dashboard-kpi-grid" aria-label="Operational queues">
            {staff.awaitingWarehouseReviewCount != null && (
              <button
                type="button"
                className="erp-dashboard-kpi-card is-clickable"
                onClick={() => onNavigate?.('invoicing', 'hold-bills')}
              >
                <div className="erp-dashboard-kpi-head">
                  <span className="erp-dashboard-kpi-label">Awaiting Warehouse Review</span>
                  <span className="erp-dashboard-kpi-icon tone-amber"><ClipboardCheck size={18} /></span>
                </div>
                <div className="erp-dashboard-kpi-value">{staff.awaitingWarehouseReviewCount}</div>
                <div className="erp-dashboard-kpi-sub">
                  <span>POS bills sent to warehouse</span>
                </div>
              </button>
            )}

            {staff.reviewedReadyToInvoiceCount != null && (
              <button
                type="button"
                className="erp-dashboard-kpi-card is-clickable"
                onClick={() => onNavigate?.('invoicing', 'hold-bills')}
              >
                <div className="erp-dashboard-kpi-head">
                  <span className="erp-dashboard-kpi-label">Ready to Invoice</span>
                  <span className="erp-dashboard-kpi-icon tone-emerald"><CheckCircle2 size={18} /></span>
                </div>
                <div className="erp-dashboard-kpi-value">{staff.reviewedReadyToInvoiceCount}</div>
                <div className="erp-dashboard-kpi-sub">
                  <span>Warehouse-reviewed onhold bills</span>
                </div>
              </button>
            )}

            {staff.inTransitDeliveriesCount != null && (
              <button
                type="button"
                className="erp-dashboard-kpi-card is-clickable"
                onClick={() => onNavigate?.('delivery', 'deliveries')}
              >
                <div className="erp-dashboard-kpi-head">
                  <span className="erp-dashboard-kpi-label">Active Deliveries</span>
                  <span className="erp-dashboard-kpi-icon tone-blue"><Truck size={18} /></span>
                </div>
                <div className="erp-dashboard-kpi-value">{staff.inTransitDeliveriesCount}</div>
                <div className="erp-dashboard-kpi-sub">
                  <span>{staff.scheduledDeliveriesCount || 0} scheduled · {staff.pendingDeliveryInvoicesCount || 0} pending invoices</span>
                </div>
              </button>
            )}

            {staff.lowStockCount != null && (
              <button
                type="button"
                className="erp-dashboard-kpi-card is-clickable"
                onClick={() => onNavigate?.('inventory', 'inventory-list')}
              >
                <div className="erp-dashboard-kpi-head">
                  <span className="erp-dashboard-kpi-label">Low Stock Alerts</span>
                  <span className="erp-dashboard-kpi-icon tone-red"><AlertTriangle size={18} /></span>
                </div>
                <div className={`erp-dashboard-kpi-value${staff.lowStockCount > 0 ? ' tone-danger' : ''}`}>
                  {staff.lowStockCount}
                </div>
                <div className="erp-dashboard-kpi-sub">
                  <span>{staff.lowStockCount > 0 ? 'Items at or below minimum stock' : 'Stock levels healthy'}</span>
                </div>
              </button>
            )}

            {staff.pendingGrnDraftsCount != null && (
              <button
                type="button"
                className="erp-dashboard-kpi-card is-clickable"
                onClick={() => onNavigate?.('purchasing', 'grn')}
              >
                <div className="erp-dashboard-kpi-head">
                  <span className="erp-dashboard-kpi-label">Pending GRN Drafts</span>
                  <span className="erp-dashboard-kpi-icon tone-indigo"><Package size={18} /></span>
                </div>
                <div className="erp-dashboard-kpi-value">{staff.pendingGrnDraftsCount}</div>
                <div className="erp-dashboard-kpi-sub">
                  <span>Draft stock receipts awaiting processing</span>
                </div>
              </button>
            )}

            {staff.pendingApprovalsCount != null && (
              <button
                type="button"
                className="erp-dashboard-kpi-card is-clickable"
                onClick={() => onNavigate?.('employees', 'pending-approvals')}
              >
                <div className="erp-dashboard-kpi-head">
                  <span className="erp-dashboard-kpi-label">Pending Staff Requests</span>
                  <span className="erp-dashboard-kpi-icon tone-slate"><UserCheck size={18} /></span>
                </div>
                <div className="erp-dashboard-kpi-value">
                  {(staff.pendingApprovalsCount || 0) + (staff.pendingPasswordResetsCount || 0)}
                </div>
                <div className="erp-dashboard-kpi-sub">
                  <span>{staff.pendingApprovalsCount || 0} approvals · {staff.pendingPasswordResetsCount || 0} resets</span>
                </div>
              </button>
            )}
          </section>

          <section className="erp-dashboard-panels-grid" aria-label="Work queue and module shortcuts">
            <article className="erp-dashboard-panel">
              <div className="erp-dashboard-panel-head">
                <div>
                  <h2 className="erp-dashboard-panel-title">Active Work Queue</h2>
                  <p className="erp-dashboard-panel-sub">Pending items relevant to your permissions</p>
                </div>
              </div>
              <div className="erp-dashboard-table-wrap" tabIndex={0} role="region" aria-label="Staff work queue">
                <table className="erp-dashboard-table">
                  <thead>
                    <tr>
                      <th scope="col">Queue</th>
                      <th scope="col">Reference</th>
                      <th scope="col">Details</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!staff.recentWorkItems?.length ? (
                      <tr>
                        <td colSpan={4} className="erp-dashboard-empty">All operational queues are caught up</td>
                      </tr>
                    ) : (
                      staff.recentWorkItems.map((item, idx) => (
                        <tr
                          key={`${item.reference}-${idx}`}
                          style={{ cursor: 'pointer' }}
                          onClick={() => onNavigate?.(item.targetView, item.targetTab)}
                        >
                          <td><span className="erp-dashboard-alert-pill info">{item.category}</span></td>
                          <td style={{ fontWeight: 700, fontFamily: 'monospace', color: '#0284c7' }}>{item.reference}</td>
                          <td>
                            <strong>{item.title}</strong>
                            {item.subtitle && <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{item.subtitle}</div>}
                          </td>
                          <td><StatusBadge status={item.status} label={statusFriendly(item.status)} /></td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </article>

            <article className="erp-dashboard-panel">
              <div className="erp-dashboard-panel-head">
                <div>
                  <h2 className="erp-dashboard-panel-title">Quick Module Access</h2>
                  <p className="erp-dashboard-panel-sub">Jump directly to your daily ERP modules</p>
                </div>
              </div>
              <div className="erp-dashboard-shortcuts-grid">
                {STAFF_SHORTCUTS.map((mod) => {
                  const Icon = mod.icon;
                  const permitted = canAccessModule(user, mod.id);
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      className="erp-dashboard-shortcut-card"
                      data-restricted={!permitted || undefined}
                      onClick={() => onNavigate?.(mod.id)}
                    >
                      <span className="erp-dashboard-shortcut-left">
                        <Icon size={16} aria-hidden="true" />
                        <span>{mod.label}</span>
                      </span>
                      {permitted ? <ArrowRight size={14} aria-hidden="true" /> : <Lock size={13} aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>

              {staff.lowStockItems?.length > 0 && (
                <div style={{ marginBlockStart: '8px' }}>
                  <h3 style={{ margin: '0 0 8px', fontSize: '0.86rem', fontWeight: 700, color: '#0f172a' }}>
                    Low Stock Items
                  </h3>
                  <div className="erp-dashboard-table-wrap" tabIndex={0} role="region" aria-label="Staff low stock alerts">
                    <table className="erp-dashboard-table">
                      <thead>
                        <tr>
                          <th scope="col">Product</th>
                          <th scope="col">Warehouse</th>
                          <th scope="col" className="num">On Hand</th>
                        </tr>
                      </thead>
                      <tbody>
                        {staff.lowStockItems.map((item, idx) => (
                          <tr key={`${item.productId}-${idx}`}>
                            <td><strong>{item.productName}</strong></td>
                            <td>{item.warehouseName}</td>
                            <td className="num" style={{ color: '#dc2626', fontWeight: 700 }}>{Number(item.quantity || 0)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </article>
          </section>
        </>
      )}
    </div>
  );
}
