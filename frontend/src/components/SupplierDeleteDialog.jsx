import React from 'react';
import RecordDeleteDialog from './RecordDeleteDialog';

export default function SupplierDeleteDialog({ supplier, permanent = false, busy, onClose, onConfirm }) {
  return <RecordDeleteDialog record={supplier} label="Supplier" permanent={permanent} busy={busy} onClose={onClose} onConfirm={onConfirm}
    description={permanent ? 'This supplier will be removed from the recycle bin and cannot be restored. Contact details will be erased. Existing records keep the supplier name and a deleted label.' : 'This supplier will move to the recycle bin. You can restore it later. Existing records and operations will keep their supplier reference.'} />;
}
