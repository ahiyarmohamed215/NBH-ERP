import './EmployeeDialogs.css';
import './RolesView.css';
import '../components/ErpTables.css';
import './QuotationView.css';
import './GrnView.css';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { roleApi, userApi, broadcastDataChange, clearApiCache } from '../api/apiClient';
import { usePurchasingStatusChange } from '../hooks/usePurchasingStatusChange';
import { useDataSync } from '../hooks/useDataSync';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { canEditModule } from '../utils/permissionUtils';
import { canPerformAction } from '../utils/moduleAccess';
import { usePermissionGuard } from '../context/PermissionGuardContext';
import {
  ShieldCheck,
  LayoutDashboard,
  Plus,
  Edit2,
  Eye,
  X,
  Check,
  Search,
  Shield,
  Printer,
  FileDown,
  RefreshCw,
  Ban,
  CheckCircle,
  Trash2,
  Users,
  ArrowLeft,
  AlertCircle,
  MessageSquare,
  ExternalLink,
} from 'lucide-react';
import RecordDetailsModal from '../components/RecordDetailsModal';
import RecordActions from '../components/RecordActions';
import SearchBar from '../components/SearchBar';
import DirectoryEmptyState from '../components/DirectoryEmptyState';
import RecordDeleteDialog from '../components/RecordDeleteDialog';
import StatusBadge from '../components/StatusBadge';
import FilterSelect from '../components/FilterSelect';
import { printA4Report } from '../utils/printReport';
import { staffCode } from '../utils/staffCode';

const isAssignableStaff = staff => {
  const status = String(staff.status || '').toUpperCase();
  const approval = String(staff.approvalStatus || '').toUpperCase();
  return staff.isActive !== false && (!status || status === 'ACTIVE') && (!approval || approval === 'APPROVED');
};
const permissionLabel = name => String(name).replace(/^ROLE_/, '').toLowerCase().split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');

const MODULE_DISPLAY_ORDER = [
  'DASHBOARD',
  'SALES',
  'ONHOLD',
  'SALES_RETURN',
  'QUOTATION',
  'SALES_PERFORMANCE',
  'CUSTOMER',
  'PAYMENT',
  'DELIVERY',
  'INVENTORY',
  'PRODUCT',
  'WAREHOUSE',
  'BRAND',
  'CATEGORY',
  'SUPPLIER',
  'GRN',
  'GTN',
  'PRN',
  'USER',
  'ROLE',
  'REPORT',
  'AUDIT',
];

const MODULE_FRIENDLY_TITLES = {
  DASHBOARD: 'Dashboard Access',
  SALES: 'Sales — Invoices',
  ONHOLD: 'Sales — Onhold Bills & POS',
  SALES_RETURN: 'Sales — Sales Returns',
  QUOTATION: 'Sales — Quotations',
  SALES_PERFORMANCE: 'Sales — Staff Performance',
  REPORT: 'Reports',
  GRN: 'GRN',
  GTN: 'GTN',
  PRN: 'PRN',
};

const DASHBOARD_CARD_LABELS = {
  DASHBOARD_ADMIN_VIEW: 'Admin Dashboard',
  DASHBOARD_POS_VIEW: 'POS Users Dashboard',
  DASHBOARD_STAFF_VIEW: 'Staff Common Dashboard',
  DASHBOARD_VIEW: 'Admin Dashboard (Legacy)',
};

const moduleDisplayTitle = (mod) => MODULE_FRIENDLY_TITLES[mod] || permissionLabel(mod);

const permissionActionTone = (name) => {
  const upper = String(name || '').toUpperCase();
  if (upper.startsWith('DASHBOARD_')) return { label: 'DASHBOARD', tone: 'dashboard' };
  if (upper.endsWith('_VIEW') || upper.endsWith('_VIEW_ALL')) return { label: 'VIEW', tone: 'view' };
  if (upper.endsWith('_CREATE')) return { label: 'CREATE', tone: 'create' };
  if (upper.endsWith('_EDIT') || upper.endsWith('_ADJUST')) return { label: 'EDIT', tone: 'edit' };
  if (upper.endsWith('_DELETE') || upper.endsWith('_VOID')) return { label: 'DELETE', tone: 'delete' };
  if (upper.endsWith('_MANAGE') || upper.endsWith('_PROCESS') || upper === 'SALES_RETURN') return { label: 'FULL CRUD', tone: 'manage' };
  return null;
};

const getRoleDashboardLabels = (perms = []) => {
  const set = new Set((perms || []).map(p => String(typeof p === 'string' ? p : p?.name || '').toUpperCase()));
  const labels = [];
  if (set.has('DASHBOARD_ADMIN_VIEW') || set.has('DASHBOARD_VIEW')) labels.push('Admin');
  if (set.has('DASHBOARD_POS_VIEW')) labels.push('POS');
  if (set.has('DASHBOARD_STAFF_VIEW')) labels.push('Staff');
  return labels;
};

export default function RolesView({ onRoleChange, onWorkspaceChange }) {
  const { user } = useAuth();
  const { guardAction } = usePermissionGuard();
  const canCreateRole = canPerformAction(user, 'roles', 'create');
  const canEditRole = canPerformAction(user, 'roles', 'edit') || canEditModule(user, 'ROLE');
  const canDeleteRole = canPerformAction(user, 'roles', 'delete');
  const { addToast } = useToast();
  const { requestStatusChange, statusChangeDialog } = usePurchasingStatusChange();

  // Data states
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters & search on directory page
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Modal / Popup states (Matching Delivery Routes & Customer Groups)
  const [selectedRole, setSelectedRole] = useState(null);
  const [isCreatingRole, setIsCreatingRole] = useState(false);
  const [routeModalMode, setRouteModalMode] = useState('view'); // 'view' | 'edit'
  const [editTab, setEditTab] = useState('permissions'); // 'staff' | 'permissions'

  // Role Details View Sub-Modals (Assigned Staff & Permissions)
  const [showAssignedStaffModal, setShowAssignedStaffModal] = useState(false);
  const [showRolePermissionsModal, setShowRolePermissionsModal] = useState(false);
  const [staffModalSearch, setStaffModalSearch] = useState('');
  const [permModalSearch, setPermModalSearch] = useState('');

  // Edit / Create Form state
  const [roleEditForm, setRoleEditForm] = useState({
    name: '',
    roleCode: '',
    description: '',
    status: 'ACTIVE',
    permissions: [],
    selectedEmployeeIds: [],
  });

  // Search inside inline view & edit form
  const [inlineStaffSearch, setInlineStaffSearch] = useState('');
  const [isInlineStaffSearchOpen, setIsInlineStaffSearchOpen] = useState(false);
  const [permSearchQuery, setPermSearchQuery] = useState('');

  // Delete & Save states
  const [saving, setSaving] = useState(false);
  const [deletingRole, setDeletingRole] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [staffToUnassign, setStaffToUnassign] = useState(null);

  const staffSearchRef = useRef(null);

  const roleStatus = useCallback((r) => {
    if (!r) return 'ACTIVE';
    if (r.status) return r.status.toUpperCase();
    return 'ACTIVE';
  }, []);

  const toolbarBtnStyle = {
    height: '38px',
    width: '38px',
    minWidth: '38px',
    padding: 0,
    backgroundColor: '#ffffff',
    border: '1px solid #cbd5e1',
    borderRadius: '6px',
    color: '#334155',
    fontSize: 'var(--erp-text-body)',
    fontWeight: 600,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    boxSizing: 'border-box',
    boxShadow: 'none',
    whiteSpace: 'nowrap',
    flexShrink: 0,
    transition: 'all 0.15s ease',
  };

  const extractList = (res) => {
    if (!res) return [];
    const val = res.data ?? res;
    if (Array.isArray(val)) return val;
    if (Array.isArray(val?.data)) return val.data;
    if (Array.isArray(val?.content)) return val.content;
    return [];
  };

  // Fetch all initial data (with full refresh animation and cache bypass)
  const fetchData = async (options = {}) => {
    const manual = options.manual === true;
    const config = manual ? { force: true, skipCache: true, skipDedupe: true } : {};
    try {
      if (manual || roles.length > 0) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      if (manual && typeof clearApiCache === 'function') {
        clearApiCache('/roles');
        clearApiCache('/users');
      }
      const [rolesRes, permsRes, usersRes] = await Promise.allSettled([
        roleApi.getAll(undefined, config),
        roleApi.getPermissions(config),
        userApi.getAll({ size: 1000 }, config),
      ]);

      let loadedRoles = [];
      if (rolesRes.status === 'fulfilled') {
        loadedRoles = extractList(rolesRes.value);
        setRoles(loadedRoles);
      }
      if (permsRes.status === 'fulfilled') {
        const perms = extractList(permsRes.value);
        setPermissions(perms);
      }
      if (usersRes.status === 'fulfilled') {
        const rawUsers = extractList(usersRes.value);
        setAllUsers(rawUsers);
      }

      const failed = [rolesRes, permsRes, usersRes].find(result => result.status === 'rejected');
      if (failed) {
        addToast(failed.reason?.message || 'Failed to refresh roles, permissions or staff. Please try again.', 'error');
      }

      setSelectedRole((prev) => {
        if (!prev) return null;
        return loadedRoles.find((r) => String(r.id) === String(prev.id)) || prev;
      });

      if (manual) {
        onRoleChange?.();
      }
    } catch (err) {
      addToast(err.message || 'Failed to load roles, permissions and staff', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useDataSync(fetchData, ['erp:roles_updated', 'erp:users_updated']);

  // Click outside listener for staff search dropdown
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (staffSearchRef.current && !staffSearchRef.current.contains(e.target)) {
        setIsInlineStaffSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Get assigned users for a role
  const getAssignedStaffForRole = useCallback((role) => {
    if (!role) return [];
    const roleId = String(role.id);
    const roleName = String(role.name || '').toUpperCase();
    const rawRoleName = roleName.replace(/^ROLE_/, '');

    const hasAssignmentIds = Array.isArray(role.employeeIds);
    const idSet = new Set((role.employeeIds || []).map(String));

    return allUsers.filter((u) => {
      // Explicit assignments are authoritative; effective user roles can include inherited access.
      if (hasAssignmentIds) return idSet.has(String(u.id));
      if (Array.isArray(u.roles)) {
        return u.roles.some((r) => {
          if (!r) return false;
          if (typeof r === 'string') {
            const rUpper = r.toUpperCase();
            return rUpper === roleName || rUpper === rawRoleName || rUpper === `ROLE_${rawRoleName}`;
          }
          if (typeof r === 'object') {
            return String(r.id) === roleId || String(r.name).toUpperCase() === roleName;
          }
          return false;
        });
      }
      return false;
    });
  }, [allUsers]);

  // Open Role Details Popup (matches Delivery Route inspection popup)
  const handleOpenRoleView = (role) => {
    setSelectedRole(role);
    setIsCreatingRole(false);
    setRouteModalMode('view');
    setShowAssignedStaffModal(false);
    setShowRolePermissionsModal(false);
    setStaffModalSearch('');
    setPermModalSearch('');
    setPermSearchQuery('');

    const assigned = getAssignedStaffForRole(role);
    // The employee directory omits deleted staff, even when an older API still returns their assignment IDs.
    const assignedIds = [...new Set(assigned.map(user => String(user.id)))];

    setRoleEditForm({
      name: role.name || '',
      roleCode: role.roleCode || ('ROL-' + String(role.id).padStart(3, '0')),
      description: role.description || '',
      status: roleStatus(role),
      permissions: Array.isArray(role.permissions)
        ? role.permissions.map((p) => (typeof p === 'object' ? p.name : p))
        : [],
      selectedEmployeeIds: assignedIds,
    });
    setInlineStaffSearch('');
    setIsInlineStaffSearchOpen(false);
  };

  // Open Edit Workspace (matching New Invoice / GRN layout and theme)
  const handleOpenEditModal = (role) => {
    if (['ROLE_SUPER_ADMIN', 'SUPER_ADMIN'].includes(role.name)) {
      addToast('The Super Administrator system role is protected and cannot be modified.', 'warning');
      return;
    }
    handleOpenRoleView(role);
    setRouteModalMode('edit');
    setEditTab('permissions');
    onWorkspaceChange?.(true);
  };

  // Open Create Workspace (matching New Invoice layout and theme)
  const handleOpenCreateRoleView = () => {
    setSelectedRole(null);
    setIsCreatingRole(true);
    setRouteModalMode('edit');
    setEditTab('permissions');
    setPermSearchQuery('');

    const nextCode = 'ROL-' + String(roles.length + 1).padStart(3, '0');
    setRoleEditForm({
      name: '',
      roleCode: nextCode,
      description: '',
      status: 'ACTIVE',
      permissions: [],
      selectedEmployeeIds: [],
    });
    setInlineStaffSearch('');
    setIsInlineStaffSearchOpen(false);
    onWorkspaceChange?.(true);
  };

  const handleCloseRoleView = () => {
    setSelectedRole(null);
    setIsCreatingRole(false);
    setRouteModalMode('view');
    setShowAssignedStaffModal(false);
    setShowRolePermissionsModal(false);
    setStaffModalSearch('');
    setPermModalSearch('');
    setInlineStaffSearch('');
    setIsInlineStaffSearchOpen(false);
    setPermSearchQuery('');
    onWorkspaceChange?.(false);
  };

  const isWorkspaceActive = isCreatingRole || (routeModalMode === 'edit' && Boolean(selectedRole));

  useEffect(() => {
    onWorkspaceChange?.(isWorkspaceActive);
  }, [isWorkspaceActive, onWorkspaceChange]);

  // Status change handler with reason confirmation popup
  const handleRoleStatus = (role, target) => {
    if (['ROLE_SUPER_ADMIN', 'SUPER_ADMIN'].includes(role.name)) return;
    if (!guardAction(canEditRole, { action: 'change role status', moduleName: 'Employee Roles', permission: 'ROLE_EDIT' })) return;
    const current = roleStatus(role);
    requestStatusChange({
      type: 'Role',
      number: role.name,
      current,
      target,
      onConfirm: async (reason) => {
        const response = await roleApi.changeStatus(role.id, target, reason);
        const updated = response.data?.data || response.data;
        setSelectedRole((prev) => (prev && prev.id === role.id ? { ...prev, ...updated, status: target, statusReason: reason } : prev));
        await fetchData();
        broadcastDataChange('roles');
        broadcastDataChange('users');
        onRoleChange?.();
        addToast(`Role status updated to ${target.toLowerCase()}`, 'success');
      },
    });
  };

  // Role deletion
  const handleDeleteRole = (role) => {
    if (!role || deleting) return;
    if (!guardAction(canDeleteRole, { action: 'delete employee roles', moduleName: 'Employee Roles', permission: 'ROLE_DELETE' })) return;
    if (['ROLE_SUPER_ADMIN', 'SUPER_ADMIN'].includes(role.name)) {
      addToast('The Super Administrator system role is protected and cannot be deleted.', 'warning');
      return;
    }
    if (['ROLE_ADMIN'].includes(role.name)) {
      addToast('The Administrator system role is protected and cannot be deleted.', 'warning');
      return;
    }
    const assigned = getAssignedStaffForRole(role);
    if (assigned.length > 0) {
      addToast(`Cannot delete role: ${assigned.length} staff member(s) are currently assigned to this role. Reassign them first.`, 'warning');
      return;
    }
    handleCloseRoleView();
    setDeletingRole(role);
  };

  const confirmDeleteRole = async () => {
    if (!deletingRole || deleting) return;
    setDeleting(true);
    try {
      await roleApi.delete(deletingRole.id);
      setDeletingRole(null);
      handleCloseRoleView();
      await fetchData();
      broadcastDataChange('roles');
      broadcastDataChange('users');
      onRoleChange?.();
      addToast('Role deleted successfully', 'success');
    } catch (err) {
      addToast(err.response?.data?.message || err.message || 'Failed to delete role', 'error');
    } finally {
      setDeleting(false);
    }
  };

  // Toggle permission in edit form (auto-selects matching *_VIEW when enabling Create/Edit/Delete)
  const handleTogglePermission = (permName) => {
    const allPermNames = new Set(permissions.map(p => (typeof p === 'object' ? p.name : p)));
    setRoleEditForm((prev) => {
      const exists = prev.permissions.includes(permName);
      if (exists) {
        return { ...prev, permissions: prev.permissions.filter((p) => p !== permName) };
      }
      const next = new Set([...prev.permissions, permName]);
      const crudMatch = String(permName).match(/^(.+)_(CREATE|EDIT|DELETE|VOID)$/);
      if (crudMatch) {
        const viewCandidate = `${crudMatch[1]}_VIEW`;
        if (allPermNames.has(viewCandidate)) {
          next.add(viewCandidate);
        }
      }
      return { ...prev, permissions: Array.from(next) };
    });
  };

  const handleSelectAllInModule = (modulePerms) => {
    const allModulePermNames = modulePerms.map((p) => (typeof p === 'object' ? p.name : p));
    const areAllSelected = allModulePermNames.every((name) => roleEditForm.permissions.includes(name));

    setRoleEditForm((prev) => {
      if (areAllSelected) {
        return {
          ...prev,
          permissions: prev.permissions.filter((p) => !allModulePermNames.includes(p)),
        };
      } else {
        const combined = new Set([...prev.permissions, ...allModulePermNames]);
        return {
          ...prev,
          permissions: Array.from(combined),
        };
      }
    });
  };

  // Staff assignment actions
  const handleAssignStaff = (staff) => {
    if (!isAssignableStaff(staff)) return;
    setRoleEditForm((prev) => ({
      ...prev,
      selectedEmployeeIds: [...prev.selectedEmployeeIds, String(staff.id)],
    }));
    addToast(`Assigned "${staff.fullName || staff.username}" to role`, 'success');
    setInlineStaffSearch('');
    setIsInlineStaffSearchOpen(false);
  };

  const handleUnassignStaff = (staffId) => {
    const staff = allUsers.find((u) => String(u.id) === String(staffId));
    setRoleEditForm((prev) => ({
      ...prev,
      selectedEmployeeIds: prev.selectedEmployeeIds.filter((id) => String(id) !== String(staffId)),
    }));
    addToast(`Removed "${staff?.fullName || staff?.username || 'Staff'}" from role`, 'info');
  };

  // Candidates for inline staff search autocomplete dropdown
  const unassignedStaffCandidates = useMemo(() => {
    const selectedSet = new Set(roleEditForm.selectedEmployeeIds.map(String));
    const query = inlineStaffSearch.trim().toLowerCase();
    return allUsers.filter((u) => {
      if (!isAssignableStaff(u) || selectedSet.has(String(u.id))) return false;
      if (!query) return true;
      const name = (u.fullName || '').toLowerCase();
      const username = (u.username || '').toLowerCase();
      const code = (u.employeeCode || staffCode(u.id) || '').toLowerCase();
      const email = (u.email || '').toLowerCase();
      const phone = (u.phone || '').toLowerCase();
      return name.includes(query) || username.includes(query) || code.includes(query) || email.includes(query) || phone.includes(query);
    }).slice(0, 15);
  }, [allUsers, roleEditForm.selectedEmployeeIds, inlineStaffSearch]);

  // Form submit handler
  const handleSubmit = async (e, saveAsDraft = false) => {
    if (e && e.preventDefault) e.preventDefault();
    if (isCreatingRole && !canCreateRole) {
      guardAction(false, { action: 'create employee roles', moduleName: 'Employee Roles', permission: 'ROLE_CREATE' });
      return;
    }
    if (!isCreatingRole && !canEditRole) {
      guardAction(false, { action: 'edit employee roles', moduleName: 'Employee Roles', permission: 'ROLE_EDIT' });
      return;
    }
    if (!roleEditForm.name.trim()) {
      addToast('Role name is required.', 'error');
      return;
    }

    try {
      setSaving(true);
      const targetStatus = saveAsDraft ? 'DRAFT' : (roleEditForm.status || 'ACTIVE');
      const payload = {
        name: roleEditForm.name.trim(),
        roleCode: isCreatingRole ? undefined : roleEditForm.roleCode?.trim() || undefined,
        description: roleEditForm.description?.trim() || '',
        status: targetStatus,
        permissions: roleEditForm.permissions,
        employeeIds: roleEditForm.selectedEmployeeIds.map(Number).filter(Boolean),
      };

      if (isCreatingRole) {
        const response = await roleApi.create(payload);
        const created = response.data?.data || response.data;
        addToast(saveAsDraft ? 'Role saved as draft' : 'Custom role created successfully', 'success');
        broadcastDataChange('roles');
        broadcastDataChange('users');
        onRoleChange?.();
        await fetchData();
        setIsCreatingRole(false);
        onWorkspaceChange?.(false);
        if (created && created.id) {
          handleOpenRoleView(created);
        } else {
          handleCloseRoleView();
        }
      } else if (selectedRole) {
        const response = await roleApi.update(selectedRole.id, payload);
        const updated = response.data?.data || response.data;
        addToast(saveAsDraft ? 'Role saved as draft' : 'Role updated successfully', 'success');
        broadcastDataChange('roles');
        broadcastDataChange('users');
        onRoleChange?.();
        await fetchData();
        setRouteModalMode('view');
        onWorkspaceChange?.(false);
        if (updated && updated.id) {
          setSelectedRole(updated);
        } else {
          handleCloseRoleView();
        }
      }
    } catch (err) {
      addToast(err.response?.data?.message || err.message || 'Failed to save role', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Group permissions by module
  const permissionsByModule = useMemo(() => {
    return permissions.reduce((acc, perm) => {
      const mod = perm.module || 'SYSTEM';
      if (!acc[mod]) acc[mod] = [];
      acc[mod].push(perm);
      return acc;
    }, {});
  }, [permissions]);

  const visiblePermissionGroups = useMemo(() => {
    const words = permSearchQuery.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const entries = Object.entries(permissionsByModule)
      .sort(([a], [b]) => {
        const ia = MODULE_DISPLAY_ORDER.indexOf(a);
        const ib = MODULE_DISPLAY_ORDER.indexOf(b);
        if (ia === -1 && ib === -1) return a.localeCompare(b);
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
      })
      .map(([module, items]) => {
        const visible = items.filter(permission => {
          const name = typeof permission === 'object' ? permission.name : permission;
          // Hide redundant legacy DASHBOARD_VIEW card unless already granted or explicitly searched
          if (name === 'DASHBOARD_VIEW' && !words.length && !roleEditForm.permissions.includes('DASHBOARD_VIEW') && items.some(p => (typeof p === 'object' ? p.name : p) === 'DASHBOARD_ADMIN_VIEW')) {
            return false;
          }
          const title = moduleDisplayTitle(module);
          const cardTitle = DASHBOARD_CARD_LABELS[name] || permissionLabel(name);
          const text = `${module} ${title} ${name} ${cardTitle} ${permissionLabel(name)} ${permission.description || ''}`.toLowerCase();
          return words.every(word => text.includes(word));
        });
        return [module, visible];
      })
      .filter(([, items]) => items.length);
    return entries;
  }, [permissionsByModule, permSearchQuery, roleEditForm.permissions]);

  // Filtered roles for Directory page
  const filteredRoles = useMemo(() => {
    return roles.filter((r) => {
      const status = roleStatus(r);
      if (statusFilter !== 'ALL' && status !== statusFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      const code = (r.roleCode || ('ROL-' + String(r.id).padStart(3, '0'))).toLowerCase();
      const name = (r.name || '').toLowerCase();
      const desc = (r.description || '').toLowerCase();

      if (name.includes(q) || code.includes(q) || desc.includes(q)) return true;

      const assigned = getAssignedStaffForRole(r);
      return assigned.some((u) => {
        const uName = (u.fullName || '').toLowerCase();
        const uCode = (u.employeeCode || staffCode(u.id) || '').toLowerCase();
        return uName.includes(q) || uCode.includes(q);
      });
    });
  }, [roles, statusFilter, searchQuery, roleStatus, getAssignedStaffForRole]);

  // Export and print helpers
  const handleExportRolesCSV = () => {
    if (roles.length === 0) {
      addToast('No roles to export', 'info');
      return;
    }
    const headers = ['ROLE_CODE', 'ROLE_NAME', 'STATUS', 'STAFF_COUNT', 'PERMISSIONS_COUNT', 'DESCRIPTION'];
    const rows = (filteredRoles.length > 0 ? filteredRoles : roles).map((r) => [
      `"${r.roleCode || ('ROL-' + String(r.id).padStart(3, '0'))}"`,
      `"${r.name || ''}"`,
      `"${roleStatus(r)}"`,
      getAssignedStaffForRole(r).length,
      r.permissions?.length || 0,
      `"${(r.description || '').replace(/"/g, '""')}"`,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `roles_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    addToast('Roles exported to CSV', 'success');
  };

  const handlePrintRolesReport = () => {
    const listToPrint = filteredRoles.length > 0 ? filteredRoles : roles;
    if (listToPrint.length === 0) {
      addToast('No roles to print', 'info');
      return;
    }
    printA4Report({
      title: 'Security Roles & Permissions Directory',
      subtitle: `Total Roles: ${listToPrint.length}`,
      metaItems: [
        { label: 'Date', value: new Date().toLocaleDateString() },
        { label: 'System Access', value: 'ENTERPRISE ROLE DIRECTORY' },
      ],
      columns: [
        { header: 'Role Code', accessor: (r) => r.roleCode || ('ROL-' + String(r.id).padStart(3, '0')) },
        { header: 'Role Name', accessor: (r) => r.name?.replace('ROLE_', '') || r.name },
        { header: 'Status', accessor: (r) => roleStatus(r), align: 'center' },
        { header: 'Assigned Staff', accessor: (r) => String(getAssignedStaffForRole(r).length), align: 'center' },
        { header: 'Permissions', accessor: (r) => String(r.permissions?.length || 0), align: 'center' },
        { header: 'Description', accessor: (r) => r.description || '—' },
      ],
      data: listToPrint,
    });
  };

  const handlePrintSingleRole = (role) => {
    const perms = role.permissions || [];
    const assigned = getAssignedStaffForRole(role);
    printA4Report({
      title: `Security Role: ${role.name?.replace('ROLE_', '') || role.name}`,
      subtitle: role.description || 'System role access specification',
      metaItems: [
        { label: 'Role Code', value: role.roleCode || ('ROL-' + String(role.id).padStart(3, '0')) },
        { label: 'Role Name', value: role.name },
        { label: 'Status', value: roleStatus(role) },
        { label: 'Staff Count', value: String(assigned.length) },
        { label: 'Permissions Count', value: String(perms.length) },
      ],
      columns: [
        { header: 'Permission Name', accessor: (p) => (typeof p === 'object' ? p.name : p) },
        { header: 'Module', accessor: (p) => (typeof p === 'object' ? p.module : 'SYSTEM') },
        { header: 'Description', accessor: (p) => (typeof p === 'object' ? p.description || '—' : '—') },
      ],
      data: perms,
    });
  };

  // Staff list for currently viewed or edited role
  const currentlyAssignedStaff = useMemo(() => {
    if (routeModalMode === 'edit') {
      const idSet = new Set(roleEditForm.selectedEmployeeIds.map(String));
      return allUsers.filter((u) => idSet.has(String(u.id)));
    }
    return selectedRole ? getAssignedStaffForRole(selectedRole) : [];
  }, [routeModalMode, roleEditForm.selectedEmployeeIds, allUsers, selectedRole, getAssignedStaffForRole]);

  // Permissions list for currently viewed role
  const rolePermList = useMemo(() => {
    if (!selectedRole || !selectedRole.permissions) return [];
    return selectedRole.permissions.map((p) => (typeof p === 'object' ? p.name : p)).filter(Boolean);
  }, [selectedRole]);

  const filteredPermModalList = useMemo(() => {
    const query = permModalSearch.trim().toLowerCase();
    return rolePermList.filter((permName) => {
      if (!query) return true;
      const label = permissionLabel(permName).toLowerCase();
      const code = String(permName).toLowerCase();
      const meta = permissions.find((p) => (typeof p === 'object' ? p.name : p) === permName);
      const mod = (meta?.module || '').toLowerCase();
      return `${label} ${code} ${mod} ${meta?.description || ''}`.toLowerCase().includes(query);
    });
  }, [rolePermList, permModalSearch, permissions]);

  const permissionModalGroups = useMemo(() => {
    const groups = new Map();
    filteredPermModalList.forEach(name => {
      const meta = permissions.find(permission => (typeof permission === 'object' ? permission.name : permission) === name);
      const module = meta?.module || (name.includes('_') ? name.split('_')[0] : 'SYSTEM');
      if (!groups.has(module)) groups.set(module, []);
      groups.get(module).push({ name, description: meta?.description });
    });
    return [...groups];
  }, [filteredPermModalList, permissions]);

  const filteredStaffModalList = useMemo(() => {
    const query = staffModalSearch.trim().toLowerCase();
    return currentlyAssignedStaff.filter((staff) => {
      if (!query) return true;
      const name = (staff.fullName || '').toLowerCase();
      const username = (staff.username || '').toLowerCase();
      const code = (staff.employeeCode || staffCode(staff.id) || '').toLowerCase();
      const email = (staff.email || '').toLowerCase();
      return name.includes(query) || username.includes(query) || code.includes(query) || email.includes(query);
    });
  }, [currentlyAssignedStaff, staffModalSearch]);


  return (
    <div
      className="role-directory-page"
      style={{
        flex: 1,
        minHeight: 0,
        height: '100%',
        maxHeight: '100%',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        boxSizing: 'border-box',
        gap: '14px',
      }}
    >
      {!isWorkspaceActive && <>
      {/* Roles Directory Toolbar (Matching Delivery Routes page style) */}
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
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
        }}
      >
        {/* Left: Search Bar with New Employee Role button next to it */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: '300px', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '220px' }}>
            <SearchBar
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery('')}
              placeholder="Search employee roles by name, code, description, or assigned staff..."
              ariaLabel="Search employee roles"
            />
          </div>

          <button
            type="button"
            aria-disabled={!canCreateRole || undefined}
            onClick={() => guardAction(canCreateRole, { action: 'create a new employee role', moduleName: 'Employee Roles', permission: 'ROLE_CREATE' }, handleOpenCreateRoleView)}
            className={`erp-button erp-button-primary${!canCreateRole ? ' erp-action-restricted' : ''}`}
            aria-label="New Employee Role"
            title="New Employee Role"
            style={{
              height: '38px',
              padding: '0 16px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
              backgroundColor: '#0284c7',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              fontWeight: 600,
              fontSize: 'var(--erp-text-button)',
              transition: 'background-color 0.15s ease',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#0369a1')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#0284c7')}
          >
            <Plus size={17} /> New Employee Role
          </button>
        </div>

        {/* Right: Status Filter, Reset, Print & Refresh */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, flexWrap: 'wrap' }}>
          <FilterSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ width: '140px' }}
            title="Filter records by status"
            ariaLabel="Role status filter"
          >
            <option value="ALL">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </FilterSelect>



          <button
            type="button"
            onClick={handlePrintRolesReport}
            style={toolbarBtnStyle}
            title="Print Employee Roles Directory (A4)"
            aria-label="Print Employee Roles Directory (A4)"
          >
            <Printer size={15} />
          </button>

          <button
            type="button"
            onClick={() => fetchData({ manual: true })}
            disabled={loading || refreshing}
            style={toolbarBtnStyle}
            title="Refresh roles"
            aria-label="Refresh roles"
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = '#f8fafc';
              e.currentTarget.style.borderColor = '#94a3b8';
              e.currentTarget.style.color = '#0f172a';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = '#ffffff';
              e.currentTarget.style.borderColor = '#cbd5e1';
              e.currentTarget.style.color = '#334155';
            }}
          >
            <RefreshCw size={15} className={loading || refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      <div className={`role-directory-cards-scroll${!loading && filteredRoles.length === 0 ? ' role-directory-cards-scroll-empty' : ''}`} aria-label="Employee roles" aria-busy={loading || refreshing}>
        <div
          className={`role-directory-cards${!loading && filteredRoles.length === 0 ? ' role-directory-cards-empty' : ''}`}
          style={refreshing ? { opacity: 0.65, pointerEvents: 'none', transition: 'opacity 0.15s ease' } : { transition: 'opacity 0.15s ease' }}
        >
          {loading && roles.length === 0 ? (
            <div className="role-directory-empty" role="status">Loading employee roles...</div>
          ) : filteredRoles.length === 0 ? (
            <DirectoryEmptyState
              className="role-directory-empty-state"
              title={roles.length ? 'No Roles Match Your Filters' : 'No Roles Found'}
              description={roles.length ? 'Try a different search or clear the filters to see more employee roles.' : 'Click + New Employee Role to create an employee role.'}
            />
          ) : filteredRoles.map((role) => {
            const assignedStaff = getAssignedStaffForRole(role);
            const isSuperAdmin = ['ROLE_SUPER_ADMIN', 'SUPER_ADMIN'].includes(role.name);
            const dashboardLabels = getRoleDashboardLabels(role.permissions);
            const canChangeStatus = canEditRole && !isSuperAdmin;
            const showEditBtn = !isSuperAdmin;
            const showDeleteBtn = !isSuperAdmin;
            return (
              <article key={role.id} className="role-directory-card" onClick={() => handleOpenRoleView(role)}>
                <div className="role-card-header">
                  <div className="role-card-identity">
                    <h3><button type="button" className="role-directory-view" aria-label={`View permissions for ${role.name}`} onClick={(e) => { e.stopPropagation(); handleOpenRoleView(role); }}>{role.name}</button></h3>
                    <span className="role-card-code">{role.roleCode || ('ROL-' + String(role.id).padStart(3, '0'))}</span>
                  </div>
                  <div onClick={(e) => e.stopPropagation()}>
                    <StatusBadge status={roleStatus(role)} title={`Status: ${roleStatus(role)}${canChangeStatus ? ' · Click to change status' : ''}`} onClick={!isSuperAdmin ? () => handleRoleStatus(role, roleStatus(role) === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE') : undefined} />
                  </div>
                </div>
                <div className="role-card-counts">
                  <span><Users size={13} /> {assignedStaff.length} Staff</span>
                  <span><ShieldCheck size={13} /> {role.permissions?.length || 0} Permissions</span>
                  {dashboardLabels.length > 0 && (
                    <span className="role-card-dashboard-pill"><LayoutDashboard size={12} /> {dashboardLabels.join(' · ')}</span>
                  )}
                </div>
                <div className="role-card-footer">
                  <button type="button" className="role-directory-view" aria-label={`View role ${role.name}`} onClick={(e) => { e.stopPropagation(); handleOpenRoleView(role); }}>View Role Details →</button>
                  <div onClick={(e) => e.stopPropagation()}>
                      <div className="erp-row-actions grn-style-actions">
                        
                        {showEditBtn && <button type="button" className={`erp-table-icon-action${!canEditRole ? ' erp-action-restricted' : ''}`} aria-disabled={!canEditRole || undefined} title="Edit Role & Permissions" aria-label={`Edit role ${role.name}`} onClick={() => guardAction(canEditRole, { action: 'edit employee roles', moduleName: 'Employee Roles', permission: 'ROLE_EDIT' }, () => handleOpenEditModal(role))}><Edit2 size={13} /></button>}
                        <button type="button" className="erp-table-icon-action" title="Print Role Specification (A4)" aria-label="Print Role Specification (A4)" onClick={() => handlePrintSingleRole(role)}><Printer size={13} /></button>
                        {showDeleteBtn && (
                          <button
                            type="button"
                            className={`erp-table-icon-action${!canDeleteRole ? ' erp-action-restricted' : ''}`}
                            aria-disabled={!canDeleteRole || undefined}
                            data-tone="danger"
                            title="Delete Role"
                            aria-label={`Delete role ${role.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteRole(role);
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>

                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      </>}

      {/* ------------------------------------------------------------- */}
      {/* POPUP VIEW: RecordDetailsModal (Matching Employee Details Modal) */}
      {/* ------------------------------------------------------------- */}
      {routeModalMode === 'view' && selectedRole && !isCreatingRole && (
        <RecordDetailsModal
          label="Role details"
          title={selectedRole.name?.replace(/^ROLE_/, '') || selectedRole.name}
          subtitle={`Role · ${selectedRole.roleCode || ('ROL-' + String(selectedRole.id).padStart(3, '0'))}`}
          status={roleStatus(selectedRole)}
          symbol={
            <div
              className="onhold-review-symbol"
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '8px',
                background: '#e0f2fe',
                color: '#0284c7',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Shield size={20} />
            </div>
          }
          details={[
            ['Role code', selectedRole.roleCode || ('ROL-' + String(selectedRole.id).padStart(3, '0'))],
            ['Role name', selectedRole.name],
            [
              'Dashboards',
              (() => {
                const labels = getRoleDashboardLabels(selectedRole.permissions);
                return labels.length ? labels.map(l => `${l} Dashboard`).join(', ') : 'None assigned';
              })()
            ],
            [
              'Assigned staff',
              <button
                type="button"
                className="role-view-detail-btn"
                onClick={() => setShowAssignedStaffModal(true)}
                title="Click to view assigned staff members"
                aria-label={`View ${currentlyAssignedStaff.length} assigned staff`}
              >
                <Users size={13} />
                <span>{currentlyAssignedStaff.length} Employee{currentlyAssignedStaff.length === 1 ? '' : 's'}</span>
                <ExternalLink size={11} style={{ opacity: 0.75 }} />
              </button>
            ],
            [
              'Permissions',
              <button
                type="button"
                className="role-view-detail-btn"
                onClick={() => setShowRolePermissionsModal(true)}
                title="Click to view role permissions"
                aria-label={`View ${rolePermList.length} permissions`}
              >
                <Shield size={13} />
                <span>{rolePermList.length} Permission{rolePermList.length === 1 ? '' : 's'}</span>
                <ExternalLink size={11} style={{ opacity: 0.75 }} />
              </button>
            ],
            ['Status Reason:', selectedRole.statusReason || '—', true],
            ['Description', selectedRole.description || 'No role description specified.', true],
          ]}
          onClose={handleCloseRoleView}
          onPrint={() => handlePrintSingleRole(selectedRole)}
          printTitle="Print Role Specification (A4)"
          printAriaLabel="Print Role Specification"
          className="supplier-inspection supplier-floating-card role-view-dialog"
          actions={
            <RecordActions
              name="Role"
              status={roleStatus(selectedRole)}
              showStatusChange={roleStatus(selectedRole) !== 'DRAFT'}
              canManage={!['ROLE_SUPER_ADMIN', 'SUPER_ADMIN'].includes(selectedRole.name)}
              canEdit={canEditRole}
              canDelete={canDeleteRole}
              moduleName="Employee Roles"
              editPermission="ROLE_EDIT"
              deletePermission="ROLE_DELETE"
              compact={true}
              editAriaLabel="Edit Role & Permissions"
              onEdit={
                !['ROLE_SUPER_ADMIN', 'SUPER_ADMIN'].includes(selectedRole.name)
                  ? () => handleOpenEditModal(selectedRole)
                  : undefined
              }
              onStatusChange={(target) => handleRoleStatus(selectedRole, target)}
              onDelete={
                !['ROLE_SUPER_ADMIN', 'SUPER_ADMIN'].includes(selectedRole.name)
                  ? () => handleDeleteRole(selectedRole)
                  : undefined
              }
              className="master-details-management supplier-card-actions"
            />
          }
        />
      )}

      {/* ------------------------------------------------------------- */}
      {/* SUB-MODAL: Assigned Staff Popup */}
      {/* ------------------------------------------------------------- */}
      {showAssignedStaffModal && selectedRole && (
        <div
          className="modal-backdrop purchasing-no-shadows"
          style={{
            padding: '12px',
            zIndex: 1300,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(4px)',
          }}
          onClick={() => setShowAssignedStaffModal(false)}
        >
          <div
            className="glass-modal role-assigned-staff-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Assigned Staff Members"
            style={{
              width: 'min(776px, calc(100vw - 24px))',
              height: 'min(540px, calc(100vh - 40px))',
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 20px 35px -8px rgba(15, 23, 42, 0.25), 0 10px 15px -6px rgba(15, 23, 42, 0.1)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                setShowAssignedStaffModal(false);
              }
            }}
          >
            {/* Header */}
            <header
              style={{
                padding: '14px 20px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#ffffff',
                flexShrink: 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '6px',
                    backgroundColor: '#e0f2fe',
                    color: '#0284c7',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Users size={17} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: 'var(--erp-text-body, 14px)', fontWeight: 700, color: '#0f172a' }}>
                    Assigned Staff Members
                  </h3>
                  <p style={{ margin: 0, fontSize: 'var(--erp-text-caption, 12px)', color: '#64748b' }}>
                    Role: <strong>{selectedRole.name}</strong> ({selectedRole.roleCode || ('ROL-' + String(selectedRole.id).padStart(3, '0'))}) · {currentlyAssignedStaff.length} Total
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close assigned staff popup"
                onClick={() => setShowAssignedStaffModal(false)}
                style={{
                  border: '1px solid #e2e8f0',
                  backgroundColor: '#ffffff',
                  borderRadius: '6px',
                  width: '28px',
                  height: '28px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: '#64748b',
                }}
              >
                <X size={16} />
              </button>
            </header>

            {/* Filter Search */}
            {currentlyAssignedStaff.length > 3 && (
              <div style={{ padding: '8px 16px', borderBottom: '1px solid #f1f5f9', backgroundColor: '#f8fafc', flexShrink: 0 }}>
                <SearchBar
                  value={staffModalSearch}
                  onChange={(e) => setStaffModalSearch(e.target.value)}
                  onClear={() => setStaffModalSearch('')}
                  placeholder="Filter assigned staff by name, code, or email..."
                  ariaLabel="Filter assigned staff"
                />
              </div>
            )}

            {/* Table Content */}
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '12px 16px' }}>
              {filteredStaffModalList.length === 0 ? (
                <div style={{ padding: '36px 16px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
                  <Users size={28} style={{ margin: '0 auto 8px', color: '#cbd5e1' }} />
                  <p style={{ margin: 0, fontWeight: 500 }}>
                    {currentlyAssignedStaff.length === 0
                      ? 'No staff members are currently assigned to this role.'
                      : 'No assigned staff match your filter.'}
                  </p>
                </div>
              ) : (
                <div className="erp-table-frame" style={{ border: '1px solid #e2e8f0', borderRadius: '6px' }}>
                  <table className="erp-table" style={{ width: '100%', minWidth: '420px' }}>
                    <thead>
                      <tr>
                        <th className="erp-table-heading">Employee Code</th>
                        <th className="erp-table-heading">Full Name</th>
                        <th className="erp-table-heading">Email</th>
                        <th className="erp-table-heading">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredStaffModalList.map((staff) => (
                        <tr key={staff.id}>
                          <td className="erp-table-cell erp-table-code">{staff.employeeCode || staffCode(staff.id)}</td>
                          <td className="erp-table-cell" style={{ fontWeight: 600, color: '#0f172a' }}>
                            {staff.fullName || staff.username}
                          </td>
                          <td className="erp-table-cell" style={{ color: '#64748b' }}>{staff.email || '—'}</td>
                          <td className="erp-table-cell">
                            <StatusBadge status={staff.isActive !== false ? 'ACTIVE' : 'INACTIVE'} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Footer */}
            <footer
              style={{
                padding: '10px 16px',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: '#ffffff',
                flexShrink: 0,
              }}
            >
              <span style={{ fontSize: 'var(--erp-text-caption, 12px)', color: '#64748b', fontWeight: 500 }}>
                Showing {filteredStaffModalList.length} of {currentlyAssignedStaff.length} staff member{currentlyAssignedStaff.length === 1 ? '' : 's'}
              </span>
              <button
                type="button"
                className="btn btn-glass erp-button"
                onClick={() => setShowAssignedStaffModal(false)}
                style={{ padding: '6px 16px' }}
              >
                Close
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* SUB-MODAL: Role Permissions Popup (1 cm row per permission, separated and easy to read) */}
      {/* ------------------------------------------------------------- */}
      {showRolePermissionsModal && selectedRole && (
        <div
          className="modal-backdrop purchasing-no-shadows"
          style={{
            padding: '12px',
            zIndex: 1300,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(4px)',
          }}
          onClick={() => setShowRolePermissionsModal(false)}
        >
          <div
            className="glass-modal role-permissions-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Role Permissions"
            style={{
              width: 'min(816px, calc(100vw - 24px))',
              height: 'min(580px, calc(100vh - 40px))',
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 20px 35px -8px rgba(15, 23, 42, 0.25), 0 10px 15px -6px rgba(15, 23, 42, 0.1)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                setShowRolePermissionsModal(false);
              }
            }}
          >
            {/* Header */}
            <header
              style={{
                padding: '14px 20px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#ffffff',
                flexShrink: 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '6px',
                    backgroundColor: '#e0f2fe',
                    color: '#0284c7',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Shield size={17} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: 'var(--erp-text-body, 14px)', fontWeight: 700, color: '#0f172a' }}>
                    Role Permissions
                  </h3>
                  <p style={{ margin: 0, fontSize: 'var(--erp-text-caption, 12px)', color: '#64748b' }}>
                    Role: <strong>{selectedRole.name}</strong> ({selectedRole.roleCode || ('ROL-' + String(selectedRole.id).padStart(3, '0'))}) · {rolePermList.length} Total
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close permissions popup"
                onClick={() => setShowRolePermissionsModal(false)}
                style={{
                  border: '1px solid #e2e8f0',
                  backgroundColor: '#ffffff',
                  borderRadius: '6px',
                  width: '28px',
                  height: '28px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: '#64748b',
                }}
              >
                <X size={16} />
              </button>
            </header>

            {/* Filter Search */}
            {rolePermList.length > 0 && (
              <div style={{ padding: '8px 16px', borderBottom: '1px solid #f1f5f9', backgroundColor: '#f8fafc', flexShrink: 0 }}>
                <SearchBar
                  value={permModalSearch}
                  onChange={(e) => setPermModalSearch(e.target.value)}
                  onClear={() => setPermModalSearch('')}
                  placeholder="Filter permissions by module, code, or name..."
                  ariaLabel="Filter permissions"
                />
              </div>
            )}

            <div className="role-permission-popup-body">
              <div className="role-permission-groups">
                {permissionModalGroups.map(([module, items]) => (
                  <section key={module} className="role-permission-group" aria-label={`${moduleDisplayTitle(module)} permissions`}>
                    <header>
                      <div><h4>{moduleDisplayTitle(module)}</h4></div>
                      <span>{items.length} allowed</span>
                    </header>
                    <div className="role-permission-options">
                      {items.map(({ name, description }) => {
                        const badge = permissionActionTone(name);
                        const cardHeading = DASHBOARD_CARD_LABELS[name] || permissionLabel(name.startsWith(`${module}_`) ? name.slice(module.length + 1) : name);
                        return (
                        <div key={name} className="role-permission-option" data-selected="true" title={description || permissionLabel(name)}>
                          <span>
                            <span className="role-permission-card-heading">
                              <strong>{cardHeading}</strong>
                              {badge && <em className={`role-perm-badge role-perm-badge-${badge.tone}`}>{badge.label}</em>}
                            </span>
                            <small>{description || permissionLabel(name)}</small>
                          </span>
                          <span className="role-permission-tick"><Check size={18} aria-hidden="true" /></span>
                        </div>
                      );})}
                    </div>
                  </section>
                ))}
                {!permissionModalGroups.length && (
                  <div className="role-permission-empty">
                    <Shield size={28} aria-hidden="true" />
                    <p>{rolePermList.length === 0 ? 'No permissions are currently granted to this role.' : 'No permissions match your search.'}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <footer
              style={{
                padding: '10px 16px',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: '#ffffff',
                flexShrink: 0,
              }}
            >
              <span style={{ fontSize: 'var(--erp-text-caption, 12px)', color: '#64748b', fontWeight: 500 }}>
                Showing {filteredPermModalList.length} of {rolePermList.length} permission{rolePermList.length === 1 ? '' : 's'}
              </span>
              <button
                type="button"
                className="btn btn-glass erp-button"
                onClick={() => setShowRolePermissionsModal(false)}
                style={{ padding: '6px 16px' }}
              >
                Close
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* WORKSPACE & MODAL: Role Create (Full Page like New Invoice) / Edit Popup */}
      {/* ------------------------------------------------------------- */}
      {routeModalMode === 'edit' && (selectedRole || isCreatingRole) && (
        <div
          className="role-create-workspace-shell purchasing-no-shadows"
          style={{
            display: 'flex',
            flexDirection: 'column',
            width: '100%',
            height: '100%',
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
            boxSizing: 'border-box',
            padding: 0,
          }}
        >
          <div
            className="quotation-page grn-page role-create-workspace role-view-dialog onhold-editor onhold-invoice-workspace"
            role="region"
            aria-label={isCreatingRole ? 'Create Employee Role' : 'Edit Employee Role'}
            style={{
              width: '100%',
              height: '100%',
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              backgroundColor: '#ffffff',
              borderRadius: '10px',
              border: '1px solid #e2e8f0',
              boxShadow: 'none',
              boxSizing: 'border-box',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="quotation-page-content grn-page-content" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, minWidth: 0, overflow: 'hidden' }}>
              {/* Header matching Quotation New Page */}
              <div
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
                    <ShieldCheck size={20} />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <h2 className="erp-dialog-title" id={isCreatingRole ? 'onhold-role-title' : 'onhold-role-edit-title'} style={{ color: '#0f172a', margin: 0 }}>
                      {isCreatingRole
                        ? 'New Employee Role'
                        : `Update Employee Role: ${roleEditForm.name || selectedRole?.name}`}
                    </h2>
                      {!isCreatingRole && <StatusBadge status={roleEditForm.status || 'ACTIVE'} />}
                    </div>
                    <p style={{ fontSize: 'var(--erp-text-small)', lineHeight: 1.4, color: '#64748b', margin: '1px 0 0 0' }}>
                      {isCreatingRole
                        ? 'Define role specification and configure module permissions.'
                        : 'Manage role details, staff, and permissions.'}
                    </p>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    className="onhold-review-close"
                    aria-label="Close"
                    title="Close workstation"
                    onClick={handleCloseRoleView}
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

              {/* Workstation Body matching Quotation New Page 2-column layout */}
              <div className="quotation-form-body onhold-review-body" style={{ padding: '12px', overflow: 'hidden', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
                <div className="quotation-form-content" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden', gap: '12px' }}>
                  <div className="quotation-workspace role-workspace-grid">
                    {/* Left Workstation: Role Information Form */}
                    <div
                      className="quotation-entry role-details-inputs"
                      aria-label="Role Details"
                      style={{
                        padding: '8px 12px',
                        borderRadius: '10px',
                        background: '#f5f9ff',
                        border: '1px solid #dbeafe',
                        boxShadow: 'none',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                        overflowY: 'auto',
                        minHeight: 0,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          borderBottom: '1px solid #dbeafe',
                          paddingBottom: '4px',
                        }}
                      >
                        <span style={{ fontSize: 'var(--erp-text-caption)', fontWeight: 700, color: '#1e3a8a', letterSpacing: '0.04em' }}>
                          1. Role Information
                        </span>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <div className="role-field-col" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <label
                            htmlFor={isCreatingRole ? 'create-role-code' : 'edit-role-code'}
                            style={{
                              fontSize: 'var(--erp-text-caption)',
                              fontWeight: 600,
                              color: '#475569',
                            }}
                          >
                            Role Code
                          </label>
                          <div
                            id={isCreatingRole ? 'create-role-code' : 'edit-role-code'}
                            className="role-code-display input-glass erp-field"
                            aria-label="Role code"
                            style={{
                              width: '100%',
                              height: '36px',
                              padding: '0 10px',
                              border: '1px solid #cbd5e1',
                              borderRadius: '6px',
                              backgroundColor: '#f8fafc',
                              color: '#64748b',
                              fontFamily: 'monospace',
                              boxSizing: 'border-box',
                              fontSize: 'var(--erp-text-field)',
                              display: 'flex',
                              alignItems: 'center',
                            }}
                          >
                            {isCreatingRole ? 'Auto-generated when saved' : (roleEditForm.roleCode || selectedRole?.roleCode || '—')}
                          </div>
                        </div>

                        <div className="role-field-col" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <label
                            htmlFor={isCreatingRole ? 'create-role-name' : 'edit-role-name'}
                            style={{
                              fontSize: 'var(--erp-text-caption)',
                              fontWeight: 600,
                              color: '#475569',
                            }}
                          >
                            Role Name <span style={{ color: '#e11d48' }}>*</span>
                          </label>
                          <input
                            id={isCreatingRole ? 'create-role-name' : 'edit-role-name'}
                            className="erp-field input-glass"
                            type="text"
                            aria-label="Role name"
                            aria-required="true"
                            placeholder="e.g. WAREHOUSE_SUPERVISOR"
                            value={roleEditForm.name}
                            onChange={(e) => setRoleEditForm({ ...roleEditForm, name: e.target.value })}
                            style={{
                              width: '100%',
                              height: '36px',
                              padding: '0 10px',
                              border: '1px solid #cbd5e1',
                              borderRadius: '6px',
                              backgroundColor: '#ffffff',
                              color: '#0f172a',
                              boxSizing: 'border-box',
                              fontSize: 'var(--erp-text-field)',
                              fontWeight: 500,
                            }}
                          />
                        </div>

                        <div className="role-field-col" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <label
                            htmlFor={isCreatingRole ? 'create-role-description' : 'edit-role-description'}
                            style={{
                              fontSize: 'var(--erp-text-caption)',
                              fontWeight: 600,
                              color: '#475569',
                            }}
                          >
                            Description / Remarks
                          </label>
                          <textarea
                            id={isCreatingRole ? 'create-role-description' : 'edit-role-description'}
                            className="erp-field input-glass"
                            rows={1}
                            aria-label="Role remarks"
                            value={roleEditForm.description}
                            onChange={(e) => setRoleEditForm({ ...roleEditForm, description: e.target.value })}
                            style={{
                              width: '100%',
                              padding: '8px 10px',
                              border: '1px solid #cbd5e1',
                              borderRadius: '6px',
                              backgroundColor: '#ffffff',
                              color: '#0f172a',
                              boxSizing: 'border-box',
                              fontSize: 'var(--erp-text-field)',
                              fontWeight: 500,
                              resize: 'vertical',
                              height: '1.5in',
                              minHeight: '1.5in',
                            }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Right Workstation: Role Assignments (Staff & Permissions) */}
                    <div
                      className="quotation-items role-assignment-panel"
                      aria-label="Role Assignments"
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        backgroundColor: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        overflow: 'hidden',
                        flex: 1,
                        minHeight: 0,
                        padding: '12px 14px',
                      }}
                    >
                      <div
                        className="role-assignment-tabs"
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: '8px',
                          borderBottom: '1px solid #e2e8f0',
                          paddingBottom: '4px',
                          flexShrink: 0,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <button
                            type="button"
                            onClick={() => setEditTab('permissions')}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              padding: '8px 14px',
                              border: 'none',
                              borderBottom: `2px solid ${editTab === 'permissions' ? '#0284c7' : 'transparent'}`,
                              backgroundColor: 'transparent',
                              color: editTab === 'permissions' ? '#0284c7' : '#64748b',
                              fontWeight: editTab === 'permissions' ? 700 : 500,
                              fontSize: 'var(--erp-text-body, 13px)',
                              cursor: 'pointer',
                            }}
                          >
                            <ShieldCheck size={15} />
                            {isCreatingRole ? 'Configure Permissions' : `Assign Permissions (${roleEditForm.permissions.length})`}
                          </button>
                            <button
                              type="button"
                              onClick={() => setEditTab('staff')}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '8px 14px',
                                border: 'none',
                                borderBottom: `2px solid ${editTab === 'staff' ? '#0284c7' : 'transparent'}`,
                                backgroundColor: 'transparent',
                                color: editTab === 'staff' ? '#0284c7' : '#64748b',
                                fontWeight: editTab === 'staff' ? 700 : 500,
                                fontSize: 'var(--erp-text-body, 13px)',
                                cursor: 'pointer',
                              }}
                            >
                              <Users size={15} />
                              Assign Staff ({roleEditForm.selectedEmployeeIds.length})
                            </button>
                        </div>
                  <span className="role-workspace-permission-count" style={{ fontSize: 'var(--erp-text-body, 13px)', color: '#475569', fontWeight: 600, whiteSpace: 'nowrap', marginLeft: 'auto' }}>
                    {editTab === 'staff' ? 'Assigned staff: ' : 'Permissions: '}
                    <strong style={{ color: '#0284c7' }}>{editTab === 'staff' ? roleEditForm.selectedEmployeeIds.length : roleEditForm.permissions.length}</strong>
                  </span>



                      </div>

                      {/* Sub-tab: Staff */}
                      {editTab === 'staff' && (
                        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
                          <div ref={staffSearchRef} className="quotation-search-wrapper" style={{ marginBottom: '8px', flexShrink: 0 }}>
                            <SearchBar
                              className="role-permission-search"
                              ariaLabel="Search employees to assign to role"
                              placeholder="Search employee by name, code, or email to assign to role..."
                              value={inlineStaffSearch}
                              onChange={(event) => {
                                setInlineStaffSearch(event.target.value);
                                setIsInlineStaffSearchOpen(true);
                              }}
                              onFocus={() => setIsInlineStaffSearchOpen(true)}
                              onClear={() => setInlineStaffSearch('')}
                              style={{ flex: '0 0 auto', minWidth: 0, width: '100%' }}
                            />

                            {isInlineStaffSearchOpen && (
                              <div
                                style={{
                                  position: 'absolute',
                                  top: '100%',
                                  left: 0,
                                  right: 0,
                                  marginTop: '4px',
                                  backgroundColor: '#ffffff',
                                  border: '1px solid #cbd5e1',
                                  borderRadius: '8px',
                                  boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1)',
                                  zIndex: 50,
                                  maxHeight: '220px',
                                  overflowY: 'auto',
                                }}
                              >
                                {unassignedStaffCandidates.length === 0 ? (
                                  <div style={{ padding: '12px', textAlign: 'center', color: '#64748b', fontSize: 'var(--erp-text-caption)' }}>
                                    No matching unassigned staff found.
                                  </div>
                                ) : (
                                  unassignedStaffCandidates.map((staff) => (
                                    <div
                                      key={staff.id}
                                      className="role-candidate-item"
                                      data-candidate-staff-id={staff.id}
                                      onClick={() => handleAssignStaff(staff)}
                                      style={{
                                        padding: '10px 14px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        borderBottom: '1px solid #f1f5f9',
                                        cursor: 'pointer',
                                        transition: 'background-color 0.1s ease',
                                      }}
                                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f0f9ff')}
                                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#ffffff')}
                                    >
                                      <div>
                                        <div style={{ fontWeight: 600, color: '#0f172a', fontSize: 'var(--erp-text-body)' }}>
                                          {staff.fullName || staff.username}
                                        </div>
                                        <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b' }}>
                                          {staff.employeeCode || staffCode(staff.id)} {staff.email ? `· ${staff.email}` : ''}
                                        </div>
                                      </div>
                                      <span
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: '4px',
                                          fontSize: 'var(--erp-text-caption)',
                                          color: '#0284c7',
                                          fontWeight: 600,
                                        }}
                                      >
                                        <Plus size={13} /> Assign
                                      </span>
                                    </div>
                                  ))
                                )}
                              </div>
                            )}
                          </div>

                          <div className="quotation-table-scroll grn-table-scroll erp-table-scroll erp-table-frame" style={{ flex: 1, minHeight: 0 }}>
                            <table className="glass-table erp-table pos-cart-table" style={{ margin: 0, width: '100%' }}>
                              <thead>
                                <tr>
                                  <th className="erp-table-heading">Employee Code</th>
                                  <th className="erp-table-heading">Full Name</th>
                                  <th className="erp-table-heading">Email</th>
                                  <th className="erp-table-heading">Status</th>
                                  <th className="quotation-number grn-number erp-table-heading erp-table-actions">Action</th>
                                </tr>
                              </thead>
                              <tbody>
                                {currentlyAssignedStaff.length === 0 ? (
                                  <tr>
                                    <td colSpan="5" className="quotation-empty grn-empty erp-table-cell">
                                      <div className="quotation-empty-content">
                                        <span className="quotation-empty-icon" aria-hidden="true"><Users size={24}/></span>
                                        <strong>No Staff Members Assigned</strong>
                                        <p>Search for an employee above and click Assign to add them to this role.</p>
                                      </div>
                                    </td>
                                  </tr>
                                ) : (
                                  currentlyAssignedStaff.map((staff) => (
                                    <tr key={staff.id}>
                                      <td className="erp-table-cell erp-table-code">
                                        {staff.employeeCode || staffCode(staff.id)}
                                      </td>
                                      <td className="erp-table-cell" style={{ fontWeight: 600, color: '#0f172a' }}>
                                        {staff.fullName || staff.username}
                                      </td>
                                      <td className="erp-table-cell" style={{ color: '#64748b' }}>
                                        {staff.email || '—'}
                                      </td>
                                      <td className="erp-table-cell">
                                        <StatusBadge status={staff.isActive !== false ? 'ACTIVE' : 'INACTIVE'} />
                                      </td>
                                      <td className="quotation-number grn-number erp-table-cell erp-table-actions">
                                        <div className="quotation-row-actions grn-row-actions">
                                          <button
                                            type="button"
                                            className="erp-table-icon-action"
                                            data-tone="danger"
                                            title="Unassign from role"
                                            aria-label={`Unassign ${staff.fullName || staff.username}`}
                                            onClick={() => setStaffToUnassign(staff)}
                                          >
                                            <Trash2 size={13} />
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

                      {/* Sub-tab: Permissions */}
                      {(editTab === 'permissions') && (
                        <div className="role-permission-panel" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
                          <SearchBar
                            className="role-permission-search"
                            ariaLabel="Search role permissions"
                            placeholder="Search permissions or modules..."
                            value={permSearchQuery}
                            onChange={event=>setPermSearchQuery(event.target.value)}
                            onClear={()=>setPermSearchQuery('')}
                            style={{flex:'0 0 auto',minWidth:0,width:'100%'}}
                          />

                          <div className="role-permission-groups" style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
                            {visiblePermissionGroups.map(([mod, filtered]) => {
                              const names = filtered.map(p => typeof p === 'object' ? p.name : p);
                              const selected = names.filter(name => roleEditForm.permissions.includes(name)).length;
                              return (
                                <section key={mod} className={`role-permission-group${mod === 'DASHBOARD' ? ' role-permission-group-dashboard' : ''}`} aria-label={`${moduleDisplayTitle(mod)} permissions`}>
                                  <header>
                                    <div>
                                      <h4>{moduleDisplayTitle(mod)}</h4>
                                      <span>
                                        {mod === 'DASHBOARD'
                                          ? `${selected} of ${filtered.length} dashboard${filtered.length === 1 ? '' : 's'} assigned`
                                          : `${selected} of ${filtered.length} selected`}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      className="erp-button role-permission-select-all allocation-secondary"
                                      onClick={() => handleSelectAllInModule(filtered)}
                                      aria-label={`${selected === filtered.length ? 'Clear' : 'Select'} ${moduleDisplayTitle(mod)} permissions`}
                                    >
                                      <span className="role-permission-select-label">{selected === filtered.length ? 'Clear selection' : permSearchQuery.trim() ? 'Select results' : 'Select all'}</span>
                                    </button>
                                  </header>
                                  <div className="role-permission-options">
                                    {filtered.map(perm => {
                                      const name = typeof perm === 'object' ? perm.name : perm;
                                      const granted = roleEditForm.permissions.includes(name);
                                      const badge = permissionActionTone(name);
                                      const cardHeading = DASHBOARD_CARD_LABELS[name] || permissionLabel(name.startsWith(`${mod}_`) ? name.slice(mod.length + 1) : name);
                                      return (
                                        <button
                                          key={name}
                                          type="button"
                                          className="role-permission-option"
                                          data-selected={granted}
                                          aria-label={permissionLabel(name)}
                                          aria-pressed={granted}
                                          aria-describedby={`permission-help-${name}`}
                                          title={perm.description || permissionLabel(name)}
                                          onClick={() => handleTogglePermission(name)}
                                        >
                                          <span>
                                            <span className="role-permission-card-heading">
                                              <strong>{cardHeading}</strong>
                                              {badge && <em className={`role-perm-badge role-perm-badge-${badge.tone}`}>{badge.label}</em>}
                                            </span>
                                            <small id={`permission-help-${name}`}>{perm.description || `Allow ${permissionLabel(name).toLowerCase()}`}</small>
                                          </span>
                                          <span className="role-permission-tick" aria-hidden="true">{granted && <Check size={18} strokeWidth={2.5} />}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </section>
                              );
                            })}
                            {!visiblePermissionGroups.length && (
                              <div className="role-permission-empty">
                                <Search size={24} aria-hidden="true" />
                                <strong>No matching permissions</strong>
                                <p>Try a different page name or action.</p>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Workstation Footer Actions */}
                    <div
                      className="quotation-form-actions onhold-invoice-footer"
                      style={{
                        padding: '8px 0 0 0',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '12px',
                        flexWrap: 'wrap',
                        width: '100%',
                        minWidth: 0,
                        boxSizing: 'border-box',
                      }}
                    >
                      {/* Right: Action Buttons (Cancel, Save Draft, Create/Update Employee Role) */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginLeft: 'auto', flexShrink: 0 }}>
                        <button
                          type="button"
                          className="allocation-secondary quotation-cancel-btn"
                          onClick={handleCloseRoleView}
                        >
                          Cancel
                        </button>

                        <button
                          type="button"
                          className="allocation-secondary"
                          onClick={(e) => handleSubmit(e, true)}
                          disabled={saving}
                        >
                          Save Draft
                        </button>

                        <button
                          type="button"
                          className="allocation-primary"
                          onClick={(e) => handleSubmit(e, false)}
                          disabled={saving || !roleEditForm.name.trim()}
                        >
                          {saving ? (
                            <>
                              <RefreshCw size={14} className="animate-spin" /> Saving...
                            </>
                          ) : (
                            <>
                              <Check size={14} /> {isCreatingRole ? 'Create Employee Role' : 'Update Employee Role'}
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {staffToUnassign && (
        <div className="modal-backdrop purchasing-no-shadows purchasing-status-backdrop" style={{ padding: 12, zIndex: 2000 }}>
          <section className="glass-modal supplier-status-dialog supplier-status-deactivate" role="dialog" aria-modal="true" aria-label="Confirm remove assigned employee" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setStaffToUnassign(null); } }}>
            <header>
              <div className="purchasing-status-symbol"><Trash2 size={19} /></div>
              <h3>Remove assigned employee?</h3>
              <button type="button" aria-label="Close removal confirmation" onClick={() => setStaffToUnassign(null)}><X size={18} /></button>
            </header>
            <div className="purchasing-status-body">
              <strong>{staffToUnassign.fullName || staffToUnassign.username}</strong>
              <p className="purchasing-status-description">Remove this employee from the role’s assigned staff? The employee record will remain. Save the role to apply this change.</p>
            </div>
            <footer>
              <button type="button" className="btn btn-glass erp-button" autoFocus onClick={() => setStaffToUnassign(null)}>Cancel</button>
              <button type="button" className="supplier-status-confirm" onClick={() => { handleUnassignStaff(staffToUnassign.id); setStaffToUnassign(null); }}>Remove employee</button>
            </footer>
          </section>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deletingRole && (
        <RecordDeleteDialog
          record={deletingRole}
          label="Role"
          onClose={() => setDeletingRole(null)}
          onConfirm={confirmDeleteRole}
          busy={deleting}
        />
      )}

      {statusChangeDialog}
    </div>
  );
}
