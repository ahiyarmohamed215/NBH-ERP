import DateRangePicker, { matchesDateRange } from '../components/DateRangePicker';
import {hasPermission} from '../utils/moduleAccess';
import useModuleTab from '../hooks/useModuleTab';
import ErpTabs, {ErpTab} from '../components/ErpTabs';
import StatusBadge from '../components/StatusBadge';
import {staffCode} from '../utils/staffCode';
import { useState, useEffect, useMemo } from 'react';
import { userApi, roleApi, pdfApi } from '../api/apiClient';
import { useDataSync } from '../hooks/useDataSync';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { canEditModule } from '../utils/permissionUtils';
import { printA4Report } from '../utils/printReport';
import { printEmployeeProfile, printEmployeeDirectory } from '../utils/employeePrint';
import { ToolbarActions, TableRowActions } from '../components/ToolbarActions';
import RoleSearchSelector from '../components/RoleSearchSelector';
import RolesView from './RolesView';
import EmployeeDirectoryToolbar from '../components/EmployeeDirectoryToolbar';
import PasswordResetRequestsView from './PasswordResetRequestsView';
import useRecordDeletion from '../hooks/useRecordDeletion';
import { usePurchasingStatusChange } from '../hooks/usePurchasingStatusChange';
import SearchBar from '../components/SearchBar';
import FilterSelect from '../components/FilterSelect';
import SalesTableEmptyState from '../components/SalesTableEmptyState';
import EmployeeDetailsModal from '../components/EmployeeDetailsModal';
import EmployeeEditorModal from '../components/EmployeeEditorModal';
import InternationalPhoneInput from '../components/InternationalPhoneInput';
import { phoneCountry, normalizePhone } from '../utils/purchasingValidation';
import './EmployeeDialogs.css';
import './EmployeeWorkflow.css';
import './GrnView.css';
import { Plus, Search, Edit2, CheckCircle, X, Phone, Mail, Shield, ShieldCheck, Clock, ListFilter, Check, UserCheck, UserX, Info, Eye, Trash2, Printer, RefreshCw, KeyRound } from 'lucide-react';

export default function EmployeesHub({ activeSubTab, onSubTabChange }) {
  const { user: currentUser } = useAuth();
  const canEditUser = canEditModule(currentUser, 'USER');
  const { addToast } = useToast();
  const employeeDeletion=useRecordDeletion('USER','Employee',()=>loadData(),{requireReason:true});
  const { requestStatusChange, statusChangeDialog } = usePurchasingStatusChange();

  const isSuperAdminUser = (emp) => {
    if (!emp) return false;
    const rList = emp.roles || [];
    return rList.some((r) => {
      const name = typeof r === 'string' ? r : r?.name;
      return name === 'ROLE_SUPER_ADMIN' || name === 'SUPER_ADMIN';
    });
  };

  const APPROVAL_TABLE_COLUMNS = [
    { key: 'code', label: 'Employee Code', width: '130px', align: 'left' },
    { key: 'name', label: 'Employee Name', width: 'auto', align: 'left' },
    { key: 'phone', label: 'Phone Number', width: '135px', align: 'left' },
    { key: 'email', label: 'Email', width: 'auto', align: 'left' },
    { key: 'registered', label: 'Registered', width: '115px', align: 'left' },
    { key: 'status', label: 'Status', width: '110px', align: 'left' },
    { key: 'action', label: 'Action', width: '120px', align: 'right' },
  ];

  // Old links to unfinished modules fall back to the employee list.
  const resolveTab = tab => {
    if (tab === 'password-resets') return 'password-resets';
    if (tab === 'roles') return 'roles';
    if (tab === 'pending-approvals' || tab === 'approvals') return 'pending-approvals';
    return 'list';
  };
  const [activeTab, setActiveTab] = useModuleTab('employees',resolveTab(activeSubTab),'list',currentUser);

  const [pendingSearchQuery, setPendingSearchQuery] = useState('');
  const [approvalStatusFilter, setApprovalStatusFilter] = useState('ALL');
  const [showReviewQueue, setShowReviewQueue] = useState(false);

  const toggleReviewQueue = () => {
    const next = !showReviewQueue;
    setShowReviewQueue(next);
    setApprovalStatusFilter(next ? 'PENDING' : 'ALL');
    setPendingSearchQuery('');
  };

  // Data states
  const [employees, setEmployees] = useState([]);
  const [pendingApprovals, setPendingApprovals] = useState([]);
  const [resetRequests, setResetRequests] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [employeeFromDate, setEmployeeFromDate] = useState('');
  const [employeeToDate, setEmployeeToDate] = useState('');
  const [approvalFromDate, setApprovalFromDate] = useState('');
  const [approvalToDate, setApprovalToDate] = useState('');

  // Unified Modal state: 'add' | 'edit' | 'approve' | null
  const [modalMode, setModalMode] = useState(null);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [viewingEmployee, setViewingEmployee] = useState(null);
  const [viewingPendingEmployee, setViewingPendingEmployee] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null); // { type: 'approve' | 'reject', user: Object }

  // Form data for Add / Edit / Approve
  const [formData, setFormData] = useState({
    username: '',
    fullName: '',
    email: '',
    phone: '',
    employeeCode: '',
    password: '',
    employeeType: 'Full-time',
    roles: [],
  });

  // Inline role creation in modal
  const [roleSearchQuery, setRoleSearchQuery] = useState('');
  const [showInlineCreateRole, setShowInlineCreateRole] = useState(false);
  const [newRoleForm, setNewRoleForm] = useState({ name: '', description: '' });
  const [creatingRole, setCreatingRole] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [roleWorkspaceActive, setRoleWorkspaceActive] = useState(false);

  // Sync external tab changes.
  useEffect(() => {
    setActiveTab(resolveTab(activeSubTab));
    setRoleWorkspaceActive(false);
  }, [activeSubTab]);

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    setRoleWorkspaceActive(false);
    if (onSubTabChange) {
      onSubTabChange(tabId);
    }
  };

  // Fetch users and roles
  const loadData = async (isRefresh = false) => {
    try {
      if (isRefresh || employees.length > 0) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      const [allRes, pendingRes, rolesRes, resetsRes] = await Promise.all([
        (currentUser == null || hasPermission(currentUser, 'USER_VIEW')) ? userApi.getAll({ page: 0, size: 200, sort: 'id,desc' }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
        userApi.getPending({ page: 0, size: 50 }).catch(() => ({ data: [] })),
        roleApi.getAll({ status: 'ACTIVE' }).catch(() => ({ data: [] })),
        (currentUser == null || hasPermission(currentUser, 'USER_VIEW')) ? userApi.getPasswordResetRequests().catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
      ]);

      setEmployees(allRes.data?.content || allRes.data || []);
      setResetRequests(resetsRes.data || []);
      setPendingApprovals(pendingRes.data?.content || pendingRes.data || []);
      setRoles((rolesRes.data || []).filter(r => (r.status || 'ACTIVE').toUpperCase() === 'ACTIVE'));
    } catch (err) {
      addToast(err.message || 'Failed to load employee records', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentUser]);

  useDataSync(() => loadData(true), ['erp:data_changed', 'erp:roles_updated', 'erp:users_updated']);

  // Format role name for display (e.g., ROLE_MANAGER -> Manager)
  const formatRoleName = (rName) => {
    if (!rName) return 'Staff';
    if (rName.startsWith('ROLE_')) {
      const clean = rName.replace('ROLE_', '');
      return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
    }
    return rName;
  };

  // Format joined date
  const formatJoinedDate = (dateStr) => {
    if (!dateStr) return '—';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return '—';
    }
  };

  const employeeStatus = (emp) => {
    if (!emp) return 'INACTIVE';
    if (emp.status) return emp.status.toUpperCase();
    if (emp.approvalStatus && emp.approvalStatus.toUpperCase() === 'PENDING') return 'PENDING';
    if (emp.approvalStatus && emp.approvalStatus.toUpperCase() === 'DRAFT') return 'DRAFT';
    return emp.isActive ? 'ACTIVE' : 'INACTIVE';
  };

  const employeeActionStyle = {
    width: '30px',
    height: '30px',
    background: '#ffffff',
    border: '1px solid #cbd5e1',
    borderRadius: '6px',
    cursor: 'pointer',
    color: '#475569',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'all 0.15s ease',
  };

  const toolbarBtnStyle = {
    height: '38px',
    width: '38px',
    minWidth: '38px',
    backgroundColor: '#ffffff',
    border: '1px solid #cbd5e1',
    borderRadius: '6px',
    color: '#334155',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    boxSizing: 'border-box',
    boxShadow: 'none',
    transition: 'all 0.15s ease',
    padding: 0,
    outline: 'none',
  };

  // Filtered employees
  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      if (emp.approvalStatus === 'PENDING') return false;
      const status = employeeStatus(emp);
      if (statusFilter !== 'ALL' && status !== statusFilter) return false;
      if (!matchesDateRange(emp.createdAt, employeeFromDate, employeeToDate)) return false;

      // Search query filter
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      const nameMatch = emp.fullName && emp.fullName.toLowerCase().includes(q);
      const userMatch = emp.username && emp.username.toLowerCase().includes(q);
      const emailMatch = emp.email && emp.email.toLowerCase().includes(q);
      const phoneMatch = emp.phone && emp.phone.includes(q);
      const roleMatch = emp.roles && emp.roles.some((r) => {
        const str = typeof r === 'string' ? r : (r?.name || '');
        return str.toLowerCase().includes(q);
      });
      return nameMatch || userMatch || emailMatch || phoneMatch || roleMatch || staffCode(emp).toLowerCase().includes(q);
    });
  }, [employees, searchQuery, statusFilter, employeeFromDate, employeeToDate]);

  // Resolve user approval status ('PENDING' | 'APPROVED' | 'REJECTED' | 'DRAFT')
  const resolveApprovalStatus = (user) => {
    if (!user) return 'PENDING';
    const s = (user.approvalStatus || '').toUpperCase();
    if (s === 'PENDING') return 'PENDING';
    if (s === 'REJECTED') return 'REJECTED';
    if (s === 'APPROVED') return 'APPROVED';
    if (s === 'DRAFT') return 'DRAFT';
    if (user.status === 'REJECTED') return 'REJECTED';
    if (user.status === 'DRAFT') return 'DRAFT';
    return user.isActive ? 'APPROVED' : 'PENDING';
  };

  const isApprovalReadOnly = Boolean(selectedEmployee && resolveApprovalStatus(selectedEmployee) !== 'PENDING');

  // All approval registrations merged across employees and pending registrations
  const allApprovalUsers = useMemo(() => {
    const map = new Map();
    for (const emp of employees) {
      if (emp && emp.id) {
        map.set(String(emp.id), emp);
      }
    }
    for (const p of pendingApprovals) {
      if (p && p.id) {
        const existing = map.get(String(p.id)) || {};
        map.set(String(p.id), { ...existing, ...p, approvalStatus: p.approvalStatus || 'PENDING' });
      }
    }
    return Array.from(map.values());
  }, [employees, pendingApprovals]);

  // Filtered registrations for approval page (supports status filter: ALL, PENDING, REJECTED, APPROVED)
  const filteredPendingList = useMemo(() => {
    return allApprovalUsers.filter((u) => {
      const status = resolveApprovalStatus(u);
      if (status !== 'PENDING' && status !== 'REJECTED' && status !== 'APPROVED') {
        return false;
      }
      if (approvalStatusFilter !== 'ALL' && status !== approvalStatusFilter) {
        return false;
      }
      if (!matchesDateRange(u.createdAt, approvalFromDate, approvalToDate)) return false;
      if (!pendingSearchQuery.trim()) return true;
      const q = pendingSearchQuery.toLowerCase().trim();
      return (
        (u.username && u.username.toLowerCase().includes(q)) ||
        (u.fullName && u.fullName.toLowerCase().includes(q)) ||
        (u.email && u.email.toLowerCase().includes(q)) ||
        (u.phone && u.phone.includes(q)) ||
        (staffCode(u) && staffCode(u).toLowerCase().includes(q))
      );
    });
  }, [allApprovalUsers, approvalStatusFilter, pendingSearchQuery, approvalFromDate, approvalToDate]);

  // Export CSV
  const handleExportCSV = () => {
    const listToExport = filteredEmployees.length > 0 ? filteredEmployees : employees;
    if (listToExport.length === 0) {
      addToast('No employee records to export', 'info');
      return;
    }

    const headers = ['EMPLOYEE', 'USERNAME', 'ROLE', 'TYPE', 'CONTACT_PHONE', 'EMAIL', 'JOINED', 'STATUS'];
    const rows = listToExport.map((emp) => [
      `"${emp.fullName || emp.username}"`,
      `"${emp.username}"`,
      `"${(emp.roles || []).map(formatRoleName).join(', ') || 'No role assigned'}"`,
      `"Full-time"`,
      `"${emp.phone || ''}"`,
      `"${emp.email || ''}"`,
      `"${formatJoinedDate(emp.createdAt)}"`,
      `"${emp.isActive ? 'active' : 'inactive'}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `employees_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    addToast('Employee CSV exported successfully', 'success');
  };

  // Print Employee Directory Report (A4) - styled with Onhold Bill header & footer
  const handlePrintEmployeeList = () => {
    const listToPrint = filteredEmployees;
    if (listToPrint.length === 0) {
      addToast('No employee records to print', 'info');
      return;
    }
    printEmployeeDirectory(listToPrint, {
      search: searchQuery,
      status: statusFilter,
    });
  };

  // Download Employee Directory PDF (A4)
  const handleDownloadEmployeeListPdf = () => {
    try {
      pdfApi.downloadEmployeeList();
    } catch (err) {
      addToast('Failed to download Employee Directory PDF: ' + err.message, 'error');
    }
  };

  // Print Single Employee Profile (A4) - styled with Onhold Bill header & footer
  const handlePrintEmployee = (emp) => {
    if (!emp) return;
    printEmployeeProfile(emp);
  };

  // Download Single Employee Profile PDF (A4)
  const handleDownloadEmployeePdf = (emp) => {
    if (!emp) return;
    try {
      pdfApi.downloadEmployee(emp.id, emp.fullName || emp.username);
    } catch (err) {
      addToast('Failed to download Employee PDF: ' + err.message, 'error');
    }
  };

  // Export Pending Registrations to CSV
  const handleExportPendingCSV = () => {
    if (filteredPendingList.length === 0) {
      addToast('No pending registrations to export', 'info');
      return;
    }
    const headers = ['USERNAME', 'FULL_NAME', 'EMAIL', 'PHONE', 'REGISTERED_DATE'];
    const rows = filteredPendingList.map((u) => [
      `"${u.username || ''}"`,
      `"${u.fullName || ''}"`,
      `"${u.email || ''}"`,
      `"${u.phone || ''}"`,
      `"${formatJoinedDate(u.createdAt)}"`,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `pending_approvals_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    addToast('Pending registrations CSV exported', 'success');
  };

  // Print Pending Registrations (A4)
  const handlePrintPendingList = () => {
    if (filteredPendingList.length === 0) {
      addToast('No pending registrations to print', 'info');
      return;
    }
    printA4Report({
      title: 'Pending Employee Registrations & Approval Queue',
      subtitle: `Total Pending: ${filteredPendingList.length}`,
      metaItems: [
        { label: 'Date', value: new Date().toLocaleDateString() },
        { label: 'Status', value: 'PENDING ROLE ASSIGNMENT' },
      ],
      columns: [
        { header: 'Username', accessor: (u) => `@${u.username}` },
        { header: 'Staff code', accessor: (u) => staffCode(u) },
        { header: 'Full Name', accessor: (u) => u.fullName || '—' },
        { header: 'Email', accessor: (u) => u.email || '—' },
        { header: 'Phone', accessor: (u) => u.phone || '—' },
        { header: 'Registered On', accessor: (u) => formatJoinedDate(u.createdAt) },
      ],
      data: filteredPendingList,
    });
  };

  // Toggle active
  const handleToggleActive = async (emp) => {
    if (isSuperAdminUser(emp)) {
      addToast('Super Administrator cannot be deactivated. Full access to all modules is permanent.', 'warning');
      return;
    }
    if (!canEditUser) {
      addToast('Permission denied: Only authorized staff can change employee status.', 'error');
      return;
    }
    try {
      await userApi.toggleActive(emp.id);
      addToast(`Status updated for ${emp.fullName || emp.username}`, 'success');
      loadData();
    } catch (err) {
      addToast(err.message || 'Failed to update status', 'error');
    }
  };

  // Toggle role assignment selection in modal
  const toggleRoleAssignment = (roleName) => {
    setFormData((prev) => {
      const current = prev.roles || [];
      const exists = current.includes(roleName);
      const next = exists ? current.filter((r) => r !== roleName) : [...current, roleName];
      return { ...prev, roles: next };
    });
  };

  // Filter roles inside modal search
  const modalFilteredRoles = useMemo(() => {
    if (!roleSearchQuery.trim()) return roles;
    const q = roleSearchQuery.toLowerCase().trim();
    return roles.filter((r) => {
      const nameMatch = r.name && r.name.toLowerCase().includes(q);
      const descMatch = r.description && r.description.toLowerCase().includes(q);
      return nameMatch || descMatch;
    });
  }, [roles, roleSearchQuery]);

  // Create role inline directly from the modal
  const handleCreateRoleInline = async (e) => {
    e?.preventDefault?.();
    if (!newRoleForm.name.trim()) {
      addToast('Please enter a role name', 'error');
      return;
    }
    try {
      setCreatingRole(true);
      let rName = newRoleForm.name.trim();
      if (!rName.toUpperCase().startsWith('ROLE_')) {
        rName = 'ROLE_' + rName.toUpperCase().replace(/\s+/g, '_');
      }
      await roleApi.create({
        name: rName,
        description: newRoleForm.description?.trim() || '',
        permissions: [],
      });
      addToast(`Role "${rName}" created successfully`, 'success');
      // Refresh roles list
      const rolesRes = await roleApi.getAll();
      const freshRoles = rolesRes.data || [];
      setRoles(freshRoles);
      // Automatically assign the newly created role
      setFormData((prev) => ({
        ...prev,
        roles: Array.from(new Set([...(prev.roles || []), rName])),
      }));
      setNewRoleForm({ name: '', description: '' });
      setShowInlineCreateRole(false);
    } catch (err) {
      addToast(err.message || 'Failed to create role', 'error');
    } finally {
      setCreatingRole(false);
    }
  };

  // Request approval with confirmation popup
  const handleRequestApprove = (pendingUser) => {
    if (resolveApprovalStatus(pendingUser) !== 'PENDING') {
      addToast('Only pending registrations can be approved.', 'info');
      return;
    }
    setConfirmAction({ type: 'approve', user: pendingUser });
  };

  // Request rejection with confirmation popup
  const handleRequestReject = (pendingUser) => {
    if (resolveApprovalStatus(pendingUser) !== 'PENDING') {
      addToast('Only pending registrations can be rejected.', 'info');
      return;
    }
    if (isSuperAdminUser(pendingUser)) {
      addToast('Super Administrator cannot be rejected.', 'warning');
      return;
    }
    setConfirmAction({ type: 'reject', user: pendingUser });
  };

  // Execute confirmed approval
  const executeApprove = async () => {
    if (!confirmAction?.user) return;
    const pendingUser = confirmAction.user;
    const hasRoles = pendingUser.roles && pendingUser.roles.length > 0;
    const roleLabels = hasRoles
      ? pendingUser.roles.map((r) => formatRoleName(typeof r === 'string' ? r : r.name)).join(', ')
      : null;
    try {
      setSubmitting(true);
      const payload = hasRoles
        ? { roles: pendingUser.roles.map((r) => (typeof r === 'string' ? r : r.name)) }
        : { roles: [] };
      await userApi.approve(pendingUser.id, payload);
      addToast(
        hasRoles
          ? `Staff member "${pendingUser.fullName || pendingUser.username}" approved successfully with role: ${roleLabels}`
          : `Staff member "${pendingUser.fullName || pendingUser.username}" approved successfully without system roles`,
        'success'
      );
      setConfirmAction(null);
      setViewingPendingEmployee(null);
      loadData();
    } catch (err) {
      addToast(err.message || 'Approval failed: ' + err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Execute confirmed rejection
  const executeReject = async () => {
    if (!confirmAction?.user) return;
    const pendingUser = confirmAction.user;
    try {
      setSubmitting(true);
      await userApi.reject(pendingUser.id);
      addToast(`Registration for ${pendingUser.username} was rejected`, 'info');
      setConfirmAction(null);
      setViewingPendingEmployee(null);
      loadData();
    } catch (err) {
      addToast(err.message || 'Rejection failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Open modal in Add mode
  const handleOpenAdd = async () => {
    let activeRoleList = roles;
    try {
      const rolesRes = await roleApi.getAll({ status: 'ACTIVE' });
      if (rolesRes.data && Array.isArray(rolesRes.data)) {
        activeRoleList = rolesRes.data.filter(r => (r.status || 'ACTIVE').toUpperCase() === 'ACTIVE');
        setRoles(activeRoleList);
      }
    } catch (e) {
      console.warn('Failed to load fresh roles for add modal:', e);
    }
    setSelectedEmployee(null);
    setFormData({
      username: '',
      fullName: '',
      email: '',
      phone: '',
      phoneCountry: 'LK',
      employeeCode: '',
      password: '',
      employeeType: 'Full-time',
      status: 'ACTIVE',
      isActive: true,
      roles: [],
    });
    setRoleSearchQuery('');
    setShowInlineCreateRole(false);
    setNewRoleForm({ name: '', description: '' });
    setModalMode('add');
  };

  // Open modal in Edit mode
  const handleOpenEdit = async (emp) => {
    setSelectedEmployee(emp);
    let activeRoleList = roles;
    try {
      const rolesRes = await roleApi.getAll({ status: 'ACTIVE' });
      if (rolesRes.data && Array.isArray(rolesRes.data)) {
        activeRoleList = rolesRes.data.filter(r => (r.status || 'ACTIVE').toUpperCase() === 'ACTIVE');
        setRoles(activeRoleList);
      }
    } catch (e) {
      console.warn('Failed to load fresh roles for edit modal:', e);
    }
    const currentActiveRoleNames = new Set(activeRoleList.map(r => r.name));
    const empStatus = employeeStatus(emp);
    setFormData({
      username: emp.username || '',
      fullName: emp.fullName || '',
      email: emp.email || '',
      phone: emp.phone || '',
      phoneCountry: phoneCountry(emp.phone) || 'LK',
      employeeCode: emp.employeeCode || '',
      password: '',
      employeeType: emp.employeeType || 'Full-time',
      status: empStatus,
      isActive: emp.isActive !== false,
      roles: (emp.roles || []).map((r) => (typeof r === 'string' ? r : r.name)).filter(rName => currentActiveRoleNames.size === 0 || currentActiveRoleNames.has(rName)),
    });
    setRoleSearchQuery('');
    setShowInlineCreateRole(false);
    setNewRoleForm({ name: '', description: '' });
    setModalMode('edit');
  };

  // Open modal in Review & Approve mode
  const handleOpenApprove = async (pendingUser) => {
    setSelectedEmployee(pendingUser);
    let activeRoleList = roles;
    try {
      const rolesRes = await roleApi.getAll({ status: 'ACTIVE' });
      if (rolesRes.data && Array.isArray(rolesRes.data)) {
        activeRoleList = rolesRes.data.filter(r => (r.status || 'ACTIVE').toUpperCase() === 'ACTIVE');
        setRoles(activeRoleList);
      }
    } catch (e) {
      console.warn('Failed to load fresh roles for approve modal:', e);
    }
    const currentActiveRoleNames = new Set(activeRoleList.map(r => r.name));
    setFormData({
      username: pendingUser.username || '',
      fullName: pendingUser.fullName || '',
      email: pendingUser.email || '',
      phone: pendingUser.phone || '',
      phoneCountry: phoneCountry(pendingUser.phone) || 'LK',
      employeeCode: pendingUser.employeeCode || '',
      password: '',
      employeeType: pendingUser.employeeType || 'Full-time',
      status: pendingUser.status || (resolveApprovalStatus(pendingUser) === 'REJECTED' ? 'REJECTED' : 'ACTIVE'),
      isActive: pendingUser.isActive ?? (resolveApprovalStatus(pendingUser) !== 'REJECTED'),
      roles: (pendingUser.roles || []).map((r) => (typeof r === 'string' ? r : r.name)).filter(rName => currentActiveRoleNames.size === 0 || currentActiveRoleNames.has(rName)),
    });
    setRoleSearchQuery('');
    setShowInlineCreateRole(false);
    setNewRoleForm({ name: '', description: '' });
    setModalMode('approve');
  };

  // Unified Save handler for Add / Edit / Approve
  const handleSaveModal = async (e) => {
    e.preventDefault();
    if (modalMode === 'add') {
      if (!formData.username.trim() || !formData.password) {
        addToast('Username and password are required', 'error');
        return;
      }
      try {
        setSubmitting(true);
        await userApi.create({
          username: formData.username,
          fullName: formData.fullName,
          email: formData.email,
          phone: formData.phone,
          password: formData.password,
          roles: formData.roles || [],
        });
        addToast(`Employee "${formData.fullName || formData.username}" created successfully`, 'success');
        setModalMode(null);
        loadData();
      } catch (err) {
        addToast(err.message || 'Failed to create employee', 'error');
      } finally {
        setSubmitting(false);
      }
    } else if (modalMode === 'approve') {
      if (!selectedEmployee) return;
      if (resolveApprovalStatus(selectedEmployee) !== 'PENDING') {
        addToast('Only pending registrations can be approved or edited.', 'info');
        return;
      }
      if (!formData.employeeType || !formData.employeeType.trim()) {
        addToast('Please select an employment type before approving.', 'error');
        return;
      }
      try {
        setSubmitting(true);
        await userApi.approve(selectedEmployee.id, {
          roles: formData.roles || [],
          fullName: selectedEmployee.fullName || formData.fullName,
          email: selectedEmployee.email || formData.email,
          phone: (selectedEmployee.phone || formData.phone)?.trim()
            ? normalizePhone(selectedEmployee.phone || formData.phone, phoneCountry(selectedEmployee.phone || formData.phone))
            : '',
          employeeCode: selectedEmployee.employeeCode || formData.employeeCode,
          employeeType: formData.employeeType,
        });
        addToast(`Employee "${selectedEmployee.fullName || selectedEmployee.username}" approved and activated successfully`, 'success');
        setModalMode(null);
        setSelectedEmployee(null);
        loadData();
      } catch (err) {
        addToast(err.message || 'Approval failed: ' + err.message, 'error');
      } finally {
        setSubmitting(false);
      }
    } else if (modalMode === 'edit') {
      if (!selectedEmployee) return;
      if (!canEditUser) {
        addToast('Permission denied: Only authorized staff can edit existing employee accounts.', 'error');
        return;
      }
      try {
        setSubmitting(true);
        const rolesToSave = formData.roles || [];
        if (isSuperAdminUser(selectedEmployee)) {
          if (!rolesToSave.some((r) => r === 'ROLE_SUPER_ADMIN' || r === 'SUPER_ADMIN')) {
            rolesToSave.push('ROLE_SUPER_ADMIN');
          }
        }
        await userApi.update(selectedEmployee.id, {
          fullName: formData.fullName,
          email: formData.email,
          phone: formData.phone,
          password: formData.password || undefined,
          roles: rolesToSave,
        });
        addToast(`Employee "${formData.fullName || selectedEmployee.username}" updated`, 'success');
        setModalMode(null);
        loadData();
      } catch (err) {
        addToast(err.message || 'Failed to update employee', 'error');
      } finally {
        setSubmitting(false);
      }
    }
  };

  const handleSaveEmployee = async (event, draftStatus) => {
    if (event) event.preventDefault();
    if (submitting) return;

    const isDraft = draftStatus === 'DRAFT';
    const phoneToSend = formData.phone?.trim()
      ? normalizePhone(formData.phone, formData.phoneCountry || phoneCountry(formData.phone))
      : (formData.phone || '');

    if (modalMode === 'add') {
      try {
        setSubmitting(true);
        const payload = {...formData, phone: phoneToSend, roles: formData.roles || []};
        if (isDraft) await userApi.createDraft(payload);
        else await userApi.create(payload);
        addToast(isDraft ? 'Employee draft saved' : `Employee "${formData.fullName || formData.username}" created successfully`, 'success');
        setModalMode(null);
        setSelectedEmployee(null);
        await loadData();
      } catch (err) {
        addToast(err.response?.data?.message || err.message || 'Failed to create employee', 'error');
      } finally {
        setSubmitting(false);
      }
    } else if (modalMode === 'edit') {
      if (!selectedEmployee) return;
      if (!canEditUser) {
        addToast('Permission denied: Only authorized staff can edit existing employee accounts.', 'error');
        return;
      }
      try {
        setSubmitting(true);
        const rolesToSave = formData.roles || [];
        if (isSuperAdminUser(selectedEmployee)) {
          if (!rolesToSave.some((r) => r === 'ROLE_SUPER_ADMIN' || r === 'SUPER_ADMIN')) {
            rolesToSave.push('ROLE_SUPER_ADMIN');
          }
        }
        if (selectedEmployee.approvalStatus === 'DRAFT' || selectedEmployee.status === 'DRAFT') {
          const payload = {...formData, phone: phoneToSend, roles: rolesToSave};
          if (isDraft) await userApi.saveDraft(selectedEmployee.id, payload);
          else await userApi.completeDraft(selectedEmployee.id, payload);
        } else await userApi.update(selectedEmployee.id, {
          fullName: formData.fullName, email: formData.email, phone: phoneToSend,
          employeeType: formData.employeeType, password: formData.password || undefined,
          roles: rolesToSave,
        });
        addToast(`Employee "${formData.fullName || selectedEmployee.username}" updated`, 'success');
        setModalMode(null);
        setSelectedEmployee(null);
        await loadData();
      } catch (err) {
        addToast(err.response?.data?.message || err.message || 'Failed to update employee', 'error');
      } finally {
        setSubmitting(false);
      }
    }
  };

  const handleEmployeeStatus = (employee, target) => {
    if (!canEditUser || isSuperAdminUser(employee)) return;
    if (employee.approvalStatus === 'DRAFT' || employee.status === 'DRAFT') { handleOpenEdit(employee); return; }
    const current = employeeStatus(employee);
    requestStatusChange({
      type: 'Employee',
      number: employee.fullName || employee.username,
      current,
      target,
      onConfirm: async (reason) => {
        if (target === 'ACTIVE' && (employee.approvalStatus === 'PENDING' || employee.status === 'DRAFT')) {
          await userApi.approve(employee.id, { roles: employee.roles || ['ROLE_STAFF'], reason });
        } else {
          await userApi.changeStatus(employee.id, target, reason);
        }
        setViewingEmployee((prev) =>
          prev && prev.id === employee.id
            ? {
                ...prev,
                isActive: target === 'ACTIVE',
                status: target,
                statusReason: reason,
                approvalStatus: target === 'ACTIVE' ? 'APPROVED' : prev.approvalStatus,
              }
            : prev
        );
        await loadData();
        addToast(`Employee status updated to ${target.toLowerCase()}`, 'success');
      },
    });
  };


  const isDocumentFocused = Boolean(
    modalMode === 'add' || modalMode === 'edit' || modalMode === 'approve' || roleWorkspaceActive || showReviewQueue
  );

  return (
    <div className={`erp-page${isDocumentFocused ? ' inventory-allocation-focus onhold-invoice-focus' : ''}`}
      style={{
        padding: (isDocumentFocused || activeTab === 'pending-approvals') ? '12px' : '24px 32px',
        gap: isDocumentFocused ? 0 : '14px',
        flex: 1,
        height: '100%',
        maxHeight: '100%',
        minHeight: 0,
        width: '100%',
        maxWidth: '100%',
        boxSizing: 'border-box',
        backgroundColor: '#f8fafc',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {(modalMode === 'add' || modalMode === 'edit') ? (
        <EmployeeEditorModal
          form={formData}
          setForm={setFormData}
          editing={modalMode === 'edit'}
          selectedEmployee={selectedEmployee}
          saving={submitting}
          roles={roles}
          onClose={() => {
            setModalMode(null);
            setSelectedEmployee(null);
          }}
          onSubmit={handleSaveEmployee}
        />
      ) : (modalMode === 'approve' && selectedEmployee) ? (
        <div className="supplier-workspace-shell grn-page purchasing-no-shadows employee-workspace-shell" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', width: '100%', height: '100%', overflow: 'hidden' }}>
          <div className="grn-page-content" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
            {/* GRN New Page Header */}
            <div
              className="sales-return-editor-header"
              style={{
                padding: '12px 20px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: '#ffffff',
                flexShrink: 0,
                flexWrap: 'wrap',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '8px',
                    backgroundColor: '#e0f2fe',
                    color: '#0284c7',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <UserCheck size={20} />
                </div>
                <div>
                  <h2 className="erp-dialog-title" style={{ color: '#0f172a', margin: 0 }}>
                    {isApprovalReadOnly
                      ? `Registration Details: ${selectedEmployee.fullName || selectedEmployee.username}`
                      : `Assign Roles & Complete Approval: ${selectedEmployee.fullName || selectedEmployee.username}`}
                  </h2>
                  <p style={{ fontSize: 'var(--erp-text-small)', color: '#64748b', margin: '2px 0 0 0' }}>
                    @{selectedEmployee.username} • {staffCode(selectedEmployee)} • {isApprovalReadOnly
                      ? (resolveApprovalStatus(selectedEmployee) === 'APPROVED' ? 'Approved registration record' : 'Rejected registration record')
                      : 'Assign system roles to grant module permissions upon approval'}
                  </p>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  className="purchase-inspection-close allocation-header-close"
                  aria-label="Close assign role page"
                  disabled={submitting}
                  onClick={() => {
                    setModalMode(null);
                    setSelectedEmployee(null);
                  }}
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#64748b',
                  }}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <form
              onSubmit={handleSaveModal}
              style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && !event.defaultPrevented && !submitting) {
                  event.stopPropagation();
                  setModalMode(null);
                  setSelectedEmployee(null);
                }
              }}
            >
              <div
                className="grn-form-body"
                style={{
                  flex: 1,
                  minHeight: 0,
                  padding: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden',
                }}
              >
                <div
                  className="grn-form-content"
                  style={{
                    flex: 1,
                    minHeight: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <div
                    className="grn-workspace"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(320px, 0.85fr) minmax(440px, 1.35fr)',
                      gap: '14px',
                      flex: 1,
                      minHeight: 0,
                      overflow: 'hidden',
                    }}
                  >
                    {/* Left Column: Employee Details Summary matching New Employee / New Supplier card */}
                    <aside
                      className="grn-entry allocation-receipt allocation-inline-review"
                      aria-label="Employee summary"
                      style={{
                        padding: '16px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px',
                        overflowY: 'auto',
                        minHeight: 0,
                        boxSizing: 'border-box',
                        backgroundColor: '#f5f9ff',
                        border: '1px solid #dbeafe',
                        borderRadius: '10px',
                      }}
                    >
                      <div className="allocation-receipt-heading" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '12px', borderBottom: '1px solid #dbeafe', flexShrink: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <span className="allocation-receipt-symbol" style={{ width: '36px', height: '36px', borderRadius: '8px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#e0f2fe', color: '#0284c7' }}>
                            <UserCheck size={20} />
                          </span>
                          <div>
                            <h3 style={{ margin: 0, fontSize: 'var(--erp-text-body, 14px)', fontWeight: 700, color: '#0f172a' }}>Employee Details Summary</h3>
                            <p style={{ margin: '2px 0 0 0', fontSize: 'var(--erp-text-caption, 11px)', color: '#64748b' }}>Check registration details before approval.</p>
                          </div>
                        </div>
                        <StatusBadge status={resolveApprovalStatus(selectedEmployee)} />
                      </div>

                      <div className="allocation-receipt-section" style={{ padding: '10px 0', borderBottom: '1px solid #e2e8f0', flexShrink: 0 }}>
                        <h4 style={{ margin: '0 0 6px 0', fontSize: 'var(--erp-text-caption, 11px)', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Employee Profile</h4>
                        <strong style={{ display: 'block', fontSize: 'var(--erp-text-body, 14px)', fontWeight: 700, color: '#0f172a' }}>{selectedEmployee.fullName || selectedEmployee.username || '—'}</strong>
                        <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px 14px', margin: '8px 0 0 0' }}>
                          <div>
                            <dt style={{ fontSize: 'var(--erp-text-caption, 11px)', color: '#64748b' }}>Status</dt>
                            <dd style={{ margin: '2px 0 0 0', fontSize: 'var(--erp-text-caption, 12px)', fontWeight: 600 }}>
                              <StatusBadge status={resolveApprovalStatus(selectedEmployee)} />
                            </dd>
                          </div>
                          <div>
                            <dt style={{ fontSize: 'var(--erp-text-caption, 11px)', color: '#64748b' }}>Staff code</dt>
                            <dd style={{ margin: '2px 0 0 0', fontSize: 'var(--erp-text-small, 13px)', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>
                              {staffCode(selectedEmployee)}
                            </dd>
                          </div>
                          <div>
                            <dt style={{ fontSize: 'var(--erp-text-caption, 11px)', color: '#64748b' }}>Username</dt>
                            <dd style={{ margin: '2px 0 0 0', fontSize: 'var(--erp-text-small, 12px)', color: '#475569', fontWeight: 500 }}>
                              {selectedEmployee.username ? `@${selectedEmployee.username}` : '—'}
                            </dd>
                          </div>
                          <div>
                            <dt style={{ fontSize: 'var(--erp-text-caption, 11px)', color: '#64748b' }}>Registered</dt>
                            <dd style={{ margin: '2px 0 0 0', fontSize: 'var(--erp-text-small, 12px)', color: '#64748b', fontWeight: 500 }}>
                              {formatJoinedDate(selectedEmployee.createdAt)}
                            </dd>
                          </div>
                        </dl>
                      </div>

                      <div className="allocation-receipt-section" style={{ padding: '10px 0', borderBottom: '1px solid #e2e8f0', flexShrink: 0 }}>
                        <h4 style={{ margin: '0 0 6px 0', fontSize: 'var(--erp-text-caption, 11px)', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Contact Details</h4>
                        <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px 14px', margin: '8px 0 0 0' }}>
                          <div style={{ gridColumn: 'span 2' }}>
                            <dt style={{ fontSize: 'var(--erp-text-caption, 11px)', color: '#64748b' }}>Email</dt>
                            <dd style={{ margin: '2px 0 0 0', fontSize: 'var(--erp-text-small, 12px)', color: '#0f172a', fontWeight: 500, overflowWrap: 'anywhere' }}>
                              {selectedEmployee.email || '—'}
                            </dd>
                          </div>
                          <div>
                            <dt style={{ fontSize: 'var(--erp-text-caption, 11px)', color: '#64748b' }}>Phone</dt>
                            <dd style={{ margin: '2px 0 0 0', fontSize: 'var(--erp-text-small, 12px)', color: '#0f172a', fontWeight: 500 }}>
                              {selectedEmployee.phone || '—'}
                            </dd>
                          </div>
                          <div>
                            <dt style={{ fontSize: 'var(--erp-text-caption, 11px)', color: '#64748b' }}>Employment Type</dt>
                            <dd style={{ margin: '2px 0 0 0', fontSize: 'var(--erp-text-small, 12px)', color: '#0369a1', fontWeight: 600 }}>
                              {formData.employeeType || selectedEmployee.employeeType || 'Full-time'}
                            </dd>
                          </div>
                        </dl>
                      </div>

                      <div className="allocation-receipt-notes" style={{ padding: '10px 0 0 0', flexShrink: 0 }}>
                        <h4 style={{ margin: '0 0 4px 0', fontSize: 'var(--erp-text-caption, 11px)', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Assigned Roles</h4>
                        <p style={{ margin: 0, fontSize: 'var(--erp-text-small, 12px)', color: (formData.roles || []).length > 0 ? '#0f172a' : '#94a3b8', fontStyle: (formData.roles || []).length > 0 ? 'normal' : 'italic', fontWeight: (formData.roles || []).length > 0 ? 500 : 400 }}>
                          {(formData.roles || []).length > 0
                            ? formData.roles.map(formatRoleName).join(', ')
                            : 'No role assigned'}
                        </p>
                      </div>

                      <div
                        style={{
                          marginTop: 'auto',
                          backgroundColor: '#eff6ff',
                          border: '1px solid #bfdbfe',
                          borderRadius: '8px',
                          padding: '10px 12px',
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '8px',
                          fontSize: 'var(--erp-text-caption, 12px)',
                          color: '#1e40af',
                          lineHeight: 1.45,
                        }}
                      >
                        <Info size={16} color="#0284c7" style={{ flexShrink: 0, marginTop: '2px' }} />
                        <span>
                          {isApprovalReadOnly
                            ? (resolveApprovalStatus(selectedEmployee) === 'APPROVED'
                              ? 'This employee registration has been approved. Active account profile and role details can be viewed and edited in the Employee List.'
                              : 'This employee registration was rejected and cannot be modified or approved.')
                            : 'Registration details are verified from signup. Select the mandatory employment type and configure security roles on the right to complete approval.'}
                        </span>
                      </div>
                    </aside>

                    {/* Right Column: Employment Type (Mandatory) & Role Assignment Workstation */}
                    <div
                      className="grn-items"
                      style={{
                        backgroundColor: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '10px',
                        padding: '16px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '14px',
                        minHeight: 0,
                        minWidth: 0,
                        overflow: 'hidden',
                      }}
                    >
                      {/* Top: Mandatory Employment Type Dropdown */}
                      <div
                        style={{
                          backgroundColor: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          borderRadius: '8px',
                          padding: '12px 14px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px',
                          flexShrink: 0,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <label
                            htmlFor="approve-employee-type"
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '6px',
                              fontSize: 'var(--erp-text-small, 13px)',
                              fontWeight: 700,
                              color: '#0f172a',
                            }}
                          >
                            Employment Type {!isApprovalReadOnly && <span style={{ color: '#dc2626' }}>*</span>}
                            {!isApprovalReadOnly && (
                              <span style={{ fontSize: 'var(--erp-text-caption, 11px)', fontWeight: 500, color: '#64748b' }}>(Mandatory)</span>
                            )}
                          </label>
                          {!isApprovalReadOnly && !formData.employeeType && (
                            <span style={{ fontSize: 'var(--erp-text-caption, 11px)', color: '#dc2626', fontWeight: 600 }}>Required</span>
                          )}
                        </div>
                        <select
                          id="approve-employee-type"
                          className="input-glass erp-field"
                          aria-label="Employment Type"
                          required={!isApprovalReadOnly}
                          disabled={isApprovalReadOnly || submitting}
                          value={formData.employeeType || selectedEmployee?.employeeType || 'Full-time'}
                          onChange={(e) => setFormData({ ...formData, employeeType: e.target.value })}
                          style={{
                            width: '100%',
                            height: '38px',
                            padding: '0 10px',
                            borderRadius: '6px',
                            border: (!isApprovalReadOnly && !formData.employeeType) ? '1px solid #fca5a5' : '1px solid #cbd5e1',
                            backgroundColor: isApprovalReadOnly ? '#f1f5f9' : '#ffffff',
                            color: isApprovalReadOnly ? '#475569' : '#0f172a',
                            cursor: isApprovalReadOnly ? 'not-allowed' : 'pointer',
                            fontSize: 'var(--erp-text-field, 13px)',
                            fontWeight: 500,
                            boxSizing: 'border-box',
                          }}
                        >
                          <option value="">-- Select Employment Type (Required) --</option>
                          <option value="Full-time">Full-time</option>
                          <option value="Part-time">Part-time</option>
                          <option value="Contract">Contract</option>
                          <option value="Intern">Intern</option>
                        </select>
                      </div>

                      {/* Middle/Bottom: Assign Roles & Permissions */}
                      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '10px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '10px', flexShrink: 0 }}>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 'var(--erp-text-nav, 14px)', color: '#0f172a' }}>
                              {isApprovalReadOnly ? 'Assigned Roles' : 'Assign Roles & Permissions'}
                            </div>
                            <div style={{ fontSize: 'var(--erp-text-small, 12px)', color: '#64748b', marginTop: '2px' }}>
                              {isApprovalReadOnly
                                ? 'Roles assigned to this employee registration record'
                                : <>Select roles below to grant module permissions upon approval <span style={{ color: '#94a3b8' }}>(Optional — can approve without roles)</span></>}
                            </div>
                          </div>
                          <span
                            style={{
                              fontSize: 'var(--erp-text-caption, 11px)',
                              fontWeight: 700,
                              backgroundColor: (formData.roles || []).length > 0 ? '#eff6ff' : '#f1f5f9',
                              color: (formData.roles || []).length > 0 ? '#0284c7' : '#64748b',
                              padding: '3px 10px',
                              borderRadius: '9999px',
                              border: `1px solid ${(formData.roles || []).length > 0 ? '#bae6fd' : '#e2e8f0'}`,
                            }}
                          >
                            {(formData.roles || []).length > 0 ? `${formData.roles.length} Assigned` : 'No Role Assigned'}
                          </span>
                        </div>

                        {isApprovalReadOnly ? (
                          <div style={{ padding: '14px', backgroundColor: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0', minHeight: '60px' }}>
                            {(formData.roles || []).length > 0 ? (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                                {(formData.roles || []).map((r) => {
                                  const roleName = typeof r === 'string' ? r : (r?.name || '');
                                  return (
                                    <span
                                      key={roleName}
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '6px',
                                        padding: '5px 12px',
                                        borderRadius: '6px',
                                        backgroundColor: '#e0f2fe',
                                        color: '#0369a1',
                                        fontSize: 'var(--erp-text-caption, 12px)',
                                        fontWeight: 600,
                                        border: '1px solid #bae6fd',
                                      }}
                                    >
                                      <ShieldCheck size={14} />
                                      {formatRoleName(roleName)}
                                    </span>
                                  );
                                })}
                              </div>
                            ) : (
                              <div style={{ color: '#64748b', fontSize: 'var(--erp-text-small, 13px)', fontStyle: 'italic', padding: '6px 0' }}>
                                No roles assigned to this account
                              </div>
                            )}
                          </div>
                        ) : (
                          <RoleSearchSelector
                            assignedRoles={formData.roles || []}
                            allRoles={roles}
                            onChange={(newRoles) => setFormData({ ...formData, roles: newRoles })}
                            label=""
                            formatRoleName={formatRoleName}
                            placeholder="Search roles to assign..."
                          />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Pinned Footer Actions (GRN Button Theme) */}
              <div
                className="grn-form-actions"
                style={{
                  padding: '12px 20px',
                  borderTop: '1px solid #e2e8f0',
                  backgroundColor: '#ffffff',
                  display: 'flex',
                  justifyContent: isApprovalReadOnly ? 'flex-end' : 'space-between',
                  alignItems: 'center',
                  flexShrink: 0,
                  flexWrap: 'wrap',
                  gap: '12px',
                }}
              >
                {isApprovalReadOnly ? (
                  <button
                    type="button"
                    className="erp-button"
                    onClick={() => {
                      setModalMode(null);
                      setSelectedEmployee(null);
                    }}
                    style={{
                      padding: '8px 20px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      backgroundColor: '#ffffff',
                      color: '#334155',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Close
                  </button>
                ) : (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {canEditUser && resolveApprovalStatus(selectedEmployee) === 'PENDING' && (
                        <button
                          type="button"
                          className="erp-button"
                          style={{
                            color: '#dc2626',
                            border: '1px solid #fca5a5',
                            backgroundColor: '#ffffff',
                            padding: '8px 16px',
                            borderRadius: '6px',
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            cursor: 'pointer',
                          }}
                          disabled={submitting}
                          onClick={() => handleRequestReject(selectedEmployee)}
                        >
                          <UserX size={15} /> Reject Registration
                        </button>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: '10px' }}>
                      <button
                        type="button"
                        className="erp-button"
                        disabled={submitting}
                        onClick={() => {
                          setModalMode(null);
                          setSelectedEmployee(null);
                        }}
                        style={{
                          padding: '8px 16px',
                          border: '1px solid #cbd5e1',
                          backgroundColor: '#ffffff',
                          color: '#475569',
                          borderRadius: '6px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="erp-button"
                        disabled={submitting}
                        style={{
                          padding: '8px 20px',
                          borderRadius: '6px',
                          border: 'none',
                          backgroundColor: '#0284c7',
                          color: '#ffffff',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <Check size={16} /> {submitting ? 'Approving...' : 'Complete & Approve'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </form>
          </div>
        </div>
      ) : (
        <>
          {/* Page Header (Fixed / Sticky at Top) */}
          {!roleWorkspaceActive && (
            <>
              <div className="erp-page-header"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  flexShrink: 0,
                }}
              >
                <div>
                  <h1 className="erp-page-title">
                    Employee Management
                  </h1>
                  <p className="erp-page-description">
                    Manage employee records, role assignments, and registration approvals.
                  </p>
                </div>
              </div>

              {/* Subtabs Bar (Underline Style - Fixed / Sticky at Top) */}
              <ErpTabs module="employees"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  borderBottom: '1px solid #e2e8f0',
                  flexShrink: 0,
                }}
              >
                <ErpTab tabId="list" data-active={activeTab === 'list'} aria-pressed={activeTab === 'list'}
                  type="button"
                  onClick={() => handleTabChange('list')}

                >
                  <ListFilter size={16} /> Employee List
                </ErpTab>

                <ErpTab tabId="roles" data-active={activeTab === 'roles' || activeTab === 'groups'} aria-pressed={activeTab === 'roles' || activeTab === 'groups'}
                  type="button"
                  onClick={() => handleTabChange('roles')}

                >
                  <Shield size={16} /> Employee Roles
                </ErpTab>

                <ErpTab tabId="pending-approvals" data-active={activeTab === 'pending-approvals'} aria-pressed={activeTab === 'pending-approvals'}
                  type="button"
                  onClick={() => handleTabChange('pending-approvals')}

                >
                  <UserCheck size={16} /> Approvals
                </ErpTab>

                <ErpTab tabId="password-resets" data-active={activeTab === 'password-resets'} aria-pressed={activeTab === 'password-resets'} onClick={() => handleTabChange('password-resets')}>
                  <KeyRound size={16} /> Password Resets
                </ErpTab>

              </ErpTabs>
            </>
          )}

      {activeTab === 'password-resets' && <PasswordResetRequestsView requests={resetRequests} loading={loading} refreshing={refreshing} canManage={canEditUser} onRefresh={() => loadData(true)} />}

      {/* Tab 1: Employee List */}
      {activeTab === 'list' && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
          }}
        >
          {/* Search Bar & Action Buttons (Standardized Supplier Theme) */}
          <div
            className="master-toolbar"
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              padding: '10px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              width: '100%',
              maxWidth: '100%',
              boxSizing: 'border-box',
              flexWrap: 'wrap',
              flexShrink: 0,
            }}
          >
            {/* Left Control: Reusable SearchBar with New Employee button next to it */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: '300px', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: '220px' }}>
                <SearchBar
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onClear={() => setSearchQuery('')}
                  placeholder="Search employees by name, staff code, email, phone or role..."
                  ariaLabel="Search employees"
                />
              </div>

              <button
                disabled={!hasPermission(currentUser, 'USER_MANAGE')}
                type="button"
                onClick={handleOpenAdd}
                className="btn btn-primary erp-button erp-button-primary"
                style={{
                  height: '38px',
                  padding: '0 16px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                <Plus size={17} /> New Employee
              </button>
              <DateRangePicker documentType="Employees" placeholder="Date Range" from={employeeFromDate} to={employeeToDate} onChange={(from,to) => {setEmployeeFromDate(from);setEmployeeToDate(to);}} />
            </div>

            {/* Right Controls: Status Filter (with Draft), Reset, Print & Refresh */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, flexWrap: 'wrap' }}>
              <FilterSelect
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                style={{ width: '140px' }}
                title="Filter records by status"
                ariaLabel="Filter records by status"
              >
                <option value="ALL">All Statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </FilterSelect>



              <button
                type="button"
                onClick={handlePrintEmployeeList}
                style={toolbarBtnStyle}
                title="Print Employee Directory (A4)"
                aria-label="Print Employee Directory (A4)"
              >
                <Printer size={15} />
              </button>

              <button
                type="button"
                onClick={() => loadData(true)}
                disabled={loading || refreshing}
                style={toolbarBtnStyle}
                title="Refresh employee records"
                aria-label="Refresh employee records"
              >
                <RefreshCw size={15} className={loading || refreshing ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {/* Employees Table (Fixed Frame, Sticky Header, Internal Scroll for Data Rows Only) */}
          <div className="erp-table-frame"
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              overflow: 'hidden',
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)',
            }}
          >
            <div className="erp-table-scroll" style={{ width: '100%', maxWidth: '100%', overflowY: 'auto', overflowX: 'auto', flex: 1, minHeight: 0 }}>
              <table className={`erp-table${!loading && !filteredEmployees.length ? ' sales-table-is-empty' : ''}`} style={{ width: '100%', minWidth: '1000px', tableLayout: 'fixed', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#fafbfc' }}>
                    <th className="erp-table-heading" style={{ width: '130px', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                      EMPLOYEE CODE
                    </th>
                    <th className="erp-table-heading" style={{ minWidth: '180px', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                      EMPLOYEE NAME
                    </th>
                    <th className="erp-table-heading" style={{ width: '150px', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                      ROLE
                    </th>
                    <th className="erp-table-heading" style={{ minWidth: '190px', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                      PHONE / EMAIL
                    </th>
                    <th className="erp-table-heading" style={{ width: '120px', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                      JOINED
                    </th>

                    <th className="erp-table-heading" style={{ width: '110px', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                      STATUS
                    </th>
                    <th className="erp-table-heading erp-table-actions" style={{ width: '120px', textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>
                      ACTIONS
                    </th>
                  </tr>
                </thead>
                <tbody style={refreshing ? { opacity: 0.65, pointerEvents: 'none', transition: 'opacity 0.15s ease' } : { transition: 'opacity 0.15s ease' }}>
                  {loading && employees.length === 0 ? (
                    <tr>
                      <td className="erp-table-cell" colSpan="7" style={{ textAlign: 'center', color: '#64748b' }}>
                        Loading employee records...
                      </td>
                    </tr>
                  ) : filteredEmployees.length === 0 ? (
                    <SalesTableEmptyState
                      colSpan="7"
                      title={employees.length ? 'No Employees Match Your Filters' : 'No Employees Found'}
                      description={
                        employees.length
                          ? 'Try a different search or clear the filters to see more employees.'
                          : 'Click + New Employee to register an employee profile.'
                      }
                    />
                  ) : (
                    filteredEmployees.map((emp) => {
                      const roleDisplay = (emp.roles || []).map(formatRoleName).join(', ') || 'No role assigned';
                      const status = employeeStatus(emp);
                      return (
                        <tr
                          key={emp.id}
                          onClick={() => setViewingEmployee(emp)}
                          style={{
                            borderBottom: '1px solid #f1f5f9',
                            cursor: 'pointer',
                            transition: 'background-color 0.1s ease',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                          title="Click row to view employee profile"
                        >
                          <td className="erp-table-cell" style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>
                            {staffCode(emp)}
                          </td>

                          <td className="erp-table-cell">
                            <div>
                              <div style={{ fontWeight: 600, color: '#0f172a' }}>
                                {emp.fullName || emp.username || 'Untitled draft'}
                              </div>
                              <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b' }}>
                                {emp.username ? `@${emp.username}` : 'Username not entered'}
                              </div>
                            </div>
                          </td>

                          <td className="erp-table-cell" style={{ color: (emp.roles && emp.roles.length > 0) ? '#334155' : '#94a3b8', fontStyle: (emp.roles && emp.roles.length > 0) ? 'normal' : 'italic', fontWeight: (emp.roles && emp.roles.length > 0) ? 500 : 400 }}>
                            {roleDisplay}
                          </td>

                          <td className="erp-table-cell" style={{ color: '#475569' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxWidth: '240px' }}>
                              {emp.phone && (
                                <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: 'var(--erp-text-body)', fontWeight: 500 }}>
                                  <Phone size={12} aria-hidden="true" style={{ color: '#94a3b8', flexShrink: 0 }} />
                                  {emp.phone}
                                </span>
                              )}
                              {emp.email && (
                                <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: 'var(--erp-text-small)', color: '#64748b' }}>
                                  <Mail size={12} aria-hidden="true" style={{ color: '#94a3b8', flexShrink: 0 }} />
                                  <span style={{ overflowWrap: 'anywhere', minWidth: 0 }}>{emp.email}</span>
                                </span>
                              )}
                              {!emp.phone && !emp.email && '—'}
                            </div>
                          </td>

                          <td className="erp-table-cell" style={{ color: '#64748b' }}>
                            {formatJoinedDate(emp.createdAt)}
                          </td>



                          <td className="erp-table-cell" style={{ width: '110px', whiteSpace: 'nowrap' }}>
                            <StatusBadge
                              status={status}
                              title={`Status: ${status}${canEditUser && status !== 'DRAFT' && !isSuperAdminUser(emp) ? ' · Click to change status' : ''}`}
                              onClick={canEditUser && status !== 'DRAFT' && !isSuperAdminUser(emp) ? (e) => {
                                e.stopPropagation();
                                handleEmployeeStatus(emp, status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE');
                              } : undefined}
                            />
                          </td>

                          <td className="erp-table-cell erp-table-actions" style={{ width: '120px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', justifyContent: 'flex-end' }}>
                              {!isSuperAdminUser(emp) && canEditUser && (
                                <button
                                  className="erp-table-icon-action"
                                  type="button"
                                  title="Edit Employee"
                                  aria-label="Edit Employee"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    handleOpenEdit(emp);
                                  }}
                                  style={employeeActionStyle}
                                  onMouseEnter={(event) => {
                                    event.currentTarget.style.backgroundColor = '#f0f9ff';
                                  }}
                                  onMouseLeave={(event) => {
                                    event.currentTarget.style.backgroundColor = '#ffffff';
                                  }}
                                >
                                  <Edit2 size={13} />
                                </button>
                              )}
                              {status !== 'DRAFT' && (
                                <button
                                  className="erp-table-icon-action"
                                  type="button"
                                  title="Print Employee Profile (A4)"
                                  aria-label="Print Employee Profile (A4)"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    handlePrintEmployee(emp);
                                  }}
                                  style={employeeActionStyle}
                                  onMouseEnter={(event) => {
                                    event.currentTarget.style.backgroundColor = '#f0f9ff';
                                  }}
                                  onMouseLeave={(event) => {
                                    event.currentTarget.style.backgroundColor = '#ffffff';
                                  }}
                                >
                                  <Printer size={13} />
                                </button>
                              )}
                              {canEditUser && !isSuperAdminUser(emp) && String(emp.id) !== String(currentUser?.id) && (
                                <button
                                  className="erp-table-icon-action"
                                  data-tone="danger"
                                  type="button"
                                  title="Delete Employee"
                                  aria-label="Delete Employee"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    employeeDeletion.requestDeletion(emp);
                                  }}
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {activeTab === 'pending-approvals' && (
        <section
          className={`employee-request-page grn-page onhold-editor${showReviewQueue ? ' onhold-warehouse-queue employee-approvals-grn-queue' : ' employee-approvals-directory'}`}
          aria-label="Employee approvals"
          aria-labelledby={showReviewQueue ? 'warehouse-queue-title' : undefined}
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            width: '100%',
            height: '100%',
            overflow: 'hidden',
          }}
        >
          {showReviewQueue ? (
            <div className="grn-page-content" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}>
              {/* Form heading matching New GRN page */}
              <div
                className="sales-return-editor-header onhold-review-header"
                style={{
                  padding: '12px 20px',
                  borderBottom: '1px solid #e2e8f0',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  backgroundColor: '#ffffff',
                  flexShrink: 0,
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <div className="onhold-review-heading" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div
                    className="onhold-review-symbol"
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '8px',
                      backgroundColor: '#e0f2fe',
                      color: '#0284c7',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <UserCheck size={20} />
                  </div>
                  <div>
                    <h2 className="erp-dialog-title" id="warehouse-queue-title" style={{ color: '#0f172a', margin: 0 }}>
                      Pending Employee Approvals
                    </h2>
                    <p style={{ fontSize: 'var(--erp-text-small)', color: '#64748b', margin: '1px 0 0 0' }}>
                      Employee registration intake workstation — review registrations, assign system security roles, and approve employee accounts
                    </p>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    className="onhold-review-close"
                    aria-label="Close warehouse review list"
                    onClick={toggleReviewQueue}
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#64748b',
                    }}
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Form body */}
              <div
                className="grn-form-body onhold-review-body"
                style={{
                  flex: 1,
                  minHeight: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  padding: '12px',
                  overflow: 'hidden',
                }}
              >
                <div
                  className="grn-form-content"
                  style={{
                    flex: 1,
                    minHeight: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <EmployeeDirectoryToolbar
                    value={pendingSearchQuery}
                    onChange={event => setPendingSearchQuery(event.target.value)}
                    onClear={() => setPendingSearchQuery('')}
                    placeholder="Search registrations awaiting approval..."
                    ariaLabel="Search approvals"
                    searchSibling={
                      <DateRangePicker documentType="Approvals" placeholder="Date Range" from={approvalFromDate} to={approvalToDate} onChange={(from,to) => {setApprovalFromDate(from);setApprovalToDate(to);}} />
                    }
                    controls={null}
                    onPrint={handlePrintPendingList}
                    onRefresh={() => loadData(true)}
                    loading={loading || refreshing}
                    printTitle="Print approvals"
                    refreshTitle="Refresh approvals"
                  />

                  {/* Table with GRN table container and sticky header */}
                  <div
                    className="grn-table-scroll erp-table-scroll erp-table-frame"
                    style={{
                      flex: 1,
                      minHeight: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '8px',
                      overflowX: 'hidden',
                      overflowY: 'auto',
                    }}
                  >
                    <table className={`glass-table erp-table${!loading && !filteredPendingList.length ? ' sales-table-is-empty' : ''}`} style={{ width: '100%', minWidth: 0, tableLayout: 'fixed', borderCollapse: 'collapse', textAlign: 'left' }}>
                      <thead style={{ position: 'sticky', top: 0, zIndex: 1, background: '#f8fafc' }}>
                        <tr>
                          {APPROVAL_TABLE_COLUMNS.map(col => (
                            <th
                              className={`erp-table-heading${col.key === 'action' ? ' erp-table-actions' : ''}`}
                              key={col.label}
                              style={{
                                width: col.width,
                                textAlign: col.align,
                                position: 'sticky',
                                top: 0,
                                zIndex: 1,
                                background: '#f8fafc',
                                borderBottom: '1px solid #e2e8f0',
                              }}
                            >
                              {col.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody style={refreshing ? { opacity: 0.65, pointerEvents: 'none', transition: 'opacity 0.15s ease' } : { transition: 'opacity 0.15s ease' }}>
                        {loading && allApprovalUsers.length === 0 ? (
                          <tr>
                            <td colSpan={7}>Loading registrations...</td>
                          </tr>
                        ) : filteredPendingList.length === 0 ? (
                          <SalesTableEmptyState
                            colSpan={7}
                            title="No Registrations Awaiting Review"
                            description="New employee registrations awaiting approval will appear here. Try adjusting your search query."
                          />
                        ) : (
                          filteredPendingList.map(person => (
                            <tr
                              key={person.id}
                              onClick={() => handleOpenApprove(person)}
                              style={{
                                borderBottom: '1px solid #f1f5f9',
                                cursor: 'pointer',
                                transition: 'background-color 0.1s ease',
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                              title={resolveApprovalStatus(person) === 'PENDING' ? "Click row to assign roles and review registration" : "Click row to view registration details"}
                            >
                              <td className="erp-table-cell erp-table-code" style={{ width: '130px', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7', whiteSpace: 'nowrap' }}>
                                {staffCode(person)}
                              </td>
                              <td className="erp-table-cell" style={{ overflow: 'hidden' }}>
                                <div>
                                  <div style={{ fontWeight: 600, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {person.fullName || person.username}
                                  </div>
                                  <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {person.username ? `@${person.username}` : '—'}
                                  </div>
                                </div>
                              </td>
                              <td className="erp-table-cell" style={{ width: '135px', color: '#475569', whiteSpace: 'nowrap' }}>
                                {person.phone ? (
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                    <Phone size={12} style={{ color: '#94a3b8' }} />
                                    {person.phone}
                                  </span>
                                ) : '—'}
                              </td>
                              <td className="erp-table-cell" style={{ color: '#64748b', overflow: 'hidden' }}>
                                {person.email ? (
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', maxWidth: '100%' }}>
                                    <Mail size={12} style={{ color: '#94a3b8', flexShrink: 0 }} />
                                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{person.email}</span>
                                  </span>
                                ) : '—'}
                              </td>
                              <td className="erp-table-cell" style={{ width: '115px', color: '#64748b', whiteSpace: 'nowrap' }}>
                                {formatJoinedDate(person.createdAt)}
                              </td>
                              <td className="erp-table-cell" style={{ width: '110px', whiteSpace: 'nowrap' }}>
                                <StatusBadge status={resolveApprovalStatus(person)} />
                              </td>
                              <td className="erp-table-cell erp-table-actions" style={{ width: '120px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                                <div className="erp-row-actions" style={{ justifyContent: 'flex-end', gap: '6px' }}>
                                  {canEditUser && resolveApprovalStatus(person) === 'PENDING' && (
                                    <button
                                      type="button"
                                      className="erp-button erp-button-primary onhold-queue-review-action"
                                      style={{
                                        backgroundColor: '#0284c7',
                                        color: '#ffffff',
                                        borderRadius: '6px',
                                        fontWeight: 600,
                                        padding: '4px 10px',
                                        border: 'none',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '4px',
                                        cursor: 'pointer',
                                        fontSize: 'var(--erp-text-caption, 12px)',
                                        whiteSpace: 'nowrap',
                                      }}
                                      title="Assign roles"
                                      aria-label="Assign roles"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        handleOpenApprove(person);
                                      }}
                                    >
                                      <UserCheck size={14} /> Review
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="erp-table-icon-action"
                                    title="Print registration"
                                    aria-label="Print registration"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      handlePrintEmployee(person);
                                    }}
                                  >
                                    <Printer size={15} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div
              className="grn-form-body onhold-review-body"
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                padding: '12px',
                overflow: 'hidden',
              }}
            >
              <EmployeeDirectoryToolbar
                value={pendingSearchQuery}
                onChange={event => setPendingSearchQuery(event.target.value)}
                onClear={() => setPendingSearchQuery('')}
                placeholder="Search registrations awaiting approval..."
                ariaLabel="Search approvals"
                searchSibling={
                  <>
                  <button
                    type="button"
                    className="erp-button employee-approvals-review-button"
                    onClick={toggleReviewQueue}
                    data-active={showReviewQueue || approvalStatusFilter === 'PENDING'}
                    title="Pending Approvals"
                    aria-label="Pending Approvals"
                  >
                    <UserCheck size={16} />
                    <span>Pending Approvals</span>
                  </button>
                  <DateRangePicker documentType="Approvals" placeholder="Date Range" from={approvalFromDate} to={approvalToDate} onChange={(from,to) => {setApprovalFromDate(from);setApprovalToDate(to);}} />
                  </>
                }
                controls={
                  <>
                    <FilterSelect
                      value={approvalStatusFilter}
                      onChange={(e) => {
                        setApprovalStatusFilter(e.target.value);
                        if (e.target.value !== 'PENDING') setShowReviewQueue(false);
                      }}
                      style={{ width: '140px' }}
                      title="Filter approvals by status"
                      ariaLabel="Filter approvals by status"
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="PENDING">Pending</option>
                      <option value="REJECTED">Rejected</option>
                      <option value="APPROVED">Approved</option>
                    </FilterSelect>
                  </>
                }
                onPrint={handlePrintPendingList}
                onRefresh={() => loadData(true)}
                loading={loading || refreshing}
                printTitle="Print approvals"
                refreshTitle="Refresh approvals"
              />
              <div
                className="erp-table-frame erp-table-scroll"
                style={{
                  flex: 1,
                  minHeight: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  overflowX: 'hidden',
                  overflowY: 'auto',
                }}
              >
                <table className={`erp-table${!loading && !filteredPendingList.length ? ' sales-table-is-empty' : ''}`} style={{ width: '100%', minWidth: 0, tableLayout: 'fixed', borderCollapse: 'collapse', textAlign: 'left' }}>
                  <thead>
                    <tr>
                      {APPROVAL_TABLE_COLUMNS.map(col => (
                        <th
                          className={`erp-table-heading${col.key === 'action' ? ' erp-table-actions' : ''}`}
                          key={col.label}
                          style={{
                            width: col.width,
                            textAlign: col.align,
                            position: 'sticky',
                            top: 0,
                            zIndex: 1,
                            background: '#f8fafc',
                            borderBottom: '1px solid #e2e8f0',
                          }}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody style={refreshing ? { opacity: 0.65, pointerEvents: 'none', transition: 'opacity 0.15s ease' } : { transition: 'opacity 0.15s ease' }}>
                    {loading && allApprovalUsers.length === 0 ? (
                      <tr>
                        <td colSpan={7}>Loading registrations...</td>
                      </tr>
                    ) : filteredPendingList.length === 0 ? (
                      <SalesTableEmptyState
                        colSpan={7}
                        title={showReviewQueue ? 'No Registrations Awaiting Review' : allApprovalUsers.length ? 'No Approvals Match Your Filters' : 'No Approvals Found'}
                        description={
                          showReviewQueue
                            ? 'New employee registrations awaiting approval will appear here. Try adjusting your search query.'
                            : allApprovalUsers.length
                            ? 'Try adjusting your search query or status filter to see more registrations.'
                            : 'New employee registrations awaiting approval will appear here.'
                        }
                      />
                    ) : (
                      filteredPendingList.map(person => (
                        <tr
                          key={person.id}
                          onClick={() => setViewingEmployee(person)}
                          style={{
                            borderBottom: '1px solid #f1f5f9',
                            cursor: 'pointer',
                            transition: 'background-color 0.1s ease',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                          title="Click row to view registration details"
                        >
                          <td className="erp-table-cell erp-table-code" style={{ width: '130px', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7', whiteSpace: 'nowrap' }}>
                            {staffCode(person)}
                          </td>
                          <td className="erp-table-cell" style={{ overflow: 'hidden' }}>
                            <div>
                              <div style={{ fontWeight: 600, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {person.fullName || person.username}
                              </div>
                              <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {person.username ? `@${person.username}` : '—'}
                              </div>
                            </div>
                          </td>
                          <td className="erp-table-cell" style={{ width: '135px', color: '#475569', whiteSpace: 'nowrap' }}>
                            {person.phone ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                <Phone size={12} style={{ color: '#94a3b8' }} />
                                {person.phone}
                              </span>
                            ) : '—'}
                          </td>
                          <td className="erp-table-cell" style={{ color: '#64748b', overflow: 'hidden' }}>
                            {person.email ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', maxWidth: '100%' }}>
                                <Mail size={12} style={{ color: '#94a3b8', flexShrink: 0 }} />
                                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{person.email}</span>
                              </span>
                            ) : '—'}
                          </td>
                          <td className="erp-table-cell" style={{ width: '115px', color: '#64748b', whiteSpace: 'nowrap' }}>
                            {formatJoinedDate(person.createdAt)}
                          </td>
                          <td className="erp-table-cell" style={{ width: '110px', whiteSpace: 'nowrap' }}>
                            <StatusBadge status={resolveApprovalStatus(person)} />
                          </td>
                          <td className="erp-table-cell erp-table-actions" style={{ width: '120px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <div className="erp-row-actions" style={{ justifyContent: 'flex-end', gap: '6px' }}>
                              {canEditUser && resolveApprovalStatus(person) === 'PENDING' && (
                                <button
                                  type="button"
                                  className="erp-table-icon-action"
                                  title="Assign roles"
                                  aria-label="Assign roles"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    handleOpenApprove(person);
                                  }}
                                >
                                  <Edit2 size={15} />
                                </button>
                              )}
                              <button
                                type="button"
                                className="erp-table-icon-action"
                                title="Print registration"
                                aria-label="Print registration"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  handlePrintEmployee(person);
                                }}
                              >
                                <Printer size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Employee Roles (Matches Customer Groups structure in Customer Page) */}
      {(activeTab === 'roles' || activeTab === 'groups') && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: roleWorkspaceActive ? 0 : '16px',
            width: '100%',
            maxWidth: '100%',
            minWidth: 0,
            boxSizing: 'border-box',
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
          }}
        >
          <RolesView onRoleChange={loadData} onWorkspaceChange={setRoleWorkspaceActive} />
        </div>
      )}
        </>
      )}



      {/* ------------------------------------------------------------- */}
      {/* MODAL: View Awaiting Approval Card (Minimal & Nice)           */}
      {/* ------------------------------------------------------------- */}
      {viewingPendingEmployee && (
        <div
          className="modal-backdrop"
          style={{ padding: '16px', zIndex: 1100, overflowY: 'auto', backdropFilter: 'none', WebkitBackdropFilter: 'none', backgroundColor: 'rgba(15, 23, 42, 0.45)' }}
        >
          <div
            className="glass-modal"
            style={{
              width: '100%',
              maxWidth: '540px',
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '18px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '10px',
                    backgroundColor: '#e0f2fe',
                    color: '#0284c7',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: 'var(--erp-text-dialog)',
                    flexShrink: 0,
                  }}
                >
                  {(viewingPendingEmployee.fullName || viewingPendingEmployee.username || 'E').charAt(0).toUpperCase()}
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <h2 className="erp-dialog-title" style={{ color: '#0f172a', margin: 0 }}>
                      {viewingPendingEmployee.fullName || viewingPendingEmployee.username}
                    </h2>
                    <span
                      style={{
                        fontSize: 'var(--erp-text-caption)',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '9999px',
                        backgroundColor:
                          resolveApprovalStatus(viewingPendingEmployee) === 'APPROVED'
                            ? '#dcfce7'
                            : resolveApprovalStatus(viewingPendingEmployee) === 'REJECTED'
                            ? '#fee2e2'
                            : '#fef3c7',
                        color:
                          resolveApprovalStatus(viewingPendingEmployee) === 'APPROVED'
                            ? '#15803d'
                            : resolveApprovalStatus(viewingPendingEmployee) === 'REJECTED'
                            ? '#dc2626'
                            : '#b45309',
                        border:
                          resolveApprovalStatus(viewingPendingEmployee) === 'APPROVED'
                            ? '1px solid #bbf7d0'
                            : resolveApprovalStatus(viewingPendingEmployee) === 'REJECTED'
                            ? '1px solid #fecaca'
                            : '1px solid #fde68a',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                      }}
                    >
                      <Clock size={11} /> {resolveApprovalStatus(viewingPendingEmployee) === 'APPROVED' ? 'Approved' : resolveApprovalStatus(viewingPendingEmployee) === 'REJECTED' ? 'Rejected' : 'Awaiting Approval'}
                    </span>
                  </div>
                  <div style={{ fontSize: 'var(--erp-text-body)', color: '#64748b', marginTop: '2px' }}>
                    @{viewingPendingEmployee.username}
                    {` • ${staffCode(viewingPendingEmployee)}`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingPendingEmployee(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', padding: '4px' }}
                title="Close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Details Box */}
            <div
              style={{
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                padding: '16px',
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gap: '12px',
                fontSize: 'var(--erp-text-field)',
              }}
            >
              <div>
                <span style={{ color: '#64748b', fontSize: 'var(--erp-text-caption)', display: 'block' }}>Email Address</span>
                <strong style={{ color: '#0f172a' }}>{viewingPendingEmployee.email || '—'}</strong>
              </div>
              <div>
                <span style={{ color: '#64748b', fontSize: 'var(--erp-text-caption)', display: 'block' }}>Phone Number</span>
                <strong style={{ color: '#0f172a' }}>{viewingPendingEmployee.phone || '—'}</strong>
              </div>
              <div>
                <span style={{ color: '#64748b', fontSize: 'var(--erp-text-caption)', display: 'block' }}>Registered On</span>
                <strong style={{ color: '#0f172a' }}>{formatJoinedDate(viewingPendingEmployee.createdAt)}</strong>
              </div>
              <div>
                <span style={{ color: '#64748b', fontSize: 'var(--erp-text-caption)', display: 'block' }}>Requested Role</span>
                <strong style={{ color: '#0284c7' }}>
                  {viewingPendingEmployee.roles && viewingPendingEmployee.roles.length > 0
                    ? viewingPendingEmployee.roles.map((r) => formatRoleName(typeof r === 'string' ? r : r.name)).join(', ')
                    : 'None (Unassigned)'}
                </strong>
              </div>
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
              {resolveApprovalStatus(viewingPendingEmployee) === 'PENDING' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const u = viewingPendingEmployee;
                      setViewingPendingEmployee(null);
                      handleRequestReject(u);
                    }}
                    className="btn erp-button"
                    style={{
                      backgroundColor: '#ffffff',
                      color: '#dc2626',
                      border: '1px solid #fecaca',
                      padding: '7px 14px',
                      cursor: 'pointer',
                    }}
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const u = viewingPendingEmployee;
                      setViewingPendingEmployee(null);
                      handleOpenApprove(u);
                    }}
                    className="btn erp-button erp-button-primary"
                    style={{
                      padding: '7px 16px',
                      cursor: 'pointer',
                    }}
                  >
                    Assign Roles & Details
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const u = viewingPendingEmployee;
                      setViewingPendingEmployee(null);
                      handleRequestApprove(u);
                    }}
                    className="btn erp-button"
                    style={{
                      backgroundColor: '#16a34a',
                      color: '#ffffff',
                      border: 'none',
                      padding: '7px 16px',
                      cursor: 'pointer',
                    }}
                  >
                    Quick Approve
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setViewingPendingEmployee(null)}
                  className="btn erp-button"
                  style={{
                    backgroundColor: '#ffffff',
                    color: '#334155',
                    border: '1px solid #cbd5e1',
                    padding: '7px 18px',
                    cursor: 'pointer',
                    borderRadius: '6px',
                    fontWeight: 600,
                  }}
                >
                  Close
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: Minimal Confirmation Popup (Approve & Reject)          */}
      {/* ------------------------------------------------------------- */}
      {confirmAction && (
        <div
          className="modal-backdrop"
          style={{ padding: '16px', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'none', WebkitBackdropFilter: 'none', backgroundColor: 'rgba(15, 23, 42, 0.45)' }}
        >
          <div
            className="glass-modal"
            style={{
              width: '100%',
              maxWidth: '430px',
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '50%',
                  backgroundColor: confirmAction.type === 'approve' ? '#dcfce7' : '#fee2e2',
                  color: confirmAction.type === 'approve' ? '#15803d' : '#dc2626',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {confirmAction.type === 'approve' ? <UserCheck size={22} /> : <UserX size={22} />}
              </div>
              <div style={{ flex: 1 }}>
                <h3 style={{ margin: '0 0 6px 0', fontSize: 'var(--erp-text-section)', fontWeight: 700, color: '#0f172a' }}>
                  {confirmAction.type === 'approve' ? 'Approve Registration?' : 'Reject Registration?'}
                </h3>
                <p style={{ margin: 0, fontSize: 'var(--erp-text-field)', color: '#475569', lineHeight: 1.5 }}>
                  {confirmAction.type === 'approve' ? (
                    <>
                      Confirm approval for <strong>{confirmAction.user.fullName || confirmAction.user.username}</strong> (@{confirmAction.user.username}).
                      {confirmAction.user.roles && confirmAction.user.roles.length > 0 ? (
                        <span style={{ display: 'block', marginTop: '6px', color: '#0284c7', fontWeight: 600 }}>
                          Assigned: {confirmAction.user.roles.map((r) => formatRoleName(typeof r === 'string' ? r : r.name)).join(', ')}
                        </span>
                      ) : (
                        <span style={{ display: 'block', marginTop: '6px', color: '#64748b' }}>
                          Will be approved as staff without ERP system roles.
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      Are you sure you want to reject the registration request for{' '}
                      <strong>{confirmAction.user.fullName || confirmAction.user.username}</strong> (@{confirmAction.user.username})?
                      This user will not be granted access to the system.
                    </>
                  )}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
              <button
                type="button"
                className="btn btn-glass erp-button"
                onClick={() => setConfirmAction(null)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmAction.type === 'approve' ? executeApprove : executeReject}
                disabled={submitting}
                style={{
                  backgroundColor: confirmAction.type === 'approve' ? '#16a34a' : '#dc2626',
                  color: '#ffffff',
                  fontWeight: 600,
                  fontSize: 'var(--erp-text-body)',
                  padding: '8px 18px',
                  borderRadius: '6px',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                {submitting
                  ? 'Processing...'
                  : confirmAction.type === 'approve'
                  ? 'Confirm & Approve'
                  : 'Confirm & Reject'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* Employee Details Modal (Supplier Theme) */}
      {viewingEmployee && (
        <EmployeeDetailsModal
          employee={viewingEmployee}
          status={activeTab === 'pending-approvals' ? resolveApprovalStatus(viewingEmployee) : undefined}
          isApproval={activeTab === 'pending-approvals'}
          currentUser={currentUser}
          canManage={
            activeTab === 'pending-approvals'
              ? (canEditUser && resolveApprovalStatus(viewingEmployee) === 'PENDING')
              : canEditUser
          }
          isSuperAdmin={isSuperAdminUser(viewingEmployee)}
          onClose={() => setViewingEmployee(null)}
          onPrint={() => handlePrintEmployee(viewingEmployee)}
          onEdit={() => {
            const emp = viewingEmployee;
            setViewingEmployee(null);
            if (resolveApprovalStatus(emp) === 'PENDING') {
              handleOpenApprove(emp);
            } else {
              handleOpenEdit(emp);
            }
          }}
          onStatusChange={activeTab === 'pending-approvals' ? undefined : (target) => handleEmployeeStatus(viewingEmployee, target)}
          onDelete={activeTab === 'pending-approvals' ? undefined : () => {
            const emp = viewingEmployee;
            setViewingEmployee(null);
            employeeDeletion.requestDeletion(emp);
          }}
        />
      )}

      {employeeDeletion.deletionDialog}
      {statusChangeDialog}
    </div>
  );
}
