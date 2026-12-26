import React, { useEffect, useState } from 'react';
import { getInitials } from '../../cms/avatarUtils';

interface AvatarImageProps {
  /** Image URL. When missing or failing to load, a monogram is shown instead of a broken icon. */
  src?: string;
  alt?: string;
  /** Used to build the initials fallback. */
  name: string;
  /** Size, radius, border and text size of the avatar box, e.g. "w-12 h-12 rounded-xl text-base". */
  className?: string;
}

export const AvatarImage: React.FC<AvatarImageProps> = ({ src, alt, name, className = '' }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const showImage = Boolean(src) && !failed;

  return (
    <div
      className={`relative shrink-0 overflow-hidden flex items-center justify-center bg-gradient-to-br from-[#EAF0FD] to-[#D9E4FA] ${className}`}
    >
      {showImage ? (
        <img
          src={src}
          alt={alt ?? ''}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span
          role="img"
          aria-label={`${name} (initials)`}
          className="font-display font-semibold text-[#2563EB] select-none leading-none"
        >
          {getInitials(name)}
        </span>
      )}
    </div>
  );
};
