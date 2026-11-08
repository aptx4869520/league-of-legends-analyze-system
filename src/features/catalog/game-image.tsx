"use client";

import Image from "next/image";
import { useState } from "react";

/**
 * Data Dragon 圖片；離線或載入失敗時顯示名稱縮寫，不出現破圖。
 * 使用 unoptimized：圖片經本機快取路由 /ddragon/cdn/（ADR-071），不需再經 Next 圖片最佳化。
 */
export function GameImage({
  src,
  alt,
  label,
  size = 48,
  className = "",
}: {
  src: string;
  alt: string;
  label: string;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded bg-surface-raised text-xs font-semibold text-muted ${className}`}
      style={{ width: size, height: size }}
    >
      <span aria-hidden="true">{label.slice(0, 2)}</span>
      {!failed && (
        <Image
          src={src}
          alt={alt}
          width={size}
          height={size}
          unoptimized
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
    </span>
  );
}
