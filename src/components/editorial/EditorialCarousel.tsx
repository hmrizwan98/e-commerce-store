"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

/**
 * Horizontal swipe row with round arrow buttons (fashion-store style): native scroll-snap so
 * touch swiping works everywhere; arrows only appear when there is more to scroll that way.
 */
export default function EditorialCarousel({
  children,
  label,
  className = "",
}: {
  children: React.ReactNode;
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setEdges({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    measure();
    const el = ref.current;
    if (!el) return;
    el.addEventListener("scroll", measure, { passive: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      ro?.disconnect();
    };
  }, [measure]);

  const go = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: "smooth" });
  };

  const arrow = (dir: 1 | -1) => (
    <button
      type="button"
      aria-label={dir === 1 ? "Next" : "Previous"}
      onClick={() => go(dir)}
      className={`hidden sm:flex absolute top-1/2 -translate-y-1/2 z-10 w-12 h-12 rounded-full bg-black text-white items-center justify-center shadow-lg hover:scale-105 transition ${
        dir === 1 ? "end-3" : "start-3"
      }`}
    >
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
        {dir === 1 ? <path d="M5 12h14m-6-6 6 6-6 6" /> : <path d="M19 12H5m6-6-6 6 6 6" />}
      </svg>
    </button>
  );

  return (
    <div className="relative" role="region" aria-label={label}>
      <div
        ref={ref}
        className={`flex overflow-x-auto snap-x snap-mandatory scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}
      >
        {children}
      </div>
      {!edges.start && arrow(-1)}
      {!edges.end && arrow(1)}
    </div>
  );
}
