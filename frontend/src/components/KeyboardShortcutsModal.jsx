import React from 'react';
import { X, Keyboard, Monitor, Navigation, FileText, CheckCircle, Search, Printer, Plus, Save } from 'lucide-react';

export default function KeyboardShortcutsModal({ isOpen, onClose }) {
  if (!isOpen) return null;

  const shortcutGroups = [
    {
      title: 'Global & Screen Controls',
      icon: Monitor,
      shortcuts: [
        { keys: ['F11', 'or', 'Alt', 'Enter'], description: 'Toggle Full Screen (Distraction-Free Mode)' },
        { keys: ['Ctrl', 'B'], description: 'Collapse / Expand Sidebar (Maximize Canvas)' },
        { keys: ['F1', 'or', '?'], description: 'Open Keyboard Shortcuts Guide' },
        { keys: ['Esc'], description: 'Close any Modal, Dialog, or Cancel active input' },
      ],
    },
    {
      title: 'Module Quick Navigation',
      icon: Navigation,
      shortcuts: [
        { keys: ['Alt', '1'], description: 'Dashboard' },
        { keys: ['Alt', '2'], description: 'Invoicing Hub' },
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
      icon: FileText,
      shortcuts: [
        { keys: ['F2'], description: 'Focus Search Box across any active module' },
        { keys: ['F4', 'or', 'Alt', 'N'], description: 'Add New Record (Product, Customer, Warehouse, etc.)' },
        { keys: ['F9', 'or', 'Ctrl', 'P'], description: 'Print active View / Invoice / Receipt' },
        { keys: ['F10', 'or', 'Ctrl', 'S'], description: 'Save & Submit active Form / Record' },
      ],
    },
    {
      title: 'POS Terminal Shortcuts',
      icon: CheckCircle,
      shortcuts: [
        { keys: ['F2'], description: 'Focus Product Search in POS' },
        { keys: ['F5', 'or', 'Ctrl', 'Space'], description: 'Proceed to Payment / Tender' },
        { keys: ['F12', 'or', 'Alt', 'H'], description: 'Hold Bill (Save Draft)' },
        { keys: ['F9'], description: 'Print Customer Receipt when sale completed' },
      ],
    },
  ];

  return (
    <div
      className="modal-backdrop"
      style={{ padding: '16px', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      onClick={onClose}
    >
      <div
        className="glass-modal"
        style={{
          width: '100%',
          maxWidth: '860px',
          maxHeight: 'min(90vh, 720px)',
          display: 'flex',
          flexDirection: 'column',
          padding: '24px 28px',
          overflow: 'hidden',
          borderRadius: '14px',
          boxSizing: 'border-box',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '16px',
            borderBottom: '1px solid #e2e8f0',
            paddingBottom: '14px',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                backgroundColor: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Keyboard size={20} />
            </div>
            <div>
              <h2 className="erp-dialog-title" style={{ color: '#0f172a', margin: 0 }}>
                Standard ERP Keyboard Shortcuts
              </h2>
              <p style={{ fontSize: 'var(--erp-text-small)', color: '#64748b', margin: '2px 0 0 0' }}>
                Full-screen distraction-free workflow controls
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b' }}
            title="Close (Esc)"
          >
            <X size={20} />
          </button>
        </div>

        {/* Shortcuts Grid List */}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px', paddingRight: '6px' }}>
          {shortcutGroups.map((group, idx) => {
            const GroupIcon = group.icon;
            return (
              <div key={idx} style={{ background: '#f8fafc', borderRadius: '10px', padding: '14px 16px', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px', color: '#1e293b', fontWeight: 700, fontSize: 'var(--erp-text-button)' }}>
                  <GroupIcon size={16} color="#2563eb" />
                  {group.title}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '8px 16px' }}>
                  {group.shortcuts.map((sc, sIdx) => (
                    <div
                      key={sIdx}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 'var(--erp-text-field)',
                        padding: '4px 0',
                        gap: '8px',
                        minWidth: 0,
                      }}
                    >
                      <span style={{ color: '#475569', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sc.description}</span>
                      <div style={{ display: 'flex', gap: '4px', alignItems: 'center', flexShrink: 0 }}>
                        {sc.keys.map((k, kIdx) =>
                          k === 'or' ? (
                            <span key={kIdx} style={{ fontSize: 'var(--erp-text-caption)', color: '#94a3b8', margin: '0 2px' }}>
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

        {/* Footer */}
        <div
          style={{
            marginTop: '16px',
            paddingTop: '14px',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexShrink: 0,
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <span style={{ fontSize: 'var(--erp-text-small)', color: '#64748b' }}>
            Tip: Press <kbd className="erp-kbd">Esc</kbd> anytime to dismiss modals without using mouse.
          </span>
          <button type="button" className="btn btn-primary erp-button" onClick={onClose}>
            Got it, continue
          </button>
        </div>
      </div>
    </div>
  );
}
