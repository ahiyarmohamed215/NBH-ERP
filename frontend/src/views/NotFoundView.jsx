import React from 'react';
import ErrorState from '../components/ErrorState';
import { useRouter } from '../router/RouterContext';

export default function NotFoundView() {
  const { currentPath, navigate } = useRouter();

  return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', padding: '24px' }}>
      <ErrorState
        type="not-found"
        title="404 — Page Not Found"
        message={`The requested enterprise path "${currentPath}" could not be found. Please check the URL or return to the main dashboard.`}
        onNavigateHome={() => navigate('/dashboard')}
        actionText="Back to Dashboard"
      />
    </div>
  );
}
