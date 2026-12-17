import React, { useEffect, useState } from 'react';
import { Toggle } from '@components/common/Toggle.jsx';
import apiClient from '@services/apiClient.js';
import toast from 'react-hot-toast';

export const NotificationSettings = () => {
  const [emailAlert, setEmailAlert] = useState(true);
  const [pushAlert, setPushAlert] = useState(false);

  useEffect(() => {
    apiClient
      .get('/notification-preferences')
      .then((res) => {
        const prefs = res.data?.preferences || res.data?.data;
        if (prefs?.channels) {
          setEmailAlert(Boolean(prefs.channels.email));
          setPushAlert(Boolean(prefs.channels.push));
        }
      })
      .catch(() => {});
  }, []);

  const updateChannel = async (channelKey, nextVal, setter, prevVal) => {
    setter(nextVal);
    try {
      await apiClient.put('/notification-preferences', {
        channels: { [channelKey]: nextVal },
      });
      toast.success('Notification preferences updated');
    } catch (err) {
      setter(prevVal);
      toast.error(err.message || 'Failed to update preferences');
    }
  };

  return (
    <div className="flex flex-col gap-4 p-5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl select-none shadow-sm">
      <div className="flex justify-between items-center">
        <span className="text-xs font-semibold text-slate-705 dark:text-slate-205">Email Alerts Channels</span>
        <Toggle
          checked={emailAlert}
          onChange={(val) => updateChannel('email', val, setEmailAlert, emailAlert)}
        />
      </div>
      <div className="flex justify-between items-center">
        <span className="text-xs font-semibold text-slate-705 dark:text-slate-205">Browser Push alerts</span>
        <Toggle
          checked={pushAlert}
          onChange={(val) => updateChannel('push', val, setPushAlert, pushAlert)}
        />
      </div>
    </div>
  );
};
