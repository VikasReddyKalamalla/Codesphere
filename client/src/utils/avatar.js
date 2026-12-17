const AVATAR_COLORS = [
  '#04AA6D',
  '#0EA5E9',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#F59E0B',
  '#14B8A6',
];

export const isPlaceholderAvatar = (url = '') => {
  const s = String(url || '').trim();
  if (!s) return true;
  if (/^\/?[a-zA-Z]:\//.test(s)) return true;
  return (
    s.includes('ui-avatars.com') ||
    s.includes('api.dicebear.com')
  );
};

export const normalizeAvatarUrl = (url = '') => {
  const raw = String(url || '').trim();
  if (!raw || raw === 'null' || raw === 'undefined') return '';

  const normalized = raw.replace(/\\/g, '/');
  const uploadsIdx = normalized.lastIndexOf('/uploads/');
  if (uploadsIdx !== -1 && /^\/?[a-zA-Z]:\//.test(normalized)) {
    return normalized.slice(uploadsIdx);
  }
  if (/^\/?[a-zA-Z]:\//.test(normalized)) {
    return '';
  }

  if (normalized.startsWith('uploads/')) {
    return `/${normalized}`;
  }

  if (normalized.startsWith('/uploads/')) {
    const apiBase = import.meta.env?.VITE_API_BASE_URL || '';
    if (apiBase.startsWith('http://') || apiBase.startsWith('https://')) {
      return `${apiBase.replace(/\/api\/?$/, '')}${normalized}`;
    }
    return normalized;
  }

  return normalized;
};

export const getInitials = (name = '') => {
  const clean = String(name || '').trim();
  if (!clean) return 'U';
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

export const getInitialsAvatarDataUri = (name = 'User') => {
  const label = String(name || 'User').trim() || 'User';
  const initials = getInitials(label);
  let hash = 0;
  for (let i = 0; i < label.length; i += 1) {
    hash = label.charCodeAt(i) + ((hash << 5) - hash);
  }
  const bg = AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" rx="64" fill="${bg}"/><text x="50%" y="53%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="Inter,Arial,sans-serif" font-size="48" font-weight="700">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

export const resolveAvatarSrc = (src, fallbackName = 'User') => {
  const normalized = normalizeAvatarUrl(src);
  return normalized || getInitialsAvatarDataUri(fallbackName);
};
