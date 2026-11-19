export function validateUsername(username) {
  const trimmed = String(username || '').trim();
  if (!trimmed) return 'Username is required.';
  if (trimmed.length < 3 || trimmed.length > 50) return 'Username must be between 3 and 50 characters.';
  if (!/^[a-zA-Z0-9._-]+$/.test(trimmed)) {
    return 'Username can only contain letters, numbers, dots, hyphens, and underscores.';
  }
  return '';
}

export function validateFullName(fullName) {
  const trimmed = String(fullName || '').trim();
  if (!trimmed) return 'Full name is required.';
  if (trimmed.length < 2 || trimmed.length > 100) return 'Full name must be between 2 and 100 characters.';
  if (!/^(?=.*\p{L})[\p{L}\p{M} .'-]+$/u.test(trimmed)) {
    return 'Full name can only contain letters, spaces, hyphens, apostrophes, and dots.';
  }
  return '';
}

export function validateEmail(email) {
  const trimmed = String(email || '').trim().toLowerCase();
  if (!trimmed) return 'Email address is required.';
  if (trimmed.length > 100) return 'Email cannot exceed 100 characters.';
  if (!/^[A-Za-z0-9_%+-]+(?:\.[A-Za-z0-9_%+-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/.test(trimmed)
      || trimmed.split('@')[0].length > 64) {
    return 'Enter a valid email address (e.g. user@example.com).';
  }
  return '';
}

