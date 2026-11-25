import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Lock, User, ArrowRight, Clock, X, Eye, EyeOff, CheckCircle, Info } from 'lucide-react';
import NbhLogo from '../components/NbhLogo';
import './AuthViews.css';
import '../components/PurchaseInspectionModal.css';
import { authApi } from '../api/apiClient';
import {validateEmail, validateUsername} from '../utils/identityValidation';

export default function LoginView({ onSwitchToSignup }) {
  const { login } = useAuth();
  const { addToast } = useToast();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [usernameError, setUsernameError] = useState('');
  const [passwordError, setPasswordError] = useState('');

  // Sign out confirmation & Session expired notices
  const [signedOutNotice, setSignedOutNotice] = useState(() => {
    return sessionStorage.getItem('nbh_signed_out') || null;
  });
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(() => {
    return sessionStorage.getItem('nbh_session_expired') || null;
  });

  useEffect(() => {
    if (signedOutNotice) {
      sessionStorage.removeItem('nbh_signed_out');
    }
  }, [signedOutNotice]);

  useEffect(() => {
    if (sessionExpiredNotice) {
      sessionStorage.removeItem('nbh_session_expired');
    }
  }, [sessionExpiredNotice]);

  // Password recovery page state
  const [showForgotPage, setShowForgotPage] = useState(false);
  const [forgotInput, setForgotInput] = useState('');
  const [forgotReason, setForgotReason] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotSuccessMessage, setForgotSuccessMessage] = useState('');
  const [forgotErrorMessage, setForgotErrorMessage] = useState('');
  useEffect(()=>{document.title=`${showForgotPage?'Password Reset':'Sign In'} | NBH-ERP`;},[showForgotPage]);

  const handleOpenForgotPage = () => {
    setForgotInput(username.trim());
    setForgotReason('');
    setForgotSuccessMessage('');
    setForgotErrorMessage('');
    setShowForgotPage(true);
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    const identifier = forgotInput.trim();
    const inputError = !identifier ? 'Enter your registered username or email address.'
      : identifier.includes('@') ? validateEmail(identifier) : validateUsername(identifier);
    if (inputError) {
      setForgotErrorMessage(inputError);
      return;
    }
    setForgotLoading(true);
    setForgotErrorMessage('');
    try {
      const res = await authApi.forgotPassword({
        usernameOrEmail: forgotInput.trim(),
        reason: forgotReason.trim(),
      });
      setForgotSuccessMessage(
        res.data?.message ||
        'Password reset request submitted. Please wait for an administrator to change your password and send it to you.'
      );
    } catch (err) {
      const message = err.friendlyMessage || err.message || '';
      if (/already requested/i.test(message)) {
        setForgotSuccessMessage('Password reset already requested. Please wait for an administrator to change your password and send it to you.');
        return;
      }
      setForgotErrorMessage(/no registered account found/i.test(message)
        ? 'Check your registered username or email and try again. If you have forgotten both, contact your administrator.'
        : /not active/i.test(message)
        ? 'Contact the administrator because you are not active.'
        : message || 'Unable to submit your request. Please try again or contact your administrator.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setUsernameError('');
    setPasswordError('');

    let hasClientError = false;
    if (!username.trim()) {
      setUsernameError('Please enter your username or email.');
      hasClientError = true;
    }
    if (!password) {
      setPasswordError('Please enter your password.');
      hasClientError = true;
    }
    if (hasClientError) return;

    try {
      setLoading(true);
      await login(username.trim(), password);
      addToast('Welcome back! Successfully logged in.', 'success');
    } catch (err) {
      if (err.response?.status === 429) {
        addToast('Too many sign-in attempts. Please wait a minute and try again.', 'error');
      } else if (err.response?.status === 401) {
        setPasswordError('Username or password is incorrect. Please try again.');
      } else {
        addToast('Unable to sign in right now. Please try again later.', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page" style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#f8fafc',
      padding: '24px',
    }}>
      {!showForgotPage && <div
        className="glass-card"
        style={{
          width: '100%',
          maxWidth: '420px',
          padding: '36px',
          backgroundColor: '#ffffff',
          borderRadius: '12px',
          boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.05), 0 8px 10px -6px rgba(0, 0, 0, 0.01)',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
          <div style={{ display: 'inline-flex', marginBottom: '12px' }}>
            <NbhLogo size={56} className="auth-brand-logo" />
          </div>
          <p style={{ color: '#64748b', fontSize: 'var(--erp-text-button)', margin: 0 }}>
            Sign in to your enterprise account
          </p>
        </div>

        {/* Clean, standard sign out confirmation */}
        {signedOutNotice && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '10px 14px',
              backgroundColor: '#f0fdf4',
              border: '1px solid #bbf7d0',
              borderRadius: '8px',
              color: '#166534',
              fontSize: 'var(--erp-text-body)',
              marginBottom: '20px',
              lineHeight: 1.4,
            }}
          >
            <CheckCircle size={18} style={{ flexShrink: 0, color: '#16a34a' }} />
            <div style={{ flex: 1 }}>{signedOutNotice}</div>
            <button
              type="button"
              onClick={() => setSignedOutNotice(null)}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: '#15803d',
                padding: '2px',
                display: 'flex',
                alignItems: 'center',
                borderRadius: '4px',
              }}
              title="Dismiss"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Inactivity / token expired notice (Only shown on genuine session expiry) */}
        {sessionExpiredNotice && (
          <div role="status"
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              padding: '12px 14px',
              backgroundColor: '#fffbeb',
              border: '1px solid #fde68a',
              borderRadius: '8px',
              color: '#92400e',
              fontSize: 'var(--erp-text-body)',
              marginBottom: '20px',
              lineHeight: 1.4,
            }}
          >
            <Clock size={18} style={{ flexShrink: 0, color: '#d97706', marginTop: '1px' }} />
            <div style={{ flex: 1 }}>
              Your session has expired. Please sign in again.
            </div>
            <button
              type="button"
              onClick={() => setSessionExpiredNotice(null)}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: '#b45309',
                padding: '2px',
                display: 'flex',
                alignItems: 'center',
                borderRadius: '4px',
              }}
              title="Dismiss"
            >
              <X size={14} />
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          {/* USERNAME */}
          <div style={{ marginBottom: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
              <label
                htmlFor="login-username"
                style={{
                  display: 'block',
                  fontSize: 'var(--erp-text-small)',
                  fontWeight: 600,
                  color: '#475569',
                }}
              >
                USERNAME OR EMAIL
              </label>
            </div>
            <div style={{ position: 'relative' }}>
              <User
                size={16}
                style={{
                  position: 'absolute',
                  left: '10px',
                  top: '11px',
                  color: '#94a3b8',
                }}
              />
              <input
                id="login-username"
                type="text"
                className="input-glass erp-field"
                style={{
                  paddingLeft: '34px',
                }}
                placeholder="Enter your username or email"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (usernameError) setUsernameError('');
                }}
                autoComplete="username"
                aria-invalid={Boolean(usernameError)}
                aria-describedby={usernameError ? "login-username-error" : undefined}
                required
              />
            </div>
            {usernameError && <p id="login-username-error" className="auth-field-message" role="alert">{usernameError}</p>}
          </div>

          {/* PASSWORD */}
          <div style={{ marginBottom: '22px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
              <label
                htmlFor="login-password"
                style={{
                  display: 'block',
                  fontSize: 'var(--erp-text-small)',
                  fontWeight: 600,
                  color: '#475569',
                }}
              >
                PASSWORD
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  onClick={handleOpenForgotPage}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#2563eb',
                    fontSize: '11px',
                    fontWeight: 500,
                    cursor: 'pointer',
                    padding: 0,
                    textDecoration: 'none',
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.textDecoration = 'underline'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.textDecoration = 'none'; }}
                >
                  Forgot Password?
                </button>
              </div>
            </div>
            <div style={{ position: 'relative' }}>
              <Lock
                size={16}
                style={{
                  position: 'absolute',
                  left: '10px',
                  top: '11px',
                  color: '#94a3b8',
                }}
              />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                className="input-glass erp-field"
                style={{
                  paddingLeft: '34px',
                  paddingRight: '36px',
                }}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (passwordError) setPasswordError('');
                }}
                autoComplete="current-password"
                aria-invalid={Boolean(passwordError)}
                aria-describedby={passwordError ? "login-password-error" : undefined}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{
                  position: 'absolute',
                  right: '10px',
                  top: '9px',
                  background: 'none',
                  border: 'none',
                  color: '#94a3b8',
                  cursor: 'pointer',
                  padding: '2px',
                  display: 'flex',
                  alignItems: 'center',
                }}
                title={showPassword ? 'Hide password' : 'Show password'}
                tabIndex={-1}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {passwordError && <p id="login-password-error" className="auth-field-message" role="alert">{passwordError}</p>}
          </div>

          <button
            type="submit"
            className="btn btn-primary erp-button"
            style={{ width: '100%', padding: '11px' }}
            disabled={loading}
          >
            {loading ? 'Authenticating...' : (
              <>
                Sign In <ArrowRight size={17} />
              </>
            )}
          </button>
        </form>

        <div style={{
          marginTop: '24px',
          paddingTop: '20px',
          borderTop: '1px solid #e2e8f0',
          textAlign: 'center',
          fontSize: 'var(--erp-text-button)',
          color: '#64748b',
        }}>
          Need access?{' '}
          <button className="erp-button"
            type="button"
            onClick={onSwitchToSignup}
            style={{
              background: 'none',
              border: 'none',
              color: '#2563eb',
              cursor: 'pointer',
              textDecoration: 'underline',
              padding: 0,
            }}
          >
            Register for an account
          </button>
        </div>
      </div>}

      {/* Password recovery page */}
      {showForgotPage && (
        <main className="auth-recovery-page" aria-labelledby="forgot-password-title">
          <div
            className="glass-card auth-recovery-card"
            style={{
              width: '100%',
              maxWidth: '560px',
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              padding: '24px 28px',
              border: '1px solid #e2e8f0',
              boxShadow: 'none',
              display: 'flex',
              flexDirection: 'column',
              boxSizing: 'border-box',
            }}
          >
            <div className="auth-recovery-header">
              <div className="auth-recovery-brand">
                <NbhLogo size={44} className="auth-brand-logo" />
                <h1 id="forgot-password-title" style={{ margin: 0, fontSize: '24px', fontWeight: 600, color: '#0f172a' }}>
                  Request Password Reset
                </h1>
              </div>

            </div>

            {forgotSuccessMessage ? (
              <div style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'center', padding: '16px 0' }}>
                <div style={{
                  padding: '16px 20px',
                  backgroundColor: '#f0fdf4',
                  border: '1px solid #bbf7d0',
                  borderRadius: '8px',
                  color: '#166534',
                  fontSize: '13.5px',
                  lineHeight: 1.55,
                  marginBottom: '28px',
                }}>
                  {forgotSuccessMessage}
                </div>
                <button
                  type="button"
                  className="btn btn-primary erp-button"
                  style={{ width: '100%', padding: '11px', fontSize: '13.5px' }}
                  onClick={() => setShowForgotPage(false)}
                >
                  Back to sign in
                </button>
              </div>
            ) : (
              <form onSubmit={handleForgotSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                <p className="auth-recovery-description" style={{ fontSize: '13px', color: '#64748b', lineHeight: 1.5, margin: '0 0 16px 0' }}>
                  Enter the username or email address registered to your account. Your administrator will review your password reset request.
                </p>
                <div id="forgot-password-help" className="auth-recovery-status" role="status">
                  <Info size={18} aria-hidden="true" />
                  <div>
                    <strong>Forgotten your account details?</strong>
                    <p>Forgotten your username or email? Try the other one. If you have forgotten both, contact your administrator.</p>
                  </div>
                </div>

                <div style={{ marginBottom: '16px' }}>
                  <label htmlFor="forgot-password-identifier" style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>
                    USERNAME OR REGISTERED EMAIL *
                  </label>
                  <input
                    id="forgot-password-identifier"
                    type="text"
                    className="input-glass erp-field"
                    style={{ padding: '10px 14px', fontSize: '13.5px' }}
                    placeholder="Registered username or email address"
                    value={forgotInput}
                    onChange={(e) => {setForgotInput(e.target.value); setForgotErrorMessage('');}}
                    maxLength={100}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-invalid={Boolean(forgotErrorMessage)}
                    aria-describedby={forgotErrorMessage ? 'forgot-password-help forgot-password-error' : 'forgot-password-help'}
                    required
                    autoFocus
                  />
                  {forgotErrorMessage && <p id="forgot-password-error" className="auth-field-message" role="alert">{forgotErrorMessage}</p>}
                </div>

                <div style={{ marginBottom: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <label htmlFor="forgot-password-note" style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#475569' }}>
                      ADDITIONAL NOTE (OPTIONAL)
                    </label>
                    <span style={{ fontSize: '11px', color: '#94a3b8' }}>
                      {forgotReason.length}/200
                    </span>
                  </div>
                  <textarea
                    id="forgot-password-note"
                    className="input-glass erp-field"
                    style={{
                      height: '80px',
                      minHeight: '80px',
                      maxHeight: '128px',
                      resize: 'none',
                      padding: '10px 14px',
                      fontSize: '13px',
                      lineHeight: 1.45,
                    }}
                    placeholder="Optional note for administrator (e.g. locked out of account, forgot password)"
                    value={forgotReason}
                    onChange={(e) => {
                      setForgotReason(e.target.value);
                      e.currentTarget.style.height = 'auto';
                      e.currentTarget.style.height = `${Math.min(128, Math.max(80, e.currentTarget.scrollHeight))}px`;
                    }}
                    maxLength={200}
                  />
                </div>

                {/* Form Buttons without icons */}
                <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', marginTop: 'auto', paddingTop: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-glass erp-button"
                    onClick={() => setShowForgotPage(false)}
                    disabled={forgotLoading}
                    style={{ padding: '9px 20px', fontSize: '13px' }}
                  >
                    Back to sign in
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary erp-button"
                    disabled={forgotLoading}
                    style={{ padding: '9px 24px', fontSize: '13px' }}
                  >
                    {forgotLoading ? 'Submitting...' : 'Submit Request to Admin'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </main>
      )}
    </div>
  );
}
