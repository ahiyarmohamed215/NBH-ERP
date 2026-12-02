import React, { useEffect } from 'react';
import {
  CheckCircle,
  Ban,
  Edit2,
  Trash2,
  Sliders,
  Target,
  Users,
  MessageSquare,
} from 'lucide-react';
import PurchaseInspectionModal from './PurchaseInspectionModal';
import CustomerRangeBadge from './CustomerRangeBadge';

const formatLkr = (value) =>
  value != null && value !== ''
    ? `LKR ${Number(value).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`
    : '—';

export default function RangeTierDetailsModal({
  rangeSet = null,
  range = null,
  ranges,
  canManage = true,
  onClose,
  onPrint,
  onEdit,
  onActivate,
  onDeactivate,
  onDelete,
}) {
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const topDialog = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].at(-1);
      if (topDialog?.getAttribute('aria-label') !== 'Range details') return;
      event.stopPropagation();
      onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const targetSet = rangeSet || range || {};
  const tiers = Array.isArray(targetSet.tiers) ? targetSet.tiers : [];
  const isDraft = Boolean(targetSet.draft || targetSet.status === 'DRAFT');
  const isActive = !isDraft && Boolean(targetSet.isActive || targetSet.status === 'ACTIVE');
  const statusValue = isDraft ? 'DRAFT' : isActive ? 'ACTIVE' : 'INACTIVE';
  const filledSpends = tiers.map((t) => t.minSpend).filter((v) => v != null && v !== '');
  const thresholdSpan = !tiers.length
    ? '—'
    : !filledSpends.length
    ? 'Pending (Draft)'
    : filledSpends.length === 1
    ? formatLkr(filledSpends[0])
    : `${formatLkr(filledSpends[0])} – ${formatLkr(filledSpends[filledSpends.length - 1])}`;

  const badgePalette = [
    { rangeCode: 'RANGE_0', name: 'Range 0', minSpend: 0, isActive: true },
    ...tiers.map((t) => ({ ...t, isActive: true })),
    ...(Array.isArray(ranges) ? [] : []),
  ];

  const detailActions = [];
  if (canManage) {
    if (onEdit) {
      detailActions.push({
        label: isDraft ? 'Continue Draft' : 'Edit Range',
        ariaLabel: 'Edit Range',
        icon: Edit2,
        onClick: onEdit,
      });
    }
    if (!isDraft && !isActive && onActivate) {
      detailActions.push({
        label: 'Activate Range',
        ariaLabel: 'Activate Range',
        icon: CheckCircle,
        onClick: () => onActivate(targetSet),
        tone: 'success',
      });
    }
    if (isActive && onDeactivate) {
      detailActions.push({
        label: 'Deactivate Range',
        ariaLabel: 'Deactivate Range',
        icon: Ban,
        onClick: () => onDeactivate(targetSet),
        tone: 'warning',
      });
    }
    if (onDelete) {
      detailActions.push({
        label: 'Delete Range',
        ariaLabel: 'Delete Range',
        icon: Trash2,
        onClick: onDelete,
        tone: 'danger',
      });
    }
  }

  const rows = [
    {
      id: 'base-range-0',
      rangeCode: 'RANGE_0',
      name: 'Range 0',
      minSpend: 0,
      customerCount: null,
      description: 'Implicit starting level below Range 1',
      isBase: true,
    },
    ...tiers.map((t, index) => ({
      ...t,
      id: t.id ?? `tier-${index}`,
      isBase: false,
    })),
  ];

  const rawName = String(targetSet.name || '').trim();
  const rawCode = String(targetSet.setCode || targetSet.rangeCode || '').trim();
  const modalHeadingName = (rawName && rawName !== rawCode)
    ? rawName
    : (isDraft ? 'Untitled Draft' : rawCode ? 'Monthly Range' : 'Customer Range');

  return (
    <PurchaseInspectionModal
      type="Range"
      number={modalHeadingName}
      status={statusValue}
      statusLabel={statusValue}
      ariaLabel="Range details"
      closeAriaLabel="Close range details"
      rows={rows}
      detailActions={detailActions}
      onPrint={onPrint}
      onClose={onClose}
      actionsPosition="bottom"
      detailsPosition="header"
      showHeaderClose
      closeLabel="Close"
      tableToolbar
      tableSearchPlaceholder="Search range level, threshold or description..."
      tableSearchLabel="Search range levels"
      tablePrintAriaLabel="Print Range Details (A4)"
      emptyMessage="No range levels match your search."
      details={[
        {
          label: 'Range code',
          value: targetSet.setCode || targetSet.rangeCode || '—',
          icon: Sliders,
        },
        {
          label: 'Total levels',
          value: `${tiers.length} ${tiers.length === 1 ? 'range' : 'ranges'} (+ Range 0)`,
          icon: Sliders,
        },
        {
          label: 'Threshold range',
          value: thresholdSpan,
          icon: Target,
        },
        {
          label: 'Customers (this month)',
          value: isDraft
            ? 'Draft (not active)'
            : isActive
            ? `${targetSet.activeCustomerCount ?? 0} customers`
            : 'Inactive',
          icon: Users,
        },
        {
          label: 'Status change reason',
          value: targetSet.statusReason || '—',
          wide: true,
          icon: MessageSquare,
        },
      ]}
      columns={[
        {
          label: 'Range',
          value: (row) => row.name || '—',
          render: (row) => (
            <CustomerRangeBadge
              id={row.id}
              name={row.name}
              code={row.rangeCode}
              ranges={badgePalette}
            />
          ),
        },
        {
          label: 'Monthly threshold',
          numeric: true,
          value: (row) => (row.isBase ? formatLkr(0) : row.minSpend != null && row.minSpend !== '' ? formatLkr(row.minSpend) : 'Pending'),
        },
        {
          label: 'Customers',
          numeric: true,
          value: (row) => (row.isBase || !isActive ? '—' : String(row.customerCount ?? 0)),
        },
        {
          label: 'Description',
          value: (row) => row.description || '—',
        },
      ]}
    />
  );
}
