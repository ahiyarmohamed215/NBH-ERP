import React from 'react';
import { useRouter } from '../router/RouterContext';
import { ChevronRight, Home } from 'lucide-react';

export default function Breadcrumbs() {
  const { currentRoute, routeParams, navigate, isPosMode, documentLabel } = useRouter();

  // Do not render breadcrumbs in POS mode or if no route matched
  if (isPosMode || !currentRoute || currentRoute.view === 'login' || currentRoute.view === 'signup') {
    return null;
  }

  // Dashboard has no parent breadcrumb
  if (currentRoute.view === 'dashboard') {
    return null;
  }

  const items = [
    { label: 'Dashboard', path: '/dashboard', icon: Home },
  ];

  if (currentRoute.moduleName && currentRoute.moduleName !== 'Dashboard') {
    // Determine base module link
    let moduleBasePath = '/dashboard';
    switch (currentRoute.view) {
      case 'invoicing': moduleBasePath = '/sales/invoices'; break;
      case 'inventory': moduleBasePath = '/inventory/products'; break;
      case 'customers': moduleBasePath = '/customers'; break;
      case 'purchasing': moduleBasePath = '/purchasing/suppliers'; break;
      case 'payments': moduleBasePath = '/payments'; break;
      case 'delivery': moduleBasePath = '/delivery/trips'; break;
      case 'reports': moduleBasePath = '/reports/sales'; break;
      case 'employees': moduleBasePath = '/employees'; break;
      case 'profile': moduleBasePath = '/profile'; break;
      case 'recycle-bin': moduleBasePath = '/recycle-bin'; break;
      case 'help-support': moduleBasePath = '/help-support'; break;
      default: moduleBasePath = currentRoute.path;
    }

    items.push({
      label: currentRoute.moduleName,
      path: moduleBasePath,
    });
  }

  // Add specific tab / page
  if (currentRoute.title && currentRoute.title !== currentRoute.moduleName) {
    items.push({
      label: currentRoute.title,
      path: currentRoute.path,
    });
  }

  // If viewing a specific record with publicId, display human-readable business number if available
  if (routeParams?.publicId) {
    items.push({
      label: documentLabel || routeParams.publicId,
      path: currentRoute.path.replace(':publicId', routeParams.publicId),
      isCurrent: true,
    });
  } else if (items.length > 0) {
    items[items.length - 1].isCurrent = true;
  }

  return (
    <nav
      aria-label="Breadcrumb"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        fontSize: '0.80rem',
        color: '#64748b',
        padding: '8px 24px 0 24px',
        backgroundColor: '#f8fafc',
        flexShrink: 0,
      }}
    >
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        const Icon = item.icon;

        return (
          <React.Fragment key={item.path + idx}>
            {idx > 0 && (
              <ChevronRight size={13} style={{ color: '#cbd5e1', flexShrink: 0 }} />
            )}
            {isLast ? (
              <span
                style={{
                  fontWeight: 600,
                  color: '#0f172a',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
                aria-current="page"
              >
                {Icon && <Icon size={13} />}
                {item.label}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => navigate(item.path)}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  margin: 0,
                  color: '#64748b',
                  fontSize: 'inherit',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  textDecoration: 'none',
                  transition: 'color 0.15s ease',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.color = '#0284c7')}
                onMouseLeave={(e) => (e.currentTarget.style.color = '#64748b')}
              >
                {Icon && <Icon size={13} />}
                {item.label}
              </button>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}
