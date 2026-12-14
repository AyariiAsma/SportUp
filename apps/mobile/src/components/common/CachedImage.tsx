import React from 'react';
import { Image, ImageProps } from 'expo-image';

export function CachedImage({
  transition = 150,
  cachePolicy = 'memory-disk',
  contentFit = 'cover',
  ...props
}: ImageProps) {
  return (
    <Image
      transition={transition}
      cachePolicy={cachePolicy}
      contentFit={contentFit}
      {...props}
    />
  );
}
