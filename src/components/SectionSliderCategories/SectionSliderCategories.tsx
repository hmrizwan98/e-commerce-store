"use client";

import React, { FC, useCallback, useEffect, useRef, useState } from "react";
import Heading from "@/components/Heading/Heading";
import CardCategory2 from "@/components/CardCategories/CardCategory2";
import { StaticImageData } from "next/image";
import Link from "next/link";

export interface CardCategoryData {
  name: string;
  desc: string;
  img: string | StaticImageData;
  color?: string;
  /** Real category page (/category/{slug}). */
  href?: string;
}
export interface SectionSliderCategoriesProps {
  className?: string;
  itemClassName?: string;
  heading?: string;
  subHeading?: string;
  data?: CardCategoryData[];
}

/** Auto-scroll speed in px per second - slow enough to read, like a store's "shop by category" strip. */
const SPEED = 28;
/** After the shopper touches / uses the arrows, wait this long before moving again. */
const RESUME_AFTER_MS = 2500;

/**
 * "Shop by category" strip that keeps gliding slowly and endlessly (a marquee), instead of
 * jumping one card every few seconds. It is a plain horizontally scrolling row:
 * - the cards are drawn twice when they don't all fit, and the scroll position wraps by one
 *   set's width, so the loop is seamless;
 * - it pauses while the pointer is over it, while it has keyboard focus, while being touched
 *   (and a moment after), when the tab is hidden or the strip is off screen (no wasted CPU);
 * - the heading arrows move one card; phones can also swipe it (native scrolling);
 * - shoppers who ask their device for reduced motion get no auto-scroll at all.
 */
const SectionSliderCategories: FC<SectionSliderCategoriesProps> = ({
  heading = "",
  subHeading = "",
  className = "",
  itemClassName = "",
  // The store's own categories only (no demo departments); callers hide the section when empty.
  data = [],
}) => {
  const rowRef = useRef<HTMLDivElement>(null);
  const secondSetRef = useRef<HTMLUListElement>(null);
  const firstSetRef = useRef<HTMLUListElement>(null);
  const [loop, setLoop] = useState(false);
  const pos = useRef(0);
  const hover = useRef(false);
  const focus = useRef(false);
  const holdUntil = useRef(0);
  const visible = useRef(true);

  // Loop (and auto-scroll) only when the cards don't all fit on screen.
  useEffect(() => {
    const row = rowRef.current;
    const set = firstSetRef.current;
    if (!row || !set) return;
    const check = () => setLoop(set.scrollWidth > row.clientWidth + 4);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(row);
    ro.observe(set);
    return () => ro.disconnect();
  }, [data.length]);

  const setWidth = useCallback(() => {
    const a = firstSetRef.current;
    const b = secondSetRef.current;
    return a && b ? b.offsetLeft - a.offsetLeft : 0;
  }, []);

  // The gliding itself.
  useEffect(() => {
    const row = rowRef.current;
    if (!row || !loop) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    pos.current = row.scrollLeft;
    const io = new IntersectionObserver(([e]) => (visible.current = e.isIntersecting));
    io.observe(row);
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      const paused = hover.current || focus.current || now < holdUntil.current || !visible.current || document.hidden;
      if (!paused) {
        const w = setWidth();
        pos.current += (SPEED * dt) / 1000;
        if (w > 0 && pos.current >= w) pos.current -= w;
        row.scrollLeft = pos.current;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // A swipe / wheel / arrow moved it: continue from there.
    const onScroll = () => {
      if (Math.abs(row.scrollLeft - pos.current) > 2) pos.current = row.scrollLeft;
    };
    row.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      row.removeEventListener("scroll", onScroll);
    };
  }, [loop, setWidth]);

  const hold = () => (holdUntil.current = performance.now() + RESUME_AFTER_MS);

  const step = (dir: 1 | -1) => {
    const row = rowRef.current;
    const card = firstSetRef.current?.firstElementChild as HTMLElement | null;
    if (!row || !card) return;
    hold();
    const gap = parseFloat(getComputedStyle(firstSetRef.current!).columnGap || "0") || 0;
    const w = setWidth();
    // Going back from the very start of a loop: jump to the identical spot in the second set first.
    if (dir === -1 && loop && w > 0 && row.scrollLeft < card.offsetWidth) {
      row.scrollLeft += w;
      pos.current = row.scrollLeft;
    }
    row.scrollBy({ left: dir * (card.offsetWidth + gap), behavior: "smooth" });
  };

  if (!data.length) return null;

  const renderSet = (copy: boolean) => (
    <>
      {data.map((item, index) => (
        <li key={index} className={`shrink-0 w-[70cqw] sm:w-[42cqw] md:w-[31cqw] lg:w-[calc((100cqw-6rem)/4)] ${itemClassName}`} aria-hidden={copy || undefined} {...(copy ? { inert: "" } : {})}>
          <CardCategory2 featuredImage={item.img} name={item.name} desc={item.desc} bgClass={item.color} href={item.href} />
        </li>
      ))}
      <li className={`shrink-0 w-[70cqw] sm:w-[42cqw] md:w-[31cqw] lg:w-[calc((100cqw-6rem)/4)] ${itemClassName}`} aria-hidden={copy || undefined} {...(copy ? { inert: "" } : {})}>
              <div
                className={`flex-1 relative w-full h-0 rounded-2xl overflow-hidden group aspect-w-1 aspect-h-1 bg-slate-100 dark:bg-slate-800`}
              >
                <div>
                  <div className="absolute inset-y-6 inset-x-10 flex flex-col sm:items-center justify-center">
                    <div className="flex relative text-slate-900 dark:text-white">
                      <span className="text-lg font-semibold ">
                        More collections
                      </span>
                      <svg
                        className="absolute left-full w-5 h-5 ml-2 rotate-45 group-hover:scale-110 transition-transform"
                        viewBox="0 0 24 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          d="M18.0701 9.57L12.0001 3.5L5.93005 9.57"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeMiterlimit="10"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        ></path>
                        <path
                          d="M12 20.4999V3.66992"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeMiterlimit="10"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        ></path>
                      </svg>
                    </div>
                    <span className="text-sm mt-1 text-slate-800 dark:text-slate-300">
                      Show me more
                    </span>
                  </div>
                </div>
                <Link
                  href={"/collection"}
                  className="opacity-0 group-hover:opacity-100 absolute inset-0 bg-black bg-opacity-10 transition-opacity"
                ></Link>
              </div>
      </li>
    </>
  );

  return (
    <div className={`nc-SectionSliderCategories ${className}`}>
      <div className="flow-root">
        <Heading desc={subHeading} hasNextPrev onNext={() => step(1)} onPrev={() => step(-1)}>
          {heading}
        </Heading>
        <div
          ref={rowRef}
          // container-type: card widths (cqw) are a share of this row - 4 cards on desktop.
          // Soft fade at both edges while it glides, so cards don't look chopped at the sides.
          className={`overflow-x-auto overscroll-x-contain [container-type:inline-size] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
            loop ? "[mask-image:linear-gradient(to_right,transparent,#000_4%,#000_96%,transparent)]" : ""
          }`}
          onMouseEnter={() => (hover.current = true)}
          onMouseLeave={() => (hover.current = false)}
          onFocus={() => (focus.current = true)}
          onBlur={() => (focus.current = false)}
          onTouchStart={hold}
          onTouchEnd={hold}
          onWheel={hold}
        >
          <div className="flex w-max gap-5 lg:gap-8">
            <ul ref={firstSetRef} className="flex shrink-0 gap-5 lg:gap-8">
              {renderSet(false)}
            </ul>
            {loop && (
              <ul ref={secondSetRef} className="flex shrink-0 gap-5 lg:gap-8">
                {renderSet(true)}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SectionSliderCategories;
