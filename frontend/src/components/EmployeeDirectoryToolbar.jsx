import React from 'react';
import SearchBar from './SearchBar';
import {ToolbarActions} from './ToolbarActions';
import './EmployeeDirectoryToolbar.css';

export default function EmployeeDirectoryToolbar({
  className = '',
  value,
  onChange,
  onClear,
  placeholder,
  ariaLabel,
  searchSibling,
  controls,
  onPrint,
  onRefresh,
  onExportCsv,
  loading,
  printTitle,
  refreshTitle,
  exportTitle
}) {
  return (
    <div className={`employee-directory-toolbar ${className}`} role="group" aria-label={`${ariaLabel} and actions`}>
      <div className="employee-directory-toolbar-search-container">
        <div className="employee-directory-toolbar-search-wrapper">
          <SearchBar value={value} onChange={onChange} onClear={onClear} placeholder={placeholder} ariaLabel={ariaLabel} />
        </div>
        {searchSibling}
      </div>
      <div className="employee-directory-toolbar-actions">
        {controls}
        <ToolbarActions onPrint={onPrint} onRefresh={onRefresh} onExportCsv={onExportCsv} loading={loading} printTitle={printTitle} refreshTitle={refreshTitle} exportTitle={exportTitle} />
      </div>
    </div>
  );
}
