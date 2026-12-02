'use client';

import { Popover, Transition } from '@/app/headlessui';
import { ChevronDownIcon, ChevronUpIcon, ChevronRightIcon } from '@heroicons/react/24/solid';
import React, { FC, Fragment, useState, useEffect, useLayoutEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { Route } from '@/routers/types';
import Link from 'next/link';

export interface NavItemType {
  id: string;
  name: string;
  href: Route;
  targetBlank?: boolean;
  children?: NavItemType[];
  type?: 'dropdown' | 'megaMenu' | 'none';
  isNew?: boolean;
}

export interface NavigationItemProps {
  menuItem: NavItemType;
}

/**
 * Dropdown layout by item count: up to 8 -> one column (as before); 9-16 -> two columns; more ->
 * three. Items fill DOWN each column, then the next (A-Z stays easy to scan). A very long list
 * (over 36) scrolls inside the panel instead of running off the screen.
 */
export function dropdownLayout(count: number): { cols: 1 | 2 | 3; rows: number; panel: string; scroll: boolean } {
  const cols = count > 16 ? 3 : count > 8 ? 2 : 1;
  return {
    cols,
    rows: Math.ceil(count / cols),
    panel: cols === 3 ? "w-[50rem]" : cols === 2 ? "w-[34rem]" : "w-64 sm:w-72",
    scroll: count > 36,
  };
}

/**
 * The dropdown card. A wide (multi-column) card is centred under its menu item, then nudged
 * sideways if that would run past the screen edge; the caret stays pointing at the item.
 */
// forwardRef: the Transition wrapping it passes a ref to the panel element.
const DropdownCard = React.forwardRef<HTMLDivElement, { count: number; children: React.ReactNode }>(function DropdownCard(
  { count, children },
  forwardedRef
) {
  const layout = dropdownLayout(count);
  const ref = useRef<HTMLDivElement | null>(null);
  const setRef = (node: HTMLDivElement | null) => {
    ref.current = node;
    if (typeof forwardedRef === "function") forwardedRef(node);
    else if (forwardedRef) forwardedRef.current = node;
  };
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.marginLeft = "0px"; // measure the centred position, not the previous nudge
    const r = el.getBoundingClientRect();
    const gap = 16;
    const next = r.left < gap ? gap - r.left : r.right > window.innerWidth - gap ? window.innerWidth - gap - r.right : 0;
    setShift(Math.round(next));
  }, [count]);
  return (
    <Popover.Panel
      static
      ref={setRef}
      style={{ marginLeft: shift }}
      className={`absolute left-1/2 -translate-x-1/2 z-50 ${layout.panel} max-w-[calc(100vw-2rem)] pt-3 transform sub-menu top-full`}>
      {/* Pointer Caret - stays under the menu item even when the card is nudged */}
      <div
        className="absolute top-1.5 left-1/2 -translate-x-1/2 w-3.5 h-3.5 rotate-45 bg-white dark:bg-neutral-900 border-t border-l border-neutral-200/80 dark:border-neutral-800 z-10"
        style={{ marginLeft: -shift }}
      />

      <div className="relative rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 shadow-xl shadow-neutral-900/10 dark:shadow-black/40 p-2.5 z-20">
        {/* ALL CATEGORIES HEADER */}
        <div className="px-3.5 pt-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
          ALL CATEGORIES
        </div>

        <ul
          className={`text-sm ${layout.cols === 1 ? "space-y-0.5" : "grid grid-flow-col gap-x-2 gap-y-0.5"} ${
            layout.scroll ? "max-h-[70vh] overflow-y-auto overscroll-contain" : ""
          }`}
          style={
            layout.cols === 1
              ? undefined
              : { gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${layout.rows}, auto)` }
          }>
          {children}
        </ul>
      </div>
    </Popover.Panel>
  );
});

const NavigationItem: FC<NavigationItemProps> = ({ menuItem }) => {
  const [menuCurrentHovers, setMenuCurrentHovers] = useState<string[]>([]);
  const pathname = usePathname();

  useEffect(() => {
    setMenuCurrentHovers([]);
  }, [pathname]);

  const onMouseEnterMenu = (id: string) => {
    setMenuCurrentHovers((state) => [...state, id]);
  };

  const onMouseLeaveMenu = (id: string) => {
    setMenuCurrentHovers((state) => state.filter((item) => item !== id));
  };

  /** The dropdown card (caret + "All categories" + items), laid out in columns by item count. */
  const renderDropdownCard = (count: number, items: React.ReactNode) => <DropdownCard count={count}>{items}</DropdownCard>;

  // ===================== MENU MEGAMENU =====================
  const renderMegaMenu = (menu: NavItemType) => {
    if (!menu.children) {
      return null;
    }
    const isHover = menuCurrentHovers.includes(menu.id);
    
    // Flatten menu children for vertical list rendering in compact dropdown card
    const flatItems: NavItemType[] = [];
    menu.children.forEach((group) => {
      if (group.children && group.children.length > 0) {
        flatItems.push(...group.children);
      } else {
        flatItems.push(group);
      }
    });

    return (
      <Popover
        as="li"
        className="relative menu-item menu-dropdown"
        onMouseEnter={() => onMouseEnterMenu(menu.id)}
        onMouseLeave={() => onMouseLeaveMenu(menu.id)}>
        {() => (
          <>
            <Popover.Button as={Fragment}>
              {renderMainItem(menu, isHover)}
            </Popover.Button>
            <Transition
              as={Fragment}
              show={isHover}
              enter="transition ease-out duration-150"
              enterFrom="opacity-0 translate-y-1 scale-95"
              enterTo="opacity-100 translate-y-0 scale-100"
              leave="transition ease-in duration-150"
              leaveFrom="opacity-100 translate-y-0 scale-100"
              leaveTo="opacity-0 translate-y-1 scale-95">
              {renderDropdownCard(
                flatItems.length,
                flatItems.map((item, index) => (
                  <li key={item.id || index}>{renderDropdownMenuNavlink(item)}</li>
                ))
              )}
            </Transition>
          </>
        )}
      </Popover>
    );
  };

  // ===================== MENU DROPDOWN =====================
  const renderDropdownMenu = (menuDropdown: NavItemType) => {
    const isHover = menuCurrentHovers.includes(menuDropdown.id);
    return (
      <Popover
        as="li"
        className="relative menu-item menu-dropdown"
        onMouseEnter={() => onMouseEnterMenu(menuDropdown.id)}
        onMouseLeave={() => onMouseLeaveMenu(menuDropdown.id)}>
        {() => (
          <>
            <Popover.Button as={Fragment}>
              {renderMainItem(menuDropdown, isHover)}
            </Popover.Button>
            <Transition
              as={Fragment}
              show={isHover}
              enter="transition ease-out duration-150"
              enterFrom="opacity-0 translate-y-1 scale-95"
              enterTo="opacity-100 translate-y-0 scale-100"
              leave="transition ease-in duration-150"
              leaveFrom="opacity-100 translate-y-0 scale-100"
              leaveTo="opacity-0 translate-y-1 scale-95">
              {renderDropdownCard(
                menuDropdown.children?.length ?? 0,
                menuDropdown.children?.map((i) =>
                  i.type ? (
                    renderDropdownMenuNavlinkHasChild(i)
                  ) : (
                    <li key={i.id}>{renderDropdownMenuNavlink(i)}</li>
                  )
                )
              )}
            </Transition>
          </>
        )}
      </Popover>
    );
  };

  const renderDropdownMenuNavlinkHasChild = (item: NavItemType) => {
    const isHover = menuCurrentHovers.includes(item.id);
    return (
      <Popover
        as="li"
        key={item.id}
        className="relative menu-item menu-dropdown"
        onMouseEnter={() => onMouseEnterMenu(item.id)}
        onMouseLeave={() => onMouseLeaveMenu(item.id)}>
        {() => (
          <>
            <Popover.Button as={Fragment}>
              {renderDropdownMenuNavlink(item)}
            </Popover.Button>
            <Transition
              as={Fragment}
              show={isHover}
              enter="transition ease-out duration-150"
              enterFrom="opacity-0 translate-y-1"
              enterTo="opacity-100 translate-y-0"
              leave="transition ease-in duration-150"
              leaveFrom="opacity-100 translate-y-0"
              leaveTo="opacity-0 translate-y-1">
              <Popover.Panel
                static
                className="absolute top-0 z-50 w-56 pl-2 sub-menu left-full">
                <ul className="relative grid p-2 space-y-1 text-sm bg-white dark:bg-slate-900 rounded-2xl shadow-xl ring-1 ring-black/5 dark:ring-white/10 border border-slate-100 dark:border-slate-800">
                  {item.children?.map((i) => {
                    if (i.type) {
                      return renderDropdownMenuNavlinkHasChild(i);
                    } else {
                      return (
                        <li key={i.id}>
                          {renderDropdownMenuNavlink(i)}
                        </li>
                      );
                    }
                  })}
                </ul>
              </Popover.Panel>
            </Transition>
          </>
        )}
      </Popover>
    );
  };

  const renderDropdownMenuNavlink = (item: NavItemType, isSelected = false) => {
    return (
      <Link
        onClick={() => setMenuCurrentHovers([])}
        className={`group flex items-center justify-between px-3.5 py-2.5 text-sm rounded-xl transition-all duration-150 ${
          isSelected
            ? "bg-[#FAF5F5] dark:bg-neutral-800/90 font-bold text-neutral-900 dark:text-white"
            : "font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100/60 dark:hover:bg-neutral-800/60 hover:text-neutral-900 dark:hover:text-white"
        }`}
        href={{
          pathname: item.href || undefined,
        }}>
        <span className="min-w-0 break-words">{item.name}</span>
        {item.type ? (
          <ChevronDownIcon
            className="w-4 h-4 ml-2 text-neutral-400 -rotate-90"
            aria-hidden="true"
          />
        ) : (
          <ChevronRightIcon
            className={`h-4 w-4 flex-shrink-0 transition-opacity ${
              isSelected
                ? "text-neutral-500 dark:text-neutral-400"
                : "text-neutral-400 opacity-0 group-hover:opacity-100"
            }`}
          />
        )}
      </Link>
    );
  };

  // ===================== MENU MAIN MENU =====================
  const renderMainItem = (item: NavItemType, isHover = false) => {
    return (
      <div className="flex items-center flex-shrink-0 h-full min-h-[44px]">
        <Link
          onClick={() => setMenuCurrentHovers([])}
          className={`inline-flex items-center text-sm lg:text-[15px] font-semibold text-neutral-900 dark:text-slate-100 py-2 px-3 focus:outline-none transition-all ${
            isHover
              ? "border-b-2 border-neutral-900 dark:border-white pb-0.5"
              : "border-b-2 border-transparent opacity-90 hover:opacity-100"
          }`}
          href={{
            pathname: item.href || undefined,
          }}>
          {item.name}
          {item.type && (
            isHover ? (
              <ChevronUpIcon
                className="w-4 h-4 ml-1 text-neutral-900 dark:text-white"
                aria-hidden="true"
              />
            ) : (
              <ChevronDownIcon
                className="w-4 h-4 ml-1 text-neutral-500"
                aria-hidden="true"
              />
            )
          )}
        </Link>
      </div>
    );
  };

  switch (menuItem.type) {
    case 'dropdown':
      return renderDropdownMenu(menuItem);
    case 'megaMenu':
      return renderMegaMenu(menuItem);
    default:
      return (
        <li className="flex-shrink-0 menu-item">{renderMainItem(menuItem)}</li>
      );
  }
};

export default NavigationItem;
