import React from 'react';
import { NotificationCard } from './NotificationCard.jsx';

export const NotificationList = ({ items = [], onDelete }) => {
  return (
    <div className="flex flex-col gap-3.5">
      {items.length === 0 ? (
        <p className="text-xs text-slate-400 py-6 text-center">No alerts in push logs lobby.</p>
      ) : (
        items.map((item) => {
          const itemId = item._id || item.id;
          return (
            <NotificationCard key={itemId} item={item} onDelete={() => onDelete && onDelete(itemId)} />
          );
        })
      )}
    </div>
  );
};
