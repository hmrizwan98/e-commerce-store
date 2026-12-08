import React from "react";

/**
 * The wrapper around the filter sidebar - shared by /collection and /collection-2 so both pages
 * look the same. No card and no sticky / inner scroll: the filters run down the page next to
 * the products and everything scrolls with ONE page scroll (store owner's choice; long lists stay
 * short through collapsible groups and "+ N more" in SidebarFilters).
 */
export default function FilterSidebarPanel({ children }: { children: React.ReactNode }) {
  return <div>{children}</div>;
}
