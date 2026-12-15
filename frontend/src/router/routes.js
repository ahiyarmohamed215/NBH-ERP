/**
 * Enterprise Route Definitions and Navigation Resolvers
 * Maps clean RESTful paths to module IDs (RetainedWorkspaces) and subTabs.
 */

export const ROUTE_DEFINITIONS = [
  // Authentication & Profile
  {
    path: '/login',
    view: 'login',
    tab: '',
    title: 'Sign In',
    isPublic: true,
  },
  {
    path: '/signup',
    view: 'signup',
    tab: '',
    title: 'Create Account',
    isPublic: true,
  },
  {
    path: '/forgot-password',
    view: 'forgot-password',
    tab: '',
    title: 'Forgot Password',
    isPublic: true,
  },
  {
    path: '/profile',
    view: 'profile',
    tab: '',
    title: 'My Profile',
    moduleName: 'Profile',
    permission: null,
  },

  // Main / Dashboard
  {
    path: '/dashboard',
    view: 'dashboard',
    tab: '',
    title: 'Dashboard',
    moduleName: 'Dashboard',
    permission: 'DASHBOARD_VIEW',
  },

  // Reports
  {
    path: '/reports/day-summary',
    view: 'reports',
    tab: 'day-summary',
    title: 'Day Summary Report',
    moduleName: 'Reports',
    permission: 'REPORT_VIEW',
  },
  {
    path: '/reports/user-performance',
    view: 'reports',
    tab: 'user-performance',
    title: 'User Performance Report',
    moduleName: 'Reports',
    permission: 'REPORT_VIEW',
  },
  {
    path: '/reports/warehouse-reviewed',
    view: 'reports',
    tab: 'warehouse-reviewed',
    title: 'Warehouse Reviewed Customer Report',
    moduleName: 'Reports',
    permission: 'REPORT_VIEW',
  },
  {
    path: '/reports/sales',
    view: 'reports',
    tab: 'sales',
    title: 'Sales Report',
    moduleName: 'Reports',
    permission: 'REPORT_VIEW',
  },
  {
    path: '/reports/sales-returns',
    view: 'reports',
    tab: 'sales-returns',
    title: 'Sales Return Report',
    moduleName: 'Reports',
    permission: 'REPORT_VIEW',
  },
  {
    path: '/reports/discounts',
    view: 'reports',
    tab: 'discounts',
    title: 'Discounts Given Report',
    moduleName: 'Reports',
    permission: 'REPORT_VIEW',
  },
  {
    path: '/reports/delivery',
    view: 'reports',
    tab: 'delivery',
    title: 'Delivery Report',
    moduleName: 'Reports',
    permission: 'REPORT_VIEW',
  },
  {
    path: '/reports/outstanding',
    view: 'reports',
    tab: 'outstanding',
    title: 'Outstanding Balance Report',
    moduleName: 'Reports',
    permission: 'REPORT_VIEW',
  },
  {
    path: '/reports/advance',
    view: 'reports',
    tab: 'advance',
    title: 'Advance Balance Report',
    moduleName: 'Reports',
    permission: 'REPORT_VIEW',
  },
  {
    path: '/reports/inventory',
    view: 'reports',
    tab: 'inventory',
    title: 'Inventory Report',
    moduleName: 'Reports',
    permission: 'REPORT_VIEW',
  },
  {
    path: '/reports/purchasing',
    view: 'reports',
    tab: 'purchasing',
    title: 'Purchasing Report',
    moduleName: 'Reports',
    permission: 'REPORT_VIEW',
  },
  {
    path: '/reports',
    view: 'reports',
    tab: '',
    title: 'Reports',
    moduleName: 'Reports',
    permission: 'REPORT_VIEW',
  },

  // Sales (Invoicing)
  {
    path: '/sales/invoices/:publicId',
    view: 'invoicing',
    tab: 'sales',
    title: 'Invoice Details',
    moduleName: 'Sales',
    permission: 'SALES_VIEW',
    paramKey: 'publicId',
  },
  {
    path: '/sales/invoices',
    view: 'invoicing',
    tab: 'sales',
    title: 'Sales Invoices',
    moduleName: 'Sales',
    permission: 'SALES_VIEW',
  },
  {
    path: '/sales/pos',
    view: 'invoicing',
    tab: 'pos',
    title: 'Point of Sale (POS)',
    moduleName: 'Sales',
    permission: 'SALES_CREATE',
  },
  {
    path: '/sales/held-bills',
    view: 'invoicing',
    tab: 'hold-bills',
    title: 'Onhold Bills',
    moduleName: 'Sales',
    permission: 'SALES_CREATE',
  },
  {
    path: '/sales/hold-bills',
    view: 'invoicing',
    tab: 'hold-bills',
    title: 'Onhold Bills',
    moduleName: 'Sales',
    permission: 'SALES_CREATE',
  },
  {
    path: '/sales/quotations',
    view: 'invoicing',
    tab: 'quotations',
    title: 'Quotations',
    moduleName: 'Sales',
    permission: 'QUOTATION_VIEW',
  },
  {
    path: '/sales/quotation',
    view: 'invoicing',
    tab: 'quotations',
    title: 'Quotations',
    moduleName: 'Sales',
    permission: 'QUOTATION_VIEW',
  },
  {
    path: '/quotations',
    view: 'invoicing',
    tab: 'quotations',
    title: 'Quotations',
    moduleName: 'Sales',
    permission: 'QUOTATION_VIEW',
  },
  {
    path: '/quotation',
    view: 'invoicing',
    tab: 'quotations',
    title: 'Quotations',
    moduleName: 'Sales',
    permission: 'QUOTATION_VIEW',
  },
  {
    path: '/sales/returns',
    view: 'invoicing',
    tab: 'refunds',
    title: 'Sales Returns',
    moduleName: 'Sales',
    permission: 'SALES_RETURN',
  },
  {
    path: '/sales/performance',
    view: 'invoicing',
    tab: 'performance',
    title: 'Staff Performance',
    moduleName: 'Sales',
    permission: 'SALES_VIEW',
  },
  {
    path: '/sales',
    view: 'invoicing',
    tab: 'sales',
    title: 'Sales Invoices',
    moduleName: 'Sales',
    permission: 'SALES_VIEW',
  },
  {
    path: '/invoicing',
    view: 'invoicing',
    tab: 'sales',
    title: 'Sales Invoices',
    moduleName: 'Sales',
    permission: 'SALES_VIEW',
  },
  {
    path: '/invoicing/sales',
    view: 'invoicing',
    tab: 'sales',
    title: 'Sales Invoices',
    moduleName: 'Sales',
    permission: 'SALES_VIEW',
  },
  {
    path: '/invoicing/quotations',
    view: 'invoicing',
    tab: 'quotations',
    title: 'Quotations',
    moduleName: 'Sales',
    permission: 'QUOTATION_VIEW',
  },
  {
    path: '/invoicing/quotation',
    view: 'invoicing',
    tab: 'quotations',
    title: 'Quotations',
    moduleName: 'Sales',
    permission: 'QUOTATION_VIEW',
  },
  {
    path: '/invoicing/hold-bills',
    view: 'invoicing',
    tab: 'hold-bills',
    title: 'Onhold Bills',
    moduleName: 'Sales',
    permission: 'SALES_CREATE',
  },
  {
    path: '/invoicing/held-bills',
    view: 'invoicing',
    tab: 'hold-bills',
    title: 'Onhold Bills',
    moduleName: 'Sales',
    permission: 'SALES_CREATE',
  },
  {
    path: '/invoicing/refunds',
    view: 'invoicing',
    tab: 'refunds',
    title: 'Sales Returns',
    moduleName: 'Sales',
    permission: 'SALES_RETURN',
  },
  {
    path: '/invoicing/returns',
    view: 'invoicing',
    tab: 'refunds',
    title: 'Sales Returns',
    moduleName: 'Sales',
    permission: 'SALES_RETURN',
  },
  {
    path: '/invoicing/performance',
    view: 'invoicing',
    tab: 'performance',
    title: 'Staff Performance',
    moduleName: 'Sales',
    permission: 'SALES_VIEW',
  },
  {
    path: '/invoicing/pos',
    view: 'invoicing',
    tab: 'pos',
    title: 'Point of Sale (POS)',
    moduleName: 'Sales',
    permission: 'SALES_CREATE',
  },
  {
    path: '/invoices',
    view: 'invoicing',
    tab: 'sales',
    title: 'Sales Invoices',
    moduleName: 'Sales',
    permission: 'SALES_VIEW',
  },
  {
    path: '/pos',
    view: 'invoicing',
    tab: 'pos',
    title: 'Point of Sale (POS)',
    moduleName: 'Sales',
    permission: 'SALES_CREATE',
  },
  {
    path: '/inventory',
    view: 'inventory',
    tab: 'inventory-list',
    title: 'Inventory Balances',
    moduleName: 'Inventory',
    permission: 'INVENTORY_VIEW',
  },
  {
    path: '/purchasing',
    view: 'purchasing',
    tab: 'suppliers',
    title: 'Suppliers',
    moduleName: 'Purchasing',
    permission: 'SUPPLIER_VIEW',
  },
  {
    path: '/delivery',
    view: 'delivery',
    tab: 'deliveries',
    title: 'Delivery Trips',
    moduleName: 'Delivery',
    permission: 'DELIVERY_VIEW',
  },

  // Inventory
  {
    path: '/inventory/products/:publicId',
    view: 'inventory',
    tab: 'products',
    title: 'Product Details',
    moduleName: 'Inventory',
    permission: 'PRODUCT_VIEW',
    paramKey: 'publicId',
  },
  {
    path: '/inventory/products',
    view: 'inventory',
    tab: 'products',
    title: 'Products',
    moduleName: 'Inventory',
    permission: 'PRODUCT_VIEW',
  },
  {
    path: '/inventory/balances',
    view: 'inventory',
    tab: 'inventory-list',
    title: 'Inventory Balances',
    moduleName: 'Inventory',
    permission: 'INVENTORY_VIEW',
  },
  {
    path: '/inventory/inventory-list',
    view: 'inventory',
    tab: 'inventory-list',
    title: 'Inventory Balances',
    moduleName: 'Inventory',
    permission: 'INVENTORY_VIEW',
  },
  {
    path: '/inventory/adjustments',
    view: 'inventory',
    tab: 'adjustments',
    title: 'Stock Adjustments',
    moduleName: 'Inventory',
    permission: 'INVENTORY_ADJUST',
  },
  {
    path: '/inventory/warehouses',
    view: 'inventory',
    tab: 'warehouses',
    title: 'Warehouses',
    moduleName: 'Inventory',
    permission: 'WAREHOUSE_VIEW',
  },
  {
    path: '/inventory/brands',
    view: 'inventory',
    tab: 'brands',
    title: 'Brands',
    moduleName: 'Inventory',
    permission: 'BRAND_VIEW',
  },
  {
    path: '/inventory/categories',
    view: 'inventory',
    tab: 'categories',
    title: 'Categories',
    moduleName: 'Inventory',
    permission: 'CATEGORY_VIEW',
  },
  {
    path: '/inventory/allocation',
    view: 'inventory',
    tab: 'pos-quotas',
    title: 'Inventory Allocation',
    moduleName: 'Inventory',
    permission: 'INVENTORY_VIEW',
  },
  {
    path: '/inventory/pos-quotas',
    view: 'inventory',
    tab: 'pos-quotas',
    title: 'Inventory Allocation',
    moduleName: 'Inventory',
    permission: 'INVENTORY_VIEW',
  },

  // Customers
  {
    path: '/customers/:publicId',
    view: 'customers',
    tab: 'list',
    title: 'Customer Details',
    moduleName: 'Customers',
    permission: 'CUSTOMER_VIEW',
    paramKey: 'publicId',
  },
  {
    path: '/customers',
    view: 'customers',
    tab: 'list',
    title: 'Customer Directory',
    moduleName: 'Customers',
    permission: 'CUSTOMER_VIEW',
  },
  {
    path: '/customers/groups',
    view: 'customers',
    tab: 'groups',
    title: 'Customer Groups',
    moduleName: 'Customers',
    permission: 'CUSTOMER_VIEW',
  },
  {
    path: '/customers/targets',
    view: 'customers',
    tab: 'targets',
    title: 'Customer Ranges & Targets',
    moduleName: 'Customers',
    permission: 'CUSTOMER_TARGET_VIEW',
  },
  {
    path: '/customers/customer-range',
    view: 'customers',
    tab: 'customer-range',
    title: 'Customer Range',
    moduleName: 'Customers',
    permission: 'CUSTOMER_TARGET_VIEW',
  },

  // Purchasing
  {
    path: '/purchasing/orders',
    view: 'purchasing',
    tab: 'purchase-orders',
    title: 'Purchase Orders',
    moduleName: 'Purchasing',
    permission: 'SUPPLIER_VIEW',
  },
  {
    path: '/purchasing/purchase-orders',
    view: 'purchasing',
    tab: 'purchase-orders',
    title: 'Purchase Orders',
    moduleName: 'Purchasing',
    permission: 'SUPPLIER_VIEW',
  },
  {
    path: '/purchasing/suppliers',
    view: 'purchasing',
    tab: 'suppliers',
    title: 'Suppliers Directory',
    moduleName: 'Purchasing',
    permission: 'SUPPLIER_VIEW',
  },
  {
    path: '/purchasing/grn',
    view: 'purchasing',
    tab: 'grn',
    title: 'Goods Received (GRN)',
    moduleName: 'Purchasing',
    permission: 'GRN_VIEW',
  },
  {
    path: '/purchasing/gtn',
    view: 'purchasing',
    tab: 'gtn',
    title: 'Stock Transfers (GTN)',
    moduleName: 'Purchasing',
    permission: 'GTN_VIEW',
  },
  {
    path: '/purchasing/prn',
    view: 'purchasing',
    tab: 'prn',
    title: 'Purchase Returns (PRN)',
    moduleName: 'Purchasing',
    permission: 'PRN_VIEW',
  },

  // Payments
  {
    path: '/payments/advances',
    view: 'payments',
    tab: 'advance-payments',
    title: 'Advance Balance',
    moduleName: 'Payments',
    permission: 'PAYMENT_VIEW',
  },
  {
    path: '/payments/refunds',
    view: 'payments',
    tab: 'refunds',
    title: 'Payment Refunds',
    moduleName: 'Payments',
    permission: 'PAYMENT_VIEW',
  },
  {
    path: '/payments/outstanding',
    view: 'payments',
    tab: 'outstanding-payments',
    title: 'Outstanding Balance',
    moduleName: 'Payments',
    permission: 'PAYMENT_VIEW',
  },
  {
    path: '/payments',
    view: 'payments',
    tab: 'payments',
    title: 'Payments Directory',
    moduleName: 'Payments',
    permission: 'PAYMENT_VIEW',
  },

  // Delivery
  {
    path: '/delivery/trips',
    view: 'delivery',
    tab: 'deliveries',
    title: 'Delivery Trips',
    moduleName: 'Delivery',
    permission: 'DELIVERY_VIEW',
  },
  {
    path: '/delivery/routes',
    view: 'delivery',
    tab: 'routes',
    title: 'Delivery Routes',
    moduleName: 'Delivery',
    permission: 'DELIVERY_VIEW',
  },
  {
    path: '/delivery/vehicles',
    view: 'delivery',
    tab: 'vehicles',
    title: 'Vehicles',
    moduleName: 'Delivery',
    permission: 'DELIVERY_VIEW',
  },

  // Administration (Employees & Roles)
  {
    path: '/employees/pending-approvals',
    view: 'employees',
    tab: 'pending-approvals',
    title: 'Approvals',
    moduleName: 'Employees',
    permission: 'USER_MANAGE',
  },
  {
    path: '/employees/password-resets',
    view: 'employees',
    tab: 'password-resets',
    title: 'Password Reset Requests',
    moduleName: 'Employees',
    permission: 'USER_VIEW',
  },
  {
    path: '/employees/roles',
    view: 'employees',
    tab: 'roles',
    title: 'Role Management',
    moduleName: 'Employees',
    permission: 'ROLE_VIEW',
  },
  {
    path: '/employees',
    view: 'employees',
    tab: 'list',
    title: 'Employee Directory',
    moduleName: 'Employees',
    permission: 'USER_VIEW',
  },
  {
    path: '/employees/list',
    view: 'employees',
    tab: 'list',
    title: 'Employee Directory',
    moduleName: 'Employees',
    permission: 'USER_VIEW',
  },
  // Admin Aliases
  {
    path: '/admin/employees',
    view: 'employees',
    tab: 'list',
    title: 'Employee Directory',
    moduleName: 'Employees',
    permission: 'USER_VIEW',
  },
  {
    path: '/admin/approvals',
    view: 'employees',
    tab: 'pending-approvals',
    title: 'Approvals',
    moduleName: 'Employees',
    permission: 'USER_MANAGE',
  },
  {
    path: '/admin/password-resets',
    view: 'employees',
    tab: 'password-resets',
    title: 'Password Reset Requests',
    moduleName: 'Employees',
    permission: 'USER_VIEW',
  },
  {
    path: '/admin/roles',
    view: 'employees',
    tab: 'roles',
    title: 'Role Management',
    moduleName: 'Employees',
    permission: 'ROLE_VIEW',
  },

  // Utility Pages
  {
    path: '/recycle-bin',
    view: 'recycle-bin',
    tab: '',
    title: 'Recycle Bin',
    moduleName: 'Recycle Bin',
    permission: null,
  },
  {
    path: '/help-support',
    view: 'help-support',
    tab: 'support',
    title: 'Help & Support',
    moduleName: 'Help & Support',
    permission: null,
  },
  {
    path: '/support',
    view: 'help-support',
    tab: 'support',
    title: 'Help & Support',
    moduleName: 'Help & Support',
    permission: null,
  },
];

/**
 * Match a clean URL path against defined routes.
 * Supports path parameter pattern matching (e.g. :publicId).
 */
export function matchRoute(pathname) {
  // Normalize pathname: remove trailing slash (except root)
  const normalizedPath = pathname.length > 1 && pathname.endsWith('/')
    ? pathname.slice(0, -1)
    : (pathname || '/');
  // Retired customer history bookmarks open the directory, not a customer detail lookup.
  const normalized = normalizedPath === '/customers/history' ? '/customers' : normalizedPath;

  // Exact match first
  if (normalized === '/' || normalized === '') {
    return {
      route: ROUTE_DEFINITIONS.find((r) => r.path === '/dashboard'),
      params: {},
    };
  }

  // Phase 1: Test exact static matches first (so /customers/targets beats /customers/:publicId)
  for (const def of ROUTE_DEFINITIONS) {
    if (!def.paramKey && def.path === normalized) {
      return {
        route: def,
        params: {},
      };
    }
  }

  // Phase 2: Test parameterized routes (e.g. /sales/invoices/:publicId, /customers/:publicId)
  for (const def of ROUTE_DEFINITIONS) {
    if (def.paramKey) {
      const basePath = def.path.split('/:' + def.paramKey)[0];
      const regex = new RegExp(`^${basePath}/([^/]+)$`);
      const match = normalized.match(regex);
      if (match) {
        return {
          route: def,
          params: { [def.paramKey]: match[1] },
        };
      }
    }
  }

  return { route: null, params: {} };
}

/**
 * Build a canonical clean URL from view, tab, and optional params.
 */
export function buildUrl(view, tab = '', params = {}) {
  // Check if detail param exists
  if (params?.publicId) {
    if (view === 'invoicing') return `/sales/invoices/${params.publicId}`;
    if (view === 'inventory') return `/inventory/products/${params.publicId}`;
    if (view === 'customers') return `/customers/${params.publicId}`;
  }

  // Exact match by view and tab
  const found = ROUTE_DEFINITIONS.find((r) => !r.paramKey && r.view === view && (r.tab === tab || (!tab && !r.tab)));
  if (found) return found.path;

  // Fallbacks by view
  switch (view) {
    case 'dashboard': return '/dashboard';
    case 'invoicing':
      if (tab === 'pos') return '/sales/pos';
      if (tab === 'hold-bills') return '/sales/held-bills';
      if (tab === 'quotations' || tab === 'quotation') return '/sales/quotations';
      if (tab === 'refunds') return '/sales/returns';
      if (tab === 'performance') return '/sales/performance';
      return '/sales/invoices';
    case 'inventory':
      if (tab === 'products') return '/inventory/products';
      if (tab === 'adjustments') return '/inventory/adjustments';
      if (tab === 'warehouses') return '/inventory/warehouses';
      if (tab === 'brands') return '/inventory/brands';
      if (tab === 'categories') return '/inventory/categories';
      if (tab === 'pos-quotas') return '/inventory/allocation';
      return '/inventory/balances';
    case 'customers':
      if (tab === 'groups') return '/customers/groups';
      if (tab === 'targets') return '/customers/targets';
      if (tab === 'customer-range') return '/customers/customer-range';
      return '/customers';
    case 'purchasing':
      if (tab === 'grn') return '/purchasing/grn';
      if (tab === 'gtn') return '/purchasing/gtn';
      if (tab === 'prn') return '/purchasing/prn';
      if (tab === 'purchase-orders') return '/purchasing/orders';
      return '/purchasing/suppliers';
    case 'payments':
      if (tab === 'advance-payments') return '/payments/advances';
      if (tab === 'refunds') return '/payments/refunds';
      if (tab === 'outstanding-payments') return '/payments/outstanding';
      return '/payments';
    case 'delivery':
      if (tab === 'routes') return '/delivery/routes';
      if (tab === 'vehicles') return '/delivery/vehicles';
      return '/delivery/trips';
    case 'employees':
      if (tab === 'pending-approvals') return '/employees/pending-approvals';
      if (tab === 'password-resets') return '/employees/password-resets';
      if (tab === 'roles') return '/employees/roles';
      return '/employees';
    case 'reports':
      if (tab === 'day-summary') return '/reports/day-summary';
      if (tab === 'user-performance') return '/reports/user-performance';
      if (tab === 'warehouse-reviewed') return '/reports/warehouse-reviewed';
      if (tab === 'sales') return '/reports/sales';
      if (tab === 'sales-returns') return '/reports/sales-returns';
      if (tab === 'discounts') return '/reports/discounts';
      if (tab === 'delivery') return '/reports/delivery';
      if (tab === 'outstanding') return '/reports/outstanding';
      if (tab === 'advance') return '/reports/advance';
      if (tab === 'inventory') return '/reports/inventory';
      if (tab === 'purchasing') return '/reports/purchasing';
      return '/reports';
    case 'profile': return '/profile';
    case 'recycle-bin': return '/recycle-bin';
    case 'help-support': return '/help-support';
    case 'login': return '/login';
    case 'signup': return '/signup';
    default:
      return '/dashboard';
  }
}

/**
 * Resolve legacy hash strings to their canonical clean URL counterpart.
 * Supports #view=invoicing&tab=sales, #pos, #products, #customers, etc.
 */
export function resolveLegacyHash(hash) {
  if (!hash || hash === '#' || hash === '') return null;

  const cleanHash = hash.startsWith('#') ? hash.slice(1) : hash;
  
  // Format 1: #view=...&tab=...
  if (cleanHash.includes('view=') || cleanHash.includes('tab=')) {
    const params = new URLSearchParams(cleanHash);
    const view = params.get('view') || 'dashboard';
    const tab = params.get('tab') || '';
    return buildUrl(view, tab);
  }

  // Format 2: Direct hash slugs (#pos, #held-bills, #grn, etc.)
  const directMap = {
    dashboard: '/dashboard',
    pos: '/sales/pos',
    sales: '/sales/invoices',
    invoices: '/sales/invoices',
    'hold-bills': '/sales/held-bills',
    'held-bills': '/sales/held-bills',
    quotations: '/sales/quotations',
    quotation: '/sales/quotations',
    refunds: '/sales/returns',
    'sales-returns': '/sales/returns',
    inventory: '/inventory/balances',
    'inventory-list': '/inventory/balances',
    products: '/inventory/products',
    warehouses: '/inventory/warehouses',
    brands: '/inventory/brands',
    categories: '/inventory/categories',
    adjustments: '/inventory/adjustments',
    'pos-quotas': '/inventory/allocation',
    allocation: '/inventory/allocation',
    customers: '/customers',
    'customer-groups': '/customers/groups',
    targets: '/customers/targets',
    purchasing: '/purchasing/suppliers',
    suppliers: '/purchasing/suppliers',
    grn: '/purchasing/grn',
    gtn: '/purchasing/gtn',
    prn: '/purchasing/prn',
    'purchase-orders': '/purchasing/orders',
    payments: '/payments',
    'advance-payments': '/payments/advances',
    'outstanding-payments': '/payments/outstanding',
    delivery: '/delivery/trips',
    deliveries: '/delivery/trips',
    routes: '/delivery/routes',
    vehicles: '/delivery/vehicles',
    employees: '/employees',
    roles: '/employees/roles',
    'pending-approvals': '/employees/pending-approvals',
    'password-resets': '/employees/password-resets',
    'password-reset-requests': '/employees/password-resets',
    performance: '/sales/performance',
    'staff-performance': '/sales/performance',
    reports: '/reports',
    'day-summary': '/reports/day-summary',
    profile: '/profile',
    'recycle-bin': '/recycle-bin',
    'help-support': '/help-support',
  };

  return directMap[cleanHash] || null;
}
