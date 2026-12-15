import React, {createContext,useContext} from 'react';
import {useAuth} from '../context/AuthContext';
import {canAccessTab} from '../utils/moduleAccess';
const ModuleContext=createContext(null);

/** Shared module navigation; all tabs remain visible so restricted tabs can show a standard No Permission state. */
export default function ErpTabs({children,module,className='',...props}) {
  return <ModuleContext.Provider value={module || null}><div {...props} className={`erp-tabs ${className}`.trim()}>{children}</div></ModuleContext.Provider>;
}

export const ErpTab = React.forwardRef(function ErpTab({children,tabId,active,'data-active':dataActive,className='',...props}, ref) {
  const module=useContext(ModuleContext);
  const auth=useAuth();
  const restricted=Boolean(module && tabId && auth?.user && !canAccessTab(auth.user,module,tabId));
  const selected=active ?? dataActive ?? false;
  return <button ref={ref} {...props} type={props.type || 'button'} className={`erp-tab ${className}`.trim()}
    data-active={selected} data-restricted={restricted || undefined} aria-pressed={selected}>{children}</button>;
});
