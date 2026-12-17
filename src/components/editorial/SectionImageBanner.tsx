import React from "react";
import Image from "next/image";
import Link from "next/link";
import { FULL_BLEED_CLASS, safeHref } from "./editorial-utils";
import type { ImageBannerLayout } from "@/types/homepage-section";

export interface SectionImageBannerProps {
  image?: string;
  mobileImage?: string;
  heading?: string;
  subHeading?: string;
  badge?: string;
  buttonText?: string;
  buttonHref?: string;
  secondaryButtonText?: string;
  secondaryButtonHref?: string;
  layout: ImageBannerLayout;
  height?: "medium" | "large" | "screen";
  textPosition?: "center" | "bottom-left" | "bottom-center";
  fullWidth?: boolean;
}

const HEIGHT_CLASS = {
  medium: "h-[60vh] min-h-[340px] max-h-[720px]",
  large: "h-[80vh] min-h-[420px] max-h-[960px]",
  screen: "h-[100svh] min-h-[480px]",
} as const;

const OVERLAY_POSITION = {
  center: "items-center justify-center text-center",
  "bottom-left": "items-end justify-start text-left",
  "bottom-center": "items-end justify-center text-center",
} as const;

function Buttons({
  buttonText,
  buttonHref,
  secondaryButtonText,
  secondaryButtonHref,
  onImage,
  center,
}: Pick<SectionImageBannerProps, "buttonText" | "buttonHref" | "secondaryButtonText" | "secondaryButtonHref"> & {
  onImage: boolean;
  center: boolean;
}) {
  const primary = buttonText ? safeHref(buttonHref) ?? "/collection" : undefined;
  const secondary = secondaryButtonText ? safeHref(secondaryButtonHref) : undefined;
  if (!primary && !secondary) return null;
  const base = "inline-flex items-center justify-center px-7 py-3 text-xs sm:text-sm font-semibold uppercase tracking-[0.18em] transition-colors";
  return (
    <div className={`mt-6 flex flex-wrap gap-3 ${center ? "justify-center" : ""}`}>
      {primary && (
        <Link
          href={primary as any}
          className={
            onImage
              ? `${base} bg-white text-slate-900 hover:bg-slate-100`
              : `${base} bg-[var(--btn-bg,#111827)] text-[var(--btn-text,#fff)] hover:bg-[var(--btn-hover-bg,#000)]`
          }
        >
          {buttonText}
        </Link>
      )}
      {secondary && (
        <Link
          href={secondary as any}
          className={
            onImage
              ? `${base} border border-white text-white hover:bg-white/10`
              : `${base} border border-current text-[var(--heading,#111827)] hover:opacity-80`
          }
        >
          {secondaryButtonText}
        </Link>
      )}
    </div>
  );
}

function TextBlock({
  props,
  onImage,
  center,
}: {
  props: SectionImageBannerProps;
  onImage: boolean;
  center: boolean;
}) {
  const { badge, heading, subHeading } = props;
  return (
    <div className={`max-w-xl ${center ? "mx-auto" : ""}`}>
      {badge && (
        <p className={`text-[11px] sm:text-xs font-semibold uppercase tracking-[0.3em] mb-3 ${onImage ? "text-white/85" : "text-[var(--muted,#64748b)]"}`}>
          {badge}
        </p>
      )}
      {heading && (
        <h2 className={`text-3xl sm:text-4xl lg:text-5xl leading-tight ${onImage ? "text-white" : "text-[var(--heading,#111827)]"}`}>
          {heading}
        </h2>
      )}
      {subHeading && (
        <p className={`mt-4 text-sm sm:text-base leading-relaxed ${onImage ? "text-white/90" : "text-[var(--muted,#64748b)]"}`}>
          {subHeading}
        </p>
      )}
      <Buttons {...props} onImage={onImage} center={center} />
    </div>
  );
}

/** Desktop image, with an optional separate (portrait) image on phones. */
function BannerImage({ image, mobileImage, alt, sizes, priority }: { image?: string; mobileImage?: string; alt: string; sizes: string; priority?: boolean }) {
  if (!image && !mobileImage) return null;
  const desktop = image || mobileImage!;
  return (
    <>
      <Image
        src={desktop}
        alt={alt}
        fill
        sizes={sizes}
        priority={priority}
        className={`object-cover object-top ${mobileImage && image ? "hidden sm:block" : ""}`}
      />
      {mobileImage && image && (
        <Image src={mobileImage} alt={alt} fill sizes="100vw" className="object-cover object-top sm:hidden" />
      )}
    </>
  );
}

/**
 * A big, image-first banner for fashion / lookbook homepages.
 * Layouts: "full" (picture with text on it), "split-left"/"split-right" (picture + text side by side),
 * "boxed" (rounded picture inside the page width). Renders nothing without an image or a heading.
 */
export default function SectionImageBanner(props: SectionImageBannerProps) {
  const { image, mobileImage, heading, layout, height = "large", textPosition = "bottom-left", fullWidth = true } = props;
  if (!image && !mobileImage && !heading) return null;
  const alt = heading || "Banner";
  const hasImage = Boolean(image || mobileImage);

  if (layout === "split-left" || layout === "split-right") {
    const imageFirst = layout === "split-left";
    return (
      <section className="nc-SectionImageBanner grid grid-cols-1 md:grid-cols-2 items-stretch bg-[var(--surface,#f8fafc)]">
        {hasImage && (
          <div className={`relative aspect-[4/5] md:aspect-auto md:min-h-[560px] ${imageFirst ? "" : "md:order-2"}`}>
            <BannerImage image={image} mobileImage={mobileImage} alt={alt} sizes="(max-width: 768px) 100vw, 50vw" />
          </div>
        )}
        <div className={`flex items-center px-6 py-12 sm:px-12 lg:px-20 ${hasImage ? "" : "md:col-span-2 justify-center"}`}>
          <TextBlock props={props} onImage={false} center={!hasImage} />
        </div>
      </section>
    );
  }

  const isBoxed = layout === "boxed";
  const heightClass = HEIGHT_CLASS[height] ?? HEIGHT_CLASS.large;
  const position = OVERLAY_POSITION[textPosition] ?? OVERLAY_POSITION["bottom-left"];
  const center = textPosition !== "bottom-left";

  if (!hasImage) {
    // Text-only fallback (no picture uploaded yet): a calm band instead of an empty frame.
    return (
      <section className="nc-SectionImageBanner py-16 px-6 text-center bg-[var(--surface,#f8fafc)]">
        <TextBlock props={props} onImage={false} center />
      </section>
    );
  }

  return (
    <section
      className={`nc-SectionImageBanner relative overflow-hidden ${heightClass} ${
        isBoxed ? "rounded-2xl" : fullWidth ? FULL_BLEED_CLASS : ""
      }`}
    >
      <BannerImage image={image} mobileImage={mobileImage} alt={alt} sizes="100vw" />
      {(heading || props.subHeading || props.buttonText || props.badge) && (
        <>
          <div
            className={`absolute inset-0 ${
              textPosition === "center" ? "bg-black/30" : "bg-gradient-to-t from-black/60 via-black/10 to-transparent"
            }`}
            aria-hidden
          />
          <div className={`absolute inset-0 flex ${position} p-6 sm:p-10 lg:p-16`}>
            <TextBlock props={props} onImage center={center} />
          </div>
        </>
      )}
    </section>
  );
}
