import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  X,
  Save,
  LoaderCircle,
  UserCheck,
} from 'lucide-react';
import { staffCode } from '../utils/staffCode';
import StatusBadge from './StatusBadge';
import EmployeeRoleSelect from './EmployeeRoleSelect';
import FilterSelect from './FilterSelect';
import './SupplierEditorModal.css';
import './AllocationWorkspace.css';

export default function EmployeeEditorModal({
  form,
  setForm,
  editing,
  selectedEmployee,
  saving,
  roles = [],
  onClose,
  onSubmit,
}) {
  const [errors, setErrors] = useState({});
  const [attemptedCreate, setAttemptedCreate] = useState(false);
  const formRef = useRef(null);

  useEffect(() => {
    const previous = document.activeElement;
    formRef.current?.elements.namedItem('fullName')?.focus();
    return () => previous?.focus();
  }, []);

  const isSuperAdmin = Boolean(
    selectedEmployee &&
    (selectedEmployee.roles || []).some((r) => {
      const name = typeof r === 'string' ? r : r.name;
      return name === 'ROLE_SUPER_ADMIN' || name === 'SUPER_ADMIN';
    })
  );

  const isDraft = editing && form.status === 'DRAFT';
  const activeRoles = useMemo(() => {
    return (roles || []).filter((r) =>
      typeof r === 'object' ? (r.status || 'ACTIVE').toUpperCase() === 'ACTIVE' : true
    );
  }, [roles]);

  const formatRoleName = (rName) => {
    if (!rName) return 'Staff';
    if (typeof rName !== 'string') rName = rName?.name || '';
    if (rName.startsWith('ROLE_')) {
      const clean = rName.replace(/^ROLE_/, '');
      return clean.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
    }
    return rName;
  };

  const validate = (formData, forDraft = false) => {
    const nextErrors = {};
    if (!forDraft) {
      if (!formData.fullName?.trim()) nextErrors.fullName = 'Required';
      else if (formData.fullName.trim().length < 2) {
        nextErrors.fullName = 'Full name must be at least 2 characters';
      }
      if ((!editing || isDraft) && !formData.username?.trim()) nextErrors.username = 'Required';
      else if ((!editing || isDraft) && formData.username.trim().length < 3) {
        nextErrors.username = 'Username must be at least 3 characters';
      }
      if ((!editing || isDraft) && !formData.password) nextErrors.password = 'Required';
      else if ((!editing || isDraft) && formData.password.length < 6) {
        nextErrors.password = 'Password must be at least 6 characters';
      }
      if (!formData.email?.trim()) nextErrors.email = 'Required';
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
        nextErrors.email = 'Invalid email address format';
      }
      if (!formData.roles || formData.roles.length === 0) {
        nextErrors.roles = 'Required';
      }
    }
    return nextErrors;
  };

  const change = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (attemptedCreate) setErrors((prevErr) => ({ ...prevErr, [field]: validate({ ...form, [field]: value }, false)[field] || '' }));
  };

  const blur = () => {};

  const toggleRole = (roleName) => {
    const isSuperAdminRole = roleName === 'ROLE_SUPER_ADMIN' || roleName === 'SUPER_ADMIN';
    if (isSuperAdmin && isSuperAdminRole && (form.roles || []).includes(roleName)) {
      return;
    }
    const current = form.roles || [];
    const exists = current.includes(roleName);
    const nextRoles = exists ? current.filter((r) => r !== roleName) : [...current, roleName];
    setForm((prev) => ({ ...prev, roles: nextRoles }));
    if (attemptedCreate) setErrors((prevErr) => ({ ...prevErr, roles: validate({ ...form, roles: nextRoles }, false).roles || '' }));
  };

  const clearAllRoles = () => {
    if (isSuperAdmin) {
      setForm((prev) => ({ ...prev, roles: ['ROLE_SUPER_ADMIN'] }));
    } else {
      setForm((prev) => ({ ...prev, roles: [] }));
    }
    if (attemptedCreate) setErrors((prevErr) => ({ ...prevErr, roles: 'Required' }));
  };

  const hasInput = ['fullName', 'username', 'email', 'phone', 'password'].some((field) =>
    String(form[field] || '').trim()
  ) || (form.roles || []).length > 0 || Boolean(form.employeeType && form.employeeType !== 'Full-time');
  const canDraft = hasInput;

  const submit = (event, draft = isDraft) => {
    if (event) event.preventDefault();
    if (saving) return;
    setAttemptedCreate(!draft);
    const next = validate(form, draft);
    setErrors(next);
    if (draft && !hasInput) return;
    if (Object.keys(next).length) {
      formRef.current?.elements.namedItem(Object.keys(next)[0])?.focus();
      return;
    }
    onSubmit(event, draft ? 'DRAFT' : undefined);
  };

  const displayCode = editing ? staffCode(selectedEmployee) : form.employeeCode || 'Generated automatically';

  return (
    <div className="supplier-workspace-shell purchasing-no-shadows">
      <div
        className="allocation-workspace supplier-editor supplier-workspace employee-editor"
        aria-labelledby="employee-editor-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.defaultPrevented && !saving) {
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <header className="allocation-workspace-header">
          <div className="allocation-workspace-title">
            <span className="allocation-title-icon">
              <UserCheck size={23} />
            </span>
            <div>
              <h2 className="erp-dialog-title" id="employee-editor-title">
                {editing ? 'Edit Employee' : 'New Employee'}
              </h2>
              {editing && <p>{displayCode}</p>}
            </div>
          </div>
          <button
            type="button"
            className="purchase-inspection-close allocation-header-close"
            aria-label="Close employee editor"
            disabled={saving}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <form ref={formRef} noValidate onSubmit={(e) => submit(e, false)} aria-busy={saving}>
          <div className="allocation-workspace-body">
            {selectedEmployee?.passwordResetRequested && (
              <div
                role="status"
                style={{
                  backgroundColor: '#fffbeb',
                  border: '1px solid #fef08a',
                  color: '#854d0e',
                  padding: '10px 14px',
                  borderRadius: '6px',
                  fontSize: 'var(--erp-text-caption, 12px)',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  marginBottom: '12px',
                }}
              >
                Password Reset Requested by Employee
              </div>
            )}
            <fieldset disabled={saving} className="supplier-editor-fields">

              <label className="supplier-editor-field" htmlFor="employee-code">
                <span>Staff Code</span>
                <input
                  className="erp-field"
                  id="employee-code"
                  name="employeeCode"
                  aria-label="Staff code"
                  value={displayCode}
                  readOnly={true}
                  style={{ backgroundColor: '#f1f5f9', cursor: 'not-allowed', color: '#0284c7', fontWeight: 600 }}
                />
              </label>

              <label className="supplier-editor-field" htmlFor="employee-fullName">
                <span>
                  Full Name {attemptedCreate && errors.fullName === 'Required' && <span className="supplier-required">Required</span>}
                </span>
                <input
                  className="erp-field"
                  id="employee-fullName"
                  name="fullName"
                  value={form.fullName || ''}
                  aria-invalid={Boolean(errors.fullName)}
                  onChange={(e) => change('fullName', e.target.value)}
                  onBlur={() => blur('fullName')}
                  placeholder="Employee full name"
                />
                {errors.fullName && errors.fullName !== 'Required' && <small className="supplier-field-error">{errors.fullName}</small>}
              </label>

              <label className="supplier-editor-field" htmlFor="employee-username">
                <span>
                  Username {attemptedCreate && errors.username === 'Required' && <span className="supplier-required">Required</span>}
                </span>
                <input
                  className="erp-field"
                  id="employee-username"
                  name="username"
                  value={form.username || ''}
                  disabled={editing && !isDraft}
                  aria-invalid={Boolean(errors.username)}
                  onChange={(e) => change('username', e.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, ''))}
                  onBlur={() => blur('username')}
                  placeholder="Unique username (e.g. john.doe)"
                  style={editing && !isDraft ? { backgroundColor: '#f1f5f9', cursor: 'not-allowed' } : {}}
                />
                {errors.username && errors.username !== 'Required' && <small className="supplier-field-error">{errors.username}</small>}
              </label>

              <label className="supplier-editor-field" htmlFor="employee-email">
                <span>
                  Email Address {attemptedCreate && errors.email === 'Required' && <span className="supplier-required">Required</span>}
                </span>
                <input
                  className="erp-field"
                  type="email"
                  id="employee-email"
                  name="email"
                  value={form.email || ''}
                  aria-invalid={Boolean(errors.email)}
                  onChange={(e) => change('email', e.target.value)}
                  onBlur={() => blur('email')}
                  placeholder="name@example.com"
                />
                {errors.email && errors.email !== 'Required' && <small className="supplier-field-error">{errors.email}</small>}
              </label>

              <label className="supplier-editor-field" htmlFor="employee-phone">
                <span>Contact Number</span>
                <input
                  className="erp-field"
                  type="tel"
                  id="employee-phone"
                  name="phone"
                  value={form.phone || ''}
                  onChange={(e) => change('phone', e.target.value)}
                  placeholder="+94 77 123 4567"
                />
              </label>

              <label className="supplier-editor-field" htmlFor="employee-password">
                <span>
                  {editing && !isDraft ? 'Update Password' : 'Password'}{' '}
                  {attemptedCreate && errors.password === 'Required' && <span className="supplier-required">Required</span>}
                </span>
                <input
                  className="erp-field"
                  type="password"
                  id="employee-password"
                  name="password"
                  value={form.password || ''}
                  aria-invalid={Boolean(errors.password)}
                  onChange={(e) => change('password', e.target.value)}
                  onBlur={() => blur('password')}
                  placeholder={
                    editing
                      ? 'Leave blank to keep current password'
                      : 'Temporary password (min. 6 characters)'
                  }
                />
                {errors.password && errors.password !== 'Required' && <small className="supplier-field-error">{errors.password}</small>}
              </label>

              <div className="supplier-editor-field">
                <span>Assign Role {attemptedCreate && errors.roles === 'Required' && <span className="supplier-required">Required</span>}</span>
                <EmployeeRoleSelect roles={activeRoles} value={form.roles || []} formatRoleName={formatRoleName} onToggle={toggleRole} onClear={clearAllRoles} isSuperAdmin={isSuperAdmin} invalid={Boolean(errors.roles)} />
                {errors.roles && errors.roles !== 'Required' && <small className="supplier-field-error">{errors.roles}</small>}
              </div>

              <label className="supplier-editor-field" htmlFor="employee-type">
                <span>Employment Type</span>
                <FilterSelect
                  variant="field"
                  aria-label="Employment Type"
                  id="employee-type"
                  name="employeeType"
                  value={form.employeeType || 'Full-time'}
                  onChange={(e) => change('employeeType', e.target.value)}
                  style={{ height: '38px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                >
                  <option value="Full-time">Full-time</option>
                  <option value="Part-time">Part-time</option>
                  <option value="Contract">Contract</option>
                </FilterSelect>
              </label>

            </fieldset>

            <aside className="allocation-receipt allocation-inline-review" aria-label="Employee summary">
              <div className="allocation-receipt-heading">
                <span className="allocation-receipt-symbol">
                  <UserCheck size={23} />
                </span>
                <h3>Employee summary</h3>
                <p>Check the details before saving.</p>
              </div>

              <div className="allocation-receipt-section">
                <h4>Employee Profile</h4>
                <strong>{form.fullName || '—'}</strong>
                <dl>
                  {editing && <div><dt>Status</dt><dd><StatusBadge status={isDraft ? 'DRAFT' : form.status || (form.isActive ? 'ACTIVE' : 'INACTIVE')} /></dd></div>}
                  <div>
                    <dt>Staff code</dt>
                    <dd>{displayCode}</dd>
                  </div>
                  <div>
                    <dt>Username</dt>
                    <dd>{form.username ? `@${form.username}` : '—'}</dd>
                  </div>
                </dl>
              </div>

              <div className="allocation-receipt-section">
                <h4>Contact Details</h4>
                <dl>
                  {[
                    ['Email', form.email],
                    ['Phone', form.phone],
                    ['Type', form.employeeType || 'Full-time'],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value || '—'}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="allocation-receipt-notes">
                <h4>Assigned Roles</h4>
                <p>
                  {(form.roles || []).length > 0
                    ? form.roles.map(formatRoleName).join(', ')
                    : 'No role assigned'}
                </p>
              </div>
            </aside>
          </div>

          <footer className="allocation-workspace-actions">
            <span>
              {isDraft
                ? 'Complete the details, then select Create Employee.'
                : 'Staff code is generated automatically.'}
            </span>
            <div>
              <button
                type="button"
                className="allocation-secondary"
                disabled={saving}
                onClick={onClose}
              >
                Cancel
              </button>
              {(!editing || isDraft) && (
                <button
                  type="button"
                  className="allocation-secondary"
                  disabled={saving || !canDraft}
                  onClick={(event) => submit(event, true)}
                >
                  Save draft
                </button>
              )}
              <button
                type="submit"
                className="allocation-primary"
                disabled={saving}
              >
                {saving ? (
                  <LoaderCircle size={15} className="supplier-editor-spinner" />
                ) : (
                  <Save size={15} />
                )}
                {saving ? 'Saving...' : editing && !isDraft ? 'Save Employee' : 'Create Employee'}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}
