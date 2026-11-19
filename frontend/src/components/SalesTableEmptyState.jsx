import React from 'react';
import { FileText } from 'lucide-react';
import './SalesTableEmptyState.css';

export default function SalesTableEmptyState({
  colSpan,
  title,
  description,
  className,
  icon: Icon = FileText,
  badge,
  action,
  children,
}) {
  return (
    <tr className="sales-table-empty-row">
      <td colSpan={colSpan} className={`erp-table-cell sales-table-empty-cell ${className || ''}`}>
        <div className="sales-table-empty" role="status">
          {badge && <div className="sales-table-empty-badge-wrap">{badge}</div>}
          <span className="sales-table-empty-symbol" aria-hidden="true">
            <Icon size={24} strokeWidth={1.6} />
          </span>
          <strong>{title}</strong>
          {description && <p>{description}</p>}
          {action && <div className="sales-table-empty-action-wrap">{action}</div>}
          {children}
        </div>
      </td>
    </tr>
  );
}
