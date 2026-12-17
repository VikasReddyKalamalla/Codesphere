import React, { useState } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Trash2, RotateCcw } from 'lucide-react';
import { saveSettingsSectionThunk } from '../redux';
import { logoutThunk } from '@features/auth/redux/authThunk.js';
import apiClient from '@services/apiClient.js';
import toast from 'react-hot-toast';

export const DangerZoneSection = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  const handleResetSettings = async () => {
    setBusy(true);
    try {
      await dispatch(saveSettingsSectionThunk('appearance', { theme: 'dark', accentColor: '#04AA6D', compactMode: false, fontSize: 'medium' }));
      await dispatch(saveSettingsSectionThunk('notifications', { emailNotifs: true, pushNotifs: true, smsNotifs: false, browserNotifs: true }));
      toast.success('Settings reset to defaults!');
    } catch (err) {
      toast.error(err.message || 'Failed to reset settings');
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivate = async () => {
    if (!window.confirm('Deactivate your account? You can contact support to reactivate later.')) return;
    setBusy(true);
    try {
      await apiClient.post('/auth/deactivate');
      toast.success('Account deactivated');
      await dispatch(logoutThunk());
      navigate('/login');
    } catch (err) {
      toast.error(err.message || 'Failed to deactivate account');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!window.confirm('Are you absolutely sure you want to permanently delete your CodeSphere account? This action CANNOT be undone!')) {
      return;
    }
    setBusy(true);
    try {
      await apiClient.delete('/auth/account');
      toast.success('Account deleted permanently');
      await dispatch(logoutThunk());
      navigate('/');
    } catch (err) {
      toast.error(err.message || 'Failed to delete account');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 animate-fade-in">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-bold text-rose-600 dark:text-rose-400 flex items-center gap-2">
          <AlertTriangle className="w-5 h-5" /> Danger Zone & Destructive Actions
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400">Irreversible actions regarding your account, stored data, and active sessions</p>
      </div>

      <div className="p-6 rounded-3xl bg-rose-500/10 border border-rose-500/30 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">Reset All Settings to Factory Defaults</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Reverts notification, theme, coding editor, and dashboard preferences</p>
          </div>
          <button
            disabled={busy}
            onClick={handleResetSettings}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-bold transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-4 h-4" /> Reset Settings
          </button>
        </div>

        <div className="h-px bg-rose-500/20" />

        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-sm font-bold text-rose-600 dark:text-rose-400">Deactivate CodeSphere Account</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Temporarily hides your profile and pauses active subscriptions</p>
          </div>
          <button
            disabled={busy}
            onClick={handleDeactivate}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all cursor-pointer shadow-md shadow-rose-900/30 disabled:opacity-50"
          >
            Deactivate Account
          </button>
        </div>

        <div className="h-px bg-rose-500/20" />

        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-sm font-bold text-rose-600 dark:text-rose-400">Permanently Delete Account & All Data</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Permanently purges all sandboxes, Codex repos, test certificates, and profile data</p>
          </div>
          <button
            disabled={busy}
            onClick={handleDeleteAccount}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all flex items-center gap-2 cursor-pointer shadow-lg shadow-rose-950/60 disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4" /> Permanently Delete Account
          </button>
        </div>
      </div>
    </div>
  );
};
