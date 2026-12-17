import apiClient from '@services/axios.js';

export const fetchInstructorStatsAPI = async () => {
  const res = await apiClient.get('/instructor/me/dashboard');
  return res.data;
};

export const fetchInstructorProfileAPI = async () => {
  const res = await apiClient.get('/instructor/me/profile');
  return res.data?.data?.instructor || res.data?.instructor || res.data?.data;
};

export const updateInstructorProfileAPI = async (payload) => {
  const res = await apiClient.put('/instructor/profile', payload);
  return res.data?.data?.instructor || res.data?.data;
};

export const submitInstructorApplicationAPI = async (payload) => {
  const res = await apiClient.post('/instructor-applications', payload);
  return res.data?.data || res.data;
};
