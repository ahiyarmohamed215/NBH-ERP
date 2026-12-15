import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import NoPermissionDialog from '../components/NoPermissionDialog';

const PermissionGuardContext = createContext(null);

export function PermissionGuardProvider({ children }) {
  const [dialogState, setDialogState] = useState({
    open: false,
    title: 'No Permission',
    message: '',
    action: '',
    moduleName: '',
    permission: '',
  });

  const showNoPermission = useCallback((options = {}) => {
    setDialogState({
      open: true,
      title: options.title || 'No Permission',
      message: options.message || '',
      action: options.action || '',
      moduleName: options.moduleName || options.module || '',
      permission: options.permission || '',
    });
  }, []);

  const closeNoPermission = useCallback(() => {
    setDialogState((prev) => (prev.open ? { ...prev, open: false } : prev));
  }, []);

  const guardAction = useCallback(
    (allowed, options, callback) => {
      if (allowed) {
        return typeof callback === 'function' ? callback() : true;
      }
      showNoPermission(options);
      return false;
    },
    [showNoPermission]
  );

  const value = useMemo(
    () => ({ showNoPermission, closeNoPermission, guardAction }),
    [showNoPermission, closeNoPermission, guardAction]
  );

  return (
    <PermissionGuardContext.Provider value={value}>
      {children}
      <NoPermissionDialog
        open={dialogState.open}
        title={dialogState.title}
        message={dialogState.message}
        action={dialogState.action}
        moduleName={dialogState.moduleName}
        permission={dialogState.permission}
        onClose={closeNoPermission}
      />
    </PermissionGuardContext.Provider>
  );
}

const fallbackGuard = {
  showNoPermission: () => {},
  closeNoPermission: () => {},
  guardAction: (allowed, _options, callback) => {
    if (allowed) return typeof callback === 'function' ? callback() : true;
    return false;
  },
};

export function usePermissionGuard() {
  return useContext(PermissionGuardContext) || fallbackGuard;
}
