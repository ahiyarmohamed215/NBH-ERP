import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { authApi, userApi } from '../api/apiClient';
import './SidebarProfile.css';
import { canUseRecycleBin } from '../utils/recycleBinAccess';
import {
  User,
  LogOut,
  Settings,
  ChevronUp,
  X,
  Keyboard,
  HelpCircle,
  Trash2,
} from 'lucide-react';

export default function SidebarProfile({ isCollapsed = false, onNavigate, onOpenShortcuts }) {
  const { user, logout, updateUser } = useAuth();
  const { addToast } = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const menuRef = useRef(null);
  const [editForm, setEditForm] = useState({
    fullName: user?.fullName || '',
    email: user?.email || '',
    phone: user?.phone || '',
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [saving, setSaving] = useState(false);

  // Check pending approval count for admin badge
  const isAdmin = user?.roles?.includes('ROLE_ADMIN') || user?.permissions?.includes('USER_MANAGE');

  useEffect(() => {
    if (isAdmin) {
      userApi
        .getPending({ page: 0, size: 1 })
        .then((res) => {
          setPendingCount(res.data?.totalElements || 0);
        })
        .catch(() => {});
    }
  }, [isAdmin]);

  // Close menu when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const openEditProfile = () => {
    if (onNavigate) {
      setMenuOpen(false);
      onNavigate('profile');
      return;
    }
    setEditForm({
      fullName: user?.fullName || '',
      email: user?.email || '',
      phone: user?.phone || '',
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    });
    setMenuOpen(false);
    setShowEditModal(true);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!editForm.fullName.trim() || !editForm.email.trim()) {
      addToast('Full name and email are required', 'error');
      return;
    }

    if (editForm.newPassword) {
      if (!editForm.currentPassword) {
        addToast('Please enter your current password to set a new password', 'error');
        return;
      }
      if (editForm.newPassword.length < 6) {
        addToast('New password must be at least 6 characters', 'error');
        return;
      }
      if (editForm.newPassword !== editForm.confirmPassword) {
        addToast('New passwords do not match', 'error');
        return;
      }
    }

    try {
      setSaving(true);
      const res = await authApi.updateProfile({
        fullName: editForm.fullName.trim(),
        email: editForm.email.trim(),
        phone: editForm.phone.trim() || null,
        currentPassword: editForm.currentPassword || undefined,
        newPassword: editForm.newPassword || undefined,
      });
      if (updateUser) {
        updateUser(res.data);
      }
      addToast('Profile updated successfully!', 'success');
      setShowEditModal(false);
    } catch (err) {
      addToast(err.message || 'Failed to update profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  const initials = (user?.fullName || user?.username || 'U')
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      ref={menuRef}
      style={{
        borderTop: '1px solid #e2e8f0',
        backgroundColor: '#ffffff',
        position: 'relative',
        flexShrink: 0,
        marginTop: 'auto',
      }}
    >
      {/* Upward Profile Menu Popover */}
      {menuOpen && (
        <div
          className="sidebar-profile-menu"
          style={{
            position: 'absolute',
            bottom: 'calc(100% + 6px)',
            left: isCollapsed ? '10px' : '8px',
            right: isCollapsed ? 'auto' : '8px',
            width: isCollapsed ? '250px' : 'auto',
            backgroundColor: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '8px',
            boxShadow: '0 8px 24px rgba(15, 23, 42, 0.12)',
            zIndex: 100,
            overflow: 'hidden',
          }}
        >
          {/* User Details Header */}
          <div style={{ padding: '14px 16px', borderBottom: '1px solid #f1f5f9', backgroundColor: '#f8fafc' }}>
            <div style={{ fontWeight: 700, fontSize: 'var(--erp-text-nav)', color: '#0f172a' }}>
              {user?.fullName || user?.username}
            </div>
            <div style={{ fontSize: 'var(--erp-text-small)', color: '#64748b', marginTop: '2px', wordBreak: 'break-all' }}>
              {user?.email}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', marginTop: '8px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                {user?.roles?.map((r) => (
                  <span
                    key={r}
                    className="badge"
                    style={{
                      fontSize: 'var(--erp-text-caption)',
                      backgroundColor: '#eff6ff',
                      color: '#1d4ed8',
                      border: '1px solid #bfdbfe',
                      padding: '2px 6px',
                    }}
                  >
                    {r.replace('ROLE_', '')}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Quick Action Items */}
          <div style={{ padding: '6px 0' }}>
            <button className="erp-button"
              type="button"
              onClick={openEditProfile}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '9px 16px',
                color: '#334155',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f1f5f9')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
            >
              <Settings size={16} />
              <span>Profile Settings &amp; Password</span>
            </button>
            {canUseRecycleBin(user) && <button type="button" className="erp-button" onClick={() => {setMenuOpen(false);onNavigate?.('recycle-bin');}}><Trash2 size={16}/><span>Recycle bin</span></button>}

            <button className="erp-button"
              type="button"
              onClick={() => {
                setMenuOpen(false);
                if (onNavigate) {
                  onNavigate('help-support');
                }
              }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '10px 16px',
                color: '#334155',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f1f5f9')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
            >
              <HelpCircle size={16} color="#64748b" />
              <span>Help &amp; Support</span>
            </button>
          </div>

          {/* Sign Out Action */}
          <div style={{ borderTop: '1px solid #f1f5f9', padding: '6px 0' }}>
            <button className="erp-button"
              type="button"
              onClick={() => {
                setMenuOpen(false);
                logout();
              }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '9px 16px',
                color: '#ef4444',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#fef2f2')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
            >
              <LogOut size={15} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Profile Trigger Button in Sidebar with Integrated Connected Status */}
      <div
        onClick={() => setMenuOpen(!menuOpen)}
        role="button"
        tabIndex={0}
        aria-label="Open profile menu"
        aria-expanded={menuOpen}
        onKeyDown={event => {if(event.key==='Enter' || event.key===' '){event.preventDefault();setMenuOpen(open=>!open);}}}
        style={{
          padding: isCollapsed ? '8px 4px 7px 4px' : '10px 18px 10px 10px',
          display: 'flex',
          flexDirection: isCollapsed ? 'column' : 'row',
          alignItems: 'center',
          justifyContent: isCollapsed ? 'center' : 'flex-start',
          cursor: 'pointer',
          backgroundColor: menuOpen ? '#f1f5f9' : 'transparent',
          transition: 'background-color 0.15s ease',
        }}
        onMouseEnter={(e) => {
          if (!menuOpen) e.currentTarget.style.backgroundColor = '#f8fafc';
        }}
        onMouseLeave={(e) => {
          if (!menuOpen) e.currentTarget.style.backgroundColor = 'transparent';
        }}
        title={isCollapsed ? `${user?.fullName || user?.username || 'User'} (Connected)` : 'Click for profile settings & sign out'}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: isCollapsed ? 'column' : 'row',
            alignItems: 'center',
            gap: isCollapsed ? '3px' : '9px',
            minWidth: 0,
            justifyContent: 'center',
            width: isCollapsed ? '100%' : 'auto',
            flex: isCollapsed ? 'none' : 1,
          }}
        >
          {/* Avatar Circle */}
          <div style={{ position: 'relative', flexShrink: 0 }}>
            <div
              style={{
                width: isCollapsed ? '26px' : '36px',
                height: isCollapsed ? '26px' : '36px',
                borderRadius: '50%',
                backgroundColor: '#2563eb',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: isCollapsed ? '0.68rem' : 'var(--erp-text-button)',
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.1)',
              }}
            >
              {initials}
            </div>
            {/* Green Connected Indicator Dot: Shown ONLY when the sidebar is collapsed/hidden */}
            {isCollapsed && (
              <span
                style={{
                  position: 'absolute',
                  bottom: '-1px',
                  right: '-1px',
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  backgroundColor: '#10b981',
                  border: '1.5px solid #ffffff',
                  display: 'block',
                  boxShadow: '0 0 4px rgba(16, 185, 129, 0.7)',
                }}
                title="System Connected"
              />
            )}
          </div>
          {isCollapsed && (
            <span
              style={{
                fontSize: 'var(--erp-text-caption, 11px)',
                fontWeight: 600,
                color: '#475569',
                textAlign: 'center',
                lineHeight: 1.2,
                maxWidth: '100%',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              Profile
            </span>
          )}

          {/* Profile Name & Connected Status (Shown when sidebar is expanded) */}
          {!isCollapsed && (
            <div className="profile-details" style={{ minWidth: 0, flex: 1 }}>
              {/* Top Row: User Full Name & ChevronUp Icon aligned together */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '4px',
                }}
              >
                <div
                  style={{
                    fontWeight: 600,
                    fontSize: 'var(--erp-text-field)',
                    color: '#0f172a',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    lineHeight: 1.25,
                  }}
                >
                  {user?.fullName || user?.username}
                </div>
                <ChevronUp
                  size={15}
                  color="#64748b"
                  style={{
                    flexShrink: 0,
                    transform: menuOpen ? 'rotate(180deg)' : 'none',
                    transition: 'transform 0.2s ease',
                    display: 'block',
                  }}
                />
              </div>

              {/* Bottom Row: Status & Version Badges */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  marginTop: '3px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '1px 6px',
                    borderRadius: '10px',
                    backgroundColor: '#ecfdf5',
                    border: '1px solid #d1fae5',
                    flexShrink: 0,
                  }}
                >
                  <span
                    style={{
                      width: '6px',
                      height: '6px',
                      borderRadius: '50%',
                      backgroundColor: '#10b981',
                      display: 'inline-block',
                      boxShadow: '0 0 3px rgba(16, 185, 129, 0.5)',
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      color: '#047857',
                      fontWeight: 600,
                      fontSize: 'var(--erp-text-badge)',
                      letterSpacing: '0.01em',
                    }}
                  >
                    Connected
                  </span>
                </div>
                <span
                  style={{
                    fontSize: 'var(--erp-text-badge)',
                    color: '#64748b',
                    marginLeft: 'auto',
                    fontWeight: 600,
                    padding: '1px 5px',
                    borderRadius: '4px',
                    backgroundColor: '#f1f5f9',
                    border: '1px solid #e2e8f0',
                    lineHeight: '1.3',
                    flexShrink: 0,
                  }}
                  title="ERP System Version"
                >
                  v1.2
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Edit Profile Modal */}
      {showEditModal && (
        <div className="modal-backdrop" onClick={() => setShowEditModal(false)}>
          <div
            className="glass-modal"
            style={{
              width: '100%',
              maxWidth: '680px',
              backgroundColor: '#ffffff',
              borderRadius: '14px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '16px 20px',
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <h3 style={{ fontSize: 'var(--erp-text-section)', color: '#0f172a' }}>Update Profile</h3>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveProfile}>
              <div style={{ padding: '18px 20px' }}>
                <div style={{ marginBottom: '14px' }}>
                  <label style={{ display: 'block', fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>
                    FULL NAME *
                  </label>
                  <input
                    type="text"
                    className="input-glass erp-field"
                    value={editForm.fullName}
                    onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                    required
                  />
                </div>

                <div style={{ marginBottom: '14px' }}>
                  <label style={{ display: 'block', fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>
                    EMAIL ADDRESS *
                  </label>
                  <input
                    type="email"
                    className="input-glass erp-field"
                    value={editForm.email}
                    onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                    required
                  />
                </div>

                <div style={{ marginBottom: '18px' }}>
                  <label style={{ display: 'block', fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>
                    PHONE NUMBER
                  </label>
                  <input
                    type="text"
                    className="input-glass erp-field"
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    placeholder="+94 77 123 4567"
                  />
                </div>

                <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '14px', marginBottom: '14px' }}>
                  <span style={{ fontSize: 'var(--erp-text-field)', fontWeight: 700, color: '#0f172a', display: 'block', marginBottom: '4px' }}>
                    Change Password (Optional)
                  </span>
                  <span style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', display: 'block', marginBottom: '10px' }}>
                    Leave blank if you do not want to change your password.
                  </span>

                  <div style={{ marginBottom: '12px' }}>
                    <label style={{ display: 'block', fontSize: 'var(--erp-text-small)', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                      CURRENT PASSWORD
                    </label>
                    <input
                      type="password"
                      className="input-glass erp-field"
                      value={editForm.currentPassword}
                      onChange={(e) => setEditForm({ ...editForm, currentPassword: e.target.value })}
                      placeholder="Current password"
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 'var(--erp-text-small)', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                        NEW PASSWORD
                      </label>
                      <input
                        type="password"
                        className="input-glass erp-field"
                        value={editForm.newPassword}
                        onChange={(e) => setEditForm({ ...editForm, newPassword: e.target.value })}
                        placeholder="Min 6 characters"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 'var(--erp-text-small)', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                        CONFIRM NEW
                      </label>
                      <input
                        type="password"
                        className="input-glass erp-field"
                        value={editForm.confirmPassword}
                        onChange={(e) => setEditForm({ ...editForm, confirmPassword: e.target.value })}
                        placeholder="Repeat new password"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: '10px',
                  padding: '14px 20px',
                  borderTop: '1px solid #e2e8f0',
                  backgroundColor: '#f8fafc',
                  borderBottomLeftRadius: '8px',
                  borderBottomRightRadius: '8px',
                }}
              >
                <button
                  type="button"
                  className="btn btn-glass erp-button"
                  onClick={() => setShowEditModal(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary erp-button"
                  disabled={saving}
                >
                  {saving ? 'Saving...' : 'Save Profile Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


    </div>
  );
}
