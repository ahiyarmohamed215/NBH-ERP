import React from 'react';
import NoPermissionState from '../components/NoPermissionState';
import { useRouter } from '../router/RouterContext';

export default function ForbiddenView({ onNavigateHome, pageName }) {
  const { currentPath, navigate } = useRouter();

  return (
    <NoPermissionState
      title="No Permission"
      pageName={pageName || currentPath || 'this page'}
      message={`You do not have permission to view ${pageName || `"${currentPath}"`}. If you require access to this page, please contact an ERP administrator to update your role permissions.`}
      onGoHome={onNavigateHome || (() => navigate('/dashboard'))}
      homeLabel="Back to Dashboard"
    />
  );
}
