import React from 'react';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import './NoPermissionState.css';

/**
 * Standard ERP inline "No Permission" state shown inside any restricted module or sub-tab
 * while keeping the sidebar and module tab bar visible so users can navigate freely.
 */
export default function NoPermissionState({
  title = 'No Permission',
  pageName = '',
  message = '',
  permission = '',
  onGoHome,
  homeLabel = 'Back to Dashboard',
}) {
  const resolvedMessage =
    message ||
    (pageName
      ? `You do not have permission to view ${pageName}. Contact your administrator to update your role permissions.`
      : 'You do not have permission to view this page. Contact your administrator to update your role permissions.');

  return (
    <section className="erp-no-permission-page" aria-label="No Permission">
      <div className="erp-no-permission-card">
        <div className="erp-no-permission-icon" aria-hidden="true">
          <ShieldAlert size={28} />
        </div>
        <h2 className="erp-no-permission-title">{title}</h2>
        <p className="erp-no-permission-message">{resolvedMessage}</p>
        {permission && (
          <div className="erp-no-permission-permission">
            Required permission: <code>{permission}</code>
          </div>
        )}
        {onGoHome && (
          <button
            type="button"
            className="erp-no-permission-home-btn"
            onClick={onGoHome}
          >
            <ArrowLeft size={15} /> {homeLabel}
          </button>
        )}
      </div>
    </section>
  );
}
