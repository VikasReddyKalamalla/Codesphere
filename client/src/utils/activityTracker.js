import { trackActivityAPI } from '@features/profile/services/profileAPI.js';

const RECENT_TRACKED = new Map();
const DEDUPE_MS = 4000;

const ROUTE_RULES = [
  { prefix: '/dashboard', module: 'Dashboard', label: 'Dashboard' },
  { prefix: '/learning/lesson/', module: 'Learning', label: 'Lesson Viewer' },
  { prefix: '/learning/', module: 'Learning', label: 'Learning Path' },
  { prefix: '/learning', module: 'Learning', label: 'Learning Roadmaps' },
  { prefix: '/dsa/problems/', module: 'DSA', label: 'DSA Problem' },
  { prefix: '/dsa/problem/', module: 'DSA', label: 'DSA Problem' },
  { prefix: '/dsa/topic/', module: 'DSA', label: 'DSA Topic' },
  { prefix: '/dsa/pattern/', module: 'DSA', label: 'DSA Pattern' },
  { prefix: '/dsa', module: 'DSA', label: 'DSA Practice Hub' },
  { prefix: '/sandbox/', module: 'Sandbox', label: 'Sandbox Project' },
  { prefix: '/sandbox', module: 'Sandbox', label: 'Sandbox Studio' },
  { prefix: '/codex', module: 'Codex', label: 'Codex Collaboration' },
  { prefix: '/workspace', module: 'Codex', label: 'Cloud Workspace' },
  { prefix: '/ide', module: 'IDE', label: 'Web IDE' },
  { prefix: '/community/', module: 'Community', label: 'Community Forum' },
  { prefix: '/community', module: 'Community', label: 'Communities' },
  { prefix: '/sessions/', module: 'Sessions', label: 'Live Session' },
  { prefix: '/sessions', module: 'Sessions', label: 'Live Sessions' },
  { prefix: '/events/', module: 'Events', label: 'Event Details' },
  { prefix: '/events', module: 'Events', label: 'Events & Hackathons' },
  { prefix: '/resources/', module: 'Resources', label: 'Resource Item' },
  { prefix: '/resources', module: 'Resources', label: 'Resources Library' },
  { prefix: '/tests/', module: 'Assessment', label: 'Assessment Test' },
  { prefix: '/tests', module: 'Assessment', label: 'Assessments' },
  { prefix: '/leaderboard', module: 'Leaderboard', label: 'Leaderboard' },
  { prefix: '/subscription', module: 'Subscription', label: 'Subscription & Billing' },
  { prefix: '/settings', module: 'Settings', label: 'Settings' },
  { prefix: '/notifications', module: 'Notification', label: 'Notifications' },
  { prefix: '/profile', module: 'Profile', label: 'My Profile' },
  { prefix: '/u/', module: 'Profile', label: 'Public Profile' },
  { prefix: '/instructor', module: 'Instructor', label: 'Instructor Portal' },
];

export const describeRouteActivity = (pathname = '') => {
  const cleanPath = String(pathname || '').trim();
  if (!cleanPath || cleanPath === '/') return null;

  for (const rule of ROUTE_RULES) {
    if (cleanPath.startsWith(rule.prefix)) {
      const remainder = cleanPath.slice(rule.prefix.length).replace(/^\/+|\/+$/g, '');
      const hasSpecificItem = rule.prefix.endsWith('/') && remainder.length > 0;
      const slugReadable = hasSpecificItem
        ? decodeURIComponent(remainder.split('/').pop() || '')
            .replace(/[-_]+/g, ' ')
            .trim()
        : '';
      const isHexId = /^[a-f0-9]{24}$/i.test(slugReadable);
      const itemLabel = hasSpecificItem && slugReadable && !isHexId
        ? `${rule.label}: ${slugReadable}`
        : rule.label;

      return {
        module: rule.module,
        action: hasSpecificItem ? 'opened_item' : 'opened_feature',
        title: `Opened ${itemLabel}`,
        path: cleanPath,
        itemType: hasSpecificItem ? rule.label : rule.module,
        itemId: isHexId ? slugReadable : '',
        category: 'opened',
      };
    }
  }

  return {
    module: 'General',
    action: 'opened_feature',
    title: `Opened ${cleanPath}`,
    path: cleanPath,
    category: 'opened',
  };
};

export const trackRouteVisit = async (pathname, user) => {
  if (!user || !pathname) return null;
  const descriptor = describeRouteActivity(pathname);
  if (!descriptor) return null;

  const now = Date.now();
  const prevAt = RECENT_TRACKED.get(descriptor.path) || 0;
  if (now - prevAt < DEDUPE_MS) return null;
  RECENT_TRACKED.set(descriptor.path, now);

  try {
    const res = await trackActivityAPI(descriptor);
    const data = res?.data;
    if (data && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('codesphere:activity-recorded', { detail: data }));
    }
    return data;
  } catch {
    return null;
  }
};
