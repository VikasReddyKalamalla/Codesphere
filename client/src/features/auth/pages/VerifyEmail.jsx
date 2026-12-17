import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthHeader } from '../components/AuthHeader.jsx';
import { OTPInput } from '../components/OTPInput.jsx';
import { Button } from '@components/common/Button.jsx';
import apiClient from '@services/apiClient.js';
import toast from 'react-hot-toast';

export const VerifyEmail = () => {
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);

  const handleVerify = async (code) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await apiClient.post('/auth/verify-email', { code });
      toast.success(res.data?.message || 'Email verified successfully!');
      navigate('/dashboard');
    } catch (err) {
      toast.error(err.message || 'Verification failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    try {
      const res = await apiClient.post('/auth/resend-verification');
      toast.success(res.data?.message || 'New code sent!');
    } catch (err) {
      toast.error(err.message || 'Could not resend verification code');
    }
  };

  return (
    <div className="flex flex-col gap-6 w-full">
      <AuthHeader title="Confirm your email" subtitle="Enter the 6-digit confirmation code sent to you" />
      <OTPInput length={6} onComplete={handleVerify} />
      <Button variant="outline" className="w-full mt-2" onClick={handleResend} isLoading={submitting}>
        Resend Code
      </Button>
    </div>
  );
};

export default VerifyEmail;
