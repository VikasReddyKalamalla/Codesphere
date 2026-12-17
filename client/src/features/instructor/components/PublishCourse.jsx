import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@components/common/Button.jsx';

export const PublishCourse = () => {
  const navigate = useNavigate();
  return (
    <Button variant="primary" onClick={() => navigate('/instructor/learning-paths')} size="sm">Publish syllabus</Button>
  );
};
