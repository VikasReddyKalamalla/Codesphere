import React, { useState } from 'react';
import { Input } from '@components/common/Input.jsx';
import { Button } from '@components/common/Button.jsx';
import apiClient from '@services/apiClient.js';
import toast from 'react-hot-toast';

export const ForgotPasswordForm = () => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email) {
      toast.error('Email is required');
      return;
    }
    setLoading(true);
    try {
      const res = await apiClient.post('/auth/forgot-password', { email: email.trim() });
      toast.success(res.data?.message || 'Password reset instructions sent!');
    } catch (err) {
      toast.error(err.message || 'Failed to send password reset instructions');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Input
        label="Email Address"
        placeholder="email@example.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
      />
      <Button type="submit" variant="primary" className="w-full mt-2" isLoading={loading}>
        Reset Password
      </Button>
    </form>
  );
};
