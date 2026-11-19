import React, { useState, useEffect } from 'react';
import {
  HelpCircle,
  PhoneCall,
  Mail,
  Globe,
  Clock,
  ShieldCheck,
  User,
  Keyboard,
  ExternalLink,
  BookOpen,
  Info,
  CheckCircle2,
  Terminal,
} from 'lucide-react';
import ErpTabs, { ErpTab } from '../components/ErpTabs';
import { useWorkspaceActive } from '../components/RetainedWorkspaces';
import { supportApi } from '../api/apiClient';
import './HelpSupportView.css';

export default function HelpSupportView({ activeSubTab, onSubTabChange, onNavigate, onOpenShortcuts }) {
  const isWorkspaceActive = useWorkspaceActive();
  const [activeTab, setActiveTab] = useState(activeSubTab || 'support');
  const [supportInfo, setSupportInfo] = useState({
    hotline: '+94 786055054',
    email: 'levosys215@gmail.com',
    website: 'www.levosys.si',
    operatingHours: 'Mon - Fri, 9:00 AM - 5:00 PM',
    technicalSupportEmail: 'admin@nbh.com',
    userAdminEmail: 'useradmin@nbh.com',
  });

  useEffect(() => {
    if (activeSubTab && (activeSubTab === 'support' || activeSubTab === 'shortcuts')) {
      setActiveTab(activeSubTab);
    }
  }, [activeSubTab]);

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    if (onSubTabChange) {
      onSubTabChange(tabId);
    }
  };

  useEffect(() => {
    if (!isWorkspaceActive) return;
    if (supportApi?.getSupportInfo) {
      supportApi
        .getSupportInfo()
        .then((res) => {
          const data = res?.data?.data || res?.data;
          if (data && typeof data === 'object') {
            setSupportInfo((prev) => ({
              ...prev,
              ...(data.hotline ? { hotline: data.hotline } : {}),
              ...(data.email ? { email: data.email } : {}),
              ...(data.website ? { website: data.website } : {}),
              ...(data.operatingHours ? { operatingHours: data.operatingHours } : {}),
              ...(data.technicalSupportEmail ? { technicalSupportEmail: data.technicalSupportEmail } : {}),
              ...(data.userAdminEmail ? { userAdminEmail: data.userAdminEmail } : {}),
            }));
          }
        })
        .catch(() => {});
    }
  }, [isWorkspaceActive]);

  const shortcutGroups = [
    {
      title: 'Global & Screen Controls',
      icon: Terminal,
      shortcuts: [
        { keys: ['F11', 'or', 'Alt', 'Enter'], description: 'Toggle Full Screen (Distraction-Free Mode)' },
        { keys: ['Ctrl', 'B'], description: 'Collapse / Expand Sidebar (Maximize Canvas)' },
        { keys: ['F1', 'or', '?'], description: 'Open Keyboard Shortcuts Guide' },
        { keys: ['Esc'], description: 'Close any Modal, Dialog, or Cancel active input' },
      ],
    },
    {
      title: 'Module Quick Navigation',
      icon: ExternalLink,
      shortcuts: [
        { keys: ['Alt', '1'], description: 'Dashboard Hub' },
        { keys: ['Alt', '2'], description: 'Invoicing & Sales Hub' },
        { keys: ['Alt', '3', 'or', 'F3'], description: 'POS Terminal' },
        { keys: ['Alt', '4'], description: 'Customer Directory' },
        { keys: ['Alt', '5'], description: 'Employees & Approvals' },
        { keys: ['Alt', '6', 'or', 'F6'], description: 'Inventory Operations' },
        { keys: ['Alt', '7'], description: 'Purchasing & Suppliers' },
        { keys: ['Alt', '8', 'or', 'F8'], description: 'Reports & Analytics' },
      ],
    },
    {
      title: 'Standard ERP Actions',
      icon: BookOpen,
      shortcuts: [
        { keys: ['F2'], description: 'Focus Search Box across active view' },
        { keys: ['F4', 'or', 'Alt', 'N'], description: 'Add New Record (Product, Customer, Warehouse, etc.)' },
        { keys: ['F9', 'or', 'Ctrl', 'P'], description: 'Print active View / Invoice / Receipt' },
        { keys: ['F10', 'or', 'Ctrl', 'S'], description: 'Save & Submit active Form / Record' },
      ],
    },
    {
      title: 'POS Terminal Shortcuts',
      icon: CheckCircle2,
      shortcuts: [
        { keys: ['F2'], description: 'Focus Product Search in POS' },
        { keys: ['F5', 'or', 'Ctrl', 'Space'], description: 'Proceed to Payment / Tender' },
        { keys: ['F12', 'or', 'Alt', 'H'], description: 'Hold Bill (Save Draft)' },
        { keys: ['F9'], description: 'Print Customer Receipt when sale completed' },
      ],
    },
  ];

  return (
    <div className="help-support-view">
      {/* Page Header */}
      <header className="help-support-header">
        <div className="help-support-title-wrap">
          <div className="help-support-icon-badge">
            <HelpCircle size={24} />
          </div>
          <div>
            <h1 className="help-support-title">Help &amp; Enterprise Support</h1>
            <p className="help-support-subtitle">
              NBH ERP System Assistance, Operating Hotline, Support Desk &amp; Shortcut Controls
            </p>
          </div>
        </div>

        <div className="help-support-status-badge">
          <span className="help-support-status-dot" aria-hidden="true" />
          <span>System Status: Operational &amp; Connected (v1.2)</span>
        </div>
      </header>

      {/* Subtabs Bar (Underline Style matching Employees Hub) */}
      <ErpTabs
        aria-label="Help & Support sections"
        style={{
          display: 'flex',
          alignItems: 'center',
          borderBottom: '1px solid #e2e8f0',
          marginBottom: '24px',
          flexShrink: 0,
        }}
      >
        <ErpTab
          data-active={activeTab === 'support'}
          aria-pressed={activeTab === 'support'}
          type="button"
          onClick={() => handleTabChange('support')}
        >
          <PhoneCall size={16} /> Support Hotline &amp; Contacts
        </ErpTab>

        <ErpTab
          data-active={activeTab === 'shortcuts'}
          aria-pressed={activeTab === 'shortcuts'}
          type="button"
          onClick={() => handleTabChange('shortcuts')}
        >
          <Keyboard size={16} /> Keyboard Shortcuts (F1)
        </ErpTab>
      </ErpTabs>

      {/* Tab 1: Support Hotline & Contacts */}
      {activeTab === 'support' && (
        <div>
          <div className="help-support-grid">
            {/* Card 1: IT Operations Hotline */}
            <div className="help-support-card">
              <div className="help-card-header">
                <div className="help-card-header-icon">
                  <PhoneCall size={18} />
                </div>
                <h2 className="help-card-title">IT Operations Hotline</h2>
              </div>
              <p className="help-card-desc">
                Direct telephony assistance, email enquiries, and central company web portal for technical inquiries.
              </p>

              <div className="help-info-list">
                {/* Direct Phone */}
                <div className="help-info-row">
                  <div className="help-info-icon-box">
                    <PhoneCall size={16} />
                  </div>
                  <div className="help-info-meta">
                    <span className="help-info-label">Direct Phone Hotline</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <a
                        href={`tel:${supportInfo.hotline.replace(/\s+/g, '')}`}
                        className="help-link help-info-value"
                      >
                        {supportInfo.hotline}
                      </a>
                      <span style={{ fontSize: 'var(--erp-text-small, 0.8rem)', color: '#64748b' }}>
                        ({supportInfo.operatingHours || 'Mon - Fri, 9:00 AM - 5:00 PM'})
                      </span>
                    </div>
                  </div>
                </div>

                {/* Email */}
                <div className="help-info-row">
                  <div className="help-info-icon-box">
                    <Mail size={16} />
                  </div>
                  <div className="help-info-meta">
                    <span className="help-info-label">General Support Email</span>
                    <a
                      href={`mailto:${supportInfo.email}`}
                      className="help-link help-info-value"
                    >
                      {supportInfo.email}
                    </a>
                  </div>
                </div>

                {/* Website */}
                <div className="help-info-row">
                  <div className="help-info-icon-box">
                    <Globe size={16} />
                  </div>
                  <div className="help-info-meta">
                    <span className="help-info-label">Official Portal &amp; Documentation</span>
                    <a
                      href={supportInfo.website.startsWith('http') ? supportInfo.website : `https://${supportInfo.website}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="help-link help-info-value"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    >
                      {supportInfo.website}
                      <ExternalLink size={13} />
                    </a>
                  </div>
                </div>
              </div>
            </div>

            {/* Card 2: Email & Support Desk */}
            <div className="help-support-card">
              <div className="help-card-header">
                <div className="help-card-header-icon">
                  <Mail size={18} />
                </div>
                <h2 className="help-card-title">Email &amp; Support Desk</h2>
              </div>
              <p className="help-card-desc">
                Dedicated escalation mailboxes for engineering support, security policies, and user management.
              </p>

              <div className="help-info-list">
                {/* Technical Support */}
                <div className="help-info-row">
                  <div className="help-info-icon-box">
                    <ShieldCheck size={17} />
                  </div>
                  <div className="help-info-meta">
                    <span className="help-info-label">Technical Support Desk</span>
                    <a
                      href={`mailto:${supportInfo.technicalSupportEmail}`}
                      className="help-link help-info-value"
                    >
                      {supportInfo.technicalSupportEmail}
                    </a>
                    <span style={{ fontSize: 'var(--erp-text-caption, 0.75rem)', color: '#64748b' }}>
                      System bugs, database synchronization &amp; connectivity issues
                    </span>
                  </div>
                </div>

                {/* Administrator */}
                <div className="help-info-row">
                  <div className="help-info-icon-box">
                    <User size={17} />
                  </div>
                  <div className="help-info-meta">
                    <span className="help-info-label">System Administrator</span>
                    <a
                      href={`mailto:${supportInfo.userAdminEmail}`}
                      className="help-link help-info-value"
                    >
                      {supportInfo.userAdminEmail}
                    </a>
                    <span style={{ fontSize: 'var(--erp-text-caption, 0.75rem)', color: '#64748b' }}>
                      Account credentials, permissions, and role allocation requests
                    </span>
                  </div>
                </div>

                {/* Service Hours */}
                <div className="help-info-row">
                  <div className="help-info-icon-box">
                    <Clock size={16} />
                  </div>
                  <div className="help-info-meta">
                    <span className="help-info-label">Help Desk Working Hours</span>
                    <span className="help-info-value" style={{ color: '#334155' }}>
                      Monday – Friday, 9:00 AM – 5:00 PM (Sri Lanka Time)
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Quick Notes Card */}
          <div className="help-notes-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Info size={18} color="#2563eb" />
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#1e293b' }}>
                Quick Assistance &amp; System Guidelines
              </h3>
            </div>
            <div className="help-notes-grid">
              <div className="help-note-item">
                <div className="help-note-title">
                  <Clock size={15} color="#2563eb" /> Business Hours Policy
                </div>
                <p className="help-note-text">
                  Direct phone lines are active Monday to Friday from 9:00 AM to 5:00 PM. Inquiries submitted via email outside operating hours are reviewed first thing the next business morning.
                </p>
              </div>

              <div className="help-note-item">
                <div className="help-note-title">
                  <ShieldCheck size={15} color="#2563eb" /> Urgent Outages &amp; POS
                </div>
                <p className="help-note-text">
                  For point-of-sale register interruptions or barcode scanner disconnects during live trading, call the direct hotline (+94 786055054) for expedited priority routing.
                </p>
              </div>

              <div className="help-note-item">
                <div className="help-note-title">
                  <Keyboard size={15} color="#2563eb" /> Keyboard Navigation
                </div>
                <p className="help-note-text">
                  Use the <strong>Keyboard Shortcuts</strong> tab or press <kbd className="erp-kbd">F1</kbd> anytime to access global shortcuts. Press <kbd className="erp-kbd">Esc</kbd> to dismiss any dialog without mouse interaction.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Keyboard Shortcuts (F1) */}
      {activeTab === 'shortcuts' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', flexWrap: 'wrap', gap: '12px' }}>
            <p style={{ margin: 0, fontSize: 'var(--erp-text-body, 0.88rem)', color: '#64748b' }}>
              Use keyboard shortcuts for fast, distraction-free ERP workflows without using the mouse.
            </p>
            {onOpenShortcuts && (
              <button
                type="button"
                className="btn btn-primary erp-button"
                onClick={onOpenShortcuts}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
              >
                <Keyboard size={15} /> Open Overlay Guide
              </button>
            )}
          </div>

          <div className="help-shortcuts-grid">
            {shortcutGroups.map((group, idx) => {
              const GroupIcon = group.icon;
              return (
                <div key={idx} className="help-shortcut-group">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px', color: '#1e293b', fontWeight: 700, fontSize: '1rem' }}>
                    <GroupIcon size={18} color="#2563eb" />
                    {group.title}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {group.shortcuts.map((sc, sIdx) => (
                      <div key={sIdx} className="help-shortcut-row">
                        <span className="help-shortcut-desc">{sc.description}</span>
                        <div style={{ display: 'flex', gap: '4px', alignItems: 'center', flexShrink: 0 }}>
                          {sc.keys.map((k, kIdx) =>
                            k === 'or' ? (
                              <span key={kIdx} style={{ fontSize: 'var(--erp-text-caption, 0.75rem)', color: '#94a3b8', margin: '0 2px' }}>
                                or
                              </span>
                            ) : (
                              <kbd key={kIdx} className="erp-kbd">
                                {k}
                              </kbd>
                            )
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
