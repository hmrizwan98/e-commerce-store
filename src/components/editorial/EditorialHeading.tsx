import React from "react";
import type { HeadingAlign } from "./editorial-utils";

/**
 * Section title for the image-led sections. "center" = the original centred title;
 * "left" = the fashion-store look: small, uppercase, letter-spaced, flush with the pictures.
 */
export default function EditorialHeading({
  heading,
  subHeading,
  align = "center",
  inset = false,
}: {
  heading?: string;
  subHeading?: string;
  align?: HeadingAlign;
  /** Full-width sections: keep the title off the very edge of the screen. */
  inset?: boolean;
}) {
  if (!heading && !subHeading) return null;
  if (align === "left") {
    return (
      <div className={`mb-5 sm:mb-6 ${inset ? "px-3 sm:px-5" : ""}`}>
        {heading && (
          <h2 className="text-lg sm:text-xl lg:text-2xl font-normal uppercase tracking-[0.06em] text-[var(--heading,#111827)]">
            {heading}
          </h2>
        )}
        {subHeading && <p className="mt-1 text-sm text-[var(--muted,#64748b)]">{subHeading}</p>}
      </div>
    );
  }
  return (
    <div className="mb-8 lg:mb-10 text-center">
      {heading && <h2 className="text-2xl sm:text-3xl lg:text-4xl text-[var(--heading,#111827)]">{heading}</h2>}
      {subHeading && <p className="mt-2 text-sm sm:text-base text-[var(--muted,#64748b)]">{subHeading}</p>}
    </div>
  );
}
