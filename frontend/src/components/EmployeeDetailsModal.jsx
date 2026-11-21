import React from 'react';
import { UserCheck } from 'lucide-react';
import RecordDetailsModal from './RecordDetailsModal';
import RecordActions from './RecordActions';
import { staffCode } from '../utils/staffCode';
import './SupplierDetailsModal.css';

export default function EmployeeDetailsModal({
  employee = {},
  status: statusProp,
  isApproval = false,
  onClose,
  onPrint,
  onEdit,
  onStatusChange,
  onDelete,
  canManage = true,
  isSuperAdmin = false,
  currentUser = {},
}) {
  const formatRoleName = (rName) => {
    if (!rName) return 'Staff';
    if (typeof rName !== 'string') rName = rName?.name || '';
    if (rName.startsWith('ROLE_')) {
      const clean = rName.replace('ROLE_', '');
      return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
    }
    return rName;
  };

  const formatJoinedDate = (dateStr) => {
    if (!dateStr) return '—';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return '—';
    }
  };

  const resolveStatus = () => {
    const rawApproval = (employee.approvalStatus || '').toUpperCase();
    if (rawApproval === 'PENDING') return 'PENDING';
    if (rawApproval === 'REJECTED') return 'REJECTED';
    if (rawApproval === 'DRAFT') return 'DRAFT';
    if (rawApproval === 'APPROVED') return employee.isActive !== false ? 'ACTIVE' : 'INACTIVE';

    if (employee.status) {
      const s = String(employee.status).toUpperCase();
      if (s === 'PENDING' || s === 'REJECTED' || s === 'DRAFT') return s;
      return employee.status;
    }

    return employee.isActive ? 'ACTIVE' : 'INACTIVE';
  };

  const status = statusProp || resolveStatus();

  const details = [
    ['Staff code', staffCode(employee)],
    ['Full name', employee.fullName || '—'],
    ['Username', employee.username ? `@${employee.username}` : '—'],
    ...(!isApproval
      ? [
          [
            'Assigned roles',
            (employee.roles || [])
              .map((r) => formatRoleName(typeof r === 'string' ? r : r?.name))
              .join(', ') || 'No role assigned',
          ],
        ]
      : []),
    [
      'Phone',
      employee.phone ? (
        <a className="supplier-card-link" href={'tel:' + employee.phone}>
          {employee.phone}
        </a>
      ) : null,
    ],
    [
      'Email',
      employee.email ? (
        <a className="supplier-card-link" href={'mailto:' + employee.email}>
          {employee.email}
        </a>
      ) : null,
    ],
    ['Employment type', employee.employeeType || 'Full-time'],
    ['Joined date', formatJoinedDate(employee.createdAt)],
    ...(!isApproval ? [['Status reason', employee.statusReason || '—']] : []),
  ];

  return (
    <RecordDetailsModal
      label="Employee details"
      title={employee.fullName || employee.username || 'Untitled draft'}
      subtitle={`Employee${employee.username ? ` · @${employee.username}` : ''} · ${staffCode(employee)}`}
      status={status}
      details={details}
      onClose={onClose}
      onPrint={onPrint}
      printTitle="Print Employee Profile (A4)"
      className="supplier-inspection supplier-floating-card"
      actions={
        <RecordActions
          name={isApproval ? 'Registration' : 'Employee'}
          status={status}
          showStatusChange={!isApproval && (status === 'ACTIVE' || status === 'INACTIVE')}
          canManage={canManage && !isSuperAdmin && status !== 'REJECTED' && (!isApproval || status === 'PENDING')}
          compact={true}
          editLabel={isApproval ? 'Pending Approvals' : undefined}
          editIcon={isApproval ? <UserCheck size={14} /> : undefined}
          editAriaLabel={isApproval ? 'Pending Approvals' : undefined}
          onEdit={!isSuperAdmin ? onEdit : undefined}
          onStatusChange={onStatusChange}
          onDelete={
            !isApproval && canManage && !isSuperAdmin && status !== 'PENDING' && status !== 'REJECTED' && status !== 'APPROVED' && String(employee.id) !== String(currentUser?.id)
              ? onDelete
              : undefined
          }
          className="master-details-management supplier-card-actions"
        />
      }
    />
  );
}
