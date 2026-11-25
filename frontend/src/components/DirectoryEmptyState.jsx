import React from 'react';
import SalesTableEmptyState from './SalesTableEmptyState';
import './DirectoryEmptyState.css';

export default function DirectoryEmptyState({title, description, className = ''}) {
  return (
    <div className={`erp-table-frame directory-empty-state ${className}`}>
      <div className="erp-table-scroll">
        <table className="erp-table sales-table-is-empty">
          <tbody><SalesTableEmptyState colSpan={1} title={title} description={description}/></tbody>
        </table>
      </div>
    </div>
  );
}
