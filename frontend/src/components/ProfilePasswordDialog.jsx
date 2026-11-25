import React, {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Eye, EyeOff, X, KeyRound} from 'lucide-react';
import {authApi} from '../api/apiClient';
import {evaluatePassword, validateConfirmPassword} from '../utils/authValidation';
import {profileErrors} from '../utils/profileErrors';
import PasswordStrength from './PasswordStrength';

export default function ProfilePasswordDialog({user, onClose, onSaved, required = false}) {
  const [values, setValues] = useState({currentPassword: '', newPassword: '', confirmPassword: ''});
  const [visible, setVisible] = useState({});
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const dialog = useRef(null), mounted = useRef(false), busy = useRef(false);
  const owner = useRef(user.id ?? user.username);
  owner.current = user.id ?? user.username;
  const evaluation = evaluatePassword(values.newPassword, user.username, user.email);

  useEffect(() => {
    mounted.current = true;
    const previous = document.activeElement;
    dialog.current?.querySelector('input')?.focus();
    return () => {
      mounted.current = false;
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (busy.current) return;
    const next = {};
    if (!values.currentPassword) next.currentPassword = 'Enter your current password.';
    if (evaluation.error) next.newPassword = evaluation.error;
    const confirmError = validateConfirmPassword(values.newPassword, values.confirmPassword);
    if (confirmError) next.confirmPassword = confirmError;
    setErrors(next);
    if (Object.keys(next).length) {
      document.getElementById(`profile-${Object.keys(next)[0]}`)?.focus();
      return;
    }
    busy.current = true;
    setSaving(true);
    const submittedOwner = owner.current;
    try {
      const response = await authApi.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
        confirmPassword: values.confirmPassword,
      });
      if (mounted.current && owner.current === submittedOwner) onSaved(response.data);
    } catch (error) {
      if (mounted.current && owner.current === submittedOwner) setErrors(profileErrors(error));
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return createPortal(
    <div
      className="modal-backdrop profile-password-backdrop"
      onClick={event => {
        if (event.target === event.currentTarget && !busy.current) onClose();
      }}
    >
      <div
        ref={dialog}
        className="profile-password-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-password-dialog-title"
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (!busy.current) onClose();
          }
          if (event.key === 'Tab') {
            const controls = [
              ...dialog.current.querySelectorAll(
                'button:not(:disabled),input:not(:disabled),[tabindex="0"]'
              ),
            ];
            const first = controls[0],
              last = controls.at(-1);
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first?.focus();
            }
          }
        }}
      >
        <div className="profile-section-header">
          <h2 id="profile-password-dialog-title">{required ? 'Change your temporary password' : 'Change password'}</h2>
          <button
            type="button"
            className="profile-dialog-close"
            title="Close"
            aria-label={required ? "Sign out" : "Close password change"}
            disabled={saving}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <p className="profile-section-description">
          {required ? 'You must replace your temporary password before using the system. Enter it as your current password, then choose and confirm a new password. You will sign in again after saving.' : 'Use the same strong password rules as registration. You will sign in again after saving.'}
        </p>
        <form onSubmit={submit} noValidate>
          <fieldset disabled={saving}>
            <div className="profile-password-fields">
              {['currentPassword', 'newPassword', 'confirmPassword'].map((name, index) => (
                <div className="profile-field" key={name}>
                  <label htmlFor={`profile-${name}`}>
                    {['Current password', 'New password', 'Confirm new password'][index]} *
                  </label>
                  <div className="profile-password-input">
                    <input
                      id={`profile-${name}`}
                      type={visible[name] ? 'text' : 'password'}
                      className="erp-field"
                      autoComplete={index === 0 ? 'current-password' : 'new-password'}
                      value={values[name]}
                      maxLength={index === 0 ? undefined : 100}
                      onChange={event => {
                        setValues(previous => ({...previous, [name]: event.target.value}));
                        setErrors(previous => ({...previous, [name]: '', form: ''}));
                      }}
                      aria-invalid={Boolean(errors[name])}
                      aria-describedby={errors[name] ? `profile-${name}-error` : undefined}
                    />
                    <button
                      type="button"
                      className="profile-password-toggle"
                      title={visible[name] ? 'Hide password' : 'Show password'}
                      aria-label={`${visible[name] ? 'Hide' : 'Show'} ${
                        ['current password', 'new password', 'password confirmation'][index]
                      }`}
                      aria-pressed={Boolean(visible[name])}
                      onClick={() => setVisible(previous => ({...previous, [name]: !previous[name]}))}
                    >
                      {visible[name] ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {errors[name] && (
                    <p id={`profile-${name}-error`} className="profile-field-error" role="alert">
                      {errors[name]}
                    </p>
                  )}
                </div>
              ))}
            </div>
            <PasswordStrength
              evaluation={evaluation}
              password={values.newPassword}
              confirmPassword={values.confirmPassword}
              alwaysVisible
            />
            {Object.entries(errors)
              .filter(([key]) => !['currentPassword', 'newPassword', 'confirmPassword'].includes(key))
              .map(([key, value]) => value && (
                <p key={key} className="profile-field-error" role="alert">
                  {value}
                </p>
              ))}
            <div className="profile-dialog-actions">
              <button type="button" className="erp-button profile-reset" onClick={onClose}>
                {required ? 'Sign out' : 'Cancel'}
              </button>
              <button type="submit" className="erp-button erp-button-primary">
                <KeyRound size={16} />
                {saving ? 'Saving…' : 'Save password'}
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </div>,
    document.body
  );
}
