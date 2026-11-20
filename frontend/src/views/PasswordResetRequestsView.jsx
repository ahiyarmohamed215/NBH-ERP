import React, { useState, useMemo } from 'react';
import { KeyRound, X, Clock, AlertCircle, ShieldCheck } from 'lucide-react';
import { userApi } from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import EmployeeDirectoryToolbar from '../components/EmployeeDirectoryToolbar';
import FilterSelect from '../components/FilterSelect';
import StatusBadge from '../components/StatusBadge';
import PasswordStrength from '../components/PasswordStrength';
import SalesTableEmptyState from '../components/SalesTableEmptyState';
import { evaluatePassword } from '../utils/authValidation';
import { printA4Report } from '../utils/printReport';

const getRequestDate = person => {
  const match = person?.passwordResetNotes?.match(/^Reset requested by user on (.+)$/)?.[1];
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

const isToday = person => {
  const d = getRequestDate(person);
  if (!d) return false;
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
};

const isOlderThan24h = person => {
  const d = getRequestDate(person);
  if (!d) return false;
  return Date.now() - d.getTime() > 24 * 60 * 60 * 1000;
};

const requestDate = notes => {
  const timestamp = notes?.match(/^Reset requested by user on (.+)$/)?.[1];
  if (!timestamp) return notes || 'Pending request';
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? 'Pending request' : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

export default function PasswordResetRequestsView({ requests = [], loading, refreshing, canManage, onRefresh }) {
  const { addToast } = useToast();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selected, setSelected] = useState(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Statistics
  const stats = useMemo(() => {
    const total = requests.length;
    const today = requests.filter(isToday).length;
    const older24h = requests.filter(isOlderThan24h).length;
    const active = requests.filter(r => r.isActive !== false).length;
    return { total, today, older24h, active };
  }, [requests]);

  // Filtered requests
  const filtered = useMemo(() => {
    return requests.filter(person => {
      if (statusFilter === 'TODAY' && !isToday(person)) return false;
      if (statusFilter === 'OLDER_24H' && !isOlderThan24h(person)) return false;
      if (statusFilter === 'ACTIVE' && person.isActive === false) return false;
      if (statusFilter === 'INACTIVE' && person.isActive !== false) return false;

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
  }, [requests, statusFilter, query]);

  const evaluation = evaluatePassword(password, selected?.username, selected?.email);

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    if (evaluation.error) {
      setError(evaluation.error);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await userApi.resetPassword(selected.id, password);
      setSelected(null);
      setPassword('');
      addToast('Temporary password emailed. The employee must change it at next sign-in.', 'success');
      await onRefresh();
    } catch (failure) {
      setError(failure.response?.data?.message || failure.message || 'Password reset failed.');
    } finally {
      setSaving(false);
    }
  }

  const print = () => printA4Report({
    title: 'Password reset requests',
    columns: [
      { header: 'Employee', accessor: 'fullName' },
      { header: 'Username', accessor: 'username' },
      { header: 'Email', accessor: 'email' },
      { header: 'Request', accessor: r => requestDate(r.passwordResetNotes) },
      { header: 'Status', accessor: r => r.isActive !== false ? 'ACTIVE' : 'INACTIVE' },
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
          onClick={() => setStatusFilter('TODAY')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setStatusFilter('TODAY'); } }}
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '8px',
            border: statusFilter === 'TODAY' ? '1px solid #d97706' : '1px solid #e2e8f0',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            cursor: 'pointer',
            boxShadow: statusFilter === 'TODAY' ? '0 0 0 1px #d97706' : 'none',
            transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
          }}
          title="Filter by requests submitted today"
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
              Requested Today
            </div>
            <div style={{ fontSize: 'var(--erp-text-section, 18px)', fontWeight: 700, color: '#0f172a', marginTop: '2px', lineHeight: 1.1 }}>
              {stats.today}
            </div>
          </div>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => setStatusFilter('OLDER_24H')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setStatusFilter('OLDER_24H'); } }}
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '8px',
            border: statusFilter === 'OLDER_24H' ? '1px solid #dc2626' : '1px solid #e2e8f0',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            cursor: 'pointer',
            boxShadow: statusFilter === 'OLDER_24H' ? '0 0 0 1px #dc2626' : 'none',
            transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
          }}
          title="Filter by requests pending over 24 hours"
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
              Older Than 24h
            </div>
            <div style={{ fontSize: 'var(--erp-text-section, 18px)', fontWeight: 700, color: stats.older24h > 0 ? '#dc2626' : '#0f172a', marginTop: '2px', lineHeight: 1.1 }}>
              {stats.older24h}
            </div>
          </div>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => setStatusFilter('ACTIVE')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setStatusFilter('ACTIVE'); } }}
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '8px',
            border: statusFilter === 'ACTIVE' ? '1px solid #16a34a' : '1px solid #e2e8f0',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            cursor: 'pointer',
            boxShadow: statusFilter === 'ACTIVE' ? '0 0 0 1px #16a34a' : 'none',
            transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
          }}
          title="Filter by active employee accounts"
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
            <ShieldCheck size={20} />
          </div>
          <div>
            <div style={{ fontSize: 'var(--erp-text-caption, 11px)', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Active Accounts
            </div>
            <div style={{ fontSize: 'var(--erp-text-section, 18px)', fontWeight: 700, color: '#0f172a', marginTop: '2px', lineHeight: 1.1 }}>
              {stats.active}
            </div>
          </div>
        </div>
      </div>

      {/* Directory Toolbar with Search & Filter next to Search Bar */}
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
            title="Filter password reset requests"
            ariaLabel="Filter password reset requests"
          >
            <option value="ALL">All Requests</option>
            <option value="TODAY">Today</option>
            <option value="OLDER_24H">Older than 24h</option>
            <option value="ACTIVE">Active Accounts</option>
            <option value="INACTIVE">Inactive Accounts</option>
          </FilterSelect>
        }
        controls={
          (statusFilter !== 'ALL' || query) && (
            <button
              className="erp-button"
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setQuery('');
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
          )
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
                    ? 'Try a different search or clear your filter to see more requests.'
                    : 'Password reset requests submitted by employees will appear here.'
                }
              />
            ) : (
              filtered.map(person => (
                <tr key={person.id}>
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
                      {isOlderThan24h(person) && (
                        <span title="Request pending over 24 hours" style={{ display: 'inline-flex', alignItems: 'center', color: '#dc2626' }}>
                          <AlertCircle size={13} />
                        </span>
                      )}
                      {requestDate(person.passwordResetNotes)}
                    </span>
                  </td>
                  <td className="erp-table-cell">
                    <StatusBadge status={person.isActive !== false ? 'ACTIVE' : 'INACTIVE'} />
                  </td>
                  <td className="erp-table-cell erp-table-actions">
                    {canManage && (
                      <button
                        type="button"
                        className="erp-table-icon-action"
                        title={`Reset password for ${person.email}`}
                        aria-label={`Reset password for ${person.email}`}
                        onClick={() => {
                          setSelected(person);
                          setPassword('');
                          setError('');
                        }}
                      >
                        <KeyRound size={16} />
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="modal-backdrop">
          <div className="employee-reset-dialog" role="dialog" aria-modal="true" aria-labelledby="reset-password-title">
            <div className="employee-request-toolbar grn-style-actions">
              <h2 id="reset-password-title">Reset employee password</h2>
              <button
                type="button"
                className="erp-table-icon-action"
                aria-label="Close reset password"
                disabled={saving}
                onClick={() => {
                  setSelected(null);
                  setPassword('');
                }}
              >
                <X size={18} />
              </button>
            </div>
            <p>
              A temporary password will be sent to <strong>{selected.email}</strong>. The employee must change it before using the system.
            </p>
            <form onSubmit={submit} noValidate>
              <label className="supplier-editor-field" htmlFor="reset-temporary-password">
                Temporary password
                <input
                  autoFocus
                  id="reset-temporary-password"
                  className="erp-field"
                  type="password"
                  autoComplete="new-password"
                  maxLength={100}
                  value={password}
                  disabled={saving}
                  onChange={event => {
                    setPassword(event.target.value);
                    setError('');
                  }}
                />
              </label>
              <PasswordStrength evaluation={evaluation} password={password} alwaysVisible />
              {error && (
                <p role="alert" className="supplier-field-error">
                  {error}
                </p>
              )}
              <div className="employee-request-actions">
                <button
                  type="button"
                  className="erp-button"
                  disabled={saving}
                  onClick={() => {
                    setSelected(null);
                    setPassword('');
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="erp-button erp-button-primary"
                  disabled={saving}
                >
                  {saving ? 'Sending…' : 'Update and email password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
