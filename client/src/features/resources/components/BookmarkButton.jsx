import React, { useState } from 'react';
import { Bookmark } from 'lucide-react';
import { IconButton } from '@components/common/IconButton.jsx';

export const BookmarkButton = ({ active: controlledActive, onToggle }) => {
  const [internalActive, setInternalActive] = useState(false);
  const isActive = controlledActive !== undefined ? controlledActive : internalActive;

  const handleClick = () => {
    if (onToggle) {
      onToggle(!isActive);
    } else {
      setInternalActive(!internalActive);
    }
  };

  return (
    <IconButton
      icon={Bookmark}
      variant={isActive ? 'primary' : 'secondary'}
      onClick={handleClick}
      aria-label="Bookmark resource"
    />
  );
};
