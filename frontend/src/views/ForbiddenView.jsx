import React from 'react';
import ErrorState from '../components/ErrorState';
import { useRouter } from '../router/RouterContext';

export default function ForbiddenView() {
  const { currentPath, navigate } = useRouter();

  return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', padding: '24px' }}>
      <ErrorState
        type="access-denied"
        title="403 — Access Restricted"
        message={`You do not have permission to view "${currentPath}". If you require access to this business module, please contact an ERP administrator to update your role permissions.`}
        onNavigateHome={() => navigate('/dashboard')}
        actionText="Back to Dashboard"
      />
    </div>
  );
}
