import React from 'react';
import { Ban, CheckCircle, Edit2, MessageSquare, ShieldCheck, Trash2, UserRound, Users } from 'lucide-react';
import PurchaseInspectionModal from './PurchaseInspectionModal';
import SalesTableEmptyState from './SalesTableEmptyState';
import StatusBadge from './StatusBadge';
import './PurchaseInspectionModal.css';

export default function CustomerGroupDetailsView({ group, customers = [], canManage, onClose, onEdit, onStatusChange, onDelete, onPrint }) {
  const status = group.status === 'DRAFT' || group.isDraft ? 'DRAFT' : group.isActive === false ? 'INACTIVE' : 'ACTIVE';
  const groupCode = group.groupCode || group.routeCode || '—';
  const assignedStaff = group.assignedStaffName || group.salesmanName || 'No staff assigned';
  const assignedCount = String(group.customerIds?.length ?? customers.length ?? 0);

  const actions = [];
  if (canManage) {
    if (onEdit) {
      actions.push({ label: 'Edit Customer Group', icon: Edit2, onClick: onEdit });
    }
    if (status !== 'DRAFT' && onStatusChange) {
      if (status === 'ACTIVE') {
        actions.push({
          label: 'Deactivate Group',
          ariaLabel: 'Deactivate Customer Group',
          icon: Ban,
          onClick: onStatusChange,
          tone: 'warning',
        });
      } else {
        actions.push({
          label: status === 'INACTIVE' ? 'Reactivate Group' : 'Activate Group',
          ariaLabel: 'Activate Customer Group',
          icon: CheckCircle,
          onClick: onStatusChange,
          tone: 'success',
        });
      }
    }
    if (onDelete) {
      actions.push({
        label: 'Delete Group',
        ariaLabel: 'Delete Customer Group',
        icon: Trash2,
        onClick: onDelete,
        tone: 'danger',
      });
    }
  }

  return (
    <PurchaseInspectionModal
      type="CustomerGroup"
      className="allocation-inspection customer-group-dialog"
      ariaLabel="Customer Group Details"
      closeAriaLabel="Close customer group details"
      number={group.name}
      status={status}
      statusLabel={status === 'DRAFT' ? 'DRAFT' : undefined}
      rows={customers}
      detailActions={actions}
      onPrint={onPrint}
      onClose={onClose}
      tableToolbar
      tablePrint={true}
      tablePrintAriaLabel="Print Customer Group (A4)"
      tableSearchLabel="Search assigned customers"
      tableSearchPlaceholder="Search customer code, name, contact or phone..."
      emptyState={({ query, colSpan }) => (
        <SalesTableEmptyState
          colSpan={colSpan}
          title={query ? 'No Customers Match Your Filters' : 'No Customers Found'}
          description={
            query
              ? 'Try a different search or clear the search to see more customers.'
              : canManage
                ? 'Click Edit Customer Group to assign customers to this group.'
                : 'No customers are currently assigned to this customer group.'
          }
        />
      )}
      actionsPosition="bottom"
      detailsPosition="header"
      showHeaderClose
      closeLabel="Close"
      details={[
        { label: 'Group code', value: groupCode, icon: ShieldCheck },
        { label: 'Assigned staff', value: assignedStaff, icon: UserRound },
        { label: 'Assigned customers', value: assignedCount, icon: Users },
        { label: 'Remarks', value: group.description, wide: true, icon: MessageSquare },
        { label: 'Status change reason', value: group.statusReason || '—', wide: true, icon: ShieldCheck },
      ]}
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
