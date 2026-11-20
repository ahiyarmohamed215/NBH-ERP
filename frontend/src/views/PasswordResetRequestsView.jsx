import React, {useState} from 'react';
import {KeyRound, X} from 'lucide-react';
import {userApi} from '../api/apiClient';
import {useToast} from '../context/ToastContext';
import EmployeeDirectoryToolbar from '../components/EmployeeDirectoryToolbar';
import PasswordStrength from '../components/PasswordStrength';
import SalesTableEmptyState from '../components/SalesTableEmptyState';
import {evaluatePassword} from '../utils/authValidation';
import {printA4Report} from '../utils/printReport';

const requestDate = notes => {
  const timestamp = notes?.match(/^Reset requested by user on (.+)$/)?.[1];
  if (!timestamp) return notes || 'Pending request';
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? 'Pending request' : date.toLocaleString(undefined, {dateStyle:'medium', timeStyle:'short'});
};

export default function PasswordResetRequestsView({requests = [], loading, refreshing, canManage, onRefresh}) {
  const {addToast} = useToast();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const filtered = requests.filter(person => [person.fullName, person.username, person.email].some(value => value?.toLowerCase().includes(query.toLowerCase())));
  const evaluation = evaluatePassword(password, selected?.username, selected?.email);
  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    if (evaluation.error) {setError(evaluation.error); return;}
    setSaving(true); setError('');
    try {
      await userApi.resetPassword(selected.id, password);
      setSelected(null); setPassword('');
      addToast('Temporary password emailed. The employee must change it at next sign-in.', 'success');
      await onRefresh();
    } catch (failure) {setError(failure.response?.data?.message || failure.message || 'Password reset failed.');}
    finally {setSaving(false);}
  }
  const print = () => printA4Report({title: 'Password reset requests', columns: [{header:'Employee',accessor:'fullName'},{header:'Username',accessor:'username'},{header:'Email',accessor:'email'}], data:filtered});
  return <section className="employee-request-page" aria-label="Password reset requests">
    <EmployeeDirectoryToolbar value={query} onChange={event => setQuery(event.target.value)} onClear={() => setQuery('')} placeholder="Search password reset requests..." ariaLabel="Search password reset requests" onPrint={print} onRefresh={onRefresh} loading={loading || refreshing} printTitle="Print password reset requests" refreshTitle="Refresh password reset requests" />
    <div className="erp-table-frame erp-table-scroll"><table className={`erp-table${!loading && !filtered.length ? ' sales-table-is-empty' : ''}`}>
      <thead><tr>{['Employee','Username','Registered email','Request','Actions'].map(label => <th className={`erp-table-heading${label === 'Actions' ? ' erp-table-actions' : ''}`} key={label}>{label}</th>)}</tr></thead>
      <tbody style={refreshing ? { opacity: 0.65, pointerEvents: 'none', transition: 'opacity 0.15s ease' } : { transition: 'opacity 0.15s ease' }}>{loading && requests.length === 0 ? <tr><td colSpan={5}>Loading requests...</td></tr> : filtered.length === 0 ? (
        <SalesTableEmptyState
          colSpan={5}
          title={requests.length ? 'No Requests Match Your Filters' : 'No Password Reset Requests'}
          description={
            requests.length
              ? 'Try a different search to see more requests.'
              : 'Password reset requests submitted by employees will appear here.'
          }
        />
      ) : filtered.map(person => <tr key={person.id}>
        <td className="erp-table-cell">{person.fullName || person.username}</td><td className="erp-table-cell">{person.username}</td><td className="erp-table-cell">{person.email}</td><td className="erp-table-cell erp-table-date">{requestDate(person.passwordResetNotes)}</td>
        <td className="erp-table-cell erp-table-actions">{canManage && <button type="button" className="erp-table-icon-action" title={`Reset password for ${person.email}`} aria-label={`Reset password for ${person.email}`} onClick={() => {setSelected(person); setPassword(''); setError('');}}><KeyRound size={16} /></button>}</td>
      </tr>)}</tbody>
    </table></div>
    {selected && <div className="modal-backdrop"><div className="employee-reset-dialog" role="dialog" aria-modal="true" aria-labelledby="reset-password-title">
      <div className="employee-request-toolbar grn-style-actions"><h2 id="reset-password-title">Reset employee password</h2><button type="button" className="erp-table-icon-action" aria-label="Close reset password" disabled={saving} onClick={() => {setSelected(null); setPassword('');}}><X size={18} /></button></div>
      <p>A temporary password will be sent to <strong>{selected.email}</strong>. The employee must change it before using the system.</p>
      <form onSubmit={submit} noValidate><label className="supplier-editor-field" htmlFor="reset-temporary-password">Temporary password<input autoFocus id="reset-temporary-password" className="erp-field" type="password" autoComplete="new-password" maxLength={100} value={password} disabled={saving} onChange={event => {setPassword(event.target.value); setError('');}} /></label>
        <PasswordStrength evaluation={evaluation} password={password} alwaysVisible />
        {error && <p role="alert" className="supplier-field-error">{error}</p>}
        <div className="employee-request-actions"><button type="button" className="erp-button" disabled={saving} onClick={() => {setSelected(null); setPassword('');}}>Cancel</button><button type="submit" className="erp-button erp-button-primary" disabled={saving}>{saving ? 'Sending…' : 'Update and email password'}</button></div>
      </form>
    </div></div>}
  </section>;
}
