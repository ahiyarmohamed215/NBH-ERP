import './EmployeeDialogs.css';
import './RolesView.css';
import '../components/ErpTables.css';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { roleApi, userApi, broadcastDataChange } from '../api/apiClient';
import { usePurchasingStatusChange } from '../hooks/usePurchasingStatusChange';
import { useDataSync } from '../hooks/useDataSync';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { canEditModule } from '../utils/permissionUtils';
import {
  ShieldCheck,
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
} from 'lucide-react';
import PurchaseInspectionModal from '../components/PurchaseInspectionModal';
import SearchBar from '../components/SearchBar';
import SalesTableEmptyState from '../components/SalesTableEmptyState';
import RecordDeleteDialog from '../components/RecordDeleteDialog';
import StatusBadge from '../components/StatusBadge';
import FilterSelect from '../components/FilterSelect';
import { printA4Report } from '../utils/printReport';
import { staffCode } from '../utils/staffCode';

export default function RolesView({ onRoleChange }) {
  const { user } = useAuth();
  const canEditRole = canEditModule(user, 'ROLE');
  const { addToast } = useToast();
  const { requestStatusChange, statusChangeDialog } = usePurchasingStatusChange();

  // Data states
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters & search on directory page
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Modal / Popup states (Matching Delivery Routes & Customer Groups)
  const [selectedRole, setSelectedRole] = useState(null);
  const [isCreatingRole, setIsCreatingRole] = useState(false);
  const [routeModalMode, setRouteModalMode] = useState('view'); // 'view' | 'edit'
  const [editTab, setEditTab] = useState('staff'); // 'staff' | 'permissions'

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
  const [staffSearchInRole, setStaffSearchInRole] = useState('');
  const [inlineStaffSearch, setInlineStaffSearch] = useState('');
  const [isInlineStaffSearchOpen, setIsInlineStaffSearchOpen] = useState(false);
  const [permSearchQuery, setPermSearchQuery] = useState('');

  // Delete & Save states
  const [saving, setSaving] = useState(false);
  const [deletingRole, setDeletingRole] = useState(null);
  const [deleting, setDeleting] = useState(false);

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

  // Fetch all initial data
  const fetchData = async () => {
    try {
      setLoading(true);
      const [rolesRes, permsRes, usersRes] = await Promise.allSettled([
        roleApi.getAll(),
        roleApi.getPermissions(),
        userApi.getAll({ params: { size: 1000 } }),
      ]);

      let loadedRoles = [];
      if (rolesRes.status === 'fulfilled') {
        loadedRoles = rolesRes.value?.data?.data || rolesRes.value?.data || [];
        setRoles(loadedRoles);
      }
      if (permsRes.status === 'fulfilled') {
        const perms = permsRes.value?.data?.data || permsRes.value?.data || [];
        setPermissions(perms);
      }
      if (usersRes.status === 'fulfilled') {
        const rawUsers = usersRes.value?.data?.content || usersRes.value?.data?.data || usersRes.value?.data || [];
        setAllUsers(Array.isArray(rawUsers) ? rawUsers : []);
      }

      setSelectedRole((prev) => {
        if (!prev) return null;
        return loadedRoles.find((r) => String(r.id) === String(prev.id)) || prev;
      });
    } catch (err) {
      addToast(err.message || 'Failed to load roles, permissions and staff', 'error');
    } finally {
      setLoading(false);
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

    const idSet = new Set((role.employeeIds || []).map(String));

    return allUsers.filter((u) => {
      if (idSet.has(String(u.id))) return true;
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
    setStaffSearchInRole('');
    setPermSearchQuery('');

    const assigned = getAssignedStaffForRole(role);
    const assignedIds = Array.from(new Set([
      ...(role.employeeIds || []).map(String),
      ...assigned.map((u) => String(u.id)),
    ]));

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

  // Open Edit Popup Modal
  const handleOpenEditModal = (role) => {
    if (['ROLE_SUPER_ADMIN', 'SUPER_ADMIN'].includes(role.name)) {
      addToast('The Super Administrator system role is protected and cannot be modified.', 'warning');
      return;
    }
    handleOpenRoleView(role);
    setRouteModalMode('edit');
    setEditTab('staff');
  };

  // Open Create Popup Modal
  const handleOpenCreateRoleView = () => {
    setSelectedRole(null);
    setIsCreatingRole(true);
    setRouteModalMode('edit');
    setEditTab('staff');
    setStaffSearchInRole('');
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
  };

  const handleCloseRoleView = () => {
    setSelectedRole(null);
    setIsCreatingRole(false);
    setRouteModalMode('view');
    setInlineStaffSearch('');
    setIsInlineStaffSearchOpen(false);
    setStaffSearchInRole('');
    setPermSearchQuery('');
  };

  // Status change handler with reason confirmation popup
  const handleRoleStatus = (role, target) => {
    if (['ROLE_SUPER_ADMIN', 'SUPER_ADMIN'].includes(role.name)) return;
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
    const assigned = getAssignedStaffForRole(role);
    if (assigned.length > 0) {
      addToast(`Cannot delete role: ${assigned.length} staff member(s) are currently assigned to this role. Reassign them first.`, 'warning');
      return;
    }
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

  // Toggle permission in edit form
  const handleTogglePermission = (permName) => {
    setRoleEditForm((prev) => {
      const exists = prev.permissions.includes(permName);
      if (exists) {
        return { ...prev, permissions: prev.permissions.filter((p) => p !== permName) };
      } else {
        return { ...prev, permissions: [...prev.permissions, permName] };
      }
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
      if (selectedSet.has(String(u.id))) return false;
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
    if (isCreatingRole && !canEditRole) {
      addToast('Permission denied: Only authorized administrators can create roles.', 'error');
      return;
    }
    if (!isCreatingRole && !canEditRole) {
      addToast('Permission denied: Only authorized administrators can edit roles.', 'error');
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
        roleCode: roleEditForm.roleCode?.trim() || undefined,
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
        if (created && created.id) {
          handleOpenRoleView(created);
        } else {
          handleCloseRoleView();
        }
      } else if (selectedRole) {
        const response = await roleApi.update(selectedRole.id, payload);
        const updated = response.data?.data || response.data;
        addToast('Role updated successfully', 'success');
        broadcastDataChange('roles');
        broadcastDataChange('users');
        onRoleChange?.();
        await fetchData();
        setRouteModalMode('view');
        if (updated && updated.id) {
          setSelectedRole(updated);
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

  const filteredCurrentlyAssignedStaff = useMemo(() => {
    const q = staffSearchInRole.trim().toLowerCase();
    if (!q) return currentlyAssignedStaff;
    return currentlyAssignedStaff.filter((u) => {
      const name = (u.fullName || '').toLowerCase();
      const code = (u.employeeCode || staffCode(u.id) || '').toLowerCase();
      const email = (u.email || '').toLowerCase();
      const phone = (u.phone || '').toLowerCase();
      return name.includes(q) || code.includes(q) || email.includes(q) || phone.includes(q);
    });
  }, [currentlyAssignedStaff, staffSearchInRole]);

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
            disabled={!canEditRole}
            type="button"
            onClick={handleOpenCreateRoleView}
            className="btn btn-primary erp-button erp-button-primary"
            aria-label="New Employee Role"
            title="New Employee Role"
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

          {(statusFilter !== 'ALL' || searchQuery) && (
            <button
              className="erp-button"
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setSearchQuery('');
              }}
              style={{
                height: '38px',
                padding: '0 12px',
                border: '1px solid #e2e8f0',
                backgroundColor: '#f1f5f9',
                color: '#64748b',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                boxSizing: 'border-box',
              }}
              title="Reset all filters to default"
            >
              <X size={13} /> Reset
            </button>
          )}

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
            onClick={fetchData}
            disabled={loading}
            style={toolbarBtnStyle}
            title="Refresh roles"
            aria-label="Refresh roles"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      <div className="erp-table-frame erp-table-scroll role-directory-table">
        <table className="erp-table">
          <thead>
            <tr>
              {['Role code', 'Role', 'Description', 'Staff', 'Permissions', 'Status', 'Actions'].map((label) => (
                <th key={label} className={`erp-table-heading${label === 'Actions' ? ' erp-table-actions' : ''}`}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && roles.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>
                  Loading employee roles...
                </td>
              </tr>
            ) : filteredRoles.length === 0 ? (
              <SalesTableEmptyState
                colSpan="7"
                title={roles.length ? 'No Roles Match Your Filters' : 'No Roles Found'}
                description={
                  roles.length
                    ? 'Try a different search or clear the filters to see more employee roles.'
                    : 'Click + New Employee Role to create an employee role.'
                }
              />
            ) : (
              filteredRoles.map((role) => {
                const assignedStaff = getAssignedStaffForRole(role);
                const protectedRole = ['ROLE_SUPER_ADMIN', 'SUPER_ADMIN', 'ROLE_ADMIN'].includes(role.name);
                const canChangeStatus = canEditRole && !['ROLE_SUPER_ADMIN', 'SUPER_ADMIN'].includes(role.name);
                return (
                  <tr
                    key={role.id}
                    onClick={() => handleOpenRoleView(role)}
                    style={{
                      borderBottom: '1px solid #f1f5f9',
                      cursor: 'pointer',
                      transition: 'background-color 0.1s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    title="Click row to view employee role"
                  >
                    <td className="erp-table-cell erp-table-code" style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>
                      {role.roleCode || ('ROL-' + String(role.id).padStart(3, '0'))}
                    </td>
                    <td className="erp-table-cell">
                      <button
                        type="button"
                        className="role-directory-view"
                        aria-label={`View permissions for ${role.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenRoleView(role);
                        }}
                      >
                        {role.name}
                      </button>
                    </td>
                    <td className="erp-table-cell role-directory-description">{role.description || '—'}</td>
                    <td className="erp-table-cell">{assignedStaff.length}</td>
                    <td className="erp-table-cell">{role.permissions?.length || 0}</td>
                    <td className="erp-table-cell" onClick={(e) => e.stopPropagation()}>
                      <StatusBadge
                        status={roleStatus(role)}
                        title={`Status: ${roleStatus(role)}${canChangeStatus ? ' · Click to change status' : ''}`}
                        onClick={canChangeStatus ? () => handleRoleStatus(role, roleStatus(role) === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE') : undefined}
                      />
                    </td>
                    <td className="erp-table-cell erp-table-actions" onClick={(e) => e.stopPropagation()}>
                      <div className="erp-row-actions">
                        <button type="button" className="erp-table-icon-action" title="View role" aria-label={`View role ${role.name}`} onClick={() => handleOpenRoleView(role)}><Eye size={13} /></button>
                        {canEditRole && <button type="button" className="erp-table-icon-action" title="Edit Role & Permissions" aria-label={`Edit role ${role.name}`} onClick={() => handleOpenEditModal(role)}><Edit2 size={13} /></button>}
                        <button type="button" className="erp-table-icon-action" title="Print Role Specification (A4)" aria-label="Print Role Specification (A4)" onClick={() => handlePrintSingleRole(role)}><Printer size={13} /></button>
                        {canEditRole && !protectedRole && <button type="button" className="erp-table-icon-action" data-tone="danger" title={assignedStaff.length ? 'Reassign staff before deleting this role' : 'Delete role'} aria-label={`Delete ${role.name}`} disabled={assignedStaff.length > 0} onClick={() => handleDeleteRole(role)}><Trash2 size={13} /></button>}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* POPUP VIEW: PurchaseInspectionModal (Matching Delivery Route) */}
      {/* ------------------------------------------------------------- */}
      {routeModalMode === 'view' && selectedRole && !isCreatingRole && (
        <PurchaseInspectionModal
          type="Role"
          number={selectedRole.name}
          status={roleStatus(selectedRole)}
          rows={currentlyAssignedStaff}
          columns={[
            { label: 'Employee code', value: (row) => row.employeeCode || staffCode(row.id) || '—' },
            { label: 'Employee name', value: (row) => row.fullName || row.username || '—' },
            { label: 'Email', value: (row) => row.email || '—' },
            { label: 'Phone', value: (row) => row.phone || '—' },
            {
              label: 'Status',
              value: (row) => (row.isActive !== false ? 'Active' : 'Inactive'),
              render: (row) => <StatusBadge status={row.isActive !== false ? 'ACTIVE' : 'INACTIVE'} />,
            },
          ]}
          tableToolbar
          tableSearchPlaceholder="Search employee code, name, email..."
          tableSearchLabel="Search role employees"
          tablePrintAriaLabel="Print Role Specification"
          emptyMessage="No matching employees assigned to this role."
          onPrint={() => handlePrintSingleRole(selectedRole)}
          onClose={handleCloseRoleView}
          ariaLabel="Employee Role Details"
          className="customer-group-dialog role-view-dialog"
          style={{ maxWidth: '1040px' }}
          detailsPosition="header"
          details={[
            { label: 'Role code', value: selectedRole.roleCode || ('ROL-' + String(selectedRole.id).padStart(3, '0')), icon: Shield },
            { label: 'Assigned staff', value: `${currentlyAssignedStaff.length} Employee${currentlyAssignedStaff.length === 1 ? '' : 's'}`, icon: Users },
            { label: 'Permissions granted', value: `${(selectedRole.permissions || []).length} Permissions`, icon: ShieldCheck },
            ...(selectedRole.statusReason ? [{ label: 'Status Reason:', value: selectedRole.statusReason, wide: true, icon: AlertCircle }] : []),
            { label: 'Description', value: selectedRole.description || 'No role description specified.', wide: true, icon: MessageSquare },
          ]}
          detailActions={[
            ...(canEditRole
              ? [
                  {
                    label: 'Edit Employee Role',
                    ariaLabel: 'Edit Role & Permissions',
                    icon: Edit2,
                    onClick: () => handleOpenEditModal(selectedRole),
                  },
                  {
                    label: roleStatus(selectedRole) !== 'INACTIVE' ? 'Deactivate Role' : 'Reactivate Role',
                    ariaLabel: roleStatus(selectedRole) !== 'INACTIVE' ? 'Deactivate Role' : 'Reactivate Role',
                    icon: roleStatus(selectedRole) !== 'INACTIVE' ? Ban : CheckCircle,
                    tone: roleStatus(selectedRole) !== 'INACTIVE' ? 'warning' : 'success',
                    onClick: () => handleRoleStatus(selectedRole, roleStatus(selectedRole) !== 'INACTIVE' ? 'INACTIVE' : 'ACTIVE'),
                  },
                  ...(!['ROLE_SUPER_ADMIN', 'SUPER_ADMIN'].includes(selectedRole.name)
                    ? [
                        {
                          label: 'Delete Role',
                          ariaLabel: 'Delete role',
                          icon: Trash2,
                          tone: 'danger',
                          onClick: () => handleDeleteRole(selectedRole),
                        },
                      ]
                    : []),
                ]
              : []),
          ]}
          footer={
            <div
              className="purchase-inspection-footer-bar"
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                padding: '12px 24px',
                borderTop: '1px solid #edf0f4',
                background: '#fff',
              }}
            >
              <button
                type="button"
                className="btn btn-glass erp-button"
                onClick={handleCloseRoleView}
                style={{
                  padding: '8px 18px',
                  border: '1px solid #e2e8f0',
                  background: '#fff',
                  color: '#475569',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontWeight: 500,
                  fontSize: 'var(--erp-text-body, 13px)',
                }}
              >
                Close
              </button>
            </div>
          }
        />
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: Role Create / Edit Popup (Matching Delivery Route Edit) */}
      {/* ------------------------------------------------------------- */}
      {routeModalMode === 'edit' && (selectedRole || isCreatingRole) && (
        <div
          className="modal-backdrop"
          style={{ padding: '12px', zIndex: 1100, overflowY: 'auto' }}
        >
          <div
            className="glass-modal customer-group-dialog role-view-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={isCreatingRole ? 'Create Employee Role' : 'Employee Role Details'}
            style={{
              width: '100%',
              maxWidth: '1040px',
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 20px 35px -8px rgba(15, 23, 42, 0.2), 0 10px 15px -6px rgba(15, 23, 42, 0.08)',
              height: 'min(640px, 86vh)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '14px 22px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: '#ffffff',
                flexShrink: 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <h3 style={{ margin: 0, fontSize: 'var(--erp-text-section)', fontWeight: 700, color: '#0f172a' }}>
                  {isCreatingRole ? 'Create Employee Role' : `Update Employee Role: ${roleEditForm.name || selectedRole?.name}`}
                </h3>
                <span
                  style={{
                    fontSize: 'var(--erp-text-caption)',
                    fontWeight: 600,
                    backgroundColor: '#f0f9ff',
                    color: '#0284c7',
                    border: '1px solid #bae6fd',
                    padding: '2px 8px',
                    borderRadius: '9999px',
                  }}
                >
                  {roleEditForm.selectedEmployeeIds.length} Assigned Staff
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {selectedRole && (
                  <button
                    className="erp-button"
                    type="button"
                    onClick={() => setRouteModalMode('view')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '5px 12px',
                      border: '1px solid #e2e8f0',
                      backgroundColor: '#ffffff',
                      color: '#475569',
                      cursor: 'pointer',
                    }}
                  >
                    <ArrowLeft size={13} /> Back to View
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCloseRoleView}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#64748b',
                    padding: '4px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  title="Close"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Modal Body: Split 2-Column Layout */}
            <div
              className="customer-group-dialog-body"
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(280px, 340px) 1fr',
                gap: '20px',
                padding: '18px 22px',
                overflow: 'hidden',
                flex: 1,
                minHeight: 0,
              }}
            >
              {/* Left Column: Role Details Form Fields */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                  overflowY: 'auto',
                }}
              >
                <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '16px' }}>
                  <div style={{ fontWeight: 700, fontSize: 'var(--erp-text-button)', color: '#0f172a', marginBottom: '14px' }}>
                    Role Specification
                  </div>

                  {/* Role Name Input */}
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ display: 'block', fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>
                      Role Name *
                    </label>
                    <input
                      className="erp-field"
                      type="text"
                      placeholder="e.g. WAREHOUSE_SUPERVISOR"
                      value={roleEditForm.name}
                      onChange={(e) => setRoleEditForm({ ...roleEditForm, name: e.target.value })}
                      disabled={selectedRole && selectedRole.name === 'ROLE_ADMIN'}
                      style={{
                        width: '100%',
                        height: '34px',
                        padding: '0 12px',
                        border: '1px solid #e2e8f0',
                        backgroundColor: selectedRole && selectedRole.name === 'ROLE_ADMIN' ? '#f1f5f9' : '#ffffff',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  {/* Role Code Input */}
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ display: 'block', fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>
                      Role Code
                    </label>
                    <input
                      className="erp-field"
                      type="text"
                      placeholder="e.g. ROL-005 (auto-generated if empty)"
                      value={roleEditForm.roleCode}
                      onChange={(e) => setRoleEditForm({ ...roleEditForm, roleCode: e.target.value })}
                      style={{
                        width: '100%',
                        height: '34px',
                        padding: '0 12px',
                        border: '1px solid #e2e8f0',
                        backgroundColor: '#ffffff',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  {/* Status Dropdown */}
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ display: 'block', fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>
                      Status
                    </label>
                    <FilterSelect
                      value={roleEditForm.status}
                      onChange={(e) => setRoleEditForm({ ...roleEditForm, status: e.target.value })}
                      style={{ width: '100%' }}
                    >
                      <option value="ACTIVE">Active</option>
                      <option value="INACTIVE">Inactive</option>
                      <option value="DRAFT">Draft</option>
                    </FilterSelect>
                  </div>

                  {/* Description Textarea */}
                  <div>
                    <label style={{ display: 'block', fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>
                      Description / Notes
                    </label>
                    <textarea
                      className="erp-field"
                      rows="4"
                      placeholder="e.g. Responsible for dispatch verification, branch stock management, and gate pass approvals."
                      value={roleEditForm.description}
                      onChange={(e) => setRoleEditForm({ ...roleEditForm, description: e.target.value })}
                      style={{
                        width: '100%',
                        padding: '8px 12px',
                        border: '1px solid #e2e8f0',
                        backgroundColor: '#ffffff',
                        boxSizing: 'border-box',
                        resize: 'vertical',
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Right Column: Assign Staff & Assign Permissions */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  overflow: 'hidden',
                  flex: 1,
                  minHeight: 0,
                }}
              >
                {/* Sub-tabs */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    borderBottom: '1px solid #e2e8f0',
                    backgroundColor: '#f8fafc',
                    padding: '0 16px',
                    flexShrink: 0,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setEditTab('staff')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '12px 16px',
                      border: 'none',
                      borderBottom: `2px solid ${editTab === 'staff' ? '#0284c7' : 'transparent'}`,
                      backgroundColor: 'transparent',
                      color: editTab === 'staff' ? '#0284c7' : '#64748b',
                      fontWeight: editTab === 'staff' ? 700 : 500,
                      fontSize: 'var(--erp-text-body)',
                      cursor: 'pointer',
                    }}
                  >
                    <Users size={15} />
                    Assign Staff ({roleEditForm.selectedEmployeeIds.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditTab('permissions')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '12px 16px',
                      border: 'none',
                      borderBottom: `2px solid ${editTab === 'permissions' ? '#0284c7' : 'transparent'}`,
                      backgroundColor: 'transparent',
                      color: editTab === 'permissions' ? '#0284c7' : '#64748b',
                      fontWeight: editTab === 'permissions' ? 700 : 500,
                      fontSize: 'var(--erp-text-body)',
                      cursor: 'pointer',
                    }}
                  >
                    <ShieldCheck size={15} />
                    Assign Permissions ({roleEditForm.permissions.length})
                  </button>
                </div>

                {/* Sub-tab 1: Assign Staff */}
                {editTab === 'staff' && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      flex: 1,
                      minHeight: 0,
                      padding: '16px',
                      overflow: 'hidden',
                    }}
                  >
                    {/* Live search autocomplete */}
                    <div ref={staffSearchRef} style={{ position: 'relative', marginBottom: '14px', flexShrink: 0 }}>
                      <div style={{ position: 'relative' }}>
                        <Search
                          size={16}
                          style={{ position: 'absolute', left: '12px', top: '10px', color: '#94a3b8', pointerEvents: 'none' }}
                        />
                        <input
                          className="erp-field"
                          type="text"
                          aria-label="Search employees to assign to role"
                          placeholder="Search employee by name, code, or email to assign to role..."
                          value={inlineStaffSearch}
                          onChange={(e) => {
                            setInlineStaffSearch(e.target.value);
                            setIsInlineStaffSearchOpen(true);
                          }}
                          onFocus={() => setIsInlineStaffSearchOpen(true)}
                          style={{
                            width: '100%',
                            height: '36px',
                            padding: '0 32px 0 36px',
                            border: '1px solid #cbd5e1',
                            borderRadius: '6px',
                            boxSizing: 'border-box',
                          }}
                        />
                        {inlineStaffSearch && (
                          <button
                            type="button"
                            onClick={() => setInlineStaffSearch('')}
                            style={{
                              position: 'absolute',
                              right: '10px',
                              top: '10px',
                              background: 'transparent',
                              border: 'none',
                              cursor: 'pointer',
                              color: '#94a3b8',
                              padding: '2px',
                            }}
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>

                      {/* Dropdown list */}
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

                    {/* Filter assigned staff */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexShrink: 0 }}>
                      <div style={{ position: 'relative', width: '240px' }}>
                        <Search
                          size={14}
                          style={{ position: 'absolute', left: '10px', top: '9px', color: '#94a3b8', pointerEvents: 'none' }}
                        />
                        <input
                          className="erp-field"
                          type="text"
                          placeholder="Filter assigned staff..."
                          value={staffSearchInRole}
                          onChange={(e) => setStaffSearchInRole(e.target.value)}
                          style={{
                            width: '100%',
                            height: '32px',
                            padding: '0 24px 0 32px',
                            fontSize: 'var(--erp-text-caption)',
                            border: '1px solid #e2e8f0',
                            borderRadius: '6px',
                            boxSizing: 'border-box',
                          }}
                        />
                      </div>

                      <span style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', fontWeight: 600 }}>
                        Showing {filteredCurrentlyAssignedStaff.length} of {currentlyAssignedStaff.length} staff
                      </span>
                    </div>

                    {/* Table */}
                    <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
                      {filteredCurrentlyAssignedStaff.length === 0 ? (
                        <div style={{ padding: '36px 16px', textAlign: 'center', color: '#64748b' }}>
                          <Users size={32} style={{ margin: '0 auto 8px', color: '#cbd5e1' }} />
                          <p style={{ margin: '0 0 6px 0', fontWeight: 600, color: '#334155' }}>
                            No staff members assigned.
                          </p>
                          <p style={{ margin: 0, fontSize: 'var(--erp-text-caption)' }}>
                            Use the search bar above to assign employees to this role.
                          </p>
                        </div>
                      ) : (
                        <table className="erp-table">
                          <thead>
                            <tr>
                              <th className="erp-table-heading">Employee Code</th>
                              <th className="erp-table-heading">Full Name</th>
                              <th className="erp-table-heading">Email</th>
                              <th className="erp-table-heading">Status</th>
                              <th className="erp-table-heading erp-table-actions">Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredCurrentlyAssignedStaff.map((staff) => (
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
                                <td className="erp-table-cell erp-table-actions">
                                  <button
                                    type="button"
                                    className="erp-table-icon-action"
                                    data-tone="danger"
                                    title="Unassign from role"
                                    aria-label={`Unassign ${staff.fullName || staff.username}`}
                                    onClick={() => handleUnassignStaff(staff.id)}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                )}

                {/* Sub-tab 2: Assign Permissions */}
                {editTab === 'permissions' && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      flex: 1,
                      minHeight: 0,
                      padding: '16px',
                      overflowY: 'auto',
                    }}
                  >
                    {/* Search Permissions */}
                    <div style={{ marginBottom: '14px', position: 'relative', flexShrink: 0 }}>
                      <Search
                        size={15}
                        style={{ position: 'absolute', left: '10px', top: '9px', color: '#94a3b8', pointerEvents: 'none' }}
                      />
                      <input
                        className="erp-field"
                        type="text"
                        placeholder="Search permissions by name, description, or module..."
                        value={permSearchQuery}
                        onChange={(e) => setPermSearchQuery(e.target.value)}
                        style={{
                          width: '100%',
                          height: '32px',
                          padding: '0 24px 0 32px',
                          fontSize: 'var(--erp-text-caption)',
                          border: '1px solid #cbd5e1',
                          borderRadius: '6px',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                      {Object.entries(permissionsByModule).map(([mod, perms]) => {
                        const q = permSearchQuery.trim().toLowerCase();
                        const filteredPerms = perms.filter((p) => {
                          if (!q) return true;
                          const name = (typeof p === 'object' ? p.name : p).toLowerCase();
                          const desc = (typeof p === 'object' ? p.description || '' : '').toLowerCase();
                          return name.includes(q) || desc.includes(q) || mod.toLowerCase().includes(q);
                        });

                        if (filteredPerms.length === 0) return null;

                        const allModulePermNames = filteredPerms.map((p) => (typeof p === 'object' ? p.name : p));
                        const areAllSelected = allModulePermNames.every((pName) =>
                          roleEditForm.permissions.includes(pName)
                        );

                        return (
                          <div
                            key={mod}
                            style={{
                              backgroundColor: '#f8fafc',
                              border: '1px solid #e2e8f0',
                              borderRadius: '8px',
                              overflow: 'hidden',
                            }}
                          >
                            <div
                              style={{
                                padding: '10px 14px',
                                backgroundColor: '#f1f5f9',
                                borderBottom: '1px solid #e2e8f0',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                              }}
                            >
                              <div style={{ fontWeight: 700, color: '#0f172a', fontSize: 'var(--erp-text-body)' }}>
                                {mod} MODULE ({filteredPerms.length})
                              </div>

                              <button
                                type="button"
                                onClick={() => handleSelectAllInModule(filteredPerms)}
                                style={{
                                  border: 'none',
                                  background: 'transparent',
                                  color: '#0284c7',
                                  fontSize: 'var(--erp-text-caption)',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                {areAllSelected ? 'Deselect All' : 'Select All'}
                              </button>
                            </div>

                            <div style={{ padding: '10px 14px', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '8px' }}>
                              {filteredPerms.map((perm) => {
                                const pName = typeof perm === 'object' ? perm.name : perm;
                                const isGranted = roleEditForm.permissions.includes(pName);

                                return (
                                  <label
                                    key={pName}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'flex-start',
                                      gap: '8px',
                                      padding: '8px 10px',
                                      backgroundColor: isGranted ? '#f0f9ff' : '#ffffff',
                                      border: `1px solid ${isGranted ? '#bae6fd' : '#e2e8f0'}`,
                                      borderRadius: '6px',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={isGranted}
                                      onChange={() => handleTogglePermission(pName)}
                                      style={{ marginTop: '3px' }}
                                    />
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                      <div style={{ fontSize: 'var(--erp-text-caption)', fontWeight: 700, color: '#0f172a' }}>
                                        {pName}
                                      </div>
                                      {typeof perm === 'object' && perm.description && (
                                        <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                                          {perm.description}
                                        </div>
                                      )}
                                    </div>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: '12px 22px',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: '#ffffff',
                flexShrink: 0,
              }}
            >
              <button
                className="erp-button"
                type="button"
                onClick={() => {
                  if (selectedRole) {
                    setRouteModalMode('view');
                  } else {
                    handleCloseRoleView();
                  }
                }}
                style={{
                  padding: '8px 18px',
                  border: '1px solid #e2e8f0',
                  backgroundColor: '#ffffff',
                  color: '#475569',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {isCreatingRole && (
                  <button
                    className="erp-button"
                    type="button"
                    onClick={(e) => handleSubmit(e, true)}
                    disabled={saving}
                    style={{
                      padding: '8px 18px',
                      border: '1px solid #cbd5e1',
                      backgroundColor: '#ffffff',
                      color: '#334155',
                      cursor: 'pointer',
                      fontWeight: 600,
                    }}
                  >
                    Save as Draft
                  </button>
                )}

                <button
                  className="erp-button erp-button-primary"
                  type="button"
                  onClick={(e) => handleSubmit(e, false)}
                  disabled={saving}
                  style={{
                    padding: '8px 20px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    cursor: 'pointer',
                    fontWeight: 600,
                  }}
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
