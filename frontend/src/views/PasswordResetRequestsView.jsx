import React, { useState, useMemo, useRef } from 'react';
import { KeyRound, X, Eye, EyeOff, Printer } from 'lucide-react';
import { userApi } from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import EmployeeDirectoryToolbar from '../components/EmployeeDirectoryToolbar';
import FilterSelect from '../components/FilterSelect';
import StatusBadge from '../components/StatusBadge';
import PasswordStrength from '../components/PasswordStrength';
import PurchasingStatusDialog from '../components/PurchasingStatusDialog';
import SalesTableEmptyState from '../components/SalesTableEmptyState';
import DateRangePicker, { matchesDateRange } from '../components/DateRangePicker';
import RecordDetailsModal from '../components/RecordDetailsModal';
import { staffCode } from '../utils/staffCode';
import { evaluatePassword } from '../utils/authValidation';
import { printA4Report } from '../utils/printReport';
import '../components/SupplierDetailsModal.css';
import '../components/RecordActions.css';
import './PasswordResetRequestsView.css';

export const getRequestDate = person => {
  const match = person?.passwordResetNotes?.split('\n')[0]?.match(/^(?:Reset requested by user on|Password changed by administrator on|Reset request cancelled on) (.+)$/)?.[1];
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
  const match = notes.split('\n')[0].match(/^(?:Reset requested by user on|Password changed by administrator on|Reset request cancelled on) (.+)$/);
  if (!match) return notes;
  const date = new Date(match[1]);
  if (Number.isNaN(date.getTime())) return notes;
  const formatted = date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  if (notes.toLowerCase().includes('cancelled')) return `Cancelled (${formatted})`;
  if (notes.toLowerCase().includes('changed')) return `Changed (${formatted})`;
  return formatted;
};

export const getCancellationReason = person => getRequestStatus(person) === 'CANCELLED' ? (person?.passwordResetNotes?.split('\nReason: ').slice(1).join('\nReason: ') || '') : '';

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

export const formatRequestedDate = person => {
  const requested = person?.passwordResetRequestedAt || person?.passwordResetNotes?.split('\n')[0]?.match(/^Reset requested by user on (.+)$/)?.[1];
  return requested ? formatRequestDate({passwordResetNotes: `Reset requested by user on ${requested}`}) : '—';
};

const temporaryPasswordKey = person => {
  if (!person) return null;
  if (person.resetHistoryId) return `${person.id}:history:${person.resetHistoryId}`;
  const requested = person.passwordResetRequestedAt || (getRequestStatus(person) === 'PENDING' ? getRequestDate(person)?.toISOString() : null);
  const timestamp = requested ? new Date(requested).getTime() : NaN;
  return Number.isFinite(timestamp) ? `${person.id}:${timestamp}` : `${person.id}:event:${person.passwordResetNotes || 'current'}`;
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
  const [savedPasswords, setSavedPasswords] = useState({});
  const [revealSavedPassword, setRevealSavedPassword] = useState(false);
  const [revealingPassword, setRevealingPassword] = useState(false);
  const [passwordRevealError, setPasswordRevealError] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const openPasswordChange = person => {
    if (!canManage || person.resetHistoryId || getRequestStatus(person) !== 'PENDING') return;
    setSelected(person);
    setShowChangeForm(true);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setRevealSavedPassword(false);
    setError('');
  };
  const closePasswordChange = () => {
    if (saving) return;
    setSelected(null);
    setShowChangeForm(false);
    setPassword('');
    setConfirmPassword('');
    setError('');
  };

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
  const selectedPasswordKey = useRef(null);
  selectedPasswordKey.current = temporaryPasswordKey(selected);
  const savedTemporaryPassword = savedPasswords[temporaryPasswordKey(selected)] || '';
  const evaluation = evaluatePassword(password, selected?.username, selected?.email);
  const toggleSavedPassword = async () => {
    if (!selected || !canManage || revealingPassword) return;
    if (revealSavedPassword) { setRevealSavedPassword(false); return; }
    setPasswordRevealError('');
    if (savedTemporaryPassword) { setRevealSavedPassword(true); return; }
    const recordKey = temporaryPasswordKey(selected);
    setRevealingPassword(true);
    try {
      const response = await userApi.revealTemporaryPassword(selected.id, selected.resetHistoryId || null);
      const data = response.data?.data || response.data;
      if (!data?.password) throw new Error('Temporary password is unavailable for this request.');
      if (selectedPasswordKey.current !== recordKey) return;
      setSavedPasswords(previous => ({...previous,[recordKey]:data.password}));
      setRevealSavedPassword(true);
    } catch (failure) { if(selectedPasswordKey.current === recordKey) setPasswordRevealError(failure.response?.data?.message || failure.message || 'Unable to reveal the temporary password.'); }
    finally { setRevealingPassword(false); }
  };

  async function submit(event) {
    event.preventDefault();
    if (saving || !selected || !canManage || getRequestStatus(selected) !== 'PENDING') return;
    if (password !== confirmPassword) { setError('Passwords do not match. Enter the same password in both fields.'); return; }
    if (evaluation.error) {
      setError(evaluation.error);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await userApi.resetPassword(selected.id, password);

      const changedAt = new Date().toISOString();
      const updatedRequest = {...selected, resetStatus:'CHANGED', passwordResetRequested:false, mustChangePassword:true, temporaryPasswordAvailable:true, passwordResetRequestedAt:selected.passwordResetRequestedAt || getRequestDate(selected)?.toISOString(), passwordResetNotes:`Password changed by administrator on ${changedAt}`};
      setSelected(updatedRequest);
      const credentialKey = temporaryPasswordKey(updatedRequest);
      if (credentialKey) setSavedPasswords(previous => ({...previous, [credentialKey]:password}));
      setRevealSavedPassword(false);
      setShowChangeForm(false);
      setPassword('');
      setConfirmPassword('');
      addToast('Password saved. Share the temporary password manually. The employee must change it at next sign-in.', 'success');
      await onRefresh();
    } catch (failure) {
      setError(failure.response?.data?.message || failure.message || 'Password reset failed.');
    } finally {
      setSaving(false);
    }
  }

  const cancelRequest = async event => {
    event?.preventDefault();
    if (!selected || !canManage || cancelling || getRequestStatus(selected) !== 'PENDING') return;
    const reason = cancelReason.trim();
    if (!reason) { setCancelError('Cancellation reason is required.'); return; }
    setCancelling(true);
    setCancelError('');
    try {
      await userApi.cancelPasswordReset(selected.id, reason);
      setSelected(previous => ({...previous, resetStatus:'CANCELLED', passwordResetRequested:false, passwordResetRequestedAt:previous.passwordResetRequestedAt || getRequestDate(previous)?.toISOString(), passwordResetNotes:`Reset request cancelled on ${new Date().toISOString()}\nReason: ${reason}`}));
      setCancelOpen(false);
      setCancelReason('');
      addToast('Password reset request cancelled.', 'success');
      await onRefresh();
    } catch (failure) {
      setCancelError(failure.response?.data?.message || failure.message || 'Unable to cancel the request.');
    } finally { setCancelling(false); }
  };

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
        { field: 'Requested Date', value: formatRequestedDate(person) },
        ...(getRequestStatus(person) !== 'PENDING' ? [{field: getRequestStatus(person) === 'CHANGED' ? 'Changed Date' : 'Cancelled Date', value:formatRequestDate(person)}] : []),
        { field: 'Request Notes', value: formatRequestNotes(person.passwordResetNotes) },
        { field: 'Additional note', value: person.passwordResetAdditionalNote || '—' },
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
      {/* Directory Toolbar with Search, Status Filter & Date Range Filter like GRN */}
      <EmployeeDirectoryToolbar
        value={query}
        onChange={event => setQuery(event.target.value)}
        onClear={() => setQuery('')}
        placeholder="Search password reset requests..."
        ariaLabel="Search password reset requests"
        searchSibling={
          <>
            <DateRangePicker documentType="Password Resets" placeholder="Date Range" from={fromDate} to={toDate} onChange={(start,end) => {setFromDate(start);setToDate(end);}} />
            <FilterSelect value={statusFilter} onChange={event => setStatusFilter(event.target.value)} style={{width:'140px'}} title="Filter password reset requests by status" ariaLabel="Filter password reset requests by status">
              <option value="ALL">All Statuses</option><option value="PENDING">Pending</option><option value="CANCELLED">Cancelled</option><option value="CHANGED">Changed</option>
            </FilterSelect>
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
                    key={`${person.id}-${person.resetHistoryId || 'current'}`}
                    onClick={() => {
                      setRevealSavedPassword(false);
                      setPasswordRevealError('');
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
                        <StatusBadge status="PENDING" label="Pending" />
                      ) : itemStatus === 'CANCELLED' ? (
                        <StatusBadge status="CANCELLED" label="Cancelled" />
                      ) : (
                        <StatusBadge status="ACTIVE" label="Changed" />
                      )}
                    </td>
                    <td className="erp-table-cell erp-table-actions">
                      <div className="erp-row-actions">
                        {canManage && itemStatus === 'PENDING' && <button type="button" className="employee-change-password-action" aria-label={`Change password for ${person.fullName || person.username}`} onClick={event => {event.stopPropagation();openPasswordChange(person);}}><KeyRound size={13} />Change Password</button>}
                        <button type="button" className="erp-table-icon-action" title="Print password reset request" aria-label={`Print password reset request for ${person.fullName || person.username}`} onClick={event => {event.stopPropagation();printSingle(person);}}><Printer size={13}/></button>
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
      {selected && !showChangeForm && !cancelOpen && (
        <RecordDetailsModal
          label="Reset password"
          title={selected.fullName || selected.username || 'Employee'}
          subtitle={`Employee${selected.username ? ` · @${selected.username}` : ''} · ${staffCode(selected)}`}
          status={selectedStatus === 'PENDING' ? 'PENDING' : selectedStatus === 'CANCELLED' ? 'CANCELLED' : 'ACTIVE'}
          badge={<StatusBadge status={selectedStatus === 'PENDING' ? 'PENDING' : selectedStatus === 'CANCELLED' ? 'CANCELLED' : 'ACTIVE'} label={selectedStatus === 'PENDING' ? 'Pending' : selectedStatus === 'CANCELLED' ? 'Cancelled' : 'Changed'} />}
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
            ...(canManage && selectedStatus === 'CHANGED' ? [['Password', <div className="saved-password-field">{savedTemporaryPassword || selected.temporaryPasswordAvailable ? <span className="saved-password-detail"><span aria-label="Saved temporary password" data-revealed={revealSavedPassword}>{revealSavedPassword && savedTemporaryPassword ? savedTemporaryPassword : '••••••••••••'}</span><button type="button" className="saved-password-eye" disabled={revealingPassword} title={revealSavedPassword ? 'Hide password' : 'Show issued temporary password'} aria-label={revealSavedPassword ? 'Hide saved password' : 'Show saved password'} aria-pressed={revealSavedPassword} onClick={toggleSavedPassword}>{revealSavedPassword ? <EyeOff size={16}/> : <Eye size={16}/>}</button></span> : <span className="saved-password-unavailable">No temporary password was saved for this older request</span>}{passwordRevealError && <small role="alert" className="supplier-field-error">{passwordRevealError}</small>}</div>]] : []),
            ['Additional note', selected.passwordResetAdditionalNote || '—'],
            ['Employment type', selected.employeeType || 'Full-time'],
            ['Requested date', formatRequestedDate(selected)],
            ...(selectedStatus !== 'PENDING' ? [[selectedStatus === 'CHANGED' ? 'Changed date' : 'Cancelled date', formatRequestDate(selected)]] : []),
            ...(getCancellationReason(selected) ? [['Cancellation reason', getCancellationReason(selected), true]] : []),
          ]}
          onClose={() => {
            setRevealSavedPassword(false);
            setPasswordRevealError('');
            setSelected(null);
            setShowChangeForm(false);
            setPassword('');
            setError('');
          }}
          onPrint={() => printSingle(selected)}
          printTitle="Print Password Reset Request"
          allowDraftPrint={true}
          className="supplier-inspection supplier-floating-card password-reset-details"
          actions={canManage && selectedStatus === 'PENDING' ? <div className="password-details-action"><button type="button" className="employee-change-password-action" onClick={() => openPasswordChange(selected)}><KeyRound size={13} />Change Password</button>{selectedStatus === 'PENDING' && <button type="button" className="employee-cancel-reset-action" onClick={() => {setCancelReason('');setCancelError('');setCancelOpen(true);}}>Cancel Request</button>}</div> : null}
        />
      )}

      {selected && cancelOpen && canManage && selectedStatus === 'PENDING' && (
        <PurchasingStatusDialog
          pending={{type:'Password reset request',number:`${selected.fullName || selected.username} · ${staffCode(selected)}`,current:'PENDING',target:'CANCELLED',description:'Cancel this password reset request. The reason will be saved and shown in the request details.'}}
          title="Cancel Password Reset Request"
          confirmLabel="Confirm Cancellation"
          closeLabel="Back"
          reasonPlaceholder="Enter the reason for cancelling this request..."
          reason={cancelReason}
          maxReasonLength={180}
          serverError={cancelError}
          onReasonChange={value => {setCancelReason(value);setCancelError('');}}
          busy={cancelling}
          onClose={() => setCancelOpen(false)}
          onConfirm={cancelRequest}
        />
      )}

      {selected && showChangeForm && canManage && selectedStatus === 'PENDING' && (
        <div className="modal-backdrop purchasing-no-shadows password-change-backdrop">
          <section className="password-change-dialog" role="dialog" aria-modal="true" aria-labelledby="reset-password-title" onKeyDown={event => {if(event.key === 'Escape'){event.stopPropagation();closePasswordChange();}}}>
            <header><span className="password-change-symbol"><KeyRound size={20} /></span><h2 id="reset-password-title">Change Password</h2><button type="button" className="password-change-close" aria-label="Close change password" disabled={saving} onClick={closePasswordChange}><X size={18} /></button></header>
            <form onSubmit={submit} noValidate aria-busy={saving}>
              <p className="password-change-person"><strong>{selected.fullName || selected.username}</strong><span>{selected.email || selected.username}</span></p>
              <label htmlFor="reset-temporary-password">New password</label>
              <div className="password-change-input"><input autoFocus id="reset-temporary-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={password} disabled={saving} onChange={event => {setPassword(event.target.value);setError('');}} aria-invalid={Boolean(error)} aria-describedby={error ? 'password-change-error' : undefined} /><button type="button" aria-label={showPassword ? 'Hide passwords' : 'Show passwords'} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
              <label htmlFor="reset-confirm-password">Confirm new password</label>
              <div className="password-change-input"><input id="reset-confirm-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={confirmPassword} disabled={saving} onChange={event => {setConfirmPassword(event.target.value);setError('');}} aria-invalid={Boolean(error && password !== confirmPassword)} aria-describedby={error ? 'password-change-error' : undefined} /></div>
              {error && <p className="supplier-field-error" id="password-change-error" role="alert">{error}</p>}
              <div className="password-change-strength"><PasswordStrength evaluation={evaluation} password={password} alwaysVisible /></div>
              <footer><button type="button" className="btn btn-glass erp-button password-change-cancel" disabled={saving} onClick={closePasswordChange}>Cancel</button><button type="submit" className="erp-button erp-button-primary" disabled={saving}>{saving ? 'Saving…' : 'Save Password'}</button></footer>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
