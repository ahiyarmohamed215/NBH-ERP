const names=values=>(values || []).map(value=>String(typeof value==='string'?value:value?.name || '').trim().toUpperCase()).filter(Boolean);
export const permissionNames=user=>names(user?.permissions);
export const roleNames=user=>names(user?.roles);
export const isAdministrator=user=>Boolean(user && roleNames(user).some(role=>['ROLE_ADMIN','ROLE_SUPER_ADMIN','SUPER_ADMIN','ADMIN','ADMINISTRATOR'].includes(role)));

// A module's write permission includes reading its own records, never unrelated modules.
const readAliases={
  DASHBOARD_ADMIN_VIEW:['DASHBOARD_VIEW'],
  DASHBOARD_VIEW:['DASHBOARD_ADMIN_VIEW'],
  USER_VIEW:['USER_MANAGE','USER_CREATE','USER_EDIT','USER_DELETE'],
  ROLE_VIEW:['ROLE_MANAGE','ROLE_CREATE','ROLE_EDIT','ROLE_DELETE','USER_MANAGE'],
  PRODUCT_VIEW:['PRODUCT_MANAGE','PRODUCT_CREATE','PRODUCT_EDIT','PRODUCT_DELETE'],
  BRAND_VIEW:['BRAND_MANAGE','BRAND_CREATE','BRAND_EDIT','BRAND_DELETE','PRODUCT_MANAGE'],
  CATEGORY_VIEW:['CATEGORY_MANAGE','CATEGORY_CREATE','CATEGORY_EDIT','CATEGORY_DELETE','PRODUCT_MANAGE'],
  WAREHOUSE_VIEW:['WAREHOUSE_MANAGE','WAREHOUSE_CREATE','WAREHOUSE_EDIT','WAREHOUSE_DELETE'],
  SUPPLIER_VIEW:['SUPPLIER_MANAGE','SUPPLIER_CREATE','SUPPLIER_EDIT','SUPPLIER_DELETE','PURCHASE_MANAGE'],
  CUSTOMER_VIEW:['CUSTOMER_MANAGE','CUSTOMER_CREATE','CUSTOMER_EDIT','CUSTOMER_DELETE'],
  CUSTOMER_TARGET_VIEW:['CUSTOMER_TARGET_MANAGE','CUSTOMER_TARGET_CREATE','CUSTOMER_TARGET_EDIT','CUSTOMER_TARGET_DELETE','CUSTOMER_MANAGE'],
  INVENTORY_VIEW:['INVENTORY_MANAGE','INVENTORY_ADJUST','INVENTORY_CREATE','INVENTORY_EDIT','INVENTORY_DELETE'],
  GRN_VIEW:['GRN_PROCESS','GRN_CREATE','GRN_EDIT','GRN_DELETE'],
  GTN_VIEW:['GTN_PROCESS','GTN_CREATE','GTN_EDIT','GTN_DELETE'],
  PRN_VIEW:['PRN_PROCESS','PRN_CREATE','PRN_EDIT','PRN_DELETE'],
  SALES_VIEW:['SALES_VIEW_ALL','SALES_CREATE','SALES_EDIT','SALES_DELETE','SALES_VOID'],
  ONHOLD_VIEW:['ONHOLD_CREATE','ONHOLD_EDIT','ONHOLD_DELETE','SALES_CREATE','SALES_EDIT'],
  SALES_RETURN_VIEW:['SALES_RETURN','SALES_RETURN_CREATE','SALES_RETURN_EDIT','SALES_RETURN_DELETE'],
  QUOTATION_VIEW:['QUOTATION_MANAGE','QUOTATION_CREATE','QUOTATION_EDIT','QUOTATION_DELETE'],
  SALES_PERFORMANCE_VIEW:['SALES_VIEW_ALL'],
  PAYMENT_VIEW:['PAYMENT_CREATE','PAYMENT_EDIT','PAYMENT_DELETE'],
  DELIVERY_VIEW:['DELIVERY_MANAGE','DELIVERY_CREATE','DELIVERY_EDIT','DELIVERY_DELETE'],
};

export function hasPermission(user,permission){
  if(isAdministrator(user))return true;
  const granted=permissionNames(user);
  return [permission,...(readAliases[permission] || [])].some(name=>granted.includes(name));
}

export function getAssignedDashboards(user){
  if(!user)return [];
  if(isAdministrator(user))return ['ADMIN','POS','STAFF'];
  const granted=permissionNames(user);
  const dashboards=[];
  if(granted.includes('DASHBOARD_ADMIN_VIEW') || granted.includes('DASHBOARD_VIEW'))dashboards.push('ADMIN');
  if(granted.includes('DASHBOARD_POS_VIEW'))dashboards.push('POS');
  if(granted.includes('DASHBOARD_STAFF_VIEW'))dashboards.push('STAFF');
  return dashboards;
}

export const DEFAULT_MODULE_TABS={
  inventory:'inventory-list',
  purchasing:'suppliers',
  invoicing:'sales',
  customers:'list',
  employees:'list',
  delivery:'deliveries',
  payments:'payments',
  reports:'',
  'help-support':'support',
};

export const moduleTabs={
  dashboard:{'':['DASHBOARD_ADMIN_VIEW','DASHBOARD_POS_VIEW','DASHBOARD_STAFF_VIEW','DASHBOARD_VIEW']},
  customers:{list:['CUSTOMER_VIEW'],groups:['CUSTOMER_VIEW'],targets:['CUSTOMER_TARGET_VIEW'],'customer-range':['CUSTOMER_TARGET_VIEW']},
  employees:{list:['USER_VIEW'],'pending-approvals':['USER_MANAGE','USER_EDIT'],'password-resets':['USER_VIEW'],roles:['ROLE_VIEW']},
  inventory:{'inventory-list':['INVENTORY_VIEW'],adjustments:['INVENTORY_VIEW','INVENTORY_ADJUST'],'pos-quotas':['INVENTORY_VIEW'],products:['PRODUCT_VIEW'],warehouses:['WAREHOUSE_VIEW'],brands:['BRAND_VIEW','PRODUCT_VIEW'],categories:['CATEGORY_VIEW','PRODUCT_VIEW']},
  purchasing:{suppliers:['SUPPLIER_VIEW'],grn:['GRN_VIEW'],gtn:['GTN_VIEW'],prn:['PRN_VIEW'],'purchase-orders':['SUPPLIER_VIEW','SUPPLIER_MANAGE','PURCHASE_MANAGE']},
  invoicing:{
    sales:['SALES_VIEW'],
    'hold-bills':['ONHOLD_VIEW'],
    refunds:['SALES_RETURN_VIEW'],
    quotations:['QUOTATION_VIEW'],
    performance:['SALES_PERFORMANCE_VIEW'],
    pos:['ONHOLD_CREATE','SALES_CREATE'],
  },
  payments:{payments:['PAYMENT_VIEW'],'advance-payments':['PAYMENT_VIEW'],refunds:['PAYMENT_VIEW'],'outstanding-payments':['PAYMENT_VIEW','SALES_VIEW','PAYMENT_CREATE']},
  delivery:{deliveries:['DELIVERY_VIEW'],routes:['DELIVERY_VIEW'],vehicles:['DELIVERY_VIEW']},
  reports:{
    '':['REPORT_VIEW'],
    'day-summary':['REPORT_VIEW'],
    'user-performance':['REPORT_VIEW'],
    'warehouse-reviewed':['REPORT_VIEW'],
    sales:['REPORT_VIEW'],
    'sales-returns':['REPORT_VIEW'],
    discounts:['REPORT_VIEW'],
    delivery:['REPORT_VIEW'],
    outstanding:['REPORT_VIEW'],
    advance:['REPORT_VIEW'],
    inventory:['REPORT_VIEW'],
    purchasing:['REPORT_VIEW'],
  },
};

export const isKnownModuleTab=(module,tab)=>Boolean(module && tab && Object.prototype.hasOwnProperty.call(moduleTabs[module] || {}, tab));
export const canAccessTab=(user,module,tab)=>(moduleTabs[module]?.[tab] || []).some(permission=>hasPermission(user,permission));
export const canAccessModule=(user,module)=>Object.keys(moduleTabs[module] || {}).some(tab=>canAccessTab(user,module,tab));

export function resolveModuleTab(user,module,requested,fallback){
  if(canAccessTab(user,module,requested))return requested;
  if(canAccessTab(user,module,fallback))return fallback;
  return Object.keys(moduleTabs[module] || {}).find(tab=>canAccessTab(user,module,tab)) ?? null;
}

const ACTION_PERMISSION_MATRIX={
  sales:{
    view:['SALES_VIEW','SALES_VIEW_ALL','SALES_CREATE','SALES_EDIT','SALES_DELETE','SALES_VOID'],
    create:['SALES_CREATE'],
    edit:['SALES_EDIT'],
    delete:['SALES_DELETE','SALES_VOID'],
  },
  onhold:{
    view:['ONHOLD_VIEW','ONHOLD_CREATE','ONHOLD_EDIT','ONHOLD_DELETE','SALES_CREATE','SALES_EDIT'],
    create:['ONHOLD_CREATE','SALES_CREATE'],
    edit:['ONHOLD_EDIT','SALES_EDIT'],
    delete:['ONHOLD_DELETE','SALES_DELETE','SALES_VOID'],
  },
  pos:{
    view:['ONHOLD_CREATE','SALES_CREATE'],
    create:['ONHOLD_CREATE','SALES_CREATE'],
    edit:['ONHOLD_EDIT','SALES_EDIT'],
    delete:['ONHOLD_DELETE','SALES_DELETE'],
  },
  'sales-returns':{
    view:['SALES_RETURN_VIEW','SALES_RETURN','SALES_RETURN_CREATE','SALES_RETURN_EDIT','SALES_RETURN_DELETE'],
    create:['SALES_RETURN_CREATE','SALES_RETURN'],
    edit:['SALES_RETURN_EDIT','SALES_RETURN'],
    delete:['SALES_RETURN_DELETE','SALES_RETURN','SALES_VOID'],
  },
  quotations:{
    view:['QUOTATION_VIEW','QUOTATION_MANAGE','QUOTATION_CREATE','QUOTATION_EDIT','QUOTATION_DELETE'],
    create:['QUOTATION_CREATE','QUOTATION_MANAGE'],
    edit:['QUOTATION_EDIT','QUOTATION_MANAGE'],
    delete:['QUOTATION_DELETE','QUOTATION_MANAGE'],
  },
  performance:{
    view:['SALES_PERFORMANCE_VIEW','SALES_VIEW_ALL'],
    create:[],
    edit:[],
    delete:[],
  },
  customers:{
    view:['CUSTOMER_VIEW','CUSTOMER_MANAGE','CUSTOMER_CREATE','CUSTOMER_EDIT','CUSTOMER_DELETE'],
    create:['CUSTOMER_CREATE','CUSTOMER_MANAGE'],
    edit:['CUSTOMER_EDIT','CUSTOMER_MANAGE'],
    delete:['CUSTOMER_DELETE','CUSTOMER_MANAGE'],
  },
  'customer-targets':{
    view:['CUSTOMER_TARGET_VIEW','CUSTOMER_TARGET_MANAGE','CUSTOMER_MANAGE'],
    create:['CUSTOMER_TARGET_CREATE','CUSTOMER_TARGET_MANAGE','CUSTOMER_MANAGE'],
    edit:['CUSTOMER_TARGET_EDIT','CUSTOMER_TARGET_MANAGE','CUSTOMER_MANAGE'],
    delete:['CUSTOMER_TARGET_DELETE','CUSTOMER_TARGET_MANAGE','CUSTOMER_MANAGE'],
  },
  employees:{
    view:['USER_VIEW','USER_MANAGE','USER_CREATE','USER_EDIT','USER_DELETE'],
    create:['USER_CREATE','USER_MANAGE'],
    edit:['USER_EDIT','USER_MANAGE'],
    delete:['USER_DELETE','USER_MANAGE'],
  },
  roles:{
    view:['ROLE_VIEW','ROLE_MANAGE','ROLE_CREATE','ROLE_EDIT','ROLE_DELETE','USER_MANAGE'],
    create:['ROLE_CREATE','ROLE_MANAGE','USER_MANAGE'],
    edit:['ROLE_EDIT','ROLE_MANAGE','USER_MANAGE'],
    delete:['ROLE_DELETE','ROLE_MANAGE','USER_MANAGE'],
  },
  inventory:{
    view:['INVENTORY_VIEW','INVENTORY_MANAGE','INVENTORY_ADJUST','INVENTORY_CREATE','INVENTORY_EDIT','INVENTORY_DELETE'],
    create:['INVENTORY_CREATE','INVENTORY_ADJUST','INVENTORY_MANAGE'],
    edit:['INVENTORY_EDIT','INVENTORY_ADJUST','INVENTORY_MANAGE'],
    delete:['INVENTORY_DELETE','INVENTORY_ADJUST','INVENTORY_MANAGE'],
  },
  products:{
    view:['PRODUCT_VIEW','PRODUCT_MANAGE','PRODUCT_CREATE','PRODUCT_EDIT','PRODUCT_DELETE'],
    create:['PRODUCT_CREATE','PRODUCT_MANAGE'],
    edit:['PRODUCT_EDIT','PRODUCT_MANAGE'],
    delete:['PRODUCT_DELETE','PRODUCT_MANAGE'],
  },
  warehouses:{
    view:['WAREHOUSE_VIEW','WAREHOUSE_MANAGE','WAREHOUSE_CREATE','WAREHOUSE_EDIT','WAREHOUSE_DELETE'],
    create:['WAREHOUSE_CREATE','WAREHOUSE_MANAGE'],
    edit:['WAREHOUSE_EDIT','WAREHOUSE_MANAGE'],
    delete:['WAREHOUSE_DELETE','WAREHOUSE_MANAGE'],
  },
  brands:{
    view:['BRAND_VIEW','BRAND_MANAGE','PRODUCT_VIEW','PRODUCT_MANAGE'],
    create:['BRAND_CREATE','BRAND_MANAGE','PRODUCT_MANAGE'],
    edit:['BRAND_EDIT','BRAND_MANAGE','PRODUCT_MANAGE'],
    delete:['BRAND_DELETE','BRAND_MANAGE','PRODUCT_MANAGE'],
  },
  categories:{
    view:['CATEGORY_VIEW','CATEGORY_MANAGE','PRODUCT_VIEW','PRODUCT_MANAGE'],
    create:['CATEGORY_CREATE','CATEGORY_MANAGE','PRODUCT_MANAGE'],
    edit:['CATEGORY_EDIT','CATEGORY_MANAGE','PRODUCT_MANAGE'],
    delete:['CATEGORY_DELETE','CATEGORY_MANAGE','PRODUCT_MANAGE'],
  },
  suppliers:{
    view:['SUPPLIER_VIEW','SUPPLIER_MANAGE','SUPPLIER_CREATE','SUPPLIER_EDIT','SUPPLIER_DELETE'],
    create:['SUPPLIER_CREATE','SUPPLIER_MANAGE'],
    edit:['SUPPLIER_EDIT','SUPPLIER_MANAGE'],
    delete:['SUPPLIER_DELETE','SUPPLIER_MANAGE'],
  },
  grn:{
    view:['GRN_VIEW','GRN_PROCESS','GRN_CREATE','GRN_EDIT','GRN_DELETE'],
    create:['GRN_CREATE','GRN_PROCESS'],
    edit:['GRN_EDIT','GRN_PROCESS'],
    delete:['GRN_DELETE','GRN_PROCESS'],
  },
  gtn:{
    view:['GTN_VIEW','GTN_PROCESS','GTN_CREATE','GTN_EDIT','GTN_DELETE'],
    create:['GTN_CREATE','GTN_PROCESS'],
    edit:['GTN_EDIT','GTN_PROCESS'],
    delete:['GTN_DELETE','GTN_PROCESS'],
  },
  prn:{
    view:['PRN_VIEW','PRN_PROCESS','PRN_CREATE','PRN_EDIT','PRN_DELETE'],
    create:['PRN_CREATE','PRN_PROCESS'],
    edit:['PRN_EDIT','PRN_PROCESS'],
    delete:['PRN_DELETE','PRN_PROCESS'],
  },
  payments:{
    view:['PAYMENT_VIEW','PAYMENT_CREATE','PAYMENT_EDIT','PAYMENT_DELETE'],
    create:['PAYMENT_CREATE'],
    edit:['PAYMENT_EDIT','PAYMENT_CREATE'],
    delete:['PAYMENT_DELETE','SALES_VOID'],
  },
  delivery:{
    view:['DELIVERY_VIEW','DELIVERY_MANAGE','DELIVERY_CREATE','DELIVERY_EDIT','DELIVERY_DELETE'],
    create:['DELIVERY_CREATE','DELIVERY_MANAGE'],
    edit:['DELIVERY_EDIT','DELIVERY_MANAGE'],
    delete:['DELIVERY_DELETE','DELIVERY_MANAGE'],
  },
};

export function canPerformAction(user,resource,action='view'){
  if(!user)return false;
  if(isAdministrator(user))return true;
  const key=String(resource || '').trim().toLowerCase();
  const act=String(action || 'view').trim().toLowerCase();
  const allowedPerms=ACTION_PERMISSION_MATRIX[key]?.[act] || [];
  if(!allowedPerms.length)return false;
  const granted=permissionNames(user);
  return allowedPerms.some(perm=>granted.includes(perm));
}

export function canWriteTab(user,module,tab){
  const writes={
    customers:{
      targets:['CUSTOMER_TARGET_MANAGE','CUSTOMER_TARGET_CREATE','CUSTOMER_TARGET_EDIT','CUSTOMER_TARGET_DELETE','CUSTOMER_MANAGE'],
      'customer-range':['CUSTOMER_TARGET_MANAGE','CUSTOMER_TARGET_CREATE','CUSTOMER_TARGET_EDIT','CUSTOMER_TARGET_DELETE','CUSTOMER_MANAGE'],
      '*':['CUSTOMER_MANAGE','CUSTOMER_CREATE','CUSTOMER_EDIT','CUSTOMER_DELETE'],
    },
    employees:{
      roles:['ROLE_MANAGE','ROLE_CREATE','ROLE_EDIT','ROLE_DELETE','USER_MANAGE'],
      '*':['USER_MANAGE','USER_CREATE','USER_EDIT','USER_DELETE'],
    },
    inventory:{
      'inventory-list':['INVENTORY_ADJUST','INVENTORY_CREATE','INVENTORY_EDIT','INVENTORY_DELETE','INVENTORY_MANAGE'],
      adjustments:['INVENTORY_ADJUST','INVENTORY_CREATE','INVENTORY_EDIT','INVENTORY_DELETE','INVENTORY_MANAGE'],
      'pos-quotas':['INVENTORY_MANAGE','INVENTORY_CREATE','INVENTORY_EDIT','INVENTORY_DELETE'],
      products:['PRODUCT_MANAGE','PRODUCT_CREATE','PRODUCT_EDIT','PRODUCT_DELETE'],
      warehouses:['WAREHOUSE_MANAGE','WAREHOUSE_CREATE','WAREHOUSE_EDIT','WAREHOUSE_DELETE'],
      brands:['BRAND_MANAGE','BRAND_CREATE','BRAND_EDIT','BRAND_DELETE','PRODUCT_MANAGE'],
      categories:['CATEGORY_MANAGE','CATEGORY_CREATE','CATEGORY_EDIT','CATEGORY_DELETE','PRODUCT_MANAGE'],
    },
    purchasing:{
      suppliers:['SUPPLIER_MANAGE','SUPPLIER_CREATE','SUPPLIER_EDIT','SUPPLIER_DELETE'],
      grn:['GRN_PROCESS','GRN_CREATE','GRN_EDIT','GRN_DELETE'],
      gtn:['GTN_PROCESS','GTN_CREATE','GTN_EDIT','GTN_DELETE'],
      prn:['PRN_PROCESS','PRN_CREATE','PRN_EDIT','PRN_DELETE'],
      'purchase-orders':['SUPPLIER_MANAGE','SUPPLIER_CREATE','SUPPLIER_EDIT','PURCHASE_MANAGE'],
    },
    invoicing:{
      sales:['SALES_CREATE','SALES_EDIT','SALES_DELETE','SALES_VOID'],
      'hold-bills':['ONHOLD_CREATE','ONHOLD_EDIT','ONHOLD_DELETE','SALES_CREATE','SALES_EDIT'],
      quotations:['QUOTATION_MANAGE','QUOTATION_CREATE','QUOTATION_EDIT','QUOTATION_DELETE'],
      refunds:['SALES_RETURN','SALES_RETURN_CREATE','SALES_RETURN_EDIT','SALES_RETURN_DELETE'],
      performance:[],
      '*':['SALES_CREATE'],
    },
    delivery:{'*':['DELIVERY_MANAGE','DELIVERY_CREATE','DELIVERY_EDIT','DELIVERY_DELETE']},
    payments:{'*':['PAYMENT_CREATE','PAYMENT_EDIT','PAYMENT_DELETE']},
  };
  const perms=writes[module]?.[tab] ?? writes[module]?.['*'] ?? [];
  return perms.some(permission=>hasPermission(user,permission));
}
