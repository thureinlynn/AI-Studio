import React, { useEffect, useMemo, useState } from 'react';
import { getLogoCandidateUrls } from '../utils/adUtils';

interface PartnerLogoImgProps {
  logoUrl?: string;
  fallbackLogoUrl?: string;
  alt: string;
  className?: string;
  fallback?: React.ReactNode;
}

export const PartnerLogoImg: React.FC<PartnerLogoImgProps> = ({
  logoUrl,
  fallbackLogoUrl,
  alt,
  className = 'w-full h-full object-contain rounded-lg',
  fallback = null,
}) => {
  const candidates = useMemo(
    () => getLogoCandidateUrls(logoUrl, fallbackLogoUrl),
    [logoUrl, fallbackLogoUrl]
  );
  const [attemptIdx, setAttemptIdx] = useState(0);

  useEffect(() => {
    setAttemptIdx(0);
  }, [logoUrl, fallbackLogoUrl]);

  const currentSrc = candidates[attemptIdx];

  if (!currentSrc) {
    return <>{fallback}</>;
  }

  return (
    <img
      key={`${attemptIdx}:${currentSrc.slice(0, 128)}`}
      src={currentSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        setAttemptIdx((prev) => prev + 1);
      }}
      className={className}
    />
  );
};
