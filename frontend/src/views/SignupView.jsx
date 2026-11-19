import React, { useState, useMemo, useEffect } from 'react';
import { authApi } from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import NbhLogo from '../components/NbhLogo';
import './AuthViews.css';
import PasswordStrength from '../components/PasswordStrength';
import {
  User,
  Mail,
  Phone,
  Lock,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  validateUsername,
  validateFullName,
  validateEmail,
  validateSignupPhone,
  normalizeSignupPhone,
  signupPhoneInput,
  evaluatePassword,
  validateConfirmPassword,
  validateSignupForm,
} from '../utils/authValidation';

export default function SignupView({ onSwitchToLogin }) {
  useEffect(()=>{document.title='Create Account | NBH-ERP';},[]);
  const { addToast } = useToast();
  const [formData, setFormData] = useState({
    username: '',
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const passwordEvaluation = useMemo(() => {
    return evaluatePassword(formData.password, formData.username, formData.email);
  }, [formData.password, formData.username, formData.email]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: name === 'phone' ? signupPhoneInput(value, prev.phone) : value }));

    // Real-time clearance of error if valid
    if (errors[name]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  const handleBlur = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    let errorMsg = '';
    switch (field) {
      case 'username':
        errorMsg = validateUsername(formData.username);
        break;
      case 'fullName':
        errorMsg = validateFullName(formData.fullName);
        break;
      case 'email':
        errorMsg = validateEmail(formData.email);
        break;
      case 'phone':
        errorMsg = validateSignupPhone(formData.phone);
        break;
      case 'password':
        errorMsg = passwordEvaluation.error;
        break;
      case 'confirmPassword':
        errorMsg = validateConfirmPassword(formData.password, formData.confirmPassword);
        break;
      default:
        break;
    }
    setErrors((prev) => {
      if (errorMsg) {
        return { ...prev, [field]: errorMsg };
      }
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    setTouched({
      username: true,
      fullName: true,
      email: true,
      phone: true,
      password: true,
      confirmPassword: true,
    });

    const validation = validateSignupForm(formData);
    if (!validation.isValid) {
      setErrors(validation.errors);
      // Field messages and focus identify what needs attention without a duplicate toast.
      const firstField = Object.keys(validation.errors)[0];
      const element = document.getElementsByName(firstField)?.[0];
      if (element) element.focus();
      return;
    }

    try {
      setLoading(true);
      await authApi.signup({
        username: formData.username.trim(),
        fullName: formData.fullName.trim(),
        email: formData.email.trim().toLowerCase(),
        phone: normalizeSignupPhone(formData.phone),
        password: formData.password,
        confirmPassword: formData.confirmPassword,
      });
      setSubmitted(true);
      addToast('Registration submitted for admin approval!', 'success');
    } catch (err) {
      const msg = err.message || 'Signup failed';
      const lower = msg.toLowerCase();
      const newErrors = {};
      const fieldErrors = err.fieldErrors || err.response?.data?.errors;

      if (lower.includes('email')) {
        newErrors.email = /already|exists|in use/.test(lower) ? 'Email already exists. Use another email or sign in.' : msg;
      }
      if (lower.includes('phone')) {
        newErrors.phone = /already|exists|in use/.test(lower) ? 'Phone number already exists. Use another number.' : msg;
      }
      if (lower.includes('username')) {
        newErrors.username = msg;
      }
      if (lower.includes('password')) {
        newErrors.password = msg;
      }

      if (Array.isArray(fieldErrors) && fieldErrors.length) {
        Object.keys(newErrors).forEach(key => delete newErrors[key]);
        fieldErrors.forEach((item) => {
          const parts = String(item).split(':');
          if (parts.length >= 2) {
            const f = parts[0].trim();
            const m = parts.slice(1).join(':').trim();
            if (Object.hasOwn(formData, f)) {
              const duplicate = /already|exists|in use/i.test(m);
              newErrors[f] = duplicate && f === 'email' ? 'Email already exists. Use another email or sign in.'
                : duplicate && f === 'phone' ? 'Phone number already exists. Use another number.' : m;
            }
          }
        });
      }

      if (Object.keys(newErrors).length > 0) {
        setErrors((prev) => ({ ...prev, ...newErrors }));
        const firstField = Object.keys(newErrors)[0];
        const element = document.getElementsByName(firstField)?.[0];
        if (element) element.focus();
      } else {
        addToast(msg, 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#f8fafc',
          padding: '20px',
        }}
      >
        <div
          className="glass-card"
          style={{
            width: '100%',
            maxWidth: '460px',
            padding: '32px 28px',
            textAlign: 'center',
            backgroundColor: '#ffffff',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.05), 0 8px 10px -6px rgba(0, 0, 0, 0.01)',
            borderRadius: '12px',
          }}
        >
          <div
            style={{
              width: '52px',
              height: '52px',
              borderRadius: '50%',
              backgroundColor: '#ecfdf5',
              color: '#10b981',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '16px',
            }}
          >
            <CheckCircle2 size={30} />
          </div>

          <h2 className="erp-dialog-title" style={{ color: '#0f172a', marginBottom: '8px', fontSize: '18px' }}>
            Registration Submitted!
          </h2>

          <p
            style={{
              color: '#64748b',
              fontSize: '13px',
              lineHeight: '1.5',
              marginBottom: '20px',
            }}
          >
            Thank you for registering. Your account for <strong>{formData.username}</strong> is currently{' '}
            <span style={{ color: '#d97706', fontWeight: 600 }}>pending administrator approval</span>.
            An administrator will review your account and assign your ERP role before you can log in.
          </p>

          <button
            type="button"
            className="btn btn-primary erp-button"
            style={{ width: '100%', padding: '9px 16px' }}
            onClick={onSwitchToLogin}
          >
            Return to Login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page auth-signup-page"
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#f8fafc',
        padding: '16px',
      }}
    >
      <div
        className="glass-card"
        style={{
          width: '100%',
          maxWidth: '680px',
          padding: '24px 28px',
          backgroundColor: '#ffffff',
          borderRadius: '12px',
          boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.05), 0 8px 10px -6px rgba(0, 0, 0, 0.01)',
        }}
      >
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '16px' }}>
          <div style={{ display: 'inline-flex', marginBottom: '8px' }}>
            <NbhLogo size={56} className="auth-brand-logo" />
          </div>
          <h2 className="erp-dialog-title" style={{ color: '#0f172a', margin: '0 0 2px 0', fontSize: '18px' }}>
            Create an Account
          </h2>
          <p style={{ color: '#64748b', fontSize: '12px', margin: 0 }}>
            Register to request enterprise access
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          {/* Row 1: Username & Full Name */}
          <div className="auth-signup-row"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))',
              gap: '12px',
              marginBottom: '10px',
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                <label
                  htmlFor="signup-username"
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    color: '#475569',
                  }}
                >
                  USERNAME *
                </label>
              </div>
              <div style={{ position: 'relative' }}>
                <User
                  size={15}
                  style={{
                    position: 'absolute',
                    left: '10px',
                    top: '10px',
                    color: '#94a3b8',
                  }}
                />
                <input
                  id="signup-username"
                  type="text"
                  name="username"
                  className="input-glass erp-field"
                  style={{
                    paddingLeft: '32px',
                    paddingTop: '8px',
                    paddingBottom: '8px',
                    fontSize: '13px',
                  }}
                  placeholder="e.g. john_perera"
                  maxLength={50}
                  value={formData.username}
                  onChange={handleChange}
                  onBlur={() => handleBlur('username')}
                  autoComplete="username"
                  aria-invalid={Boolean(errors.username)}
                  aria-describedby={errors.username ? "signup-username-error" : undefined}
                  required
                />
              </div>
              {errors.username && <p id="signup-username-error" className="auth-field-message" role="alert">{errors.username}</p>}
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                <label
                  htmlFor="signup-fullName"
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    color: '#475569',
                  }}
                >
                  FULL NAME *
                </label>
              </div>
              <input
                id="signup-fullName"
                type="text"
                name="fullName"
                className="input-glass erp-field"
                style={{
                  paddingTop: '8px',
                  paddingBottom: '8px',
                  fontSize: '13px',
                }}
                placeholder="e.g. John Perera"
                maxLength={100}
                value={formData.fullName}
                onChange={handleChange}
                onBlur={() => handleBlur('fullName')}
                autoComplete="name"
                aria-invalid={Boolean(errors.fullName)}
                aria-describedby={errors.fullName ? "signup-fullName-error" : undefined}
                required
              />
              {errors.fullName && <p id="signup-fullName-error" className="auth-field-message" role="alert">{errors.fullName}</p>}
            </div>
          </div>

          {/* Row 2: Email & Phone Number */}
          <div className="auth-signup-row"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))',
              gap: '12px',
              marginBottom: '10px',
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                <label
                  htmlFor="signup-email"
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    color: '#475569',
                  }}
                >
                  EMAIL ADDRESS *
                </label>
              </div>
              <div style={{ position: 'relative' }}>
                <Mail
                  size={15}
                  style={{
                    position: 'absolute',
                    left: '10px',
                    top: '10px',
                    color: '#94a3b8',
                  }}
                />
                <input
                  id="signup-email"
                  type="email"
                  name="email"
                  className="input-glass erp-field"
                  style={{
                    paddingLeft: '32px',
                    paddingTop: '8px',
                    paddingBottom: '8px',
                    fontSize: '13px',
                  }}
                  placeholder="john@example.com"
                  maxLength={100}
                  value={formData.email}
                  onChange={handleChange}
                  onBlur={() => handleBlur('email')}
                  autoComplete="email"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "signup-email-error" : undefined}
                  required
                />
              </div>
              {errors.email && <p id="signup-email-error" className="auth-field-message" role="alert">{errors.email}</p>}
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                <label
                  htmlFor="signup-phone"
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    color: '#475569',
                  }}
                >
                  PHONE NUMBER *
                </label>
              </div>
              <div style={{ position: 'relative' }}>
                <span className="auth-phone-prefix" aria-hidden="true"><Phone size={15} /><span>+94</span></span>
                <input
                  id="signup-phone"
                  type="tel"
                  name="phone"
                  className="input-glass erp-field"
                  style={{
                    paddingLeft: '88px',
                    paddingTop: '8px',
                    paddingBottom: '8px',
                    fontSize: '13px',
                  }}
                  placeholder="771234567"
                  aria-label="Phone number, nine digits after Sri Lanka country code +94"
                  inputMode="numeric"
                  pattern="[0-9]{9}"
                  maxLength={9}
                  value={formData.phone}
                  onChange={handleChange}
                  onPaste={(event) => {
                    event.preventDefault();
                    const pasted = signupPhoneInput(event.clipboardData.getData('text'));
                    if (pasted) {
                      setFormData(previous => ({...previous, phone: pasted}));
                      setErrors(previous => {const next = {...previous}; delete next.phone; return next;});
                    } else {
                      setErrors(previous => ({...previous, phone: 'Enter up to 9 digits after +94. Check the number and try again.'}));
                    }
                  }}
                  onBlur={() => handleBlur('phone')}
                  autoComplete="tel-national"
                  aria-invalid={Boolean(errors.phone)}
                  aria-describedby={errors.phone ? "signup-phone-error" : undefined}
                  required
                />
              </div>
              {errors.phone && <p id="signup-phone-error" className="auth-field-message" role="alert">{errors.phone}</p>}
            </div>
          </div>

          {/* Row 3: Password & Confirm Password */}
          <div className="auth-signup-row"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))',
              gap: '12px',
              marginBottom: '10px',
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                <label
                  htmlFor="signup-password"
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    color: '#475569',
                  }}
                >
                  PASSWORD *
                </label>
              </div>
              <div style={{ position: 'relative' }}>
                <Lock
                  size={15}
                  style={{
                    position: 'absolute',
                    left: '10px',
                    top: '10px',
                    color: '#94a3b8',
                  }}
                />
                <input
                  id="signup-password"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  className="input-glass erp-field"
                  style={{
                    paddingLeft: '32px',
                    paddingRight: '34px',
                    paddingTop: '8px',
                    paddingBottom: '8px',
                    fontSize: '13px',
                  }}
                  placeholder="Min 8 chars, mixed case & symbol"
                  value={formData.password}
                  onChange={handleChange}
                  onBlur={() => handleBlur('password')}
                  autoComplete="new-password"
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? "signup-password-error" : undefined}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={{
                    position: 'absolute',
                    right: '8px',
                    top: '8px',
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
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {errors.password && <p id="signup-password-error" className="auth-field-message" role="alert">{errors.password}</p>}
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                <label
                  htmlFor="signup-confirmPassword"
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    color: '#475569',
                  }}
                >
                  CONFIRM PASSWORD *
                </label>
              </div>
              <div style={{ position: 'relative' }}>
                <Lock
                  size={15}
                  style={{
                    position: 'absolute',
                    left: '10px',
                    top: '10px',
                    color: '#94a3b8',
                  }}
                />
                <input
                  id="signup-confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  name="confirmPassword"
                  className="input-glass erp-field"
                  style={{
                    paddingLeft: '32px',
                    paddingRight: '34px',
                    paddingTop: '8px',
                    paddingBottom: '8px',
                    fontSize: '13px',
                  }}
                  placeholder="Re-type password"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  onBlur={() => handleBlur('confirmPassword')}
                  autoComplete="new-password"
                  aria-invalid={Boolean(errors.confirmPassword)}
                  aria-describedby={errors.confirmPassword ? "signup-confirmPassword-error" : undefined}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  style={{
                    position: 'absolute',
                    right: '8px',
                    top: '8px',
                    background: 'none',
                    border: 'none',
                    color: '#94a3b8',
                    cursor: 'pointer',
                    padding: '2px',
                    display: 'flex',
                    alignItems: 'center',
                  }}
                  title={showConfirmPassword ? 'Hide password' : 'Show password'}
                  tabIndex={-1}
                >
                  {showConfirmPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {errors.confirmPassword && <p id="signup-confirmPassword-error" className="auth-field-message" role="alert">{errors.confirmPassword}</p>}
            </div>
          </div>

          <PasswordStrength evaluation={passwordEvaluation} password={formData.password} confirmPassword={formData.confirmPassword}/>

          <div style={{ marginTop: '12px' }}>
            <button
              type="submit"
              className="btn btn-primary erp-button"
              style={{ width: '100%', padding: '10px' }}
              disabled={loading}
            >
              {loading ? (
                'Submitting Registration...'
              ) : (
                <>
                  Register Account <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        </form>

        <div
          style={{
            marginTop: '16px',
            textAlign: 'center',
            fontSize: 'var(--erp-text-button)',
            color: '#64748b',
          }}
        >
          Already have an approved account?{' '}
          <button
            className="erp-button"
            type="button"
            onClick={onSwitchToLogin}
            style={{
              background: 'none',
              border: 'none',
              color: '#2563eb',
              cursor: 'pointer',
              textDecoration: 'underline',
              padding: 0,
            }}
          >
            Sign in
          </button>
        </div>
      </div>
    </div>
  );
}
