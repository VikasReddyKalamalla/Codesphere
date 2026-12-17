import React, { useEffect, useState } from 'react';
import clsx from 'clsx';
import { getInitials, normalizeAvatarUrl } from '@utils/avatar.js';

export const Avatar = ({
  src,
  alt = 'Avatar',
  size = 'md',
  status = null,
  className = '',
  imgClassName = '',
  ...props
}) => {
  const normalizedSrc = normalizeAvatarUrl(src);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [normalizedSrc]);

  const sizes = {
    xs: 'w-6 h-6 text-[10px]',
    sm: 'w-8 h-8 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-14 h-14 text-lg',
    xl: 'w-20 h-20 text-2xl',
    full: 'w-full h-full text-xl',
  };

  const statusColors = {
    online: 'bg-emerald-500',
    offline: 'bg-slate-400',
    away: 'bg-amber-500',
    busy: 'bg-rose-500',
  };

  const initials = getInitials(alt);
  const showImage = Boolean(normalizedSrc) && !imgError;

  return (
    <div className={clsx('relative inline-flex shrink-0 select-none', className)} {...props}>
      {showImage ? (
        <img
          src={normalizedSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={clsx('rounded-full object-cover border border-slate-100 dark:border-slate-850', sizes[size] || sizes.md, imgClassName)}
        />
      ) : (
        <div
          className={clsx(
            'rounded-full bg-[#04AA6D]/15 text-[#04AA6D] dark:bg-emerald-950/60 dark:text-emerald-300 font-bold flex items-center justify-center border border-[#04AA6D]/25 dark:border-emerald-700/40',
            sizes[size] || sizes.md,
            imgClassName
          )}
        >
          {initials}
        </div>
      )}
      {status && statusColors[status] && (
        <span
          className={clsx(
            'absolute bottom-0 right-0 block h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-slate-900',
            statusColors[status]
          )}
        />
      )}
    </div>
  );
};
