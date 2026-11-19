import React from 'react';
import SearchBar from './SearchBar';
import {ToolbarActions} from './ToolbarActions';
import './EmployeeDirectoryToolbar.css';

export default function EmployeeDirectoryToolbar({value, onChange, onClear, placeholder, ariaLabel, controls, onPrint, onRefresh, onExportCsv, loading, printTitle, refreshTitle, exportTitle}) {
  return <div className="employee-directory-toolbar" role="group" aria-label={`${ariaLabel} and actions`}>
    <SearchBar value={value} onChange={onChange} onClear={onClear} placeholder={placeholder} ariaLabel={ariaLabel} />
    <div className="employee-directory-toolbar-actions">
      {controls}
      <ToolbarActions onPrint={onPrint} onRefresh={onRefresh} onExportCsv={onExportCsv} loading={loading} printTitle={printTitle} refreshTitle={refreshTitle} exportTitle={exportTitle} />
    </div>
  </div>;
}
