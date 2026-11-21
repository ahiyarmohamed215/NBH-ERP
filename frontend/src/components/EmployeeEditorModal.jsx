import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  X,
  Save,
  LoaderCircle,
  UserCheck,
  Phone,
  Check,
  UserX,
} from 'lucide-react';
import { staffCode } from '../utils/staffCode';
import StatusBadge from './StatusBadge';
import EmployeeRoleSelect from './EmployeeRoleSelect';
import FilterSelect from './FilterSelect';
import { signupPhoneInput } from '../utils/authValidation';
import { phoneCountry, phoneError, normalizePhone } from '../utils/purchasingValidation';
import './SupplierEditorModal.css';
import './AllocationWorkspace.css';
import '../views/EmployeeWorkflow.css';

export default function EmployeeEditorModal({
  form,
  setForm,
  editing,
  approving = false,
  selectedEmployee,
  saving,
  roles = [],
  onClose,
  onSubmit,
  onReject,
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

  const initialSnapshot = useRef(null);
  const lastEmployeeId = useRef(null);

  if (editing && (selectedEmployee?.id ?? 'edit') !== lastEmployeeId.current) {
    lastEmployeeId.current = selectedEmployee?.id ?? 'edit';
    initialSnapshot.current = {
      fullName: form.fullName || '',
      username: form.username || '',
      email: form.email || '',
      phone: form.phone || '',
      phoneCountry: form.phoneCountry || phoneCountry(form.phone) || 'LK',
      password: form.password || '',
      employeeType: form.employeeType || 'Full-time',
      roles: [...(form.roles || [])].sort(),
    };
  } else if (!editing && lastEmployeeId.current !== null) {
    lastEmployeeId.current = null;
    initialSnapshot.current = null;
  }

  const hasChanged = useMemo(() => {
    if (approving) return true;
    if (!editing) return true;
    const init = initialSnapshot.current;
    if (!init) return false;

    if ((form.fullName || '').trim() !== (init.fullName || '').trim()) return true;
    if ((form.username || '').trim() !== (init.username || '').trim()) return true;
    if ((form.email || '').trim().toLowerCase() !== (init.email || '').trim().toLowerCase()) return true;
    const currentNormPhone = normalizePhone(form.phone, form.phoneCountry || 'LK');
    const initNormPhone = normalizePhone(init.phone, init.phoneCountry || 'LK');
    if (currentNormPhone !== initNormPhone) return true;
    if ((form.phoneCountry || 'LK') !== (init.phoneCountry || 'LK')) return true;
    if ((form.password || '') !== (init.password || '')) return true;
    if ((form.employeeType || 'Full-time') !== (init.employeeType || 'Full-time')) return true;

    const currentRoles = [...(form.roles || [])].sort();
    const initRoles = [...(init.roles || [])].sort();
    if (currentRoles.length !== initRoles.length) return true;
    for (let i = 0; i < currentRoles.length; i++) {
      if (currentRoles[i] !== initRoles[i]) return true;
    }

    return false;
  }, [editing, form]);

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
      const fullName = String(formData.fullName || '').trim();
      if (!fullName) {
        nextErrors.fullName = 'Required';
      } else if (fullName.length < 2) {
        nextErrors.fullName = 'Full name must be at least 2 characters';
      } else if (fullName.length > 100) {
        nextErrors.fullName = 'Full name must be between 2 and 100 characters';
      } else if (!/^(?=.*\p{L})[\p{L}\p{M} .'-]+$/u.test(fullName)) {
        nextErrors.fullName = 'Full name can only contain letters, spaces, hyphens, apostrophes, and dots.';
      }

      const username = String(formData.username || '').trim();
      if ((!editing && !approving || isDraft) && !username) {
        nextErrors.username = 'Required';
      } else if ((!editing && !approving || isDraft) && username.length < 3) {
        nextErrors.username = 'Username must be at least 3 characters';
      } else if ((!editing && !approving || isDraft) && username.length > 50) {
        nextErrors.username = 'Username must be between 3 and 50 characters';
      } else if ((!editing && !approving || isDraft) && !/^[a-zA-Z0-9._-]+$/.test(username)) {
        nextErrors.username = 'Username can only contain letters, numbers, dots, hyphens, and underscores.';
      }

      const password = formData.password || '';
      if ((!editing && !approving || isDraft) && !password) {
        nextErrors.password = 'Required';
      } else if (password && password.length < 6) {
        nextErrors.password = 'Password must be at least 6 characters';
      }

      const email = String(formData.email || '').trim();
      if (!email && !approving) {
        nextErrors.email = 'Required';
      } else if (email && (email.length > 100 || !/^[A-Za-z0-9_%+-]+(?:\.[A-Za-z0-9_%+-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/.test(email))) {
        nextErrors.email = 'Enter a valid email address (e.g. user@example.com).';
      }

      const country = formData.phoneCountry || phoneCountry(formData.phone) || 'LK';
      const phone = String(formData.phone || '').trim();
      if (!phone && !editing && !approving) {
        nextErrors.phone = 'Required';
      } else if (phone) {
        const pErr = phoneError(phone, country);
        if (pErr) nextErrors.phone = pErr;
      }
    }
    return nextErrors;
  };

  const change = (field, value) => {
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      if (attemptedCreate) {
        setErrors(validate(next, false));
      }
      return next;
    });
  };

  const blur = (field) => {
    if (attemptedCreate) {
      setErrors(validate(form, false));
    }
  };

  const toggleRole = (roleName) => {
    const isSuperAdminRole = roleName === 'ROLE_SUPER_ADMIN' || roleName === 'SUPER_ADMIN';
    if (isSuperAdmin && isSuperAdminRole && (form.roles || []).includes(roleName)) {
      return;
    }
    const current = form.roles || [];
    const exists = current.includes(roleName);
    const nextRoles = exists ? current.filter((r) => r !== roleName) : [...current, roleName];
    setForm((prev) => ({ ...prev, roles: nextRoles }));
    if (attemptedCreate) setErrors(validate({ ...form, roles: nextRoles }, false));
  };

  const clearAllRoles = () => {
    const nextRoles = isSuperAdmin ? ['ROLE_SUPER_ADMIN'] : [];
    setForm((prev) => ({ ...prev, roles: nextRoles }));
    if (attemptedCreate) setErrors(validate({ ...form, roles: nextRoles }, false));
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
      const firstField = Object.keys(next)[0];
      const element = formRef.current?.elements.namedItem(firstField);
      if (element && typeof element.focus === 'function') {
        element.focus();
      } else {
        formRef.current?.querySelector(`[name="${firstField}"]`)?.focus();
      }
      return;
    }
    onSubmit(event, draft ? 'DRAFT' : undefined);
  };

  const displayCode = (editing || approving) ? staffCode(selectedEmployee) : form.employeeCode || 'Generated automatically';

  return (
    <div className="supplier-workspace-shell purchasing-no-shadows employee-workspace-shell">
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
            <span className="allocation-title-icon" style={approving ? { backgroundColor: '#e0f2fe', color: '#0284c7', borderColor: '#bae6fd' } : undefined}>
              <UserCheck size={23} />
            </span>
            <div>
              <h2 className="erp-dialog-title" id="employee-editor-title">
                {approving
                  ? `Assign Roles & Complete Approval: ${selectedEmployee?.fullName || selectedEmployee?.username}`
                  : editing
                  ? 'Edit Employee'
                  : 'New Employee'}
              </h2>
              {approving ? (
                <p>@{selectedEmployee?.username} • {displayCode} • Assign system roles to grant module permissions upon approval</p>
              ) : (editing && <p>{displayCode}</p>)}
            </div>
          </div>
          <button
            type="button"
            className="purchase-inspection-close allocation-header-close"
            aria-label={approving ? "Close assign role page" : "Close employee editor"}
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
                  aria-invalid={Boolean(attemptedCreate && errors.fullName)}
                  onChange={(e) => change('fullName', e.target.value)}
                  onBlur={() => blur('fullName')}
                  placeholder="Employee full name"
                />
                {attemptedCreate && errors.fullName && <small className="supplier-field-error" role="alert">{errors.fullName}</small>}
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
                  disabled={(editing && !isDraft) || approving}
                  readOnly={approving}
                  aria-invalid={Boolean(attemptedCreate && errors.username)}
                  onChange={(e) => change('username', e.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, ''))}
                  onBlur={() => blur('username')}
                  placeholder="Unique username (e.g. john.doe)"
                  style={(editing && !isDraft) || approving ? { backgroundColor: '#f1f5f9', cursor: 'not-allowed' } : {}}
                />
                {attemptedCreate && errors.username && <small className="supplier-field-error" role="alert">{errors.username}</small>}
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
                  aria-invalid={Boolean(attemptedCreate && errors.email)}
                  onChange={(e) => change('email', e.target.value)}
                  onBlur={() => blur('email')}
                  placeholder="name@example.com"
                />
                {attemptedCreate && errors.email && <small className="supplier-field-error" role="alert">{errors.email}</small>}
              </label>

              <div className="supplier-editor-field">
                <span>
                  Contact Number {attemptedCreate && errors.phone === 'Required' && <span className="supplier-required">Required</span>}
                </span>
                <div className="employee-registration-phone">
                  <span className="employee-phone-prefix" aria-hidden="true"><Phone size={15} /><span>+94</span></span>
                  <input
                    id="employee-phone"
                    name="phone"
                    type="tel"
                    className="erp-field"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    aria-label="Contact number"
                    aria-invalid={Boolean(attemptedCreate && errors.phone)}
                    placeholder="771234567"
                    pattern="[0-9]{9}"
                    maxLength={9}
                    value={signupPhoneInput(form.phone || '')}
                    onBlur={() => blur('phone')}
                    onChange={(event) => {
                      setForm(previous => ({ ...previous, phoneCountry: 'LK' }));
                      change('phone', signupPhoneInput(event.target.value, signupPhoneInput(form.phone || '')));
                    }}
                    onPaste={(event) => {
                      event.preventDefault();
                      setForm(previous => ({ ...previous, phoneCountry: 'LK' }));
                      change('phone', signupPhoneInput(event.clipboardData.getData('text')));
                    }}
                  />
                </div>
                {attemptedCreate && errors.phone && <small className="supplier-field-error" role="alert">{errors.phone}</small>}
              </div>

              {!approving && (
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
                    aria-invalid={Boolean(attemptedCreate && errors.password)}
                    onChange={(e) => change('password', e.target.value)}
                    onBlur={() => blur('password')}
                    placeholder={
                      editing
                        ? 'Leave blank to keep current password'
                        : 'Temporary password (min. 6 characters)'
                    }
                  />
                  {attemptedCreate && errors.password && <small className="supplier-field-error" role="alert">{errors.password}</small>}
                </label>
              )}

              <div className="supplier-editor-field">
                <span>
                  {approving ? 'Assign Roles & Permissions' : 'Assign Role'}{' '}
                  <span className="supplier-optional" style={{ color: '#94a3b8', fontSize: 'var(--erp-text-xs, 11px)', fontWeight: 400 }}>
                    {approving ? '(Select roles to grant module permissions)' : '(Optional)'}
                  </span>
                </span>
                <EmployeeRoleSelect
                  roles={activeRoles}
                  value={form.roles || []}
                  formatRoleName={formatRoleName}
                  onToggle={toggleRole}
                  onClear={clearAllRoles}
                  isSuperAdmin={isSuperAdmin}
                  invalid={Boolean(attemptedCreate && errors.roles)}
                />
                {attemptedCreate && errors.roles && <small className="supplier-field-error" role="alert">{errors.roles}</small>}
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
                  <div>
                    <dt>Status</dt>
                    <dd>
                      <StatusBadge
                        status={
                          approving
                            ? (selectedEmployee?.approvalStatus || selectedEmployee?.status || 'PENDING')
                            : isDraft
                            ? 'DRAFT'
                            : form.status || (form.isActive !== false ? 'ACTIVE' : 'INACTIVE')
                        }
                      />
                    </dd>
                  </div>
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
            {approving && onReject ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  className="allocation-secondary"
                  style={{ color: '#dc2626', borderColor: '#fca5a5', backgroundColor: '#fff' }}
                  disabled={saving}
                  onClick={onReject}
                >
                  <UserX size={15} /> Reject Registration
                </button>
              </div>
            ) : (
              <span>
                {isDraft
                  ? 'Complete the details, then select Create Employee.'
                  : 'Staff code is generated automatically.'}
              </span>
            )}
            <div>
              <button
                type="button"
                className="allocation-secondary"
                disabled={saving}
                onClick={onClose}
              >
                Cancel
              </button>
              {(!editing || isDraft) && !approving && (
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
                disabled={saving || (editing && !isDraft && !approving && !hasChanged)}
              >
                {saving ? (
                  <LoaderCircle size={15} className="supplier-editor-spinner" />
                ) : approving ? (
                  <Check size={16} />
                ) : (
                  <Save size={15} />
                )}
                {saving ? (approving ? 'Approving...' : 'Saving...') : approving ? 'Complete & Approve' : editing && !isDraft ? 'Save Employee' : 'Create Employee'}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}
