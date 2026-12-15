import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  Trophy,
  ClipboardCheck,
  FileText,
  RotateCcw,
  Percent,
  Truck,
  Wallet,
  CreditCard,
  Boxes,
  ShoppingBag,
  Clock,
  Users,
  X,
} from 'lucide-react';
import SearchBar from '../components/SearchBar';
import FilterSelect from '../components/FilterSelect';
import DirectoryEmptyState from '../components/DirectoryEmptyState';
import NoPermissionState from '../components/NoPermissionState';
import { useAuth } from '../context/AuthContext';
import { canAccessModule } from '../utils/moduleAccess';
import './ReportsHub.css';

export const REPORT_TABS = [
  {
    id: 'day-summary',
    code: 'RPT-001',
    label: 'Day Summary',
    title: 'Day Summary Report',
    category: 'Sales & Billing',
    scope: 'All / By Customer',
    icon: CalendarDays,
    description:
      'Daily summary of sales invoices, POS onhold bills, payments received, sales returns, discounts, and deliveries.',
  },
  {
    id: 'user-performance',
    code: 'RPT-002',
    label: 'User Performance',
    title: 'User Performance Report',
    category: 'Sales & Billing',
    scope: 'All / By Staff & Customer',
    icon: Trophy,
    description:
      'Staff and POS user performance with billed totals, bill counts, sales returns deducted, and monthly range milestones.',
  },
  {
    id: 'warehouse-reviewed',
    code: 'RPT-003',
    label: 'Warehouse Reviewed',
    title: 'Warehouse Reviewed Customer Report',
    category: 'Delivery & Warehouse',
    scope: 'All / By Customer',
    icon: ClipboardCheck,
    description:
      'Customer-wise breakdown of warehouse-reviewed onhold bills showing bill counts, reviewed values, and invoice status.',
  },
  {
    id: 'sales',
    code: 'RPT-004',
    label: 'Sales Report',
    title: 'Sales Report',
    category: 'Sales & Billing',
    scope: 'All / By Customer',
    icon: FileText,
    description:
      'Commercial sales invoice report covering gross subtotal, discounts, net revenue, payment status, and delivery status.',
  },
  {
    id: 'sales-returns',
    code: 'RPT-005',
    label: 'Sales Return',
    title: 'Sales Return Report',
    category: 'Sales & Billing',
    scope: 'All / By Customer',
    icon: RotateCcw,
    description:
      'Customer sales returns report separating Good Return, Damaged, and Rejected items along with credit note settlement.',
  },
  {
    id: 'discounts',
    code: 'RPT-006',
    label: 'Discounts Given',
    title: 'Discounts Given Report',
    category: 'Sales & Billing',
    scope: 'All / By Customer',
    icon: Percent,
    description:
      'All discounts given across line items, overall invoice discounts, cash discounts, and customer monthly range discounts.',
  },
  {
    id: 'delivery',
    code: 'RPT-007',
    label: 'Delivery Report',
    title: 'Delivery Report',
    category: 'Delivery & Warehouse',
    scope: 'All / By Customer & Route',
    icon: Truck,
    description:
      'Delivery trips, routes, vehicles, pickups, customer delivery outcomes, and trip payment collections.',
  },
  {
    id: 'outstanding',
    code: 'RPT-008',
    label: 'Outstanding Balance',
    title: 'Outstanding Balance Report',
    category: 'Balances & Payments',
    scope: 'All / By Customer',
    icon: Wallet,
    description:
      'Customer receivables showing unpaid invoice balances, credit limits, and aging breakdown by customer or all.',
  },
  {
    id: 'advance',
    code: 'RPT-009',
    label: 'Advance Balance',
    title: 'Advance Balance Report',
    category: 'Balances & Payments',
    scope: 'All / By Customer',
    icon: CreditCard,
    description:
      'Customer advance balances, overpayments, invoice deductions, and advance refunds by customer or all.',
  },
  {
    id: 'inventory',
    code: 'RPT-010',
    label: 'Inventory & Stock',
    title: 'Inventory & Stock Valuation Report',
    category: 'Stock & Purchasing',
    scope: 'All / By Warehouse',
    icon: Boxes,
    description:
      'Warehouse stock balances, cost valuation, low-stock reorder alerts, stock adjustments, and POS allocations.',
  },
  {
    id: 'purchasing',
    code: 'RPT-011',
    label: 'Purchasing',
    title: 'Purchasing (GRN / GTN / PRN) Report',
    category: 'Stock & Purchasing',
    scope: 'All / By Supplier',
    icon: ShoppingBag,
    description:
      'Supplier procurement report covering Goods Received Notes (GRN), Transfers (GTN), Purchase Returns (PRN), and POs.',
  },
];

const REPORT_CATEGORIES = [
  'ALL',
  'Sales & Billing',
  'Balances & Payments',
  'Delivery & Warehouse',
  'Stock & Purchasing',
];

export default function ReportsHub() {
  const { user } = useAuth();
  const canViewReports = canAccessModule(user, 'reports');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return REPORT_TABS.filter((report) => {
      if (categoryFilter !== 'ALL' && report.category !== categoryFilter) return false;
      if (!q) return true;
      const hay = `${report.code} ${report.title} ${report.label} ${report.category} ${report.scope} ${report.description}`.toLowerCase();
      return hay.includes(q);
    });
  }, [searchQuery, categoryFilter]);

  const hasFilters = Boolean(searchQuery.trim()) || categoryFilter !== 'ALL';

  if (!canViewReports) {
    return (
      <div className="erp-page erp-reports-page">
        <NoPermissionState pageName="Reports" permission="REPORT_VIEW" />
      </div>
    );
  }

  return (
    <div className="erp-page erp-reports-page purchasing-no-shadows">
      <header className="erp-page-header erp-reports-header">
        <div>
          <div className="erp-reports-title-row">
            <h1 className="erp-page-title">Reports</h1>
            <span className="erp-reports-future-badge" role="status">
              <Clock size={13} aria-hidden="true" />
              Will be implemented in future
            </span>
          </div>
          <p className="erp-page-description">
            Customer-wise and enterprise-wide ERP reports for day summaries, sales, returns, discounts, deliveries, balances, and stock.
          </p>
        </div>
      </header>

      {/* GRN-Style Search & Filter Toolbar */}
      <div className="master-toolbar erp-reports-toolbar">
        <div className="erp-reports-toolbar-search">
          <SearchBar
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onClear={() => setSearchQuery('')}
            placeholder="Search reports by name, code, or category..."
            ariaLabel="Search reports"
          />
        </div>

        <div className="erp-reports-toolbar-controls">
          <FilterSelect
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter reports by category"
            style={{ width: '190px' }}
          >
            {REPORT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'ALL' ? 'All Categories' : cat}
              </option>
            ))}
          </FilterSelect>

          {hasFilters && (
            <button
              type="button"
              className="erp-button erp-reports-reset-btn"
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('ALL');
              }}
              title="Reset report filters"
            >
              <X size={13} aria-hidden="true" /> Reset
            </button>
          )}
        </div>
      </div>

      {/* Customer-Group-Style Report Cards Grid */}
      <div className="report-directory-cards-scroll" aria-label="Reports directory">
        {filteredReports.length === 0 ? (
          <DirectoryEmptyState
            title="No Reports Match Your Search"
            description="Try a different report name or clear the category filter to view all planned reports."
          />
        ) : (
          <div className="report-directory-cards">
            {filteredReports.map((report) => {
              const Icon = report.icon;
              return (
                <article key={report.id} className="report-directory-card">
                  <div className="report-card-header">
                    <div className="report-card-identity">
                      <div className="report-card-title-line">
                        <span className="report-card-icon" aria-hidden="true">
                          <Icon size={16} />
                        </span>
                        <h3>{report.title}</h3>
                      </div>
                      <span className="report-card-code">{report.code}</span>
                    </div>
                  </div>

                  <p className="report-card-description">{report.description}</p>

                  <div className="report-card-counts">
                    <span>
                      <BarChart3 size={12} aria-hidden="true" /> {report.category}
                    </span>
                    <span>
                      <Users size={12} aria-hidden="true" /> {report.scope}
                    </span>
                  </div>

                  <div className="report-card-footer">
                    <span className="report-card-future-tag">
                      <Clock size={12} aria-hidden="true" /> Will be implemented in future
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
