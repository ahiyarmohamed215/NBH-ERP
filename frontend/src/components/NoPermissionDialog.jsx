import React, { useEffect, useRef } from 'react';
import { ShieldAlert } from 'lucide-react';
import './NoPermissionDialog.css';

/**
 * Standard ERP "No Permission" modal using the native <dialog> element (showModal()).
 * Renders when a user clicks an action (Create, Edit, Delete, etc.) they lack permission for.
 */
export default function NoPermissionDialog({ open, title, message, action, moduleName, permission, onClose }) {
  const dialogRef = useRef(null);
  const pointerDownOnBackdrop = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      }
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [open]);

  const handleClose = () => {
    onClose?.();
  };

  // Fallback for browsers without native closedby="any" support
  const handlePointerDown = (event) => {
    pointerDownOnBackdrop.current = event.target === dialogRef.current;
  };

  const handlePointerUp = (event) => {
    if (pointerDownOnBackdrop.current && event.target === dialogRef.current) {
      const dialog = dialogRef.current;
      if (dialog && typeof dialog.close === 'function') {
        dialog.close('dismiss');
      } else {
        handleClose();
      }
    }
    pointerDownOnBackdrop.current = false;
  };

  const resolvedTitle = title || 'No Permission';
  const resolvedMessage =
    message ||
    (action && moduleName
      ? `You do not have permission to ${action} in ${moduleName}. Please contact an administrator to update your role permissions.`
      : action
        ? `You do not have permission to ${action}. Please contact an administrator to update your role permissions.`
        : 'You do not have permission to perform this action. Please contact an administrator to update your role permissions.');

  return (
    <dialog
      ref={dialogRef}
      className="erp-no-permission-dialog"
      closedby="any"
      aria-labelledby="erp-no-permission-title"
      onClose={handleClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      <div className="erp-no-permission-dialog-content">
        <div className="erp-no-permission-dialog-icon" aria-hidden="true">
          <ShieldAlert size={24} />
        </div>
        <h1 id="erp-no-permission-title" className="erp-no-permission-dialog-title">
          {resolvedTitle}
        </h1>
        <p className="erp-no-permission-dialog-message">{resolvedMessage}</p>
        {permission && (
          <div className="erp-no-permission-dialog-badge">
            Required permission: <code>{permission}</code>
          </div>
        )}
        <div className="erp-no-permission-dialog-actions">
          <button
            type="button"
            className="erp-no-permission-dialog-btn"
            autoFocus
            onClick={() => {
              const dialog = dialogRef.current;
              if (dialog && typeof dialog.close === 'function' && dialog.open) {
                dialog.close('ok');
              } else {
                handleClose();
              }
            }}
          >
            OK
          </button>
        </div>
      </div>
    </dialog>
  );
}
