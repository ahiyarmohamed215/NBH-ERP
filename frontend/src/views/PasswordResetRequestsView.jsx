import React, { useState, useMemo } from 'react';
import { KeyRound, X, Clock, AlertCircle, ShieldCheck, CheckCircle2, Eye, EyeOff, Sparkles, Printer } from 'lucide-react';
import { userApi } from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import EmployeeDirectoryToolbar from '../components/EmployeeDirectoryToolbar';
import FilterSelect from '../components/FilterSelect';
import StatusBadge from '../components/StatusBadge';
import PasswordStrength from '../components/PasswordStrength';
import SalesTableEmptyState from '../components/SalesTableEmptyState';
import DateRangePicker, { matchesDateRange } from '../components/DateRangePicker';
import RecordDetailsModal from '../components/RecordDetailsModal';
import { staffCode } from '../utils/staffCode';
import { evaluatePassword } from '../utils/authValidation';
import { printA4Report } from '../utils/printReport';
import '../components/SupplierDetailsModal.css';
import '../components/RecordActions.css';

export const getRequestDate = person => {
  const match = person?.passwordResetNotes?.match(/^(?:Reset requested by user on|Password changed by administrator on|Reset request cancelled on) (.+)$/)?.[1];
  if (match) {
    const d = new Date(match);
    if (!Number.isNaN(d.getTime())) return d;
  }
  if (person?.updatedAt) {
    const d = new Date(person.updatedAt);
    if (!Number.isNaN(d.getTime())) return d;
  }
  if (person?.createdAt) {
    const d = new Date(person.createdAt);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
};

export const getRequestStatus = person => {
  if (person?.resetStatus) return person.resetStatus;
  if (person?.passwordResetRequested) return 'PENDING';
  const notes = (person?.passwordResetNotes || '').toLowerCase();
  if (notes.includes('cancelled') || notes.includes('canceled') || notes.includes('rejected')) return 'CANCELLED';
  if (notes.includes('changed') || notes.includes('reset') || person?.mustChangePassword) return 'CHANGED';
  return 'PENDING';
};

const formatRequestNotes = notes => {
  if (!notes) return 'Pending request';
  const match = notes.match(/^(?:Reset requested by user on|Password changed by administrator on|Reset request cancelled on) (.+)$/);
  if (!match) return notes;
  const date = new Date(match[1]);
  if (Number.isNaN(date.getTime())) return notes;
  const formatted = date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  if (notes.toLowerCase().includes('cancelled')) return `Cancelled (${formatted})`;
  if (notes.toLowerCase().includes('changed')) return `Changed (${formatted})`;
  return formatted;
};

const formatRoleList = (roles) => {
  if (!Array.isArray(roles) || roles.length === 0) return 'No role assigned';
  return roles
    .map((r) => {
      const name = typeof r === 'string' ? r : r?.name || '';
      return name
        .replace(/^ROLE_/i, '')
        .replace(/_/g, ' ')
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase());
    })
    .filter(Boolean)
    .join(', ') || 'No role assigned';
};

const formatRequestDate = (person) => {
  const d = getRequestDate(person);
  if (!d) return '—';
  try {
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '—';
  }
};

export default function PasswordResetRequestsView({ requests = [], loading, refreshing, canManage, onRefresh }) {
  const { addToast } = useToast();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selected, setSelected] = useState(null);
  const [showChangeForm, setShowChangeForm] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [cancellingPerson, setCancellingPerson] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const generateStrongPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%^&*';
    let res = '';
    const array = new Uint32Array(14);
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(array);
      for (let i = 0; i < 14; i++) {
        res += chars[array[i] % chars.length];
      }
    } else {
      for (let i = 0; i < 14; i++) {
        res += chars[Math.floor(Math.random() * chars.length)];
      }
    }
    setPassword(res);
    setError('');
  };

  // Statistics
  const stats = useMemo(() => {
    const total = requests.length;
    const pending = requests.filter(r => getRequestStatus(r) === 'PENDING').length;
    const cancelled = requests.filter(r => getRequestStatus(r) === 'CANCELLED').length;
    const changed = requests.filter(r => getRequestStatus(r) === 'CHANGED').length;
    return { total, pending, cancelled, changed };
  }, [requests]);

  // Filtered requests
  const filtered = useMemo(() => {
    return requests.filter(person => {
      const itemStatus = getRequestStatus(person);
      if (statusFilter !== 'ALL' && itemStatus !== statusFilter) return false;

      if (fromDate || toDate) {
        const d = getRequestDate(person);
        const dateStr = d
          ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
          : null;
        if (!matchesDateRange(dateStr, fromDate, toDate)) return false;
      }

      if (!query.trim()) return true;
      const q = query.toLowerCase().trim();
      return [
        person.fullName,
        person.username,
        person.email,
        person.employeeCode,
        person.phone,
      ].some(value => value?.toLowerCase().includes(q));
    });
  }, [requests, statusFilter, query, fromDate, toDate]);

  const selectedStatus = selected ? getRequestStatus(selected) : 'PENDING';
  const evaluation = evaluatePassword(password, selected?.username, selected?.email);

  async function submit(event) {
    event.preventDefault();
    if (saving || !selected) return;
    if (evaluation.error) {
      setError(evaluation.error);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await userApi.resetPassword(selected.id, password);

      // Auto-open email client with prefilled recipient, subject, and credentials
      const subject = encodeURIComponent('Your ERP temporary password');
      const body = encodeURIComponent(
        `Hello ${selected.fullName || selected.username},\n\n` +
        `Your ERP password has been reset.\n` +
        `Email: ${selected.email || ''}\n` +
        `Username: ${selected.username || ''}\n` +
        `Temporary password: ${password}\n\n` +
        `Sign in and change this password before using the system.\n` +
        `If you did not request this, contact your administrator.`
      );
      const recipient = encodeURIComponent(selected.email || '');
      const mailtoUrl = `mailto:${recipient}?subject=${subject}&body=${body}`;

      try {
        window.location.href = mailtoUrl;
      } catch {
        window.open(mailtoUrl, '_blank');
      }

      setSelected(null);
      setShowChangeForm(false);
      setPassword('');
      addToast('Password updated. Email composer opened to send credentials.', 'success');
      await onRefresh();
    } catch (failure) {
      setError(failure.response?.data?.message || failure.message || 'Password reset failed.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmCancelRequest() {
    if (!cancellingPerson || cancelling) return;
    setCancelling(true);
    try {
      await userApi.cancelPasswordReset(cancellingPerson.id);
      addToast(`Password reset request cancelled for ${cancellingPerson.fullName || cancellingPerson.username}`, 'success');
      setCancellingPerson(null);
      await onRefresh();
    } catch (err) {
      addToast(err.response?.data?.message || err.message || 'Failed to cancel password reset request', 'error');
    } finally {
      setCancelling(false);
    }
  }

  const printSingle = (person) => {
    if (!person) return;
    printA4Report({
      title: `Password Reset Request - ${person.fullName || person.username}`,
      columns: [
        { header: 'Information', accessor: 'field' },
        { header: 'Details', accessor: 'value' },
      ],
      data: [
        { field: 'Staff Code', value: staffCode(person) },
        { field: 'Full Name', value: person.fullName || '—' },
        { field: 'Username', value: `@${person.username}` },
        { field: 'Email', value: person.email || '—' },
        { field: 'Phone', value: person.phone || '—' },
        { field: 'Assigned Roles', value: formatRoleList(person.roles) },
        { field: 'Request Status', value: getRequestStatus(person) },
        { field: 'Request Date', value: formatRequestDate(person) },
        { field: 'Request Notes', value: formatRequestNotes(person.passwordResetNotes) },
      ],
    });
  };

  const print = () => printA4Report({
    title: 'Password reset requests',
    columns: [
      { header: 'Employee', accessor: 'fullName' },
      { header: 'Username', accessor: 'username' },
      { header: 'Email', accessor: 'email' },
      { header: 'Request Details', accessor: r => formatRequestNotes(r.passwordResetNotes) },
      { header: 'Status', accessor: r => getRequestStatus(r) },
    ],
    data: filtered,
  });

  return (
    <section className="employee-request-page" aria-label="Password reset requests">
      {/* KPI Stats Grid */}
      <div
        className="password-reset-stats-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '12px',
          flexShrink: 0,
        }}
      >
        <div
          role="button"
          tabIndex={0}
          onClick={() => setStatusFilter('ALL')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setStatusFilter('ALL'); } }}
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '8px',
            border: statusFilter === 'ALL' ? '1px solid #0284c7' : '1px solid #e2e8f0',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            cursor: 'pointer',
            boxShadow: statusFilter === 'ALL' ? '0 0 0 1px #0284c7' : 'none',
            transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
          }}
          title="Show all password reset requests"
        >
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '8px',
              backgroundColor: '#e0f2fe',
              color: '#0284c7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <KeyRound size={20} />
          </div>
          <div>
            <div style={{ fontSize: 'var(--erp-text-caption, 11px)', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Total Requests
            </div>
            <div style={{ fontSize: 'var(--erp-text-section, 18px)', fontWeight: 700, color: '#0f172a', marginTop: '2px', lineHeight: 1.1 }}>
              {stats.total}
            </div>
          </div>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => setStatusFilter('PENDING')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setStatusFilter('PENDING'); } }}
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '8px',
            border: statusFilter === 'PENDING' ? '1px solid #d97706' : '1px solid #e2e8f0',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            cursor: 'pointer',
            boxShadow: statusFilter === 'PENDING' ? '0 0 0 1px #d97706' : 'none',
            transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
          }}
          title="Filter by pending requests"
        >
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '8px',
              backgroundColor: '#fef3c7',
              color: '#d97706',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Clock size={20} />
          </div>
          <div>
            <div style={{ fontSize: 'var(--erp-text-caption, 11px)', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Pending
            </div>
            <div style={{ fontSize: 'var(--erp-text-section, 18px)', fontWeight: 700, color: stats.pending > 0 ? '#d97706' : '#0f172a', marginTop: '2px', lineHeight: 1.1 }}>
              {stats.pending}
            </div>
          </div>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => setStatusFilter('CANCELLED')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setStatusFilter('CANCELLED'); } }}
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '8px',
            border: statusFilter === 'CANCELLED' ? '1px solid #dc2626' : '1px solid #e2e8f0',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            cursor: 'pointer',
            boxShadow: statusFilter === 'CANCELLED' ? '0 0 0 1px #dc2626' : 'none',
            transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
          }}
          title="Filter by cancelled requests"
        >
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '8px',
              backgroundColor: '#fee2e2',
              color: '#dc2626',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <AlertCircle size={20} />
          </div>
          <div>
            <div style={{ fontSize: 'var(--erp-text-caption, 11px)', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Cancelled
            </div>
            <div style={{ fontSize: 'var(--erp-text-section, 18px)', fontWeight: 700, color: '#0f172a', marginTop: '2px', lineHeight: 1.1 }}>
              {stats.cancelled}
            </div>
          </div>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => setStatusFilter('CHANGED')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setStatusFilter('CHANGED'); } }}
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '8px',
            border: statusFilter === 'CHANGED' ? '1px solid #16a34a' : '1px solid #e2e8f0',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            cursor: 'pointer',
            boxShadow: statusFilter === 'CHANGED' ? '0 0 0 1px #16a34a' : 'none',
            transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
          }}
          title="Filter by changed passwords"
        >
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '8px',
              backgroundColor: '#dcfce7',
              color: '#16a34a',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <CheckCircle2 size={20} />
          </div>
          <div>
            <div style={{ fontSize: 'var(--erp-text-caption, 11px)', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Changed
            </div>
            <div style={{ fontSize: 'var(--erp-text-section, 18px)', fontWeight: 700, color: '#0f172a', marginTop: '2px', lineHeight: 1.1 }}>
              {stats.changed}
            </div>
          </div>
        </div>
      </div>

      {/* Directory Toolbar with Search, Status Filter & Date Range Filter like GRN */}
      <EmployeeDirectoryToolbar
        value={query}
        onChange={event => setQuery(event.target.value)}
        onClear={() => setQuery('')}
        placeholder="Search password reset requests..."
        ariaLabel="Search password reset requests"
        searchSibling={
          <FilterSelect
            value={statusFilter}
            onChange={event => setStatusFilter(event.target.value)}
            style={{ width: '140px' }}
            title="Filter password reset requests by status"
            ariaLabel="Filter password reset requests by status"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="CHANGED">Changed</option>
          </FilterSelect>
        }
        controls={
          <>
            <DateRangePicker
              documentType="Password Resets"
              placeholder="Date Range"
              from={fromDate}
              to={toDate}
              onChange={(start, end) => {
                setFromDate(start);
                setToDate(end);
              }}
            />
            {(statusFilter !== 'ALL' || query || fromDate || toDate) && (
              <button
                className="erp-button"
                type="button"
                onClick={() => {
                  setStatusFilter('ALL');
                  setQuery('');
                  setFromDate('');
                  setToDate('');
                }}
                style={{
                  height: '38px',
                  padding: '0 12px',
                  border: '1px solid #e2e8f0',
                  backgroundColor: '#f1f5f9',
                  color: '#64748b',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  boxSizing: 'border-box',
                }}
                title="Reset all filters to default"
              >
                <X size={13} /> Reset
              </button>
            )}
          </>
        }
        onPrint={print}
        onRefresh={onRefresh}
        loading={loading || refreshing}
        printTitle="Print password reset requests"
        refreshTitle="Refresh password reset requests"
      />

      <div className="erp-table-frame erp-table-scroll">
        <table className={`erp-table${!loading && !filtered.length ? ' sales-table-is-empty' : ''}`}>
          <thead>
            <tr>
              {['Employee', 'Username', 'Registered email', 'Request', 'Status', 'Actions'].map(label => (
                <th className={`erp-table-heading${label === 'Actions' ? ' erp-table-actions' : ''}`} key={label}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody style={refreshing ? { opacity: 0.65, pointerEvents: 'none', transition: 'opacity 0.15s ease' } : { transition: 'opacity 0.15s ease' }}>
            {loading && requests.length === 0 ? (
              <tr>
                <td colSpan={6}>Loading requests...</td>
              </tr>
            ) : filtered.length === 0 ? (
              <SalesTableEmptyState
                colSpan={6}
                title={requests.length ? 'No Requests Match Your Filters' : 'No Password Reset Requests'}
                description={
                  requests.length
                    ? 'Try adjusting your search query, status filter, or date range to see more requests.'
                    : 'Password reset requests submitted by employees will appear here.'
                }
              />
            ) : (
              filtered.map(person => {
                const itemStatus = getRequestStatus(person);
                return (
                  <tr
                    key={person.id}
                    onClick={() => {
                      setSelected(person);
                      setShowChangeForm(false);
                      setPassword('');
                      setError('');
                    }}
                    style={{
                      cursor: 'pointer',
                      borderBottom: '1px solid #f1f5f9',
                      transition: 'background-color 0.1s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    title="Click row to view password reset details"
                  >
                    <td className="erp-table-cell">
                      <div style={{ fontWeight: 600, color: '#0f172a' }}>{person.fullName || person.username}</div>
                      {person.employeeCode && (
                        <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', fontFamily: 'monospace' }}>
                          {person.employeeCode}
                        </div>
                      )}
                    </td>
                    <td className="erp-table-cell" style={{ color: '#0284c7', fontWeight: 500 }}>
                      @{person.username}
                    </td>
                    <td className="erp-table-cell">{person.email || '—'}</td>
                    <td className="erp-table-cell erp-table-date">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        {formatRequestNotes(person.passwordResetNotes)}
                      </span>
                    </td>
                    <td className="erp-table-cell">
                      {itemStatus === 'PENDING' ? (
                        <StatusBadge status="WARNING" label="Pending" />
                      ) : itemStatus === 'CANCELLED' ? (
                        <StatusBadge status="REJECTED" label="Cancelled" />
                      ) : (
                        <StatusBadge status="ACTIVE" label="Changed" />
                      )}
                    </td>
                    <td className="erp-table-cell erp-table-actions" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', justifyContent: 'flex-end' }}>
                        {canManage && itemStatus === 'PENDING' && (
                          <>
                            <button
                              type="button"
                              className="erp-button employee-change-password-action"
                              title={`Change password for ${person.fullName || person.username}`}
                              aria-label={`Change password for ${person.fullName || person.username}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelected(person);
                                setShowChangeForm(true);
                                setPassword('');
                                setError('');
                              }}
                              style={{
                                height: '28px',
                                padding: '0 10px',
                                fontSize: '12px',
                                fontWeight: 600,
                                backgroundColor: '#0284c7',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                whiteSpace: 'nowrap',
                                transition: 'background-color 0.15s ease',
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#0369a1')}
                              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#0284c7')}
                            >
                              Change Password
                            </button>
                            <button
                              type="button"
                              className="erp-table-icon-action"
                              data-tone="danger"
                              title={`Cancel reset request for ${person.fullName || person.username}`}
                              aria-label={`Cancel reset request for ${person.fullName || person.username}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setCancellingPerson(person);
                              }}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: '28px',
                                height: '28px',
                                padding: 0,
                                border: '1px solid #cbd5e1',
                                borderRadius: '6px',
                                backgroundColor: '#ffffff',
                                color: '#dc2626',
                                cursor: 'pointer',
                              }}
                            >
                              <X size={13} />
                            </button>
                          </>
                        )}
                        {canManage && itemStatus !== 'PENDING' && (
                          <button
                            type="button"
                            className="erp-button"
                            title={`Change password for ${person.fullName || person.username}`}
                            aria-label={`Change password for ${person.fullName || person.username}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelected(person);
                              setShowChangeForm(true);
                              setPassword('');
                              setError('');
                            }}
                            style={{
                              height: '28px',
                              padding: '0 10px',
                              fontSize: '12px',
                              fontWeight: 500,
                              backgroundColor: '#f8fafc',
                              color: '#475569',
                              border: '1px solid #cbd5e1',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              whiteSpace: 'nowrap',
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f1f5f9')}
                            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                          >
                            Change Password
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Password Reset Details Modal (Supplier / Employee Theme) */}
      {selected && (
        <RecordDetailsModal
          label="Reset password"
          title={selected.fullName || selected.username || 'Employee'}
          subtitle={`Employee${selected.username ? ` · @${selected.username}` : ''} · ${staffCode(selected)}`}
          status={selectedStatus === 'PENDING' ? 'WARNING' : selectedStatus === 'CANCELLED' ? 'REJECTED' : 'ACTIVE'}
          badge={<StatusBadge status={selectedStatus === 'PENDING' ? 'WARNING' : selectedStatus === 'CANCELLED' ? 'REJECTED' : 'ACTIVE'} label={selectedStatus === 'PENDING' ? 'Pending' : selectedStatus === 'CANCELLED' ? 'Cancelled' : 'Changed'} />}
          details={[
            ['Staff code', staffCode(selected)],
            ['Full name', selected.fullName || '—'],
            ['Username', selected.username ? `@${selected.username}` : '—'],
            ['Assigned roles', formatRoleList(selected.roles)],
            [
              'Phone',
              selected.phone ? (
                <a className="supplier-card-link" href={'tel:' + selected.phone}>
                  {selected.phone}
                </a>
              ) : null,
            ],
            [
              'Email',
              selected.email ? (
                <a className="supplier-card-link" href={'mailto:' + selected.email}>
                  {selected.email}
                </a>
              ) : null,
            ],
            ['Employment type', selected.employeeType || 'Full-time'],
            ['Request date', formatRequestDate(selected)],
            ['Request notes', formatRequestNotes(selected.passwordResetNotes), true],
          ]}
          onClose={() => {
            setSelected(null);
            setShowChangeForm(false);
            setPassword('');
            setError('');
          }}
          onPrint={() => printSingle(selected)}
          printTitle="Print Password Reset Request"
          allowDraftPrint={true}
          className="supplier-inspection supplier-floating-card"
          actions={
            canManage ? (
              <div
                className="purchase-inspection-detail-actions record-actions master-details-management supplier-card-actions"
                aria-label="Password reset actions"
                style={{ margin: '0 24px', padding: '16px 0' }}
              >
                <button
                  type="button"
                  className="btn btn-glass erp-button employee-change-password-action"
                  onClick={() => {
                    setShowChangeForm(prev => !prev);
                    setError('');
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontWeight: 600,
                    color: '#0284c7',
                  }}
                >
                  <KeyRound size={14} />
                  {showChangeForm ? 'Hide Password Form' : 'Change Password'}
                </button>

                {selectedStatus === 'PENDING' && (
                  <button
                    type="button"
                    className="btn btn-glass erp-button purchase-inspection-danger"
                    onClick={() => {
                      const p = selected;
                      setSelected(null);
                      setShowChangeForm(false);
                      setCancellingPerson(p);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      color: '#dc2626',
                    }}
                  >
                    <X size={14} /> Cancel Request
                  </button>
                )}
              </div>
            ) : null
          }
        >
          {showChangeForm && (
            <form onSubmit={submit} noValidate style={{ margin: '0 24px 16px', padding: 0 }}>
              <div
                style={{
                  padding: '16px 20px',
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, color: '#0f172a', fontSize: '14px' }}>
                    <KeyRound size={16} style={{ color: '#0284c7' }} />
                    <h3 id="reset-password-title" style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: '#0f172a' }}>
                      Change Employee Password
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={generateStrongPassword}
                    style={{
                      height: '26px',
                      padding: '0 8px',
                      fontSize: '11px',
                      fontWeight: 600,
                      backgroundColor: '#f0f9ff',
                      color: '#0284c7',
                      border: '1px solid #bae6fd',
                      borderRadius: '6px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      cursor: 'pointer',
                    }}
                    title="Generate strong random temporary password"
                  >
                    <Sparkles size={11} /> Generate
                  </button>
                </div>

                <p style={{ margin: '0 0 12px', fontSize: '12.5px', color: '#64748b', lineHeight: 1.45 }}>
                  Set a temporary password for <strong>{selected.email}</strong>. When you click update, your email composer will automatically open with prefilled recipient and credentials so you can verify and send.
                </p>

                {error && (
                  <p role="alert" className="supplier-field-error" style={{ margin: '0 0 10px', color: '#dc2626', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <AlertCircle size={14} style={{ flexShrink: 0 }} />
                    <span>{error}</span>
                  </p>
                )}

                <div style={{ position: 'relative', marginBottom: '8px' }}>
                  <input
                    autoFocus
                    id="reset-temporary-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    disabled={saving}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setError('');
                    }}
                    placeholder="Enter temporary password"
                    className="input-glass erp-field"
                    style={{
                      width: '100%',
                      height: '36px',
                      padding: '6px 36px 6px 10px',
                      border: '1px solid #cbd5e1',
                      borderRadius: '6px',
                      fontSize: '13px',
                      boxSizing: 'border-box',
                      backgroundColor: '#ffffff',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: '#64748b',
                      cursor: 'pointer',
                      padding: 0,
                      display: 'flex',
                      alignItems: 'center',
                    }}
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

                <PasswordStrength evaluation={evaluation} password={password} alwaysVisible />

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '14px', paddingTop: '10px', borderTop: '1px solid #e2e8f0' }}>
                  <button
                    type="button"
                    className="erp-button"
                    disabled={saving}
                    onClick={() => {
                      setShowChangeForm(false);
                      setPassword('');
                      setError('');
                    }}
                    style={{
                      height: '36px',
                      padding: '0 16px',
                      border: '1px solid #cbd5e1',
                      borderRadius: '6px',
                      backgroundColor: '#ffffff',
                      color: '#334155',
                      fontWeight: 600,
                      fontSize: 'var(--erp-text-small, 13px)',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transition: 'all 0.15s ease',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = '#f8fafc';
                      e.currentTarget.style.borderColor = '#94a3b8';
                      e.currentTarget.style.color = '#0f172a';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = '#ffffff';
                      e.currentTarget.style.borderColor = '#cbd5e1';
                      e.currentTarget.style.color = '#334155';
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="erp-button erp-button-primary"
                    disabled={saving}
                    style={{
                      height: '36px',
                      padding: '0 18px',
                      borderRadius: '6px',
                      backgroundColor: '#0284c7',
                      color: '#ffffff',
                      border: 'none',
                      fontWeight: 600,
                      fontSize: 'var(--erp-text-small, 13px)',
                      cursor: saving ? 'not-allowed' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      transition: 'background-color 0.15s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#0369a1')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#0284c7')}
                  >
                    {saving ? 'Updating…' : 'Update Password'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </RecordDetailsModal>
      )}

      {/* Confirmation Dialog for Cancelling Request */}
      {cancellingPerson && (
        <div className="modal-backdrop purchasing-no-shadows" style={{ zIndex: 1050, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-reset-title"
            style={{
              width: 'min(420px, calc(100vw - 24px))',
              backgroundColor: '#ffffff',
              borderRadius: '10px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ width: '36px', height: '36px', borderRadius: '8px', backgroundColor: '#fee2e2', color: '#dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <AlertCircle size={20} />
              </div>
              <div>
                <h3 id="cancel-reset-title" style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>
                  Cancel Password Reset Request?
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748b' }}>
                  {cancellingPerson.fullName || cancellingPerson.username}
                </p>
              </div>
            </div>
            <p style={{ margin: 0, fontSize: '13px', color: '#475569', lineHeight: 1.5 }}>
              Are you sure you want to cancel this password reset request? The request will be marked as cancelled.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '8px' }}>
              <button
                type="button"
                className="erp-button"
                disabled={cancelling}
                onClick={() => setCancellingPerson(null)}
                style={{ height: '34px', padding: '0 14px', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', color: '#334155', fontWeight: 600, fontSize: '12.5px', cursor: 'pointer' }}
              >
                Keep Request
              </button>
              <button
                type="button"
                className="erp-button"
                disabled={cancelling}
                onClick={confirmCancelRequest}
                style={{ height: '34px', padding: '0 14px', borderRadius: '6px', border: 'none', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: 600, fontSize: '12.5px', cursor: 'pointer' }}
              >
                {cancelling ? 'Cancelling…' : 'Cancel Request'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
