import RetainedWorkspaces from './components/RetainedWorkspaces';
import { useState, useEffect, useMemo, useCallback, useRef, Suspense } from 'react';
import { useAuth } from './context/AuthContext';
import LoginView from './views/LoginView';
import ProfilePasswordDialog from './components/ProfilePasswordDialog';
import './views/ProfileView.css';
import SidebarProfile from './components/SidebarProfile';
import NbhLogo from './components/NbhLogo';
import {canUseRecycleBin} from './utils/recycleBinAccess';
import KeyboardShortcutsModal from './components/KeyboardShortcutsModal';
import useErpShortcuts from './hooks/useErpShortcuts';
import {canAccessModule,canAccessTab,resolveModuleTab,isKnownModuleTab,DEFAULT_MODULE_TABS,isAdministrator} from './utils/moduleAccess';
import { PermissionGuardProvider, usePermissionGuard } from './context/PermissionGuardContext';
import { lazyWithRetry } from './utils/lazyWithRetry';
import WorkspaceFallback from './components/WorkspaceFallback';
import { RouterProvider, useRouter } from './router/RouterContext';
import { buildUrl } from './router/routes';
import NotFoundView from './views/NotFoundView';
import ForbiddenView from './views/ForbiddenView';

import { LayoutDashboard, Users, Contact, Boxes, Truck, FileText, Package, ShieldAlert, Lock, PanelLeftClose, ShoppingCart, CreditCard, WifiOff, BarChart3 } from 'lucide-react';
import ErrorState from './components/ErrorState';

// Lazy-loaded ERP workspaces with resilient chunk retry
const SignupView = lazyWithRetry(() => import('./views/SignupView'));
const DashboardView = lazyWithRetry(() => import('./views/DashboardView'));
const InventoryHub = lazyWithRetry(() => import('./views/InventoryHub'));
const PurchasingHub = lazyWithRetry(() => import('./views/PurchasingHub'));
const InvoicingHub = lazyWithRetry(() => import('./views/InvoicingHub'));
const PaymentsHub = lazyWithRetry(() => import('./views/PaymentsHub'));
const EmployeesHub = lazyWithRetry(() => import('./views/EmployeesHub'));
const CustomersHub = lazyWithRetry(() => import('./views/CustomersHub'));
const DeliveryHub = lazyWithRetry(() => import('./views/DeliveryHub'));
const ReportsHub = lazyWithRetry(() => import('./views/ReportsHub'));
const RecycleBinView = lazyWithRetry(() => import('./views/RecycleBinView'));
const ProfileView = lazyWithRetry(() => import('./views/ProfileView'));
const HelpSupportView = lazyWithRetry(() => import('./views/HelpSupportView'));

// Module loader mapping for smart hover/focus prefetching
export const moduleLoaders = {
  dashboard: () => import('./views/DashboardView'),
  inventory: () => import('./views/InventoryHub'),
  purchasing: () => import('./views/PurchasingHub'),
  invoicing: () => import('./views/InvoicingHub'),
  payments: () => import('./views/PaymentsHub'),
  employees: () => import('./views/EmployeesHub'),
  customers: () => import('./views/CustomersHub'),
  delivery: () => import('./views/DeliveryHub'),
  reports: () => import('./views/ReportsHub'),
  'recycle-bin': () => import('./views/RecycleBinView'),
  profile: () => import('./views/ProfileView'),
  'help-support': () => import('./views/HelpSupportView'),
};

function AppContent() {
  const { user, loading, logout } = useAuth();
  const { showNoPermission } = usePermissionGuard();
  const initialLandingIdentityRef = useRef(null);
  const {
    currentPath,
    currentView,
    subTab,
    routeParams,
    navigate,
    replace,
    isPosMode,
    isNotFound,
    isForbidden,
    setDocumentLabel,
  } = useRouter();
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'signup'
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  const [purchaseCreateRequest, setPurchaseCreateRequest] = useState(null);
  const purchaseCreateSequence = useRef(0);
  const rememberedTabs = useRef({});
  const tabOwner = useRef(null);
  const identity = user?.id ?? user?.username ?? null;
  if (tabOwner.current !== identity) {
    rememberedTabs.current = {};
    tabOwner.current = identity;
  }
  if (subTab && currentView && currentView !== 'not-found') {
    rememberedTabs.current[currentView] = subTab;
  }

  // Redirect authenticated user away from public login/signup
  useEffect(() => {
    if (user && (currentPath === '/login' || currentPath === '/signup' || currentPath === '/forgot-password')) {
      replace('/dashboard');
    }
  }, [user, currentPath, replace]);


  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Automatic purge of legacy localStorage mock caches
  useEffect(() => {
    const LEGACY_STORAGE_KEYS = [
      'erp_commercial_invoices_v1',
      'erp_customer_routes_v1',
      'erp_quotations_v1',
      'erp_sales_orders_v1',
      'erp_customer_payments_v1',
      'erp_advance_payments_v1',
      'erp_customer_cheques_v1',
      'erp_held_bills_workflow_v1',
      'erp_deleted_held_bills_v1',
      'erp_purchase_orders_v1',
    ];
    LEGACY_STORAGE_KEYS.forEach((key) => {
      try {
        localStorage.removeItem(key);
      } catch (e) { }
    });
  }, []);

  // Fullscreen & Distraction-Free States
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true);
  const [isCompactViewport, setIsCompactViewport] = useState(() => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 700px)').matches));
  useEffect(() => {
    const query = window.matchMedia?.('(max-width: 700px)');
    if (!query) return;
    const update = () => setIsCompactViewport(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  const isSidebarCompact = isSidebarCollapsed || isCompactViewport;

  const [showShortcutsModal, setShowShortcutsModal] = useState(false);

  const isSuperAdmin = Boolean(
    isAdministrator(user)
  );
  const userPermissions = user?.permissions || [];

  // Primary module definitions ordered matching user mockup
  const moduleDefinitions = useMemo(
    () => [
      {
        id: 'dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        permissions: ['DASHBOARD_VIEW'],
      },
      {
        id: 'invoicing',
        label: 'Sales',
        icon: FileText,
        permissions: ['SALES_CREATE', 'SALES_VIEW', 'SALES_VIEW_ALL', 'SALES_RETURN', 'QUOTATION_VIEW'],
        subItems: [
          { id: 'sales', label: 'Sales Invoices', permission: 'SALES_VIEW' },
          { id: 'hold-bills', label: 'Onhold Bills', permission: 'SALES_CREATE' },
          { id: 'refunds', label: 'Sales Returns', permission: 'SALES_RETURN' },
          { id: 'quotations', label: 'Quotations', permission: 'QUOTATION_VIEW' },
          { id: 'performance', label: 'Performance', permission: 'SALES_VIEW' },
        ],
      },
      {
        id: 'customers',
        label: 'Customers',
        icon: Users,
        permissions: ['CUSTOMER_MANAGE'],
        subItems: [
          { id: 'list', label: 'Customer List', permission: 'CUSTOMER_MANAGE' },
          { id: 'groups', label: 'Customer Groups', permission: 'CUSTOMER_MANAGE' },
          { id: 'targets', label: 'Range & Targets', permission: 'CUSTOMER_MANAGE' },
          { id: 'customer-range', label: 'Customer Range', permission: 'CUSTOMER_MANAGE' },
        ],
      },
      {
        id: 'employees',
        label: 'Employees',
        icon: Contact,
        permissions: ['USER_MANAGE', 'ROLE_MANAGE', 'USER_VIEW'],
        subItems: [
          { id: 'list', label: 'Employee List', permission: 'USER_VIEW' },
          { id: 'pending-approvals', label: 'Approvals', permission: 'USER_MANAGE' },
          { id: 'password-resets', label: 'Password Resets', permission: 'USER_VIEW' },
          { id: 'roles', label: 'Roles', permission: 'ROLE_MANAGE' },
        ],
      },
      {
        id: 'inventory',
        label: 'Inventory',
        icon: Boxes,
        permissions: ['INVENTORY_VIEW', 'WAREHOUSE_MANAGE', 'PRODUCT_MANAGE', 'INVENTORY_ADJUST', 'BRAND_VIEW', 'CATEGORY_VIEW'],
        subItems: [
          { id: 'inventory-list', label: 'Inventory List', permission: 'INVENTORY_VIEW' },
          { id: 'adjustments', label: 'Stock Adjustment', permission: 'INVENTORY_ADJUST' },
          { id: 'pos-quotas', label: 'Inventory Allocation', permission: 'INVENTORY_VIEW' },
          { id: 'products', label: 'Products', permission: 'PRODUCT_MANAGE' },
          { id: 'warehouses', label: 'Warehouses', permission: 'WAREHOUSE_MANAGE' },
          { id: 'brands', label: 'Brands', permission: 'BRAND_VIEW' },
          { id: 'categories', label: 'Categories', permission: 'CATEGORY_VIEW' },
        ],
      },
      {
        id: 'purchasing',
        label: 'Purchasing',
        icon: ShoppingCart,
        permissions: ['SUPPLIER_MANAGE', 'SUPPLIER_VIEW', 'GRN_PROCESS', 'GRN_VIEW', 'GTN_PROCESS', 'GTN_VIEW', 'PRN_PROCESS', 'PRN_VIEW', 'PURCHASE_MANAGE'],
        subItems: [
          { id: 'suppliers', label: 'Suppliers Directory', permission: 'SUPPLIER_VIEW' },
          { id: 'grn', label: 'Goods Received (GRN)', permission: 'GRN_VIEW' },
          { id: 'gtn', label: 'Stock Transfers (GTN)', permission: 'GTN_VIEW' },
          { id: 'prn', label: 'Purchase Returns (PRN)', permission: 'PRN_VIEW' },
          { id: 'purchase-orders', label: 'Purchase Orders', permission: 'SUPPLIER_VIEW' },
        ],
      },
      {
        id: 'delivery',
        label: 'Delivery',
        icon: Truck,
        permissions: ['DELIVERY_VIEW', 'DELIVERY_MANAGE'],
        subItems: [
          { id: 'deliveries', label: 'Delivery Trips', permission: 'DELIVERY_VIEW' },
          { id: 'routes', label: 'Delivery Routes', permission: 'DELIVERY_VIEW' },
          { id: 'vehicles', label: 'Vehicles', permission: 'DELIVERY_VIEW' },
        ],
      },
      {
        id: 'payments',
        label: 'Payment',
        icon: CreditCard,
        permissions: ['PAYMENT_VIEW', 'PAYMENT_CREATE', 'SALES_VIEW'],
        subItems: [
          { id: 'payments', label: 'Payments', permission: 'PAYMENT_VIEW' },
          { id: 'outstanding-payments', label: 'Outstanding Balance', permission: 'PAYMENT_VIEW' },
          { id: 'advance-payments', label: 'Advance Balance', permission: 'PAYMENT_VIEW' },
          { id: 'refunds', label: 'Refunds', permission: 'PAYMENT_VIEW' },
        ],
      },
      {
        id: 'reports',
        label: 'Reports',
        icon: BarChart3,
        permissions: ['REPORT_VIEW'],
        subItems: [
          { id: 'day-summary', label: 'Day Summary', permission: 'REPORT_VIEW' },
          { id: 'user-performance', label: 'User Performance', permission: 'REPORT_VIEW' },
          { id: 'warehouse-reviewed', label: 'Warehouse Reviewed', permission: 'REPORT_VIEW' },
          { id: 'sales', label: 'Sales Report', permission: 'REPORT_VIEW' },
          { id: 'sales-returns', label: 'Sales Return', permission: 'REPORT_VIEW' },
          { id: 'discounts', label: 'Discounts Given', permission: 'REPORT_VIEW' },
          { id: 'delivery', label: 'Delivery Report', permission: 'REPORT_VIEW' },
          { id: 'outstanding', label: 'Outstanding Balance', permission: 'REPORT_VIEW' },
          { id: 'advance', label: 'Advance Balance', permission: 'REPORT_VIEW' },
          { id: 'inventory', label: 'Inventory & Stock', permission: 'REPORT_VIEW' },
          { id: 'purchasing', label: 'Purchasing', permission: 'REPORT_VIEW' },
        ],
      },
    ],
    []
  );

  useEffect(()=>{
    if(loading){document.title='NBH-ERP';return;}
    if(!user){document.title=`${authMode==='signup'?'Create Account':'Sign In'} | NBH-ERP`;return;}
    const module=moduleDefinitions.find(item=>item.id===currentView);
    const utilityPages={profile:'My Profile','help-support':'Help & Support','recycle-bin':'Recycle Bin',pos:'POS'};
    const page=(currentView==='invoicing' && subTab==='pos')?'POS':module?.subItems?.find(item=>item.id===subTab)?.label || module?.label || utilityPages[currentView];
    document.title=page?`${page} | NBH-ERP`:'NBH-ERP';
  },[loading,user,authMode,currentView,subTab,moduleDefinitions]);

  // Filter accessible modules based on permissions
  const accessibleModules = useMemo(() => {
    return moduleDefinitions
      .filter((mod) => {
        return canAccessModule(user,mod.id);
      })
      .map((mod) => {
        if (isSuperAdmin) return mod;
        if (!mod.subItems) return mod;
        const allowedSubs = mod.subItems.filter(
          (sub) => canAccessTab(user,mod.id,sub.id)
        );
        return { ...mod, subItems: allowedSubs };
      });
  }, [moduleDefinitions, isSuperAdmin, userPermissions,user]);

  const allowedModuleIds = useMemo(
    () => [...accessibleModules.map((m) => m.id), 'profile', 'help-support', ...(canUseRecycleBin(user)?['recycle-bin']:[])],
    [accessibleModules,user]
  );

  const allModuleIds = useMemo(
    () => [...moduleDefinitions.map((m) => m.id),'recycle-bin','profile','help-support'],
    [moduleDefinitions]
  );

  // Seamless navigation helper supporting legacy, aliases, and clean enterprise URLs
  const navigateTo = useCallback((view, sub = '', action = '', params = {}) => {
    if ((view === 'pos' || (view === 'invoicing' && sub === 'pos')) && !canAccessTab(user, 'invoicing', 'pos')) {
      showNoPermission({
        action: 'open the POS terminal',
        moduleName: 'Sales / POS',
        permission: 'ONHOLD_CREATE or SALES_CREATE',
      });
      return;
    }
    setPurchaseCreateRequest(view === 'purchasing' && sub === 'gtn' && action === 'create' ? { tab: 'gtn', id: ++purchaseCreateSequence.current } : null);

    if (view === 'help-support' || view === 'support' || view === 'help') {
      navigate('/help-support');
      return;
    }

    const explicitSub = Boolean(sub);
    let effectiveSub = sub;
    if (!effectiveSub && rememberedTabs.current[view]) {
      effectiveSub = rememberedTabs.current[view];
    } else if (!effectiveSub) {
      effectiveSub = DEFAULT_MODULE_TABS[view] || '';
    }

    let targetView = view;
    if (view === 'pos') {
      targetView = 'invoicing';
      effectiveSub = 'pos';
    } else if (view === 'invoicing') {
      targetView = 'invoicing';
      effectiveSub = sub === 'quotation' ? 'quotations' : (sub || effectiveSub || 'sales');
    } else if (view === 'sales' || view === 'invoices') {
      targetView = 'invoicing';
      effectiveSub = 'sales';
    } else if (view === 'quotations' || view === 'quotation') {
      targetView = 'invoicing';
      effectiveSub = 'quotations';
    } else if (view === 'hold-bills' || view === 'held-bills' || view === 'held') {
      targetView = 'invoicing';
      effectiveSub = 'hold-bills';
    } else if (view === 'orders') {
      targetView = 'invoicing';
      effectiveSub = 'sales';
    } else if (view === 'payments' || view === 'payment') {
      targetView = 'payments';
      effectiveSub = sub || effectiveSub || 'payments';
    } else if (view === 'advance-payments' || view === 'advance-payment') {
      targetView = 'payments';
      effectiveSub = 'advance-payments';
    } else if (view === 'outstanding-payments' || view === 'outstanding-payment') {
      targetView = 'payments';
      effectiveSub = 'outstanding-payments';
    } else if (view === 'refunds' || view === 'sales-returns') {
      targetView = 'invoicing';
      effectiveSub = 'refunds';
    } else if (view === 'password-resets' || view === 'password-reset-requests') {
      targetView = 'employees';
      effectiveSub = 'password-resets';
    } else if (view === 'performance' || view === 'staff-performance') {
      targetView = 'invoicing';
      effectiveSub = 'performance';
    } else if (view === 'admin' || view === 'users' || view === 'employees') {
      targetView = 'employees';
      effectiveSub = sub || effectiveSub || 'list';
    } else if (view === 'brands') {
      targetView = 'inventory';
      effectiveSub = 'brands';
    } else if (view === 'roles' || view === 'groups') {
      targetView = 'employees';
      effectiveSub = 'roles';
    } else if (view === 'targets' || view === 'sales-targets') {
      targetView = 'employees';
      effectiveSub = 'list';
    } else if (view === 'pending-approvals' || view === 'pending_approvals') {
      targetView = 'employees';
      effectiveSub = 'pending-approvals';
    } else if (view === 'purchasing') {
      targetView = 'purchasing';
      effectiveSub = sub || effectiveSub || 'suppliers';
    } else if (view === 'grn' || view === 'gtn' || view === 'prn' || view === 'suppliers' || view === 'purchase-orders') {
      targetView = 'purchasing';
      effectiveSub = view;
    } else if (view === 'delivery' || view === 'deliveries') {
      targetView = 'delivery';
      effectiveSub = sub || effectiveSub || 'deliveries';
    } else if (view === 'delivery-routes') {
      targetView = 'delivery';
      effectiveSub = 'routes';
    } else if (view === 'vehicles') {
      targetView = 'delivery';
      effectiveSub = 'vehicles';
    } else if (view === 'inventory') {
      targetView = 'inventory';
      effectiveSub = sub || effectiveSub || 'inventory-list';
    } else if (view === 'inventory-list') {
      targetView = 'inventory';
      effectiveSub = 'inventory-list';
    } else if (view === 'warehouses') {
      targetView = 'inventory';
      effectiveSub = 'warehouses';
    } else if (view === 'products') {
      targetView = 'inventory';
      effectiveSub = 'products';
    } else if (view === 'categories') {
      targetView = 'inventory';
      effectiveSub = 'categories';
    } else if (view === 'stock' || view === 'adjustments') {
      targetView = 'inventory';
      effectiveSub = 'adjustments';
    } else if (view === 'customers') {
      targetView = 'customers';
      effectiveSub = sub || effectiveSub || 'list';
    } else if (view === 'customer-groups' || view === 'routes') {
      targetView = 'customers';
      effectiveSub = 'groups';
    } else if (view === 'customer-range') {
      targetView = 'customers';
      effectiveSub = 'customer-range';
    } else if (view === 'reports' || view === 'report') {
      targetView = 'reports';
      effectiveSub = sub || '';
    } else if (view === 'masters') {
      if (sub === 'customers') {
        targetView = 'customers';
        effectiveSub = 'list';
      } else if (sub === 'suppliers') {
        targetView = 'purchasing';
        effectiveSub = 'suppliers';
      } else if (sub === 'warehouses' || sub === 'categories') {
        targetView = 'inventory';
        effectiveSub = sub;
      } else {
        targetView = 'inventory';
        effectiveSub = 'products';
      }
    }

    if (!explicitSub && canAccessModule(user, targetView)) {
      effectiveSub = resolveModuleTab(user, targetView, effectiveSub, DEFAULT_MODULE_TABS[targetView]) || effectiveSub;
    } else if (!isKnownModuleTab(targetView, effectiveSub) && canAccessModule(user, targetView)) {
      effectiveSub = resolveModuleTab(user, targetView, effectiveSub, DEFAULT_MODULE_TABS[targetView]) || effectiveSub;
    }
    const targetUrl = buildUrl(targetView, effectiveSub, params);
    navigate(targetUrl);
  }, [user, navigate, showNoPermission]);

  // On initial sign-in only, if landing on Dashboard without dashboard access, open the first permitted module.
  // Subsequent manual clicks on any restricted sidebar item or sub-tab stay there and render the No Permission state.
  useEffect(() => {
    if (!user) {
      initialLandingIdentityRef.current = null;
      return;
    }
    if (initialLandingIdentityRef.current === identity) return;
    initialLandingIdentityRef.current = identity;
    if (currentView === 'dashboard' && !canAccessModule(user, 'dashboard') && accessibleModules.length > 0) {
      navigateTo(accessibleModules[0].id);
    }
  }, [user, identity, currentView, accessibleModules, navigateTo]);

  // Fullscreen change listener
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((err) => {
        console.warn('Fullscreen request failed:', err);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch((err) => {
          console.warn('Exit fullscreen failed:', err);
        });
      }
    }
  }, []);

  const toggleSidebar = useCallback(() => {
    setIsSidebarCollapsed((prev) => !prev);
  }, []);

  const isModalOpen = Boolean([...document.querySelectorAll('.modal-backdrop')].some(node => node.getClientRects().length) || showShortcutsModal);

  const closeModals = useCallback(() => {
    if (showShortcutsModal) {
      setShowShortcutsModal(false);
      return;
    }
    const closeBtn = [...document.querySelectorAll(
      '.modal-backdrop button[title*="Close"], .modal-backdrop button:has(svg.lucide-x), .modal-backdrop button.btn-glass'
    )].find(node => node.getClientRects().length);
    if (closeBtn) closeBtn.click();
  }, [showShortcutsModal]);

  // Global ERP shortcuts listener
  useErpShortcuts({
    toggleFullscreen,
    toggleSidebar,
    openShortcutsModal: () => setShowShortcutsModal(true),
    closeModals,
    navigateTo,
    isModalOpen,
  });

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b' }}>
        Loading enterprise session...
      </div>
    );
  }

  if (!user) {
    if (authMode === 'signup' || currentPath === '/signup') {
      return (
        <Suspense fallback={<WorkspaceFallback id="signup" />}>
          <SignupView onSwitchToLogin={() => { setAuthMode('login'); navigate('/login'); }} />
        </Suspense>
      );
    }
    return (
      <LoginView onSwitchToSignup={() => { setAuthMode('signup'); navigate('/signup'); }} />
    );
  }

  if (user.mustChangePassword) return <ProfilePasswordDialog user={user} required onClose={logout} onSaved={() => logout()} />;

  return (
    <div style={{ display: 'flex', height: '100vh', maxHeight: '100vh', overflow: 'hidden', backgroundColor: '#f8fafc' }}>
      {/* Persistent sidebar navigation (hidden in POS mode) */}
      {!isPosMode && (
        <aside
          className={`glass-sidebar ${isSidebarCompact ? 'collapsed' : ''}`}
          style={{
            width: isSidebarCompact ? '92px' : '205px',
            minWidth: isSidebarCompact ? '92px' : '205px',
            height: '100vh',
            maxHeight: '100vh',
            position: 'sticky',
            top: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            zIndex: 40,
            backgroundColor: '#ffffff',
            borderRight: '1px solid #e2e8f0',
          }}
        >
          <div style={{ padding: isSidebarCompact ? '8px 4px 6px 4px' : '14px 10px', overflowY: isSidebarCompact ? 'hidden' : 'auto', scrollbarWidth: 'none', msOverflowStyle: 'none', flex: 1, minHeight: 0 }}>
            {/* Logo & Brand Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: isSidebarCompact ? 'center' : 'space-between',
                padding: isSidebarCompact ? '0 0 8px 0' : '2px 4px',
                marginBottom: isSidebarCompact ? '8px' : '16px',
                borderBottom: isSidebarCompact ? '1px solid #f1f5f9' : 'none',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: isSidebarCompact ? 'center' : 'flex-start', width: isSidebarCompact ? '100%' : 'auto' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    cursor: isSidebarCompact ? 'pointer' : 'default',
                    transition: 'transform 0.15s ease',
                  }}
                  onClick={isSidebarCompact ? toggleSidebar : undefined}
                  title={isSidebarCompact ? 'Click to expand sidebar (Ctrl+B)' : 'NBH ERP'}
                >
                  <NbhLogo size={isSidebarCompact ? 30 : 34} />
                </div>
              </div>

              {/* Minimize button inside sidebar */}
              {!isSidebarCompact && (
                <button
                  type="button"
                  onClick={toggleSidebar}
                  title="Minimize Sidebar (Ctrl+B)"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#94a3b8',
                    padding: '4px',
                    borderRadius: '6px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.color = '#0f172a')}
                  onMouseLeave={(e) => (e.currentTarget.style.color = '#94a3b8')}
                >
                  <PanelLeftClose size={16} />
                </button>
              )}
            </div>

            {/* Standard Navigation Buttons — all ERP modules remain visible; unauthorized pages display No Permission */}
            <nav className="erp-sidebar-nav" style={{ display: 'flex', flexDirection: 'column', gap: isSidebarCompact ? '3px' : '2px', scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
              {moduleDefinitions.map((mod) => {
                const Icon = mod.icon;
                const isCurrentModule = currentView === mod.id;
                const isRestrictedModule = !canAccessModule(user, mod.id);

                return (
                  <button
                    key={mod.id}
                    className="erp-sidebar-module"
                    type="button"
                    data-restricted={isRestrictedModule || undefined}
                    title={isSidebarCompact ? (isRestrictedModule ? `${mod.label} (No Permission)` : mod.label) : (isRestrictedModule ? `${mod.label} — No permission` : undefined)}
                    aria-label={mod.label}
                    aria-current={isCurrentModule ? 'page' : undefined}
                    onClick={() => {
                      if (currentView === mod.id && canAccessModule(user, mod.id)) {
                        const targetTab = resolveModuleTab(user, mod.id, DEFAULT_MODULE_TABS[mod.id] || '', DEFAULT_MODULE_TABS[mod.id] || '') || DEFAULT_MODULE_TABS[mod.id] || '';
                        navigateTo(mod.id, targetTab);
                      } else {
                        navigateTo(mod.id);
                      }
                    }}
                    style={{
                      display: 'flex',
                      flexDirection: isSidebarCompact ? 'column' : 'row',
                      alignItems: 'center',
                      justifyContent: isSidebarCompact ? 'center' : 'space-between',
                      width: '100%',
                      padding: isSidebarCompact ? '5px 4px 5px 4px' : '8px 10px',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: isCurrentModule ? '#f0f9ff' : 'transparent',
                      color: isCurrentModule ? '#0284c7' : (isRestrictedModule ? '#94a3b8' : '#475569'),
                      fontWeight: isCurrentModule ? 600 : 500,
                      fontSize: isSidebarCompact ? 'var(--erp-text-caption, 11px)' : '0.86rem',
                      cursor: 'pointer',
                      position: 'relative',
                      textAlign: isSidebarCompact ? 'center' : 'left',
                      gap: isSidebarCompact ? '3px' : '9px',
                      transition: 'background-color 0.15s ease, color 0.15s ease',
                    }}
                    onMouseEnter={(e) => {
                      if (!isCurrentModule) e.currentTarget.style.backgroundColor = '#f8fafc';
                      if (!isCurrentModule && !isRestrictedModule && isOnline && typeof moduleLoaders[mod.id] === 'function') {
                        moduleLoaders[mod.id]();
                      }
                    }}
                    onFocus={() => {
                      if (!isCurrentModule && !isRestrictedModule && isOnline && typeof moduleLoaders[mod.id] === 'function') {
                        moduleLoaders[mod.id]();
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!isCurrentModule) e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    {isSidebarCompact ? (
                      <>
                        {/* Icon with soft pill container in the middle */}
                        <div
                          style={{
                            width: '38px',
                            height: '24px',
                            borderRadius: '12px',
                            backgroundColor: 'transparent',
                            color: isCurrentModule ? '#0284c7' : (isRestrictedModule ? '#94a3b8' : '#475569'),
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <Icon
                            size={18}
                            strokeWidth={1.8}
                            style={{ flexShrink: 0 }}
                          />
                        </div>

                        {/* Label underneath in the middle */}
                        <span
                          style={{
                            fontSize: 'var(--erp-text-caption, 11px)',
                            fontWeight: isCurrentModule ? 600 : 500,
                            lineHeight: 1.2,
                            textAlign: 'center',
                            maxWidth: '100%',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            color: isCurrentModule ? '#0284c7' : (isRestrictedModule ? '#94a3b8' : '#475569'),
                            display: 'block',
                          }}
                        >
                          {mod.label}
                        </span>

                        {/* Shared selection line for every compact sidebar module. */}
                        {isCurrentModule && (
                          <span className="erp-sidebar-selection-line" aria-hidden="true" style={{ position: 'absolute', bottom: '0px', left: '0px', right: '0px', height: '2px' }} />
                        )}
                      </>
                    ) : (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0 }}>
                          <Icon
                            size={17}
                            style={{ flexShrink: 0 }}
                          />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {mod.label}
                          </span>
                        </div>

                        {isRestrictedModule ? (
                          <Lock size={13} aria-hidden="true" style={{ flexShrink: 0, color: '#94a3b8' }} />
                        ) : isCurrentModule && (
                          <span
                            style={{
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              backgroundColor: '#0284c7',
                              flexShrink: 0,
                            }}
                          />
                        )}
                      </>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Sidebar Footer: Profile & Connected Status */}
          <div style={{flexShrink:0}}>
            <SidebarProfile
              isCollapsed={isSidebarCompact}
              onNavigate={navigateTo}
              onOpenShortcuts={() => setShowShortcutsModal(true)}
            />
          </div>
        </aside>
      )}

      {/* Main Workspace Area */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, height: '100vh', maxHeight: '100vh', overflow: 'hidden' }}>
        {/* Offline Warning Banner */}
        {!isOnline && (
          <div
            role="status"
            style={{
              backgroundColor: '#fffbeb',
              color: '#b45309',
              borderBottom: '1px solid #fde68a',
              padding: '8px 16px',
              fontSize: '0.84rem',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              zIndex: 70,
            }}
          >
            <WifiOff size={16} />
            Unable to connect. You are currently offline. Changes will not be saved until connection is restored.
          </div>
        )}


        {/* Dynamic Workspace Rendering */}
        <main className="erp-application" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflowY: isPosMode ? 'hidden' : 'auto', overflowX: 'hidden', minHeight: 0, minWidth: 0, width: '100%', position: 'relative' }}>
          {isNotFound ? (
            <NotFoundView onNavigateHome={() => navigateTo(accessibleModules[0]?.id || 'dashboard')} />
          ) : isForbidden || !allowedModuleIds.includes(currentView) ? (
            <ForbiddenView
              pageName={moduleDefinitions.find(m => m.id === currentView)?.label || currentView}
              onNavigateHome={accessibleModules.length > 0 ? () => navigateTo(accessibleModules[0].id) : undefined}
            />
          ) : !allModuleIds.includes(currentView) ? (
            <NotFoundView onNavigateHome={() => navigateTo(accessibleModules[0]?.id || 'dashboard')} />
          ) : (
            <RetainedWorkspaces key={identity} current={currentView} allowed={allowedModuleIds} render={view => {
              const activeSub = view === currentView ? (subTab || DEFAULT_MODULE_TABS[view] || '') : (rememberedTabs.current[view] || DEFAULT_MODULE_TABS[view] || '');
              const props = {
                activeSubTab: activeSub,
                onSubTabChange: tab => {
                  if (tab) {
                    rememberedTabs.current[view] = tab;
                    navigateTo(view, tab);
                  }
                },
                routeParams: view === currentView ? routeParams : {},
                onNavigate: navigateTo,
                setDocumentLabel: view === currentView ? setDocumentLabel : () => {},
              };
              switch (view) {
                case 'dashboard': return <DashboardView onNavigate={navigateTo} />;
                case 'recycle-bin': return <RecycleBinView/>;
                case 'profile': return <ProfileView/>;
                case 'help-support': return <HelpSupportView {...props} onNavigate={navigateTo} onOpenShortcuts={() => setShowShortcutsModal(true)} />;
                case 'invoicing': return <InvoicingHub {...props} onNavigate={navigateTo} routeParams={view === currentView ? routeParams : {}} />;
                case 'payments': return <PaymentsHub {...props} />;
                case 'customers': return <CustomersHub {...props} onNavigate={navigateTo} routeParams={view === currentView ? routeParams : {}} />;
                case 'employees': return <EmployeesHub {...props} />;
                case 'inventory': return <InventoryHub {...props} onNavigate={navigateTo} routeParams={view === currentView ? routeParams : {}} />;
                case 'purchasing': return <PurchasingHub {...props} createRequest={view===currentView?purchaseCreateRequest:null} onCreateRequestHandled={id=>setPurchaseCreateRequest(current=>current?.id===id?null:current)} />;
                case 'delivery': return <DeliveryHub {...props} />;
                case 'reports': return <ReportsHub {...props} />;
                default: return <NotFoundView onNavigateHome={() => navigateTo('dashboard')} />;
              }
            }} />
          )}
        </main>
      </div>

      {/* Standard ERP Keyboard Shortcuts Help Modal */}
      <KeyboardShortcutsModal
        isOpen={showShortcutsModal}
        onClose={() => setShowShortcutsModal(false)}
      />
    </div>
  );
}

export default function App() {
  const { user } = useAuth();
  return (
    <RouterProvider user={user}>
      <PermissionGuardProvider>
        <AppContent />
      </PermissionGuardProvider>
    </RouterProvider>
  );
}
