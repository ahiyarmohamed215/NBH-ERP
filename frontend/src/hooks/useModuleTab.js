import {useEffect,useState} from 'react';
import {resolveModuleTab,isKnownModuleTab,canAccessTab,permissionNames,roleNames} from '../utils/moduleAccess';

function pickInitialTab(user,module,requested,fallback){
  if(canAccessTab(user,module,requested))return requested;
  if(isKnownModuleTab(module,requested))return requested;
  return resolveModuleTab(user,module,requested,fallback) ?? fallback ?? requested;
}

/**
 * Allows navigating to any valid tab in a module (so restricted tabs show the standard No Permission view),
 * while still redirecting retired/unknown tabs or role updates cleanly to an accessible tab.
 */
export default function useModuleTab(module,requested,fallback,user){
  const [selected,setSelected]=useState(()=>pickInitialTab(user,module,requested,fallback));
  const accessKey=JSON.stringify([user?.username,roleNames(user),permissionNames(user)]);

  useEffect(()=>{
    setSelected(pickInitialTab(user,module,requested,fallback));
  },[module,requested,fallback]);

  useEffect(()=>{
    setSelected(previous=>{
      if(!isKnownModuleTab(module,previous))return resolveModuleTab(user,module,requested,fallback) ?? fallback;
      if(!canAccessTab(user,module,previous) && !isKnownModuleTab(module,requested)){
        return resolveModuleTab(user,module,previous,fallback) ?? previous;
      }
      return previous;
    });
  },[module,fallback,accessKey]);

  const current=isKnownModuleTab(module,selected)
    ? selected
    : (resolveModuleTab(user,module,requested,fallback) ?? fallback ?? selected);

  const select=next=>{
    setSelected(previous=>{
      const target=typeof next==='function'?next(previous):next;
      return isKnownModuleTab(module,target) ? target : (resolveModuleTab(user,module,target,fallback) ?? fallback);
    });
  };

  return [current,select];
}
