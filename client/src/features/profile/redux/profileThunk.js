import { fetchProfileAPI, updateProfileAPI } from '../services/profileAPI.js';
import { fetchStart, fetchSuccess, fetchFailure, updateSuccess } from './profileSlice.js';

export const fetchProfileThunk = (userId) => async (dispatch) => {
  dispatch(fetchStart());
  try {
    const res = await fetchProfileAPI(userId);
    dispatch(fetchSuccess(res?.data ?? res));
  } catch (err) {
    dispatch(fetchFailure(err.message));
  }
};

export const updateProfileThunk = (profileData) => async (dispatch) => {
  const res = await updateProfileAPI(profileData);
  const updated = res?.data ?? res;
  dispatch(updateSuccess(updated));
  return updated;
};
