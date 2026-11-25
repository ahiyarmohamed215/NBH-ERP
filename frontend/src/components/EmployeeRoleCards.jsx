import React,{useState} from 'react';
import {Check,Plus,ShieldCheck} from 'lucide-react';
import SearchBar from './SearchBar';
import {roleCode} from './EmployeeRoleSelect';
import './EmployeeRoleCards.css';

export default function EmployeeRoleCards({roles=[],value=[],formatRoleName,onToggle,isSuperAdmin=false,disabled=false}) {
  const [query,setQuery]=useState('');
  const selected=value.map(role=>typeof role==='string'?role:role.name);
  const available=roles.filter(role=>(!role.status || role.status==='ACTIVE') && role.isActive!==false && role.active!==false && !role.deletedAt);
  const matches=available.filter(role=>`${role.name} ${formatRoleName(role.name)} ${roleCode(role)} ${role.description || ''}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="employee-role-cards">
    <div className="employee-role-cards-toolbar">
      <SearchBar style={{minWidth:180}} disabled={disabled} value={query} onChange={event=>setQuery(event.target.value)} onClear={()=>setQuery('')} ariaLabel="Search available roles" placeholder="Search roles by name or code..."/>
      <span>{selected.length} selected</span>
    </div>
    <div className="employee-role-card-grid" role="group" aria-label="Available employee roles">
      {matches.map(role=>{
        const added=selected.includes(role.name),locked=isSuperAdmin && ['ROLE_SUPER_ADMIN','SUPER_ADMIN'].includes(role.name);
        return <button key={role.name} type="button" role="checkbox" aria-label={formatRoleName(role.name)} aria-checked={added} disabled={disabled || locked} className="employee-role-card" onClick={()=>onToggle(role.name)}>
          <span className="employee-role-card-symbol"><ShieldCheck size={18} aria-hidden="true"/></span>
          <span className="employee-role-card-info"><strong>{formatRoleName(role.name)}</strong><small>{roleCode(role)}</small></span>
          <span className="employee-role-card-check">{added?<Check size={17} aria-hidden="true"/>:<Plus size={17} aria-hidden="true"/>}</span>
        </button>;
      })}
      {!matches.length && <p className="employee-role-cards-empty">{query?'No matching roles found.':'No active roles available.'}</p>}
    </div>
  </div>;
}
