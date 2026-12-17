import apiClient from '@services/axios.js';

export const fetchPlansAPI = async () => {
  const response = await apiClient.get('/subscriptions/plans');
  return response.data;
};

export const fetchCurrentSubscriptionAPI = async () => {
  const response = await apiClient.get('/subscriptions/current');
  return response.data;
};

export const createSubscriptionAPI = async (payload) => {
  const response = await apiClient.post('/subscriptions', payload);
  return response.data;
};

export const pauseSubscriptionAPI = async () => {
  const response = await apiClient.put('/subscriptions/pause');
  return response.data;
};

export const resumeSubscriptionAPI = async () => {
  const response = await apiClient.put('/subscriptions/resume');
  return response.data;
};

export const cancelSubscriptionAPI = async (reason) => {
  const response = await apiClient.delete('/subscriptions/cancel', { data: { reason } });
  return response.data;
};

export const fetchMyInvoicesAPI = async () => {
  const response = await apiClient.get('/subscriptions/invoices');
  return response.data;
};

export const downloadInvoicePdfAPI = async (invoiceId) => {
  const response = await apiClient.get(`/payments/invoices/${invoiceId}/download`, {
    responseType: 'blob',
  });
  return response.data;
};

export const createStripeCheckoutSessionAPI = async (payload) => {
  const response = await apiClient.post('/payments/stripe/checkout-session', payload);
  return response.data;
};

export const createRazorpayOrderAPI = async (payload) => {
  const response = await apiClient.post('/payments/razorpay/order', payload);
  return response.data;
};

export const verifyRazorpayPaymentAPI = async (payload) => {
  const response = await apiClient.post('/payments/razorpay/verify', payload);
  return response.data;
};

export const validateCouponAPI = async (payload) => {
  const response = await apiClient.post('/coupons/validate', payload);
  return response.data;
};

export const fetchActiveCouponsAPI = async () => {
  const response = await apiClient.get('/coupons/active');
  return response.data;
};

export const fetchMyReferralsAPI = async () => {
  const response = await apiClient.get('/referrals/my-referrals');
  return response.data;
};

export const fetchUsageMetricsAPI = async () => {
  const response = await apiClient.get('/usage/metrics');
  return response.data;
};

export const fetchMyOrganizationAPI = async () => {
  const response = await apiClient.get('/organizations/my-org');
  return response.data;
};

export const inviteTeamMemberAPI = async (payload) => {
  const response = await apiClient.post('/organizations/invite', payload);
  return response.data;
};

export const verifyUniversityAPI = async (payload) => {
  const response = await apiClient.post('/organizations/university/verify', payload);
  return response.data;
};
