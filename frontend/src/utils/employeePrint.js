import { executeA4Print } from './customerPrintTemplates.js';

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character]));

export const getEmployeeStatus = (emp) => {
  if (!emp) return 'ACTIVE';
  if (emp.approvalStatus === 'DRAFT' || emp.status === 'DRAFT') return 'DRAFT';
  if (emp.approvalStatus === 'PENDING' || emp.status === 'PENDING') return 'PENDING';
  if (emp.isActive === false || emp.status === 'INACTIVE') return 'INACTIVE';
  return 'ACTIVE';
};

export const getStaffCode = (emp) => {
  if (!emp) return '—';
  if (emp.employeeCode) {
    return emp.employeeCode.startsWith('STAFF-') || emp.employeeCode.startsWith('EMP-')
      ? emp.employeeCode
      : `STAFF-${emp.employeeCode}`;
  }
  return emp.id ? `STAFF-${String(emp.id).padStart(4, '0')}` : 'Auto-generated';
};

export const formatRoleList = (roles) => {
  if (!Array.isArray(roles) || roles.length === 0) return 'No role assigned';
  return roles
    .map((r) => {
      const name = typeof r === 'string' ? r : r.name || '';
      return name
        .replace(/^ROLE_/i, '')
        .replace(/_/g, ' ')
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase());
    })
    .filter(Boolean)
    .join(', ') || 'No role assigned';
};

export const formatPrintDate = (value) => {
  if (!value) return '—';
  try {
    const raw = String(value);
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw);
    const local = !dateOnly && !/(Z|[+-]\d{2}:?\d{2})$/i.test(raw);
    const date = new Date(dateOnly ? `${raw}T00:00:00+05:30` : local ? `${raw}+05:30` : raw);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Colombo',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(date);
  } catch (_) {
    return '—';
  }
};

const getStatusBadgeHtml = (status) => {
  const st = String(status || 'ACTIVE').toUpperCase();
  let toneClass = 'status-badge-neutral';
  if (st === 'ACTIVE') toneClass = 'status-badge-success';
  else if (st === 'DRAFT' || st === 'PENDING') toneClass = 'status-badge-pending';
  else if (st === 'INACTIVE' || st === 'CANCELLED') toneClass = 'status-badge-cancelled';

  return `<span class="status-badge ${toneClass}"><span class="status-dot"></span>${escapeHtml(st)}</span>`;
};

const employeePrintHeader = ({ title, reference, date, badge }) => `
  <header class="document-header">
    <div class="brand-block">
      <div class="brand-logo-badge">NBH</div>
      <div><div class="brand-name">NBH LANKA (PVT) LTD</div>
        <div class="brand-sub">Distribution, Wholesale &amp; Enterprise Retail Solutions</div>
        <div class="brand-department">HUMAN RESOURCES · CONFIDENTIAL</div>
      </div>
    </div>
    <div class="document-title-block">
      <h1 class="document-title">${title}</h1>
      <div class="doc-badge-row"><span class="document-number">${escapeHtml(reference)}</span>${badge}</div>
      <div class="doc-date">Generated: ${escapeHtml(date)}</div>
    </div>
  </header>`;

const employeePrintFooter = ({ reference, date, directory = false }) => `
  <footer class="document-footer">
    <div class="footer-left"><strong>NBH ERP • HUMAN RESOURCES MANAGEMENT</strong>
      <span>${directory ? 'Official Employee Directory Roster — Confidential Business Record' : 'Confidential Business Record — Internal Personnel Data Only'}</span>
    </div>
    <div class="footer-center"><strong>${directory ? 'EMPLOYEE DIRECTORY' : 'EMPLOYEE RECORD'}</strong><span>${escapeHtml(reference)}</span></div>
    <div class="footer-right"><strong>PRINTED ON</strong><span>${escapeHtml(date)}</span></div>
  </footer>`;

const getCommonPrintStyles = () => `
  @page {
    size: A4 portrait;
    margin: 40mm 12mm 25mm 12mm;
  }
  @page landscape {
    size: A4 landscape;
    margin: 40mm 10mm 25mm 10mm;
  }
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  html, body {
    margin: 0;
    padding: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
    color: #1e293b;
    background: #ffffff;
    font-size: 11px;
    line-height: 1.4;
  }
  .print-controls {
    position: fixed;
    top: 14px;
    right: 18px;
    z-index: 9999;
    display: flex;
    gap: 8px;
  }
  .print-controls button {
    cursor: pointer;
    padding: 7px 14px;
    border-radius: 5px;
    font-size: 11.5px;
    font-weight: 700;
    border: 1px solid #cbd5e1;
    box-shadow: 0 2px 4px rgba(0,0,0,0.08);
    transition: all 0.15s ease;
  }
  .print-controls button:hover {
    filter: brightness(0.95);
  }
  .print-btn {
    background: #0284c7;
    color: #ffffff;
    border-color: #0284c7;
  }
  .close-btn {
    background: #ffffff;
    color: #475569;
  }
  @media print {
    .print-controls { display: none !important; }
  }
  .print-wrapper {
    max-width: 820px;
    margin: 0 auto;
    padding: 6px 0;
  }
  .document-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    padding-bottom: 8px;
    border-bottom: 2px solid #0284c7;
    margin-bottom: 10px;
  }
  .brand-block {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
  .brand-logo-badge {
    width: 38px;
    height: 38px;
    flex-shrink: 0;
    background: #0284c7;
    color: #ffffff;
    border-radius: 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 800;
    font-size: 14px;
    letter-spacing: 0.04em;
  }
  .brand-name {
    font-size: 18px;
    line-height: 1.2;
    font-weight: 800;
    color: #0f172a;
    letter-spacing: 0.02em;
  }
  .brand-sub {
    font-size: 9.5px;
    color: #475569;
    margin-top: 1px;
    font-weight: 500;
  }
  .document-title-block {
    text-align: right;
    max-width: 50%;
  }
  .document-title {
    font-size: 18px;
    line-height: 1.2;
    font-weight: 800;
    color: #0369a1;
    margin: 0 0 2px;
    text-transform: uppercase;
    letter-spacing: -0.02em;
  }
  .document-number {
    font-size: 13px;
    font-weight: 700;
    color: #0f172a;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
  .doc-badge-row {
    margin-top: 4px;
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 8px;
  }
  .doc-date {
    font-size: 9.5px;
    color: #64748b;
    margin-top: 2px;
  }
  .status-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 9px;
    font-weight: 700;
    padding: 2px 8px;
    border-radius: 4px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    border: 1px solid transparent;
    line-height: 1.3;
    white-space: nowrap;
  }
  .status-badge-pending {
    background: #fef3c7;
    color: #a16207;
    border-color: #fde68a;
  }
  .status-badge-success {
    background: #dcfce7;
    color: #15803d;
    border-color: #bbf7d0;
  }
  .status-badge-cancelled {
    background: #fff1f2;
    color: #be123c;
    border-color: #fecdd3;
  }
  .status-badge-neutral {
    background: #f1f5f9;
    color: #64748b;
    border-color: #e2e8f0;
  }
  .status-dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: currentColor;
    flex-shrink: 0;
  }
  .document-meta {
    display: grid;
    grid-template-columns: 1.3fr 1fr;
    gap: 8px 16px;
    padding: 8px 12px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    margin-bottom: 12px;
  }
  .meta-col {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }
  .meta-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 10px;
    font-size: 11px;
  }
  .meta-label {
    font-size: 9.5px;
    font-weight: 700;
    color: #475569;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    flex-shrink: 0;
  }
  .meta-value {
    color: #0f172a;
    font-weight: 600;
    text-align: right;
    overflow-wrap: anywhere;
  }
  .meta-value-primary {
    font-size: 12.5px;
    font-weight: 800;
    color: #0284c7;
  }
  .meta-highlight-box {
    grid-column: 1 / -1;
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 6px 10px;
    background: #ffffff;
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    margin-top: 2px;
  }
  .section-title {
    font-size: 11px;
    font-weight: 800;
    color: #0b3b6d;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    margin: 12px 0 6px 0;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .section-title::after {
    content: '';
    flex: 1;
    height: 1px;
    background: #cbd5e1;
  }
  table.onhold-table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 10px;
    border: 1px solid #cbd5e1;
    table-layout: fixed;
  }
  table.onhold-table thead th {
    background: #0b3b6d;
    color: #ffffff;
    font-size: 10px;
    font-weight: 700;
    padding: 6px 8px;
    border: 1px solid #0b3b6d;
    text-align: left;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  table.onhold-table thead th.center { text-align: center; }
  table.onhold-table thead th.right { text-align: right; }
  table.onhold-table tbody td {
    padding: 6px 8px;
    border: 1px solid #e2e8f0;
    font-size: 10.5px;
    overflow-wrap: anywhere;
    vertical-align: middle;
  }
  table.onhold-table tbody td.center { text-align: center; }
  table.onhold-table tbody td.right { text-align: right; }
  table.onhold-table tbody tr:nth-child(even) {
    background: #f8fafc;
  }
  table.onhold-table tbody tr.group-header td {
    background: #f1f5f9;
    font-weight: 700;
    color: #0369a1;
    font-size: 10.5px;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }
  .summary-container {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 8px;
    margin-bottom: 14px;
    flex-wrap: wrap;
  }
  .summary-box {
    background: #f8fafc;
    border: 1px solid #cbd5e1;
    border-radius: 5px;
    padding: 6px 12px;
    text-align: right;
    min-width: 120px;
  }
  .summary-label {
    display: block;
    font-size: 9px;
    color: #475569;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .summary-val {
    font-size: 13px;
    color: #0b3b6d;
    font-weight: 800;
    font-family: ui-monospace, monospace;
  }
  .document-footer {
    margin-top: 14px;
    border-top: 2px solid #0284c7;
    padding-top: 6px;
    font-size: 9px;
    color: #64748b;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 14px;
    break-inside: avoid;
  }
  .document-footer .footer-left strong {
    display: block;
    color: #334155;
    font-weight: 700;
    margin-bottom: 1px;
    font-size: 9.5px;
  }
  .document-footer .footer-center {
    text-align: center;
    color: #475569;
    font-size: 9px;
    font-weight: 600;
  }
  .document-footer .footer-right {
    text-align: right;
  }
  .document-footer .footer-right strong {
    display: block;
    color: #0f172a;
    font-weight: 700;
    margin-bottom: 1px;
    font-size: 9.5px;
  }
  table.onhold-table thead { display: table-header-group; }
  table.onhold-table tr { break-inside: avoid; page-break-inside: avoid; }
  .document-meta, .summary-container { break-inside: avoid; }
  .brand-logo-badge {
    width: 42px; height: 42px; border-radius: 8px;
    background: linear-gradient(135deg,#0284c7,#0369a1);
    font-size: 15px; font-weight: 900;
  }
  .brand-name { font-size: 22px; font-weight: 900; letter-spacing: -.02em; }
  .brand-sub { font-size: 8.5px; color: #0284c7; font-weight: 700; }
  .brand-department { font-size: 8px; color: #64748b; margin-top: 4px; letter-spacing: .08em; }
  .document-title { color: #0284c7; letter-spacing: .04em; }
  .document-number {
    display: inline-block; padding: 2px 8px; border: 1px solid #bae6fd;
    border-radius: 5px; color: #0369a1; background: #f0f9ff;
  }
  .document-footer .footer-center { display: flex; flex-direction: column; gap: 2px; }
  .cell-secondary { margin-top: 3px; font-size: 9px; color: #64748b; font-weight: 400; }
  table.onhold-table tbody td { line-height: 1.5; padding: 8px; vertical-align: top; }
  .summary-box { break-inside: avoid; }
  @media screen {
    html { background: #e2e8f0; }
    body { margin: 24px auto; padding: 32px; max-width: 1120px; }
    .print-controls { top: 6px; right: 6px; }
  }
  @media print {
    .print-wrapper { max-width: none; padding: 0; }
    .document-header {
      position: fixed;
      top: -30mm;
      left: 0;
      right: 0;
      height: 26mm;
      margin: 0;
      padding-bottom: 3mm;
      background: #fff;
    }
    .document-footer {
      position: fixed;
      bottom: -17mm;
      left: 0;
      right: 0;
      min-height: 12mm;
      margin: 0;
      padding-top: 2mm;
      background: #fff;
    }
    .document-title { font-size: 16px; }
    .brand-name { font-size: 17px; }
    .document-title-block { max-width: 45%; }
  }

`;

const getEmployeePageStyles = () => `<style>${getCommonPrintStyles()}
    @page { size: A4 portrait; margin: 0; }
    .employee-profile-print .print-wrapper {
      position: relative; width: 210mm; min-height: 296mm; padding: 40mm 14mm 30mm;
      max-width: none; margin: 0 auto; box-sizing: border-box;
    }
    .employee-profile-print .document-header {
      position: absolute; top: 14mm; left: 14mm; right: 14mm; height: 21mm;
      margin: 0; padding: 0 0 3mm; align-items: flex-start; gap: 10px;
    }
    .employee-profile-print .document-footer {
      position: absolute; bottom: 13mm; left: 14mm; right: 14mm; min-height: 0; height: 12mm;
      margin: 0; padding-top: 3mm; align-items: flex-start;
    }
    .employee-profile-print .document-footer {
      display: grid; grid-template-columns: 1.5fr 1fr 1fr;
      align-items: start; gap: 12px; line-height: 1.5;
    }
    .employee-profile-print .footer-left { text-align: left; }
    .employee-profile-print .footer-center { text-align: center; }
    .employee-profile-print .footer-right { text-align: right; }
    .employee-profile-print .brand-block { gap: 8px; flex: 1; }
    .employee-profile-print .brand-name { font-size: 16px; }
    .employee-profile-print .brand-sub { max-width: 240px; font-size: 8px; }
    .employee-profile-print .document-title-block { width: 62mm; max-width: 62mm; }
    .employee-profile-print .document-title { font-size: 16px; }
    .employee-profile-print .document-number { font-size: 11px; }
    .employee-profile-print .document-footer { font-size: 8px; gap: 8px; }
    .employee-profile-print .document-footer strong { font-size: 8px; }
    .profile-identity { padding: 10px 14px; background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 6px; }
    .profile-identity > span { font-size: 8px; color: #0369a1; letter-spacing: .1em; }
    .profile-identity h2 { margin: 3px 0; font-size: 18px; color: #0f172a; overflow-wrap: anywhere; }
    .profile-identity p { margin: 0; font-size: 10px; color: #475569; }
    .employee-profile-print table.onhold-table tbody td { padding: 5px 8px; font-size: 10.5px; line-height: 1.35; }
    .employee-profile-print table.onhold-table tr.group-header td { padding: 5px 8px; font-size: 9px; }
    /* Light horizontal rules keep A4 records readable without a boxed grid. */
    .employee-profile-print .profile-identity {
      border: 0; border-radius: 0;
      background: #fff; padding: 8px 0;
    }
    .employee-profile-print table.onhold-table { border: 0; }
    .employee-profile-print table.onhold-table thead th { border: 0; }
    .employee-profile-print table.onhold-table tbody td {
      border: 0;
    }
    .employee-profile-print table.onhold-table tbody tr:nth-child(even) { background: #fff; }
    .employee-profile-print table.onhold-table tbody tr.group-header td {
      background: #f8fafc; border: 0;
    }
    .employee-profile-print .document-header { border-bottom-width: 1px; }
    .employee-profile-print .document-footer { border-top-width: 1px; }
    /* Point sizes keep printed personnel records readable at actual size. */
    .employee-profile-print { font-size: 11pt; line-height: 1.4; }
    .employee-profile-print .brand-name { font-size: 13pt; }
    .employee-profile-print .brand-sub { font-size: 8.5pt; max-width: 265px; }
    .employee-profile-print .brand-department { font-size: 8pt; letter-spacing: .03em; }
    .employee-profile-print .document-title { font-size: 14pt; letter-spacing: .02em; }
    .employee-profile-print .document-number { font-size: 10pt; }
    .employee-profile-print .doc-date { font-size: 8.5pt; }
    .employee-profile-print .status-badge { font-size: 9pt; }
    .employee-profile-print .profile-identity > span { font-size: 9pt; }
    .employee-profile-print .profile-identity h2 { font-size: 16pt; }
    .employee-profile-print .profile-identity p { font-size: 10pt; }
    .employee-profile-print .section-title { font-size: 10pt; }
    .employee-profile-print table.onhold-table thead th { font-size: 10pt; padding: 7px 8px; }
    .employee-profile-print table.onhold-table tbody td { font-size: 11pt; line-height: 1.35; padding: 6px 8px; }
    .employee-profile-print table.onhold-table tr.group-header td { font-size: 9.5pt; padding: 6px 8px; }
    .employee-profile-print .document-footer { height: 16mm; font-size: 8.5pt; grid-template-columns: 1.5fr .9fr 1fr; }
    .employee-profile-print .document-footer strong,
    .employee-profile-print .document-footer .footer-center { font-size: 8.5pt; }
    @media screen { .employee-profile-print { width: 210mm; max-width: none; padding: 0; } }
    @media print { .employee-profile-print { margin: 0; padding: 0; } }
  </style>`;

/**
 * Generate On-Hold Bill styled HTML for a single employee personnel profile
 */
export function generateEmployeeProfileHtml(emp) {
  if (!emp) return '';

  const status = getEmployeeStatus(emp);
  const code = getStaffCode(emp);
  const fullName = emp.fullName || emp.username || 'Untitled Staff';
  const username = emp.username ? `@${emp.username}` : '—';
  const phone = emp.phone || '—';
  const email = emp.email || '—';
  const joinedDate = formatPrintDate(emp.createdAt);
  const statusReason = emp.statusReason || '—';
  const employeeType = emp.employeeType || 'Full-time';
  const roleDisplay = formatRoleList(emp.roles);
  const currentDate = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Colombo',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h12',
  }).format(new Date());

  const rows = [
    { section: 'Personnel Identity', field: 'Staff Code', val: code, isCode: true },
    { section: 'Personnel Identity', field: 'Full Name', val: fullName, bold: true },
    { section: 'Personnel Identity', field: 'System Username', val: username },
    { section: 'Personnel Identity', field: 'Contact Phone', val: phone },
    { section: 'Personnel Identity', field: 'Email Address', val: email },

    { section: 'Employment & Role Assignment', field: 'Employment Type', val: employeeType },
    { section: 'Employment & Role Assignment', field: 'Joined Date:', val: joinedDate, bold: true },
    { section: 'Employment & Role Assignment', field: 'Status Reason:', val: statusReason, highlight: true },
    { section: 'Employment & Role Assignment', field: 'Assigned System Roles', val: roleDisplay },

    { section: 'System & Account Status', field: 'Account Status', val: status, badge: true },
    { section: 'System & Account Status', field: 'Approval Lifecycle', val: emp.approvalStatus || (status === 'DRAFT' ? 'DRAFT' : 'APPROVED') },
    { section: 'System & Account Status', field: 'Database Record ID', val: emp.id ? `#${emp.id}` : 'Draft record' },
    { section: 'System & Account Status', field: 'Password Reset', val: emp.passwordResetRequested ? 'Reset Requested' : 'Normal / Verified' },
  ];

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Personnel Record - ${escapeHtml(code)} - ${escapeHtml(fullName)}</title>
  ${getEmployeePageStyles()}
</head>
<body class="employee-profile-print">
  <div class="print-controls">
    <button type="button" class="print-btn" data-print-action="print">Print Record</button>
    <button type="button" class="close-btn" data-print-action="close">Close Window</button>
  </div>

  <div class="print-wrapper">
    ${employeePrintHeader({ title: 'EMPLOYEE PROFILE', reference: code, date: currentDate, badge: getStatusBadgeHtml(status) })}

    <main class="employee-profile-content">
    <div class="profile-identity"><span>PERSONNEL RECORD</span><h2>${escapeHtml(fullName)}</h2><p>${escapeHtml(code)} · ${escapeHtml(employeeType)}</p></div>
    <div class="section-title">Personnel &amp; Operational Details</div>

    <table class="onhold-table">
      <thead>
        <tr>
          <th style="width: 34%;">FIELD</th>
          <th style="width: 66%;">EMPLOYEE DETAILS</th>
        </tr>
      </thead>
      <tbody>
        ${rows
          .map(
            (r, index) => `
          ${index === 0 || rows[index - 1].section !== r.section ? `<tr class="group-header"><td colspan="2">${escapeHtml(r.section)}</td></tr>` : ''}
          <tr>
            <td style="font-weight: 700; color: #1e293b;">${escapeHtml(r.field)}</td>
            <td>
              ${
                r.badge
                  ? getStatusBadgeHtml(r.val)
                  : r.isCode
                  ? `<span style="font-family: ui-monospace, monospace; font-weight: 700; color: #0284c7;">${escapeHtml(r.val)}</span>`
                  : r.highlight
                  ? `<span style="color: #0369a1; font-weight: 600;">${escapeHtml(r.val)}</span>`
                  : r.bold
                  ? `<strong>${escapeHtml(r.val)}</strong>`
                  : escapeHtml(r.val)
              }
            </td>
          </tr>
        `
          )
          .join('')}
      </tbody>
    </table>

    </main>

    ${employeePrintFooter({ reference: code, date: currentDate })}
  </div>
</body>
</html>`;
}

/**
 * Generate On-Hold Bill styled HTML for bulk employee directory roster
 */
export function generateEmployeeDirectoryHtml(employees = [], filters = {}) {
  const list = Array.isArray(employees) ? employees : [];
  const searchLabel = filters.search?.trim() ? filters.search.trim() : 'All Employees';
  const statusLabel = filters.status && filters.status !== 'ALL' ? filters.status : 'All Statuses';

  const totalCount = list.length;
  const activeCount = list.filter((e) => getEmployeeStatus(e) === 'ACTIVE').length;
  const inactiveCount = list.filter((e) => getEmployeeStatus(e) === 'INACTIVE').length;
  const draftCount = list.filter((e) => getEmployeeStatus(e) === 'DRAFT').length;

  const currentDate = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Colombo',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h12',
  }).format(new Date());

  const rosterRef = `ROSTER-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

  const pages = [];
  for (let index = 0; index < Math.max(list.length, 1); index += 2) pages.push(list.slice(index, index + 2));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <title>EMPLOYEE DIRECTORY &amp; STAFF ROSTER</title>
    ${getEmployeePageStyles()}
    <style>
      .directory-page { break-after: page; page-break-after: always; }
      .directory-page:last-child { break-after: auto; page-break-after: auto; }
      .employee-profile-print .directory-page .document-title { font-size: 12pt; }
      .directory-filter { font-size: 9pt; color: #475569; margin: 0 0 10px; }
      .directory-person { margin-bottom: 24px; break-inside: avoid; }
      .directory-person h2 { font-size: 13pt; margin: 0; }
      .directory-person .profile-identity { padding: 8px 0 10px; border-bottom: 1px solid #e2e8f0; }
      .employee-profile-print .directory-person table td { padding: 5px 0; font-size: 10.5pt; }
      @media screen { .directory-page + .directory-page { margin-top: 24px; border-top: 1px solid #cbd5e1; } }
    </style></head><body class="employee-profile-print">
    <div class="print-controls"><button class="print-btn" data-print-action="print">Print Directory</button><button class="close-btn" data-print-action="close">Close Window</button></div>
    ${pages.map((page, pageIndex) => `<section class="print-wrapper directory-page">
      ${employeePrintHeader({ title: 'EMPLOYEE DIRECTORY', reference: rosterRef, date: currentDate, badge: `<span class="status-badge status-badge-neutral">${pageIndex + 1} / ${pages.length}</span>` })}
      <main class="employee-profile-content">
        <p class="directory-filter">Total Staff: ${totalCount} · ${activeCount} Active · ${inactiveCount} Inactive · ${draftCount} Drafts<br>Search: ${escapeHtml(searchLabel)} · Status: ${escapeHtml(statusLabel)}</p>
        ${page.length ? page.map(emp => `<article class="directory-person">
          <div class="profile-identity"><h2>${escapeHtml(emp.fullName || emp.username || 'Employee')}</h2><p>${escapeHtml(getStaffCode(emp))} · ${escapeHtml(emp.employeeType || 'Full-time')}</p></div>
          <table class="onhold-table"><tbody>
            ${[
              ['STAFF CODE', getStaffCode(emp)],
              ['Username', emp.username],
              ['Phone', emp.phone],
              ['Email', emp.email],
              ['Assigned roles', formatRoleList(emp.roles)],
              ['JOINED', formatPrintDate(emp.createdAt)],
              ['STATUS REASON', emp.statusReason],
              ['Approval status', emp.approvalStatus || (getEmployeeStatus(emp) === 'DRAFT' ? 'DRAFT' : 'APPROVED')],
            ].map(([label,value]) => `<tr><td style="width:34%;font-weight:600">${label}</td><td>${escapeHtml(value || '—')}</td></tr>`).join('')}
            <tr><td style="font-weight:600">Account status</td><td>${getStatusBadgeHtml(getEmployeeStatus(emp))}</td></tr>
          </tbody></table>
        </article>`).join('') : '<p>No employee records found</p>'}
      </main>
      ${employeePrintFooter({ reference: `${rosterRef} · Page ${pageIndex + 1} of ${pages.length}`, date: currentDate, directory: true })}
    </section>`).join('')}
    </body></html>`;
}

/**
 * Execute print for a single employee profile
 */
export function printEmployeeProfile(emp) {
  if (!emp) return false;
  const code = getStaffCode(emp);
  const name = emp.fullName || emp.username || 'Employee';
  const html = generateEmployeeProfileHtml(emp);
  return executeA4Print(html, `Employee_${code}_${name}`);
}

/**
 * Execute print for bulk employee directory roster
 */
export function printEmployeeDirectory(employees, filters = {}) {
  const html = generateEmployeeDirectoryHtml(employees, filters);
  const rosterRef = `Staff_Directory_${new Date().toISOString().slice(0, 10)}`;
  return executeA4Print(html, rosterRef);
}
