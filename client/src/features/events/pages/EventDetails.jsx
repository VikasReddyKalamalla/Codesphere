import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  fetchEventByIdAPI,
  registerEventAPI,
  cancelRegistrationAPI,
  bookmarkEventAPI,
  removeBookmarkAPI,
  fetchUserRegistrationsAPI,
  fetchUserBookmarksAPI,
} from '../services/eventAPI.js';
import { EventDetailModal } from '../components/EventDetailModal.jsx';
import { BackButton } from '@components/common/BackButton.jsx';
import toast from 'react-hot-toast';

export const EventDetails = () => {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isRegistered, setIsRegistered] = useState(false);
  const [isBookmarked, setIsBookmarked] = useState(false);

  useEffect(() => {
    if (!eventId) return;
    setLoading(true);
    Promise.all([
      fetchEventByIdAPI(eventId),
      fetchUserRegistrationsAPI().catch(() => null),
      fetchUserBookmarksAPI().catch(() => null),
    ])
      .then(([eventRes, regRes, bmRes]) => {
        const eventObj = eventRes?.data?.event || eventRes?.event || eventRes?.data || eventRes;
        setEvent(eventObj);

        const regArr = regRes?.data?.registrations || regRes?.registrations || regRes?.data || [];
        if (Array.isArray(regArr)) {
          setIsRegistered(regArr.some((r) => String(r?.eventId?._id || r?.eventId || r?._id) === String(eventId)));
        }

        const bmArr = bmRes?.data?.events || bmRes?.data?.bookmarks || bmRes?.events || bmRes?.data || [];
        if (Array.isArray(bmArr)) {
          setIsBookmarked(bmArr.some((b) => String(b?.eventId?._id || b?.eventId || b?._id) === String(eventId)));
        }
      })
      .catch((err) => {
        console.error(err);
      })
      .finally(() => setLoading(false));
  }, [eventId]);

  const handleRegister = async () => {
    try {
      if (isRegistered) {
        await cancelRegistrationAPI(eventId);
        setIsRegistered(false);
        toast.success('Registration cancelled');
      } else {
        await registerEventAPI(eventId);
        setIsRegistered(true);
        const targetUrl = event?.registrationUrl || event?.externalUrl || event?.url || event?.websiteUrl || event?.registrationLink || event?.link || event?.officialUrl;
        if (targetUrl && typeof targetUrl === 'string' && targetUrl.trim()) {
          const trimmed = targetUrl.trim();
          const formattedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
          window.open(formattedUrl, '_blank', 'noopener,noreferrer');
        }
        toast.success('Successfully registered for event!');
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to update registration');
    }
  };

  const handleBookmark = async () => {
    try {
      if (isBookmarked) {
        await removeBookmarkAPI(eventId);
        setIsBookmarked(false);
        toast.success('Bookmark removed');
      } else {
        await bookmarkEventAPI(eventId);
        setIsBookmarked(true);
        toast.success('Event bookmarked!');
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to update bookmark');
    }
  };

  if (loading && !event) {
    return (
      <div className="w-full h-0.5 bg-emerald-500/20 overflow-hidden">
        <div className="h-full bg-[#04AA6D] animate-pulse w-full" />
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col gap-4">
      <BackButton fallbackPath="/events" className="self-start" />
      <EventDetailModal
        event={event}
        onClose={() => navigate('/events')}
        isRegistered={isRegistered}
        isBookmarked={isBookmarked}
        onRegister={handleRegister}
        onBookmark={handleBookmark}
      />
    </div>
  );
};
export default EventDetails;
