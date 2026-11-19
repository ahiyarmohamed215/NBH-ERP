export function pickupErrors(form, draft = false) {
  const errors = {};
  const name = String(form.pickupName || '').trim();
  const nic = String(form.pickupNic || '').trim();
  const vehicle = String(form.pickupVehicleNumber || '').trim();
  if (!draft && !name) errors.pickupName = 'Required';
  if (name.length > 100) errors.pickupName = 'Use 100 characters or fewer.';
  if (!draft && !nic) errors.pickupNic = 'Required';
  else if (!draft && !/^(?:\d{9}[VX]|\d{12})$/i.test(nic)) errors.pickupNic = 'Enter 9 digits followed by V/X, or 12 digits.';
  if (nic.length > 12) errors.pickupNic = 'Use 12 characters or fewer.';
  if (!draft && !vehicle) errors.pickupVehicleNumber = 'Required';
  if (vehicle.length > 50) errors.pickupVehicleNumber = 'Use 50 characters or fewer.';
  if (!draft && !form.selectedInvoiceIds?.length) errors.invoices = 'Select at least one invoice for pickup.';
  return errors;
}
