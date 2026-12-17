import React, { useState } from 'react';
import { useSearchParams, useParams } from 'react-router-dom';
import { Input } from '@components/common/Input.jsx';
import { PasswordInput } from '@components/common/PasswordInput.jsx';
import { Button } from '@components/common/Button.jsx';
import apiClient from '@services/apiClient.js';
import toast from 'react-hot-toast';

export const ResetPasswordForm = ({ token: propToken, onSuccess }) => {
  const [searchParams] = useSearchParams();
  const params = useParams();
  const [token, setToken] = useState(propToken || params.token || searchParams.get('token') || '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!token.trim()) {
      toast.error('Reset token is required');
      return;
    }
    if (password.length < 6) {
      toast.error('Password too short');
      return;
    }
    if (password !== confirm) {
      toast.error('Passwords do not match');
      return;
    }
    setLoading(true);
    try {
      const res = await apiClient.post('/auth/reset-password', {
        token: token.trim(),
        newPassword: password,
      });
      toast.success(res.data?.message || 'Password updated successfully!');
      onSuccess && onSuccess();
    } catch (err) {
      toast.error(err.message || 'Failed to reset password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {!propToken && !params.token && !searchParams.get('token') && (
        <Input
          label="Reset Token"
          placeholder="Paste your reset token"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          required
        />
      )}
      <PasswordInput
        label="New Password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        required
      />
      <PasswordInput
        label="Confirm Password"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        required
      />
      <Button type="submit" variant="primary" className="w-full mt-2" isLoading={loading}>
        Save Changes
      </Button>
    </form>
  );
};
