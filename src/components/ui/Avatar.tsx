import React, { useState } from 'react';
import { getInitials } from '../../utils/format';

interface AvatarProps {
  name: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const SIZE_CLASS: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-16 h-16 text-lg',
};

export const Avatar: React.FC<AvatarProps> = ({ name, src, size = 'md' }) => {
  const [errored, setErrored] = useState(false);

  if (src && !errored) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setErrored(true)}
        className={`${SIZE_CLASS[size]} rounded-full object-cover border border-[#E2DFD7] shrink-0 bg-[#F2F0EB]`}
      />
    );
  }

  return (
    <span
      aria-label={name}
      className={`${SIZE_CLASS[size]} rounded-full bg-[#E6F3F3] text-[#084C4C] border border-[#C5C0B4]/60 font-display font-semibold inline-flex items-center justify-center shrink-0 select-none`}
    >
      {getInitials(name)}
    </span>
  );
};
