import React from 'react';
import { safeMediaSrc } from '../utils/safeUrl';

// Space must be reserved to prevent layout shift (#31): either intrinsic width+height,
// or a CSS aspect-ratio when the real dimensions aren't known (user-uploaded assets).
type Dimensions =
  | { width: number; height: number; aspectRatio?: never }
  | { aspectRatio: string; width?: never; height?: never };

type ResponsiveImageProps = Dimensions & {
  src?: string;
  alt: string;
  // The language of `alt`, where it is not the one around the picture.
  lang?: string;
  // LCP / above-the-fold images: eager + high fetch priority. Everything else is lazy.
  priority?: boolean;
  // Only pass these when real image variants exist; the backend serves originals only,
  // so no call site fabricates a srcSet today.
  srcSet?: string;
  sizes?: string;
  className?: string;
};

// React 18 warns about the camelCase `fetchPriority` prop (it only knows it from React 19)
// but passes the lowercase attribute through untouched; switch back after upgrading.
const HIGH_FETCH_PRIORITY = { fetchpriority: 'high' } as Record<string, string>;

const ResponsiveImage: React.FC<ResponsiveImageProps> = ({
  src,
  alt,
  lang,
  priority = false,
  srcSet,
  sizes,
  className,
  width,
  height,
  aspectRatio,
}) => (
  <img
    src={safeMediaSrc(src)}
    srcSet={srcSet}
    sizes={sizes}
    alt={alt}
    lang={lang}
    width={width}
    height={height}
    style={aspectRatio ? { aspectRatio } : undefined}
    loading={priority ? 'eager' : 'lazy'}
    {...(priority ? HIGH_FETCH_PRIORITY : {})}
    className={className}
  />
);

export default ResponsiveImage;
