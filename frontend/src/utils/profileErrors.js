export function profileErrors(error) {
  const message = error.friendlyMessage || error.message || 'Unable to save your changes. Please try again.';
  const errors = {};
  for (const item of error.fieldErrors || error.response?.data?.errors || []) {
    const separator = String(item).indexOf(':');
    const field = String(item).slice(0, separator).trim();
    if (separator > 0 && ['fullName', 'email', 'phone', 'username', 'currentPassword', 'newPassword', 'confirmPassword'].includes(field)) {
      errors[field] = String(item).slice(separator + 1).trim();
    }
  }
  if (!Object.keys(errors).length) {
    const lower = message.toLowerCase();
    const field = lower.includes('current password') ? 'currentPassword' : lower.includes('passwords do not match') ? 'confirmPassword'
      : lower.includes('password') ? 'newPassword' : lower.includes('email') ? 'email'
        : lower.includes('phone') || lower.includes('contact number') ? 'phone'
          : lower.includes('full name') ? 'fullName' : lower.includes('username') ? 'username' : 'form';
    errors[field] = message;
  }
  if (/already|exists|in use|registered/i.test(errors.username || '')) errors.username = 'Username already exists. Use another username.';
  if (/already|exists|in use|registered/i.test(errors.email || '')) errors.email = 'Email already exists. Use another email.';
  if (/already|exists|in use|registered/i.test(errors.phone || '')) errors.phone = 'Phone number already exists. Use another number.';
  return errors;
}
