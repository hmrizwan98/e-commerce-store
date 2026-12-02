import Image from "next/image";
import React from "react";

/**
 * A banner that always shows the WHOLE picture, whatever its shape (wide, square or tall).
 * Admins upload category / brand / blog pictures of any size, and the old `object-cover`
 * banners cut most of a square or tall picture away. Here the picture is drawn with
 * `object-contain`, and the empty space around it is filled with a blurred, zoomed copy of the
 * same picture (so there are no plain bars). The blurred copy is requested tiny (64px) - it's
 * blurred anyway - so it costs almost nothing.
 */
export default function FullImageBanner({
  src,
  alt,
  className = "aspect-[16/9] sm:aspect-auto sm:h-72 md:h-80",
  sizes = "100vw",
  priority = false,
}: {
  src: string;
  alt: string;
  /** Height / aspect classes for the banner box. */
  className?: string;
  sizes?: string;
  priority?: boolean;
}) {
  return (
    <div className={`relative w-full overflow-hidden rounded-3xl bg-neutral-100 dark:bg-neutral-800 ${className}`}>
      <Image
        src={src}
        alt=""
        aria-hidden
        fill
        sizes="64px"
        quality={30}
        className="scale-125 object-cover opacity-70 blur-2xl saturate-150"
      />
      <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className="object-contain" />
    </div>
  );
}
