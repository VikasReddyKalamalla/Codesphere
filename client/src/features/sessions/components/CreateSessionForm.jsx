import React, { useState } from 'react';
import { Input } from '@components/common/Input.jsx';
import { Button } from '@components/common/Button.jsx';
import { createSessionAPI } from '../services/sessionAPI.js';
import toast from 'react-hot-toast';

export const CreateSessionForm = ({ onCancel, onSuccess }) => {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim() || !date) return toast.error('Topic and start date/time are required');
    const start = new Date(date);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    setSubmitting(true);
    try {
      await createSessionAPI({
        title: title.trim(),
        description: `Live webcast: ${title.trim()}`,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        isPublished: true,
        status: 'upcoming',
      });
      toast.success('Live stream session scheduled!');
      onSuccess && onSuccess();
      onCancel && onCancel();
    } catch (err) {
      toast.error(err?.message || 'Failed to schedule session');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Input label="Session Topic" value={title} onChange={(e) => setTitle(e.target.value)} required />
      <Input label="Schedule Date/Time" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} required />
      <div className="flex justify-end gap-3 mt-2 border-t border-slate-100 dark:border-slate-850 pt-3">
        <Button variant="secondary" type="button" onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" isLoading={submitting}>Schedule webcast</Button>
      </div>
    </form>
  );
};
