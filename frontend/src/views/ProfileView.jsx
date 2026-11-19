import React, {useEffect, useRef, useState} from 'react';
import {
  User,
  Save,
  RotateCcw,
  KeyRound,
  Phone,
  CheckCircle2,
  Pencil,
  X,
  Shield,
  Briefcase,
  Lock,
} from 'lucide-react';
import {useAuth} from '../context/AuthContext';
import {useToast} from '../context/ToastContext';
import {useWorkspaceActive} from '../components/RetainedWorkspaces';
import {authApi, setAccessToken} from '../api/apiClient';
import {
  validateFullName,
  validateUsername,
  validateEmail,
  validateSignupPhone,
  normalizeSignupPhone,
  signupPhoneInput,
} from '../utils/authValidation';
import {profileErrors} from '../utils/profileErrors';
import ProfilePasswordDialog from '../components/ProfilePasswordDialog';
import './AuthViews.css';
import './ProfileView.css';

const contactFrom = user => ({
  fullName: user?.fullName || '',
  username: user?.username || '',
  email: user?.email || '',
  phone: signupPhoneInput(user?.phone),
});

export default function ProfileView() {
  const {user, updateUser, logout} = useAuth();
  const {addToast} = useToast();
  const active = useWorkspaceActive();

  const [isEditing, setIsEditing] = useState(false);
  const [contact, setContact] = useState(() => contactFrom(user));
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const mounted = useRef(false);
  const busy = useRef(false);
  const owner = useRef(user?.id ?? user?.username);
  owner.current = user?.id ?? user?.username;

  // Always refresh latest user details (including phone & employee code) on mount/activation
  useEffect(() => {
    let current = true;
    if (typeof authApi?.getMe === 'function') {
      authApi.getMe().then(res => {
        const data = res?.data?.data || res?.data;
        if (current && data) {
          updateUser(data);
        }
      }).catch(() => {});
    }
    return () => {
      current = false;
    };
  }, [updateUser]);

  useEffect(() => {
    if (!isEditing && user) {
      setContact(contactFrom(user));
    }
  }, [user, isEditing]);

  const currentDefaults = contactFrom(user);
  const dirty = ['fullName', 'email', 'phone'].some(key => contact[key] !== currentDefaults[key]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!active) {
      setPasswordOpen(false);
      setErrors(previous =>
        Object.fromEntries(Object.entries(previous).filter(([key]) => !key.toLowerCase().includes('password')))
      );
    }
  }, [active]);

  function editContact(event) {
    const {name, value} = event.target;
    if (name === 'username') return;
    setContact(previous => ({
      ...previous,
      [name]: name === 'phone' ? signupPhoneInput(value, previous.phone) : value,
    }));
    setErrors(previous => ({...previous, [name]: '', form: ''}));
    setSaved(false);
  }

  function reset() {
    if (busy.current) return;
    setContact(contactFrom(user));
    setPasswordOpen(false);
    setErrors({});
    setSaved(false);
  }

  function cancelEdit() {
    if (busy.current) return;
    setContact(contactFrom(user));
    setErrors({});
    setIsEditing(false);
  }

  async function save(event) {
    event.preventDefault();
    if (busy.current || !user) return;

    const next = {};
    const nameError = validateFullName(contact.fullName);
    const emailError = validateEmail(contact.email);
    const phoneError = validateSignupPhone(contact.phone);

    if (nameError) next.fullName = nameError;
    if (emailError) next.email = emailError;
    if (phoneError) next.phone = phoneError;

    setErrors(next);
    setSaved(false);

    if (Object.keys(next).length) {
      document.getElementById(`profile-${Object.keys(next)[0]}`)?.focus();
      return;
    }

    busy.current = true;
    setSaving(true);
    const submittedOwner = owner.current;

    try {
      const response = await authApi.updateProfile({
        fullName: contact.fullName.trim(),
        username: user?.username,
        email: contact.email.trim().toLowerCase(),
        phone: normalizeSignupPhone(contact.phone),
      });

      if (!mounted.current || owner.current !== submittedOwner) return;

      const updated = response.data?.data || response.data;
      if (updated.accessToken) {
        setAccessToken(updated.accessToken);
      }
      updateUser(updated);
      setContact(contactFrom(updated));
      setSaved(true);
      setIsEditing(false);
      addToast('Profile updated successfully!', 'success');
    } catch (error) {
      if (!mounted.current || owner.current !== submittedOwner) return;
      setErrors(profileErrors(error));
    } finally {
      busy.current = false;
      if (mounted.current && owner.current === submittedOwner) setSaving(false);
    }
  }

  const field = (name, label, type = 'text', autoComplete) => {
    const isReadOnly = name === 'username';
    return (
      <div className="profile-field">
        <div className="profile-field-label-row">
          <label htmlFor={`profile-${name}`}>{label}</label>
          {isReadOnly && (
            <span className="profile-readonly-badge">
              <Lock size={11} aria-hidden="true" /> Read-only
            </span>
          )}
        </div>
        <div style={{position: 'relative'}}>
          {name === 'phone' && (
            <span className="auth-phone-prefix" aria-hidden="true">
              <Phone size={14} />
              <span>+94</span>
            </span>
          )}
          <input
            id={`profile-${name}`}
            name={name}
            type={type}
            autoComplete={autoComplete}
            className={`erp-field ${isReadOnly ? 'profile-field-readonly' : ''}`}
            value={contact[name]}
            onChange={isReadOnly ? undefined : editContact}
            readOnly={isReadOnly}
            tabIndex={isReadOnly ? -1 : undefined}
            style={name === 'phone' ? {paddingLeft: '84px'} : undefined}
            maxLength={name === 'phone' ? 9 : name === 'username' ? 50 : 100}
            inputMode={name === 'phone' ? 'numeric' : undefined}
            placeholder={name === 'phone' ? '771234567' : name === 'username' ? 'username' : undefined}
            required={!isReadOnly}
            aria-readonly={isReadOnly}
            aria-label={
              name === 'phone'
                ? 'Phone number, nine digits after Sri Lanka country code +94'
                : isReadOnly
                ? 'Username (read-only)'
                : undefined
            }
            onBlur={() => {
              if (isReadOnly) return;
              setErrors(previous => ({
                ...previous,
                [name]:
                  name === 'fullName'
                    ? validateFullName(contact[name])
                    : name === 'email'
                    ? validateEmail(contact[name])
                    : validateSignupPhone(contact[name]),
              }));
            }}
            onPaste={
              name !== 'phone'
                ? undefined
                : event => {
                    event.preventDefault();
                    const value = signupPhoneInput(event.clipboardData.getData('text'));
                    if (value) {
                      setContact(previous => ({...previous, phone: value}));
                      setErrors(previous => ({...previous, phone: ''}));
                      setSaved(false);
                    } else {
                      setErrors(previous => ({
                        ...previous,
                        phone: 'Enter up to 9 digits after +94. Check the number and try again.',
                      }));
                    }
                  }
            }
            aria-invalid={Boolean(errors[name])}
            aria-describedby={errors[name] ? `profile-${name}-error` : undefined}
          />
        </div>
        {isReadOnly && (
          <p className="profile-field-hint">
            Username cannot be changed to maintain print records and historical audit integrity.
          </p>
        )}
        {errors[name] && (
          <p id={`profile-${name}-error`} className="profile-field-error" role="alert">
            {errors[name]}
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="erp-page profile-page">
      <div className="profile-content">
        {/* Top Header - Always in same place like Employee Management Page */}
        <header className="erp-page-header">
          <div>
            <h1 className="erp-page-title">My profile</h1>
            <p className="erp-page-description">Manage personal information, contact credentials, and account password.</p>
          </div>
        </header>

        {/* Below part - vertically centered in the remaining window height */}
        <div className="profile-body">
          {saved && (
            <p className="profile-save-status" role="status">
              <CheckCircle2 size={16} />
              Your profile has been updated.
            </p>
          )}
          {errors.form && (
            <p className="profile-form-error" role="alert">
              {errors.form}
            </p>
          )}

          <div className="profile-layout">
            {/* Left Side: Modern Blue Card with 2.5-Inch Circle Avatar, Name & Integrated Role */}
            <aside className="profile-summary profile-blue-card" aria-label="Account details">
              <div className="profile-blue-header">
                <div className="profile-avatar-big">
                  <User size={106} strokeWidth={1.6} aria-hidden="true" />
                </div>
                <h2 className="profile-card-name">{user?.fullName || user?.username}</h2>
                <div className="profile-card-meta">
                  <span className="profile-card-handle">@{user?.username || 'user'}</span>
                  {user?.employeeCode && (
                    <span className="profile-staff-code-pill">
                      <Briefcase size={11} />
                      <span>ID: {user.employeeCode}</span>
                    </span>
                  )}
                </div>

                <div className="profile-badge-row">
                  <div className="profile-role-tags">
                    {user?.roles?.length ? (
                      user.roles.map(role => (
                        <span key={role} className="profile-role-badge">
                          <Shield size={12} />
                          {role.replace(/^ROLE_/, '').replaceAll('_', ' ')}
                        </span>
                      ))
                    ) : (
                      <span className="profile-role-badge">
                        <Shield size={12} />
                        Staff
                      </span>
                    )}
                  </div>
                  {/* Account Status with light GRN box-like shape and status dot */}
                  <span className="profile-status-box profile-status-pill">
                    <span className="erp-status-dot" aria-hidden="true" />
                    Active Account
                  </span>
                </div>
              </div>
            </aside>

            {/* Right Side: View Overview (with Change Password & Update Profile below) OR Edit Form with inputs & password option */}
            {!isEditing ? (
              <div className="profile-view-panel">
                <div className="profile-section-header">
                  <div>
                    <h2 className="profile-section-title">Profile Overview</h2>
                    <p className="profile-section-description">
                      Review your account settings, personal details, and security credentials.
                    </p>
                  </div>
                </div>

                <div className="profile-overview-grid">
                  <div className="profile-info-block">
                    <span className="profile-info-label">Full Name</span>
                    <span className="profile-info-val">{user?.fullName || '—'}</span>
                  </div>

                  <div className="profile-info-block">
                    <span className="profile-info-label">Username</span>
                    <span className="profile-info-val">@{user?.username || '—'}</span>
                  </div>

                  <div className="profile-info-block">
                    <span className="profile-info-label">Email address</span>
                    <span className="profile-info-val">{user?.email || '—'}</span>
                  </div>

                  <div className="profile-info-block">
                    <span className="profile-info-label">Phone number</span>
                    <span className="profile-info-val">
                      {user?.phone || (contact.phone ? `+94 ${contact.phone}` : '—')}
                    </span>
                  </div>
                </div>

                {/* In overview: only the password change button */}
                <div className="profile-security-row">
                  <div>
                    <h3 className="profile-security-title">Password & Security</h3>
                    <p className="profile-security-desc">
                      Keep your account secure with regular password updates.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="erp-button profile-reset"
                    aria-haspopup="dialog"
                    onClick={() => setPasswordOpen(true)}
                  >
                    <KeyRound size={15} /> Change password
                  </button>
                </div>

                {/* Below overview: Update Profile button */}
                <div className="profile-overview-footer">
                  <button
                    type="button"
                    className="erp-button erp-button-primary profile-edit-btn"
                    onClick={() => setIsEditing(true)}
                  >
                    <Pencil size={15} /> Update profile
                  </button>
                </div>
              </div>
            ) : (
              <form id="profile-settings-form" className="profile-editor" onSubmit={save} noValidate>
                <fieldset disabled={saving}>
                  <div className="profile-editor-body">
                    <div className="profile-section-header">
                      <div>
                        <h2 id="profile-contact-title" className="profile-section-title">
                          Update Profile Details
                        </h2>
                        <p className="profile-section-description">
                          Keep your username, contact email, and phone number up to date.
                        </p>
                      </div>
                    </div>

                    <div className="profile-field-row">
                      {field('fullName', 'Full name *', 'text', 'name')}
                      {field('username', 'Username', 'text', 'username')}
                    </div>
                    <div className="profile-field-row">
                      {field('email', 'Email address *', 'email', 'email')}
                      {field('phone', 'Phone number *', 'tel', 'tel-national')}
                    </div>

                    {/* Password update option inside edit form */}
                    <div className="profile-security-row" style={{marginTop: '12px'}}>
                      <div>
                        <h3 className="profile-security-title">Change Password</h3>
                        <p className="profile-security-desc">
                          Need to change your account password as well?
                        </p>
                      </div>
                      <button
                        type="button"
                        className="erp-button profile-reset"
                        aria-haspopup="dialog"
                        onClick={() => setPasswordOpen(true)}
                      >
                        <KeyRound size={14} /> Change password
                      </button>
                    </div>
                  </div>

                  {/* Bottom Action Buttons: Reset, Save changes, Close */}
                  <div className="profile-bottom-actions">
                    <button
                      type="button"
                      className="erp-button profile-reset-btn"
                      disabled={saving || !dirty}
                      onClick={reset}
                    >
                      <RotateCcw size={15} /> Reset
                    </button>
                    <button
                      type="submit"
                      className="erp-button erp-button-primary profile-save-btn"
                      disabled={saving || !dirty}
                    >
                      <Save size={15} /> {saving ? 'Saving…' : 'Save changes'}
                    </button>
                    <button
                      type="button"
                      className="erp-button profile-close-btn"
                      disabled={saving}
                      onClick={cancelEdit}
                    >
                      <X size={15} /> Close
                    </button>
                  </div>
                </fieldset>
              </form>
            )}
          </div>
        </div>
      </div>

      {passwordOpen && active && (
        <ProfilePasswordDialog
          user={user}
          onClose={() => setPasswordOpen(false)}
          onSaved={() => {
            setPasswordOpen(false);
            addToast('Password updated. Sign in again with your new password.', 'success');
            logout();
          }}
        />
      )}
    </div>
  );
}
