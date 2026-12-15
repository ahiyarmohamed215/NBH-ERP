import React from 'react';
import {Edit2,Ban,CheckCircle,Trash2} from 'lucide-react';
import { usePermissionGuard } from '../context/PermissionGuardContext';
import './RecordActions.css';

export default function RecordActions({
  name,
  status,
  canManage,
  canEdit,
  canDelete,
  moduleName,
  editPermission,
  deletePermission,
  onEdit,
  onStatusChange,
  onDelete,
  disabled=false,
  activationDisabled=false,
  showStatusChange=true,
  compact=false,
  className='',
  editAriaLabel,
  editLabel,
  editIcon,
}) {
  const { guardAction } = usePermissionGuard();
  const effectiveCanEdit = canEdit !== undefined ? canEdit : Boolean(canManage);
  const effectiveCanDelete = canDelete !== undefined ? canDelete : Boolean(canManage);
  const showBar = canManage || canEdit !== undefined || canDelete !== undefined;
  if (!showBar) return null;

  const targetModule = moduleName || `${name}s`;

  return (
    <div className={`purchase-inspection-detail-actions record-actions ${className}`} aria-label={`${name} management actions`}>
      {onEdit && (
        <button
          type="button"
          className={`btn btn-glass erp-button${editLabel ? ' employee-approvals-review-button' : ''}${!effectiveCanEdit ? ' erp-action-restricted' : ''}`}
          aria-label={editAriaLabel || (editLabel ? editLabel : `Edit ${name}`)}
          aria-disabled={!effectiveCanEdit || undefined}
          disabled={disabled}
          onClick={() => guardAction(effectiveCanEdit, { action: `edit ${name.toLowerCase()}`, moduleName: targetModule, permission: editPermission }, onEdit)}
        >
          {editIcon || <Edit2 size={14}/>} {editLabel || `Edit ${compact?'':name}`}
        </button>
      )}
      {showStatusChange && onStatusChange && (
        status === 'ACTIVE' ? (
          <button
            type="button"
            className={`btn btn-glass erp-button purchase-inspection-warning${!effectiveCanEdit ? ' erp-action-restricted' : ''}`}
            aria-label={`Deactivate ${name}`}
            aria-disabled={!effectiveCanEdit || undefined}
            disabled={disabled}
            onClick={() => guardAction(effectiveCanEdit, { action: `deactivate ${name.toLowerCase()}`, moduleName: targetModule, permission: editPermission }, () => onStatusChange('INACTIVE'))}
          >
            <Ban size={14}/> Deactivate {compact?'':name}
          </button>
        ) : (
          <button
            type="button"
            className={`btn btn-glass erp-button purchase-inspection-success${!effectiveCanEdit ? ' erp-action-restricted' : ''}`}
            aria-label={`${status==='INACTIVE'?'Reactivate':'Activate'} ${name}`}
            aria-disabled={!effectiveCanEdit || undefined}
            disabled={disabled || activationDisabled}
            onClick={() => guardAction(effectiveCanEdit, { action: `${status==='INACTIVE'?'reactivate':'activate'} ${name.toLowerCase()}`, moduleName: targetModule, permission: editPermission }, () => onStatusChange('ACTIVE'))}
          >
            <CheckCircle size={14}/> {status==='INACTIVE'?'Reactivate':'Activate'} {compact?'':name}
          </button>
        )
      )}
      {onDelete && (
        <button
          type="button"
          className={`btn btn-glass erp-button purchase-inspection-danger${!effectiveCanDelete ? ' erp-action-restricted' : ''}`}
          aria-label={`Delete ${name}`}
          aria-disabled={!effectiveCanDelete || undefined}
          disabled={disabled}
          onClick={() => guardAction(effectiveCanDelete, { action: `delete ${name.toLowerCase()}`, moduleName: targetModule, permission: deletePermission }, onDelete)}
        >
          <Trash2 size={14}/> Delete {compact?'':name}
        </button>
      )}
    </div>
  );
}
