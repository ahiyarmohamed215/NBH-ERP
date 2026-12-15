import React from 'react';
import { Ban, CheckCircle, Edit2, MessageSquare, ShieldCheck, Trash2, UserRound, Users } from 'lucide-react';
import PurchaseInspectionModal from './PurchaseInspectionModal';
import SalesTableEmptyState from './SalesTableEmptyState';
import StatusBadge from './StatusBadge';
import './PurchaseInspectionModal.css';

export default function CustomerGroupDetailsView({ group, customers = [], canManage, deliveryMode = false, onClose, onEdit, onStatusChange, onDelete, onPrint }) {
  const status = group.status === 'DRAFT' || group.isDraft ? 'DRAFT' : group.isActive === false ? 'INACTIVE' : 'ACTIVE';
  const groupCode = group.groupCode || group.routeCode || '—';
  const assignedStaff = group.assignedStaffName || group.salesmanName || 'No staff assigned';
  const assignedCount = String(group.customerIds?.length ?? customers.length ?? 0);
  const entityLabel = deliveryMode ? 'Delivery Route' : 'Customer Group';
  const shortLabel = deliveryMode ? 'Route' : 'Group';

  const actions = [];
  if (canManage) {
    if (onEdit) {
      actions.push({ label: `Edit ${entityLabel}`, icon: Edit2, onClick: onEdit });
    }
    if (status !== 'DRAFT' && onStatusChange) {
      if (status === 'ACTIVE') {
        actions.push({
          label: `Deactivate ${shortLabel}`,
          ariaLabel: `Deactivate ${entityLabel}`,
          icon: Ban,
          onClick: onStatusChange,
          tone: 'warning',
        });
      } else {
        actions.push({
          label: status === 'INACTIVE' ? `Reactivate ${shortLabel}` : `Activate ${shortLabel}`,
          ariaLabel: `Activate ${entityLabel}`,
          icon: CheckCircle,
          onClick: onStatusChange,
          tone: 'success',
        });
      }
    }
    if (onDelete) {
      actions.push({
        label: `Delete ${shortLabel}`,
        ariaLabel: `Delete ${entityLabel}`,
        icon: Trash2,
        onClick: onDelete,
        tone: 'danger',
      });
    }
  }

  const details = [
    { label: deliveryMode ? 'Route code' : 'Group code', value: groupCode, icon: ShieldCheck },
    ...(!deliveryMode ? [{ label: 'Assigned staff', value: assignedStaff, icon: UserRound }] : []),
    { label: 'Assigned customers', value: assignedCount, icon: Users },
    { label: 'Remarks', value: group.description, wide: true, icon: MessageSquare },
    { label: 'Status change reason', value: group.statusReason || '—', wide: true, icon: ShieldCheck },
  ];

  return (
    <PurchaseInspectionModal
      type={deliveryMode ? 'DeliveryRoute' : 'CustomerGroup'}
      className="allocation-inspection customer-group-dialog"
      ariaLabel={`${entityLabel} Details`}
      closeAriaLabel={`Close ${entityLabel.toLowerCase()} details`}
      number={group.name}
      status={status}
      statusLabel={status === 'DRAFT' ? 'DRAFT' : undefined}
      rows={customers}
      detailActions={actions}
      onPrint={onPrint}
      onClose={onClose}
      tableToolbar
      tablePrint={true}
      tablePrintAriaLabel={`Print ${entityLabel} (A4)`}
      tableSearchLabel={deliveryMode ? 'Search route customers' : 'Search assigned customers'}
      tableSearchPlaceholder="Search customer code, name, contact or phone..."
      emptyState={({ query, colSpan }) => (
        <SalesTableEmptyState
          colSpan={colSpan}
          title={query ? 'No Customers Match Your Filters' : 'No Customers Found'}
          description={
            query
              ? 'Try a different search or clear the search to see more customers.'
              : canManage
                ? `Click Edit ${entityLabel} to assign customers to this ${shortLabel.toLowerCase()}.`
                : `No customers are currently assigned to this ${entityLabel.toLowerCase()}.`
          }
        />
      )}
      actionsPosition="bottom"
      detailsPosition="header"
      showHeaderClose
      closeLabel="Close"
      details={details}
      columns={[
        { label: 'Customer code', value: (customer) => customer.code || customer.customerCode || '—' },
        { label: 'Customer', value: (customer) => customer.name || '—' },
        { label: 'Contact person', value: (customer) => customer.contactPerson || '—' },
        { label: 'Phone', value: (customer) => customer.phone || '—' },
        {
          label: 'Status',
          value: (customer) => ((customer.isActive ?? customer.active) === false ? 'INACTIVE' : 'ACTIVE'),
          render: (customer) => <StatusBadge status={(customer.isActive ?? customer.active) === false ? 'INACTIVE' : 'ACTIVE'} />,
        },
      ]}
    />
  );
}
