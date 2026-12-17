import {
  fetchResourcesAPI,
  fetchResourceByIdAPI,
  fetchFeaturedResourcesAPI,
  fetchTrendingResourcesAPI,
  fetchRecommendedResourcesAPI,
  createResourceAPI,
  deleteResourceAPI,
  toggleLikeAPI,
  rateResourceAPI,
  addCommentAPI,
  trackDownloadAPI,
  addResourceBookmarkAPI,
  removeResourceBookmarkAPI,
  fetchUserBookmarksAPI,
} from '../services/resourceAPI.js';

import {
  setResources,
  setFeaturedResources,
  setTrendingResources,
  setRecommendedResources,
  setSelectedResource,
  addResourceItem,
  removeResourceItem,
  setBookmarks,
  toggleBookmark,
} from './resourceSlice.js';

export const fetchResourcesThunk = (params) => async (dispatch) => {
  try {
    const res = await fetchResourcesAPI(params);
    const data = res.data?.resources || res.resources || res.data || res;
    if (Array.isArray(data)) {
      dispatch(setResources(data));
    }
  } catch (err) {
    console.error('Error fetching resources:', err);
  }
};

export const fetchFeaturedResourcesThunk = () => async (dispatch) => {
  try {
    const res = await fetchFeaturedResourcesAPI();
    const data = res.data || res;
    if (Array.isArray(data)) {
      dispatch(setFeaturedResources(data));
    }
  } catch (err) {
    console.error('Error fetching featured resources:', err);
  }
};

export const fetchTrendingResourcesThunk = () => async (dispatch) => {
  try {
    const res = await fetchTrendingResourcesAPI();
    const data = res.data || res;
    if (Array.isArray(data)) {
      dispatch(setTrendingResources(data));
    }
  } catch (err) {
    console.error('Error fetching trending resources:', err);
  }
};

export const fetchRecommendedResourcesThunk = () => async (dispatch) => {
  try {
    const res = await fetchRecommendedResourcesAPI();
    const data = res.data || res;
    if (Array.isArray(data)) {
      dispatch(setRecommendedResources(data));
    }
  } catch (err) {
    console.error('Error fetching recommended resources:', err);
  }
};

export const createResourceThunk = (payload) => async (dispatch) => {
  try {
    const res = await createResourceAPI(payload);
    const newResource = res.data || res;
    dispatch(addResourceItem(newResource));
    return newResource;
  } catch (err) {
    console.error('Error creating resource:', err);
    throw err;
  }
};

export const fetchResourceByIdThunk = (id) => async (dispatch) => {
  try {
    const res = await fetchResourceByIdAPI(id);
    const resource = res?.data?.resource || res?.data?.data || (res?.data && res?.data._id ? res.data : null) || res?.data || res;
    dispatch(setSelectedResource(resource));
    return resource;
  } catch (err) {
    console.error('Error fetching resource by id:', err);
    dispatch(setSelectedResource(null));
  }
};

export const deleteResourceThunk = (id) => async (dispatch) => {
  try {
    await deleteResourceAPI(id);
    dispatch(removeResourceItem(id));
  } catch (err) {
    console.error('Error deleting resource:', err);
    throw err;
  }
};

export const fetchResourceBookmarksThunk = () => async (dispatch) => {
  try {
    const res = await fetchUserBookmarksAPI();
    const list = res?.data?.resources || res?.resources || res?.data || [];
    dispatch(setBookmarks(Array.isArray(list) ? list : []));
  } catch (err) {
    // Ignore if unauthenticated
  }
};

export const toggleResourceBookmarkThunk = (id) => async (dispatch, getState) => {
  const isAlreadyBookmarked = (getState().resources?.userBookmarks || []).includes(String(id));
  dispatch(toggleBookmark(id));
  try {
    if (isAlreadyBookmarked) {
      await removeResourceBookmarkAPI(id);
    } else {
      await addResourceBookmarkAPI(id);
    }
  } catch (err) {
    dispatch(toggleBookmark(id));
    throw err;
  }
};
