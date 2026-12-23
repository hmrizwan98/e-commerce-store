"use client";

import { useIsCatalogue } from "@/lib/store-mode/StoreModeContext";
import NativeSelect from "@/components/ui/NativeSelect";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  PaintBrushIcon,
  SwatchIcon,
  LanguageIcon,
  Bars3BottomLeftIcon,
  RectangleGroupIcon,
  MegaphoneIcon,
  Squares2X2Icon,
  ListBulletIcon,
  ComputerDesktopIcon,
  DeviceTabletIcon,
  DevicePhoneMobileIcon,
  ViewColumnsIcon,
  DocumentTextIcon,
  ShoppingBagIcon,
  ArrowPathIcon,
  Square3Stack3DIcon,
  AdjustmentsHorizontalIcon,
  ArrowLeftIcon,
  Bars3Icon,
  EyeIcon,
  DocumentDuplicateIcon,
  TrashIcon,
  SparklesIcon,
  PhotoIcon,
  GiftIcon,
  StarIcon,
  TagIcon,
  NewspaperIcon,
  ChevronUpIcon,
  ChevronDownIcon,
  PlusIcon,
} from "@heroicons/react/24/outline";
import ButtonPrimary from "@/shared/Button/ButtonPrimary";
import ButtonSecondary from "@/shared/Button/ButtonSecondary";
import {
  saveCustomizerDraftAction,
  publishCustomizerAction,
  discardCustomizerDraftAction,
  stagePreviewThemeAction,
  getLiveHomepageSectionsAction,
} from "./actions";
import ThemeTab from "./tabs/ThemeTab";
import ColorsTab from "./tabs/ColorsTab";
import TypographyTab from "./tabs/TypographyTab";
import ButtonsCardsTab from "./tabs/ButtonsCardsTab";
import LayoutTab from "./tabs/LayoutTab";
import PopupTab from "./tabs/PopupTab";
import HomepageTab from "./tabs/HomepageTab";
import NavigationTab from "./tabs/NavigationTab";
import ProductCardTab from "./tabs/ProductCardTab";
import ProductDetailTab from "./tabs/ProductDetailTab";
import CartTab from "./tabs/CartTab";
import ShopTab from "./tabs/ShopTab";
import AnnouncementBarInspector from "./inspectors/AnnouncementBarInspector";
import HeaderInspector from "./inspectors/HeaderInspector";
import HeroSectionInspector from "./inspectors/HeroSectionInspector";
import ProductGridSectionInspector from "./inspectors/ProductGridSectionInspector";
import CategoriesSectionInspector from "./inspectors/CategoriesSectionInspector";
import PromoSectionInspector from "./inspectors/PromoSectionInspector";
import FooterInspector from "./inspectors/FooterInspector";
import BlogSectionInspector from "./inspectors/BlogSectionInspector";
import HowItWorkSectionInspector from "./inspectors/HowItWorkSectionInspector";
import DiscoverMoreSectionInspector from "./inspectors/DiscoverMoreSectionInspector";
import EditorialSectionInspector from "./inspectors/EditorialSectionInspector";
import SocialGallerySectionInspector from "./inspectors/SocialGallerySectionInspector";
import BrandsSectionInspector from "./inspectors/BrandsSectionInspector";
import NewsletterSectionInspector from "./inspectors/NewsletterSectionInspector";
import TestimonialsSectionInspector from "./inspectors/TestimonialsSectionInspector";
import GenericSectionInspector from "./inspectors/GenericSectionInspector";
import HomepageSections, { AddSectionModal, type PickerOption } from "../../homepage/HomepageSections";
import { SECTION_META } from "../../homepage/section-meta";
import { draftPatchChanges, patchNeedsPreviewReload } from "@/lib/theme/preview-reload";
import { baselineFromLive, type SectionConflict } from "@/lib/theme/homepage-sections-sync";
import type { SystemThemeConfig } from "@/lib/theme/theme-types";
import type { HomepageSection, HomepageSectionType } from "@/types/homepage-section";
import type { NavItem } from "@/types/nav";
import type { LinkPickerOptions } from "../../menus/NavItemEditor";

export type GlobalSettingsTabKey =
  | "theme"
  | "colors"
  | "typography"
  | "buttonsCards"
  | "layout"
  | "shop"
  | "productCard"
  | "productDetail"
  | "cart"
  | "popup"
  | "navigation";

export type PreviewSurfaceKey = "home" | "collection" | "product" | "cart";

/**
 * Header/Homepage/Footer live in the "Page Sections" tree mode (left of this
 * file) rather than as flat tabs here, since they're inherently structural
 * (a live list of homepage sections to click into) - together with these
 * groups they cover the full Theme/Global/Header/Homepage/Shop/Product/
 * Cart/Footer information architecture.
 */
const GLOBAL_TAB_GROUPS: {
  groupName: string;
  tabs: { key: GlobalSettingsTabKey; label: string; icon: React.ComponentType<{ className?: string }>; savesImmediately?: boolean }[];
}[] = [
  {
    groupName: "Theme",
    tabs: [{ key: "theme", label: "Theme Preset", icon: PaintBrushIcon }],
  },
  {
    groupName: "Global",
    tabs: [
      { key: "colors", label: "Colors & Palette", icon: SwatchIcon },
      { key: "typography", label: "Typography & Fonts", icon: LanguageIcon },
      { key: "buttonsCards", label: "Buttons & Cards", icon: Square3Stack3DIcon },
      { key: "layout", label: "Layout & Container", icon: AdjustmentsHorizontalIcon },
    ],
  },
  {
    groupName: "Shop",
    tabs: [{ key: "shop", label: "Collection & Grid", icon: Squares2X2Icon }],
  },
  {
    groupName: "Product",
    tabs: [
      { key: "productCard", label: "Product Cards", icon: ViewColumnsIcon },
      { key: "productDetail", label: "Product Detail", icon: DocumentTextIcon },
    ],
  },
  {
    groupName: "Cart",
    tabs: [{ key: "cart", label: "Cart & Drawer", icon: ShoppingBagIcon }],
  },
  {
    groupName: "Navigation",
    tabs: [{ key: "navigation", label: "Navigation Menus", icon: Bars3BottomLeftIcon, savesImmediately: true }],
  },
  {
    groupName: "Popup",
    tabs: [{ key: "popup", label: "Promo Popup", icon: MegaphoneIcon }],
  },
];

const ALL_GLOBAL_TABS = GLOBAL_TAB_GROUPS.flatMap((g) => g.tabs);

const VIEWPORTS = {
  desktop: { label: "Desktop", width: 1440, icon: ComputerDesktopIcon },
  tablet: { label: "Tablet", width: 768, icon: DeviceTabletIcon },
  mobile: { label: "Mobile", width: 390, icon: DevicePhoneMobileIcon },
} as const;

type ViewportKey = keyof typeof VIEWPORTS;

const PREVIEW_SURFACES: { key: PreviewSurfaceKey; label: string }[] = [
  { key: "home", label: "Homepage" },
  { key: "collection", label: "Collection Page" },
  { key: "product", label: "Product Page" },
  { key: "cart", label: "Cart & Checkout" },
];

function mergeDraft(prev: SystemThemeConfig, patch: Partial<SystemThemeConfig>): SystemThemeConfig {
  const next: any = { ...prev };
  for (const key of Object.keys(patch) as (keyof SystemThemeConfig)[]) {
    const value = (patch as any)[key];
    if (value && typeof value === "object" && !Array.isArray(value) && typeof (prev as any)[key] === "object") {
      next[key] = { ...(prev as any)[key], ...value };
    } else {
      next[key] = value;
    }
  }
  return next as SystemThemeConfig;
}

export interface CustomizeShellProps {
  initialDraft: SystemThemeConfig;
  homepage: {
    sections: HomepageSection[];
    categoryOptions: PickerOption[];
    productOptions: PickerOption[];
    blogOptions?: PickerOption[];
    brandOptions?: PickerOption[];
    testimonialOptions?: PickerOption[];
  };
  navigation: {
    headerItems: NavItem[];
    footerItems: NavItem[];
    options: LinkPickerOptions;
  };
  /** Homepage-section sync state computed on the server (see customize/page.tsx). */
  sectionsSync?: { baseline: Record<string, number> | null; conflicts: SectionConflict[] };
}

export default function CustomizeShell({ initialDraft, homepage, navigation, sectionsSync }: CustomizeShellProps) {
  // Catalogue website: there is no cart or checkout to design.
  const isCatalogue = useIsCatalogue();
  const [editorMode, setEditorMode] = useState<"sections" | "global">("sections");
  const [activeGlobalTab, setActiveGlobalTab] = useState<GlobalSettingsTabKey | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);

  const [draft, setDraft] = useState<SystemThemeConfig>(initialDraft);
  const [dirty, setDirty] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [publishingLive, setPublishingLive] = useState(false);
  const saving = savingDraft || publishingLive;
  const [viewport, setViewport] = useState<ViewportKey>("desktop");
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(1);

  useEffect(() => {
    const updatePreviewScale = () => {
      if (!previewContainerRef.current) return;
      const availableWidth = previewContainerRef.current.clientWidth;
      const targetW = VIEWPORTS[viewport].width;

      if (availableWidth > 0 && availableWidth < targetW) {
        setPreviewScale(availableWidth / targetW);
      } else {
        setPreviewScale(1);
      }
    };

    updatePreviewScale();
    const observer = new ResizeObserver(updatePreviewScale);
    if (previewContainerRef.current) {
      observer.observe(previewContainerRef.current);
    }
    return () => observer.disconnect();
  }, [viewport]);
  
  const [previewSurface, setPreviewSurface] = useState<PreviewSurfaceKey>("home");
  // Product opened by clicking a product inside the preview (null = first product as sample).
  const [previewProductSlug, setPreviewProductSlug] = useState<string | null>(null);
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const handleSurfaceChange = (surface: PreviewSurfaceKey) => {
    setPreviewSurface(surface);
    setPreviewProductSlug(null);
    setSelectedSectionId(null);
    if (surface === "collection") {
      setEditorMode("global");
      setActiveGlobalTab("shop");
    } else if (surface === "product") {
      setEditorMode("global");
      setActiveGlobalTab("productDetail");
    } else if (surface === "cart") {
      setEditorMode("global");
      setActiveGlobalTab("cart");
    } else if (surface === "home") {
      setEditorMode("sections");
      setActiveGlobalTab(null);
    }
  };

  // Settings rendered on the server (homepage sections, card / collection / product / cart
  // settings) are staged for the preview only (themeSettings/preview - never the draft) a moment
  // after the last change, then the preview does a soft refresh (no reload, scroll kept).
  // Colours/fonts/spacing and the header/footer/announcement/popup update instantly in the
  // preview without any server round trip.
  const [stageRequest, setStageRequest] = useState(0);
  const [autoRefreshing, setAutoRefreshing] = useState(false);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const updateDraft = useCallback((patch: Partial<SystemThemeConfig>) => {
    const prev = draftRef.current;
    const next = mergeDraft(prev, patch);
    // A component re-sending the same value must not mark the draft dirty or refresh the
    // preview (this is what breaks any update -> re-render -> update feedback loop).
    if (!draftPatchChanges(prev, next, patch)) return;
    draftRef.current = next;
    setDraft(next);
    setDirty(true);
    if (patchNeedsPreviewReload(patch)) setStageRequest((n) => n + 1);
  }, []);

  const [sections, setSections] = useState<HomepageSection[]>(
    initialDraft.homepageSections ?? homepage.sections
  );
  const [addModalOpen, setAddModalOpen] = useState(false);

  // What the section list was copied from: id -> live updatedAt. Saved with every section edit so
  // Publish can tell whether the live sections changed elsewhere in the meantime.
  const sectionsBaselineRef = useRef<Record<string, number> | null>(sectionsSync?.baseline ?? null);
  const [sectionConflicts, setSectionConflicts] = useState<SectionConflict[]>(sectionsSync?.conflicts ?? []);

  const updateDraftSections = useCallback(
    (nextSections: HomepageSection[]) => {
      setSections(nextSections);
      updateDraft({ homepageSections: nextSections, homepageSectionsBaseline: sectionsBaselineRef.current });
    },
    [updateDraft]
  );

  /** Replace the editor's section list with the live sections (drops unpublished section edits). */
  const loadLiveSections = useCallback(async () => {
    try {
      // Fresh from the server - the copy from page load may itself be out of date by now.
      const live = await getLiveHomepageSectionsAction();
      sectionsBaselineRef.current = baselineFromLive(live);
      setSectionConflicts([]);
      updateDraftSections(live);
      toast.success("Loaded the live homepage sections. Save Draft to keep this.");
    } catch {
      toast.error("Couldn't load the live sections - please reload the page.");
    }
  }, [updateDraftSections]);

  // The storefront shows/hides the two built-in sections from the booleans
  // (collection.showBottomPromo / showFeaturedSection), so those booleans are the single source
  // of truth: the list always reflects them, and toggling/removing a built-in row writes them back.
  const collectionSections: HomepageSection[] = (draft.collection?.sections ?? [
    {
      id: "sec-col-promo",
      type: "promo",
      title: "Promotional Deals Banner",
      order: 0,
      isActive: draft.collection?.showBottomPromo ?? true,
      config: {},
    },
    {
      id: "sec-col-categories",
      type: "collections",
      title: "Featured Categories Carousel",
      order: 1,
      isActive: draft.collection?.showFeaturedSection ?? true,
      config: {},
    },
  ]).map((sec) =>
    sec.id === "sec-col-promo"
      ? { ...sec, isActive: draft.collection?.showBottomPromo ?? true }
      : sec.id === "sec-col-categories"
      ? { ...sec, isActive: draft.collection?.showFeaturedSection ?? true }
      : sec
  );

  const updateCollectionSections = useCallback(
    (nextSections: HomepageSection[]) => {
      const promo = nextSections.find((x) => x.id === "sec-col-promo");
      const featured = nextSections.find((x) => x.id === "sec-col-categories");
      updateDraft({
        collection: {
          ...(draft.collection ?? {}),
          sections: nextSections,
          showBottomPromo: promo ? promo.isActive !== false : false,
          showFeaturedSection: featured ? featured.isActive !== false : false,
        },
      });
    },
    [draft.collection, updateDraft]
  );

  const productSections: HomepageSection[] = (draft.productDetail?.sections ?? [
    {
      id: "sec-prod-promo",
      type: "promo",
      title: "Special Offer Banner",
      order: 0,
      isActive: draft.productDetail?.showBottomPromo ?? true,
      config: {},
    },
    {
      id: "sec-prod-related",
      type: "featuredProducts",
      title: "Customers Also Purchased",
      order: 1,
      isActive: draft.productDetail?.showRelatedProducts ?? true,
      config: {},
    },
  ]).map((sec) =>
    sec.id === "sec-prod-promo"
      ? // Product-page promo uses the Promo Banner 2 slot unless the merchant picks another.
        { ...sec, isActive: draft.productDetail?.showBottomPromo ?? true, config: { variant: 2 as const, ...(sec.config ?? {}) } }
      : sec.id === "sec-prod-related"
      ? { ...sec, isActive: draft.productDetail?.showRelatedProducts ?? true }
      : sec
  );

  const updateProductSections = useCallback(
    (nextSections: HomepageSection[]) => {
      const promo = nextSections.find((x) => x.id === "sec-prod-promo");
      const related = nextSections.find((x) => x.id === "sec-prod-related");
      updateDraft({
        productDetail: {
          ...(draft.productDetail ?? {}),
          sections: nextSections,
          showBottomPromo: promo ? promo.isActive !== false : false,
          showRelatedProducts: related ? related.isActive !== false : false,
        },
      });
    },
    [draft.productDetail, updateDraft]
  );

  const handleAddSection = (type: HomepageSectionType) => {
    const meta = SECTION_META[type];
    const targetArray =
      previewSurface === "collection"
        ? collectionSections
        : previewSurface === "product"
        ? productSections
        : sections;

    const newSec: HomepageSection = {
      id: `sec-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      type,
      title: meta ? meta.label : type,
      order: targetArray.length,
      isActive: true,
      config: {},
    };

    if (previewSurface === "collection") {
      updateCollectionSections([...collectionSections, newSec]);
    } else if (previewSurface === "product") {
      updateProductSections([...productSections, newSec]);
    } else {
      updateDraftSections([...sections, newSec]);
    }

    setAddModalOpen(false);
    setSelectedSectionId(newSec.id);
    toast.success(`Added "${newSec.title}" section to ${previewSurface === "product" ? "Product Page" : previewSurface === "collection" ? "Collection Page" : "Homepage"}.`);
  };

  const handleMoveProductSection = (index: number, direction: "up" | "down", e: React.MouseEvent) => {
    e.stopPropagation();
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= productSections.length) return;
    const next = [...productSections];
    const temp = next[index];
    next[index] = next[targetIndex];
    next[targetIndex] = temp;
    next.forEach((s, idx) => {
      s.order = idx;
    });
    updateProductSections(next);
  };

  const handleToggleProductSectionActive = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = productSections.map((s) => (s.id === id ? { ...s, isActive: !s.isActive } : s));
    updateProductSections(next);
  };

  const handleDeleteProductSection = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm("Remove this section from Product Page?")) return;
    const next = productSections.filter((s) => s.id !== id);
    updateProductSections(next);
    if (selectedSectionId === id) setSelectedSectionId(null);
    toast.success("Section removed.");
  };

  const handleMoveCollectionSection = (index: number, direction: "up" | "down", e: React.MouseEvent) => {
    e.stopPropagation();
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= collectionSections.length) return;
    const next = [...collectionSections];
    const temp = next[index];
    next[index] = next[targetIndex];
    next[targetIndex] = temp;
    next.forEach((s, idx) => {
      s.order = idx;
    });
    updateCollectionSections(next);
  };

  const handleToggleCollectionSectionActive = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = collectionSections.map((s) => (s.id === id ? { ...s, isActive: !s.isActive } : s));
    updateCollectionSections(next);
  };

  const handleDeleteCollectionSection = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm("Remove this section from Collection Page?")) return;
    const next = collectionSections.filter((s) => s.id !== id);
    updateCollectionSections(next);
    if (selectedSectionId === id) setSelectedSectionId(null);
    toast.success("Section removed.");
  };

  const handleMoveSection = (index: number, direction: "up" | "down", e: React.MouseEvent) => {
    e.stopPropagation();
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= sections.length) return;
    const next = [...sections];
    const temp = next[index];
    next[index] = next[targetIndex];
    next[targetIndex] = temp;
    next.forEach((s, idx) => {
      s.order = idx;
    });
    updateDraftSections(next);
  };

  const handleToggleSectionActive = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = sections.map((s) => (s.id === id ? { ...s, isActive: !s.isActive } : s));
    updateDraftSections(next);
  };

  const handleDeleteSection = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm("Remove this section from draft?")) return;
    const next = sections.filter((s) => s.id !== id).map((s, idx) => ({ ...s, order: idx }));
    updateDraftSections(next);
    if (selectedSectionId === id) setSelectedSectionId(null);
    toast.success("Section removed from draft.");
  };

  const sendPreviewUpdate = useCallback((theme: SystemThemeConfig) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage({ type: "theme-preview-update", theme }, window.location.origin);
  }, []);

  useEffect(() => {
    if (!previewLoaded) return;
    const t = setTimeout(() => sendPreviewUpdate(draft), 150);
    return () => clearTimeout(t);
  }, [draft, previewLoaded, sendPreviewUpdate]);

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === "theme-preview-ready") {
        setPreviewLoaded(true);
        sendPreviewUpdate(draft);
      }
      // A storefront link clicked inside the preview (PreviewRuntime) - switch the preview page
      // without touching the editor's selected tab/section.
      if (event.data?.type === "theme-preview-navigate") {
        const surface = event.data.surface as PreviewSurfaceKey;
        if (surface === "home" || surface === "collection" || surface === "product" || surface === "cart") {
          setPreviewSurface(surface);
          setPreviewProductSlug(surface === "product" && typeof event.data.productSlug === "string" ? event.data.productSlug : null);
        }
      }
    }
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [draft, sendPreviewUpdate]);

  useEffect(() => {
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  const handleSaveDraft = async () => {
    setSavingDraft(true);
    try {
      const res = await saveCustomizerDraftAction(draft);
      if (res.ok) {
        toast.success("Draft theme saved.");
        setDirty(false);
      } else {
        toast.error("Failed to save draft.");
      }
    } finally {
      setSavingDraft(false);
    }
  };

  useEffect(() => {
    if (!stageRequest) return;
    const timer = setTimeout(async () => {
      setAutoRefreshing(true);
      try {
        const res = await stagePreviewThemeAction(draftRef.current);
        if (res.ok) {
          iframeRef.current?.contentWindow?.postMessage({ type: "theme-preview-refresh" }, window.location.origin);
        }
      } catch {
        toast.error("Couldn't update the preview - use the refresh button.");
      } finally {
        setAutoRefreshing(false);
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [stageRequest]);

  const previewSrc = `/admin/theme-customizer-preview?page=${previewSurface}${
    previewSurface === "product" && previewProductSlug ? `&product=${encodeURIComponent(previewProductSlug)}` : ""
  }`;

  const handleRefreshPreview = async () => {
    setSavingDraft(true);
    try {
      const res = await saveCustomizerDraftAction(draft);
      if (res.ok) {
        setDirty(false);
        setPreviewLoaded(false);
        setReloadKey((k) => k + 1);
      } else {
        toast.error("Failed to save draft before reloading.");
      }
    } finally {
      setSavingDraft(false);
    }
  };

  const handlePublish = async (force = false) => {
    setPublishingLive(true);
    try {
      const saveRes = await saveCustomizerDraftAction(draft);
      if (!saveRes.ok) {
        toast.error("Failed to save draft before publishing.");
        return;
      }
      const pubRes = await publishCustomizerAction({ force });
      if (pubRes.ok) {
        if (pubRes.sectionsBaseline) sectionsBaselineRef.current = pubRes.sectionsBaseline;
        setSectionConflicts([]);
        toast.success("Published theme live to your storefront!");
        setDirty(false);
      } else {
        // Nothing was published: the live homepage sections changed since this editor copied them.
        setSectionConflicts(pubRes.conflicts);
        toast.error("Not published - your homepage sections changed elsewhere. Review the notice above.");
      }
    } catch {
      toast.error("Failed to publish.");
    } finally {
      setPublishingLive(false);
    }
  };

  const handleDiscardConfirmed = async () => {
    setSavingDraft(true);
    setConfirmDiscardOpen(false);
    try {
      const res = await discardCustomizerDraftAction();
      if (res.ok) {
        setDraft(res.config);
        setDirty(false);
        toast.success("Draft discarded - reverted to published live theme.");
        // Reload so the editor shows the LIVE homepage sections (the draft copy was cleared).
        setTimeout(() => window.location.reload(), 600);
      } else {
        toast.error("Failed to discard draft.");
      }
    } finally {
      setSavingDraft(false);
    }
  };

  const activeGlobalTabMeta = useMemo(
    () => ALL_GLOBAL_TABS.find((t) => t.key === activeGlobalTab)!,
    [activeGlobalTab]
  );

  // A selected section can be on the homepage OR on the product / collection page lists - their
  // inspectors used to open only for homepage sections, so product-page sections (e.g. the
  // "Special Offer Banner") could not be edited. Built-ins whose content the page computes
  // itself (related products, the collection page's own promo/categories) stay toggle/reorder only.
  const NON_EDITABLE_PAGE_SECTIONS = ["sec-prod-related", "sec-col-promo", "sec-col-categories"];
  const selectedSectionScope: "home" | "product" | "collection" | null = useMemo(() => {
    if (!selectedSectionId) return null;
    if (sections.some((s) => s.id === selectedSectionId)) return "home";
    if (NON_EDITABLE_PAGE_SECTIONS.includes(selectedSectionId)) return null;
    if (productSections.some((s) => s.id === selectedSectionId)) return "product";
    if (collectionSections.some((s) => s.id === selectedSectionId)) return "collection";
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections, productSections, collectionSections, selectedSectionId]);

  const selectedHomepageSection = useMemo(() => {
    const list = selectedSectionScope === "product" ? productSections : selectedSectionScope === "collection" ? collectionSections : sections;
    return list.find((s) => s.id === selectedSectionId);
  }, [sections, productSections, collectionSections, selectedSectionId, selectedSectionScope]);

  const updateSelectedSection = (patch: Partial<HomepageSection>) => {
    if (!selectedSectionId) return;
    if (selectedSectionScope === "product") {
      updateProductSections(productSections.map((s) => (s.id === selectedSectionId ? { ...s, ...patch } : s)));
      return;
    }
    if (selectedSectionScope === "collection") {
      updateCollectionSections(collectionSections.map((s) => (s.id === selectedSectionId ? { ...s, ...patch } : s)));
      return;
    }
    const next = sections.map((s) => (s.id === selectedSectionId ? { ...s, ...patch } : s));
    updateDraftSections(next);
  };

  const renderSectionInspectorContent = () => {
    if (!selectedSectionId) return null;

    if (selectedSectionId === "announcement-bar") {
      return <AnnouncementBarInspector draft={draft} onChange={updateDraft} />;
    }
    if (selectedSectionId === "header") {
      return <HeaderInspector draft={draft} onChange={updateDraft} />;
    }
    if (selectedSectionId === "footer") {
      return <FooterInspector draft={draft} onChange={updateDraft} />;
    }

    if (selectedHomepageSection) {
      const type = selectedHomepageSection.type;
      if (type === "hero") {
        return <HeroSectionInspector draft={draft} onChange={updateDraft} />;
      }
      if (["featuredProducts", "newArrivals", "bestSellers", "onSale", "largeProductSlider", "featureItemsGrid"].includes(type)) {
        return (
          <ProductGridSectionInspector
            draft={draft}
            onChange={updateDraft}
            section={selectedHomepageSection}
            onChangeSection={updateSelectedSection}
            productOptions={homepage.productOptions}
            categoryOptions={homepage.categoryOptions}
          />
        );
      }
      if (type === "exploreGrid" || type === "collections") {
        return (
          <CategoriesSectionInspector
            draft={draft}
            onChange={updateDraft}
            section={selectedHomepageSection}
            onChangeSection={updateSelectedSection}
            categoryOptions={homepage.categoryOptions}
          />
        );
      }
      if (type === "promo") {
        return (
          <PromoSectionInspector
            draft={draft}
            onChange={updateDraft}
            section={selectedHomepageSection}
            onChangeSection={updateSelectedSection}
          />
        );
      }
      if (type === "blog") {
        return (
          <BlogSectionInspector
            section={selectedHomepageSection}
            onChange={updateSelectedSection}
            blogOptions={homepage.blogOptions}
          />
        );
      }
      if (type === "howItWork") {
        return <HowItWorkSectionInspector section={selectedHomepageSection} onChange={updateSelectedSection} />;
      }
      if (type === "discoverMore") {
        return <DiscoverMoreSectionInspector section={selectedHomepageSection} onChange={updateSelectedSection} />;
      }
      if (type === "imageBanner" || type === "imageTiles" || type === "productGrid") {
        return (
          <EditorialSectionInspector
            section={selectedHomepageSection}
            onChange={updateSelectedSection}
            productOptions={homepage.productOptions}
          />
        );
      }
      if (type === "socialGallery") {
        return <SocialGallerySectionInspector section={selectedHomepageSection} onChange={updateSelectedSection} />;
      }
      if (type === "brands") {
        return (
          <BrandsSectionInspector
            section={selectedHomepageSection}
            onChange={updateSelectedSection}
            brandOptions={homepage.brandOptions ?? []}
          />
        );
      }
      if (type === "newsletter") {
        return <NewsletterSectionInspector section={selectedHomepageSection} onChange={updateSelectedSection} />;
      }
      if (type === "testimonials") {
        return (
          <TestimonialsSectionInspector
            section={selectedHomepageSection}
            onChange={updateSelectedSection}
            testimonialOptions={homepage.testimonialOptions ?? []}
          />
        );
      }
      return <GenericSectionInspector section={selectedHomepageSection} onChange={updateSelectedSection} />;
    }

    return null;
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 space-y-4 font-sans text-slate-900 dark:text-slate-100 h-full">
      {sectionConflicts.length > 0 && (
        <div role="alert" className="p-3.5 rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-xs space-y-2 shrink-0">
          <p className="font-bold text-sm">Your homepage sections changed outside this editor</p>
          <p>
            Since this draft copied the homepage sections, the live sections were changed somewhere else
            {sectionConflicts.some((c) => "title" in c)
              ? ` (${sectionConflicts
                  .filter((c): c is Extract<SectionConflict, { title: string }> => "title" in c)
                  .map((c) => `${c.title || c.id}: ${c.kind === "added-elsewhere" ? "added" : c.kind === "deleted-elsewhere" ? "deleted" : "edited"}`)
                  .join(", ")})`
              : ""}
            . Publishing now would overwrite those changes, so nothing has been published.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void loadLiveSections()} className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold">
              Load live sections (recommended)
            </button>
            {!sectionConflicts.some((c) => c.kind === "stale-draft") && (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  if (window.confirm("Publish anyway? Live section changes made elsewhere will be replaced by this draft (sections added elsewhere are kept).")) void handlePublish(true);
                }}
                className="px-3 py-1.5 rounded-lg border border-amber-400 font-bold disabled:opacity-50"
              >
                Publish anyway
              </button>
            )}
          </div>
        </div>
      )}
      {/* Top Shopify-Style Editor Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-sm">
            🎨
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-extrabold tracking-tight">Theme Editor</h1>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-900">
                Preset: {draft.presetId}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {dirty ? (
                <span className="text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" /> Unsaved draft changes
                </span>
              ) : (
                <span className="text-emerald-600 dark:text-emerald-400 font-medium">All edits saved in draft</span>
              )}
            </p>
          </div>
        </div>

        {/* Center Page & Viewport Switcher */}
        <div className="flex items-center gap-2">
          {/* Surface Page Selector */}
          <NativeSelect size="sm"
            value={previewSurface}
            onChange={(e) => handleSurfaceChange(e.target.value as PreviewSurfaceKey)}
            className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 cursor-pointer focus:outline-none"
          >
            {PREVIEW_SURFACES.filter((s) => !(isCatalogue && s.key === "cart")).map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </NativeSelect>

          {/* Viewport switcher */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            {(Object.keys(VIEWPORTS) as ViewportKey[]).map((key) => {
              const v = VIEWPORTS[key];
              const Icon = v.icon;
              return (
                <button
                  key={key}
                  onClick={() => setViewport(key)}
                  title={v.label}
                  className={`p-1.5 rounded-lg text-xs font-medium transition-colors ${
                    viewport === key
                      ? "bg-white dark:bg-slate-700 shadow-xs text-slate-900 dark:text-slate-100"
                      : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              );
            })}
          </div>

          <button
            onClick={handleRefreshPreview}
            disabled={saving}
            title="Reload preview"
            className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 disabled:opacity-50"
          >
            <ArrowPathIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setConfirmDiscardOpen(true)}
            disabled={saving || !dirty}
            className="px-4 py-2.5 text-xs font-bold rounded-xl text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700/80 shrink-0 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            Discard
          </button>

          <button
            type="button"
            onClick={handleSaveDraft}
            disabled={savingDraft || publishingLive}
            className="px-5 py-2.5 text-xs font-bold rounded-xl text-indigo-700 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800/60 shrink-0 shadow-2xs active:scale-95 disabled:opacity-50 transition-all flex items-center gap-2 cursor-pointer"
          >
            {savingDraft ? <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" /> : null}
            {savingDraft ? "Saving Draft..." : "Save Draft"}
          </button>

          <button
            type="button"
            onClick={() => void handlePublish()}
            disabled={savingDraft || publishingLive}
            className="px-6 py-2.5 text-xs font-extrabold rounded-xl text-white bg-indigo-600 hover:bg-indigo-700 shrink-0 shadow-md shadow-indigo-500/25 active:scale-95 disabled:opacity-50 transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            {publishingLive ? <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" /> : null}
            {publishingLive ? "Publishing Live..." : "🚀 Publish Live"}
          </button>
        </div>
      </div>

      {/* Main 3-Panel Studio Grid */}
      <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-4 items-stretch">
        {/* Left Navigation & Inspector Panel */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs flex flex-col h-full min-h-[500px] xl:min-h-0">
          {/* Top Panel Mode Tabs */}
          <div className="grid grid-cols-2 p-1.5 bg-slate-100 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 shrink-0">
            <button
              onClick={() => {
                setEditorMode("sections");
                setSelectedSectionId(null);
              }}
              className={`py-2 px-3 text-xs font-bold rounded-xl flex items-center justify-center gap-2 transition-all ${
                editorMode === "sections"
                  ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs"
                  : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
              }`}
            >
              <RectangleGroupIcon className="w-4 h-4" />
              Page Sections
            </button>
            <button
              onClick={() => {
                setEditorMode("global");
                setSelectedSectionId(null);
              }}
              className={`py-2 px-3 text-xs font-bold rounded-xl flex items-center justify-center gap-2 transition-all ${
                editorMode === "global"
                  ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs"
                  : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
              }`}
            >
              <SwatchIcon className="w-4 h-4" />
              Global Settings
            </button>
          </div>

          {/* Mode 1: Sections & Tree View */}
          {editorMode === "sections" && (
            <div className="p-4 flex-1 flex flex-col space-y-4 overflow-y-auto">
              {selectedSectionId ? (
                /* Contextual Section Inspector Header & Form */
                <div className="space-y-4">
                  <button
                    onClick={() => setSelectedSectionId(null)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    <ArrowLeftIcon className="w-3.5 h-3.5" /> Back to Page Structure
                  </button>
                  {renderSectionInspectorContent()}
                </div>
              ) : (
                /* Modular Sections Tree View */
                <div className="space-y-4">
                  {previewSurface !== "home" && (
                    <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 rounded-xl text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold block">Previewing {PREVIEW_SURFACES.find((s) => s.key === previewSurface)?.label}</span>
                        <span className="text-[11px] opacity-90 block">Page Sections below structure the Homepage.</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSurfaceChange(previewSurface)}
                        className="px-2.5 py-1 text-[11px] font-bold bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition-all shrink-0 cursor-pointer"
                      >
                        Edit {PREVIEW_SURFACES.find((s) => s.key === previewSurface)?.label} Settings
                      </button>
                    </div>
                  )}

                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        Page Structure
                      </h3>
                      <p className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                        {previewSurface === "home"
                          ? "Homepage Layout"
                          : `${PREVIEW_SURFACES.find((s) => s.key === previewSurface)?.label} Layout`}
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500">
                      {previewSurface === "home" ? homepage.sections.length + 3 : 5} Sections
                    </span>
                  </div>

                  {/* Section List */}
                  <div className="space-y-2">
                    {/* Fixed Announcement Bar */}
                    <div
                      onClick={() => setSelectedSectionId("announcement-bar")}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-lg">📢</span>
                        <div>
                          <span className="block text-xs font-bold">Announcement Bar</span>
                          <span className="block text-[11px] text-slate-500">Top offer message banner</span>
                        </div>
                      </div>
                      <span className="text-xs text-indigo-600 font-semibold">Inspect →</span>
                    </div>

                    {/* Fixed Header */}
                    <div
                      onClick={() => setSelectedSectionId("header")}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-lg">🧭</span>
                        <div>
                          <span className="block text-xs font-bold">Header &amp; Navigation</span>
                          <span className="block text-[11px] text-slate-500">Logo, menu &amp; header icons</span>
                        </div>
                      </div>
                      <span className="text-xs text-indigo-600 font-semibold">Inspect →</span>
                    </div>

                    {/* Page Specific Sections */}
                    {previewSurface === "home" && (
                      <div className="space-y-2 pt-2">
                        <div className="flex items-center justify-between px-1 pb-1">
                          <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                            Modular Sections
                          </div>
                          <button
                            type="button"
                            onClick={() => setAddModalOpen(true)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-bold rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors"
                          >
                            <PlusIcon className="w-3.5 h-3.5" /> Add Section
                          </button>
                        </div>

                        {sections.map((sec, index) => {
                          const meta = SECTION_META[sec.type];
                          const isSelected = selectedSectionId === sec.id;
                          const isHidden = sec.isActive === false;

                          return (
                            <div
                              key={sec.id}
                              onClick={() => setSelectedSectionId(sec.id)}
                              className={`p-2.5 rounded-xl border transition-all cursor-pointer group flex items-center justify-between ${
                                isSelected
                                  ? "border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/30 shadow-xs"
                                  : isHidden
                                  ? "border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 opacity-60"
                                  : "border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-white dark:bg-slate-900 shadow-2xs"
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="flex flex-col gap-0.5 text-slate-400 opacity-60 group-hover:opacity-100">
                                  <button
                                    type="button"
                                    onClick={(e) => handleMoveSection(index, "up", e)}
                                    disabled={index === 0}
                                    className="hover:text-indigo-600 disabled:opacity-20"
                                  >
                                    <ChevronUpIcon className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => handleMoveSection(index, "down", e)}
                                    disabled={index === sections.length - 1}
                                    className="hover:text-indigo-600 disabled:opacity-20"
                                  >
                                    <ChevronDownIcon className="w-3 h-3" />
                                  </button>
                                </div>
                                <span className="text-base">{meta ? meta.icon : "📦"}</span>
                                <div className="min-w-0">
                                  <span className="block text-xs font-bold truncate">{sec.title || (meta ? meta.label : sec.type)}</span>
                                  <span className="block text-[10px] text-slate-400 uppercase tracking-wider font-mono">{sec.type}</span>
                                </div>
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => handleToggleSectionActive(sec.id, e)}
                                  className={`p-1 rounded-lg transition-colors ${
                                    isHidden
                                      ? "text-slate-400 hover:text-slate-600"
                                      : "text-emerald-600 dark:text-emerald-400 hover:text-emerald-700"
                                  }`}
                                  title={isHidden ? "Hidden (Click to show)" : "Visible (Click to hide)"}
                                >
                                  <EyeIcon className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => handleDeleteSection(sec.id, e)}
                                  className="p-1 text-slate-400 hover:text-rose-600 rounded-lg transition-colors"
                                  title="Delete Section"
                                >
                                  <TrashIcon className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {previewSurface === "collection" && (
                      <div className="space-y-2 pt-2">
                        <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 px-1 pb-1">
                          Collection Page Layout &amp; Header
                        </div>

                        <div
                          onClick={() => {
                            setEditorMode("global");
                            setActiveGlobalTab("shop");
                          }}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-white dark:bg-slate-900 flex items-center justify-between cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <span className="text-lg">🖼️</span>
                            <div>
                              <span className="block text-xs font-bold">Collection Hero &amp; Banner</span>
                              <span className="block text-[11px] text-slate-500">Collection title, description &amp; hero banner</span>
                            </div>
                          </div>
                          <span className="text-xs text-indigo-600 font-semibold">Inspect →</span>
                        </div>

                        <div
                          onClick={() => {
                            setEditorMode("global");
                            setActiveGlobalTab("shop");
                          }}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-white dark:bg-slate-900 flex items-center justify-between cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <span className="text-lg">🎛️</span>
                            <div>
                              <span className="block text-xs font-bold">Category Filters &amp; Sidebar</span>
                              <span className="block text-[11px] text-slate-500">Filter accordion, colors, sizes &amp; sorting</span>
                            </div>
                          </div>
                          <span className="text-xs text-indigo-600 font-semibold">Inspect →</span>
                        </div>

                        <div
                          onClick={() => {
                            setEditorMode("global");
                            setActiveGlobalTab("shop");
                          }}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-white dark:bg-slate-900 flex items-center justify-between cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <span className="text-lg">🛍️</span>
                            <div>
                              <span className="block text-xs font-bold">Product Grid Layout</span>
                              <span className="block text-[11px] text-slate-500">Products per row (2-5), card variant &amp; ratio</span>
                            </div>
                          </div>
                          <span className="text-xs text-indigo-600 font-semibold">Inspect →</span>
                        </div>

                        {/* Modular Collection Sections (Dynamic Add/Reorder/Delete) */}
                        <div className="pt-3">
                          <div className="flex items-center justify-between px-1 pb-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                            <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                              Modular Collection Sections
                            </div>
                            <button
                              type="button"
                              onClick={() => setAddModalOpen(true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors cursor-pointer"
                            >
                              <PlusIcon className="w-3.5 h-3.5" /> Add Section
                            </button>
                          </div>

                          <p className="px-1 pb-2 text-[11px] leading-snug text-amber-700 dark:text-amber-400">
                            The two built-in sections keep their usual place (show/hide them here). Sections you add appear below the page content, in the order shown here.
                          </p>
                          {collectionSections.map((sec, index) => {
                            const meta = SECTION_META[sec.type];
                            const isSelected = selectedSectionId === sec.id;
                            const isHidden = sec.isActive === false;

                            return (
                              <div
                                key={sec.id}
                                onClick={() => setSelectedSectionId(sec.id)}
                                className={`p-2.5 mb-2 rounded-xl border transition-all cursor-pointer group flex items-center justify-between ${
                                  isSelected
                                    ? "border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/30 shadow-xs"
                                    : isHidden
                                    ? "border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 opacity-60"
                                    : "border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-white dark:bg-slate-900 shadow-2xs"
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="flex flex-col gap-0.5 text-slate-400 opacity-60 group-hover:opacity-100">
                                    <button
                                      type="button"
                                      onClick={(e) => handleMoveCollectionSection(index, "up", e)}
                                      disabled={index === 0}
                                      className="hover:text-indigo-600 disabled:opacity-20"
                                    >
                                      <ChevronUpIcon className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => handleMoveCollectionSection(index, "down", e)}
                                      disabled={index === collectionSections.length - 1}
                                      className="hover:text-indigo-600 disabled:opacity-20"
                                    >
                                      <ChevronDownIcon className="w-3 h-3" />
                                    </button>
                                  </div>
                                  <span className="text-base">{meta ? meta.icon : "📦"}</span>
                                  <div className="min-w-0">
                                    <span className="block text-xs font-bold truncate">{sec.title || (meta ? meta.label : sec.type)}</span>
                                    <span className="block text-[10px] text-slate-400 uppercase tracking-wider font-mono">{sec.type}</span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={(e) => handleToggleCollectionSectionActive(sec.id, e)}
                                    className={`p-1 rounded-lg transition-colors ${
                                      isHidden
                                        ? "text-slate-400 hover:text-slate-600"
                                        : "text-emerald-600 dark:text-emerald-400 hover:text-emerald-700"
                                    }`}
                                    title={isHidden ? "Hidden (Click to show)" : "Visible (Click to hide)"}
                                  >
                                    <EyeIcon className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => handleDeleteCollectionSection(sec.id, e)}
                                    className="p-1 text-slate-400 hover:text-rose-600 rounded-lg transition-colors"
                                    title="Delete Section"
                                  >
                                    <TrashIcon className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {previewSurface === "product" && (
                      <div className="space-y-2 pt-2">
                        <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 px-1 pb-1">
                          Product Page Layout &amp; Detail
                        </div>

                        <div
                          onClick={() => {
                            setEditorMode("global");
                            setActiveGlobalTab("productDetail");
                          }}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-white dark:bg-slate-900 flex items-center justify-between cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <span className="text-lg">📸</span>
                            <div>
                              <span className="block text-xs font-bold">Product Media Gallery</span>
                              <span className="block text-[11px] text-slate-500">Image ratio, thumbnails layout &amp; zoom</span>
                            </div>
                          </div>
                          <span className="text-xs text-indigo-600 font-semibold">Inspect →</span>
                        </div>

                        <div
                          onClick={() => {
                            setEditorMode("global");
                            setActiveGlobalTab("productDetail");
                          }}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-white dark:bg-slate-900 flex items-center justify-between cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <span className="text-lg">🏷️</span>
                            <div>
                              <span className="block text-xs font-bold">Product Details &amp; Add To Cart</span>
                              <span className="block text-[11px] text-slate-500">Price, variants, stock status &amp; buy bar</span>
                            </div>
                          </div>
                          <span className="text-xs text-indigo-600 font-semibold">Inspect →</span>
                        </div>

                        <div
                          onClick={() => {
                            setEditorMode("global");
                            setActiveGlobalTab("productCard");
                          }}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-white dark:bg-slate-900 flex items-center justify-between cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <span className="text-lg">🎴</span>
                            <div>
                              <span className="block text-xs font-bold">Product Card Tokens</span>
                              <span className="block text-[11px] text-slate-500">Card variants, badges &amp; action buttons</span>
                            </div>
                          </div>
                          <span className="text-xs text-indigo-600 font-semibold">Inspect →</span>
                        </div>

                        {/* Modular Product Page Sections (Dynamic Add/Reorder/Delete) */}
                        <div className="pt-3">
                          <div className="flex items-center justify-between px-1 pb-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                            <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                              Modular Product Page Sections
                            </div>
                            <button
                              type="button"
                              onClick={() => setAddModalOpen(true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors cursor-pointer"
                            >
                              <PlusIcon className="w-3.5 h-3.5" /> Add Section
                            </button>
                          </div>

                          <p className="px-1 pb-2 text-[11px] leading-snug text-amber-700 dark:text-amber-400">
                            The two built-in sections keep their usual place (show/hide them here). Sections you add appear below the page content, in the order shown here.
                          </p>
                          {productSections.map((sec, index) => {
                            const meta = SECTION_META[sec.type];
                            const isSelected = selectedSectionId === sec.id;
                            const isHidden = sec.isActive === false;

                            return (
                              <div
                                key={sec.id}
                                onClick={() => setSelectedSectionId(sec.id)}
                                className={`p-2.5 mb-2 rounded-xl border transition-all cursor-pointer group flex items-center justify-between ${
                                  isSelected
                                    ? "border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/30 shadow-xs"
                                    : isHidden
                                    ? "border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 opacity-60"
                                    : "border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-white dark:bg-slate-900 shadow-2xs"
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="flex flex-col gap-0.5 text-slate-400 opacity-60 group-hover:opacity-100">
                                    <button
                                      type="button"
                                      onClick={(e) => handleMoveProductSection(index, "up", e)}
                                      disabled={index === 0}
                                      className="hover:text-indigo-600 disabled:opacity-20"
                                    >
                                      <ChevronUpIcon className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => handleMoveProductSection(index, "down", e)}
                                      disabled={index === productSections.length - 1}
                                      className="hover:text-indigo-600 disabled:opacity-20"
                                    >
                                      <ChevronDownIcon className="w-3 h-3" />
                                    </button>
                                  </div>
                                  <span className="text-base">{meta ? meta.icon : "📦"}</span>
                                  <div className="min-w-0">
                                    <span className="block text-xs font-bold truncate">{sec.title || (meta ? meta.label : sec.type)}</span>
                                    <span className="block text-[10px] text-slate-400 uppercase tracking-wider font-mono">{sec.type}</span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={(e) => handleToggleProductSectionActive(sec.id, e)}
                                    className={`p-1 rounded-lg transition-colors ${
                                      isHidden
                                        ? "text-slate-400 hover:text-slate-600"
                                        : "text-emerald-600 dark:text-emerald-400 hover:text-emerald-700"
                                    }`}
                                    title={isHidden ? "Hidden (Click to show)" : "Visible (Click to hide)"}
                                  >
                                    <EyeIcon className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => handleDeleteProductSection(sec.id, e)}
                                    className="p-1 text-slate-400 hover:text-rose-600 rounded-lg transition-colors"
                                    title="Delete Section"
                                  >
                                    <TrashIcon className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {previewSurface === "cart" && (
                      <div className="space-y-2 pt-2">
                        <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 px-1 pb-1">
                          Cart &amp; Checkout Sections
                        </div>

                        <div
                          onClick={() => {
                            setEditorMode("global");
                            setActiveGlobalTab("cart");
                          }}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-white dark:bg-slate-900 flex items-center justify-between cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <span className="text-lg">🛒</span>
                            <div>
                              <span className="block text-xs font-bold">Cart Items &amp; Drawer</span>
                              <span className="block text-[11px] text-slate-500">Drawer layout, items list &amp; free shipping bar</span>
                            </div>
                          </div>
                          <span className="text-xs text-indigo-600 font-semibold">Inspect →</span>
                        </div>

                        <div
                          onClick={() => {
                            setEditorMode("global");
                            setActiveGlobalTab("cart");
                          }}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-white dark:bg-slate-900 flex items-center justify-between cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <span className="text-lg">💳</span>
                            <div>
                              <span className="block text-xs font-bold">Order Summary &amp; Checkout Actions</span>
                              <span className="block text-[11px] text-slate-500">Subtotal calculation, promo box &amp; checkout CTA</span>
                            </div>
                          </div>
                          <span className="text-xs text-indigo-600 font-semibold">Inspect →</span>
                        </div>
                      </div>
                    )}

                    {/* Fixed Footer */}
                    <div
                      onClick={() => setSelectedSectionId("footer")}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between cursor-pointer transition-colors pt-2"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-lg">🦶</span>
                        <div>
                          <span className="block text-xs font-bold">Footer</span>
                          <span className="block text-[11px] text-slate-500">Columns, copyright &amp; payment icons</span>
                        </div>
                      </div>
                      <span className="text-xs text-indigo-600 font-semibold">Inspect →</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Mode 2: Global Settings */}
          {editorMode === "global" && (
            <div className="p-4 flex-1 flex flex-col space-y-4 overflow-y-auto">
              {activeGlobalTab ? (
                /* Sub-Inspector Form View */
                <div className="space-y-4">
                  <button
                    onClick={() => setActiveGlobalTab(null)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    <ArrowLeftIcon className="w-3.5 h-3.5" /> Back to Global Settings
                  </button>

                  <div className="space-y-4">
                    {ALL_GLOBAL_TABS.find((t) => t.key === activeGlobalTab)?.savesImmediately && (
                      <p className="text-[11px] leading-snug p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
                        Saves straight to your live store when you click Save in this tab - it isn&apos;t part of Save Draft, Publish or Discard.
                      </p>
                    )}
                    {activeGlobalTab === "theme" && <ThemeTab draft={draft} onChange={updateDraft} />}
                    {activeGlobalTab === "colors" && <ColorsTab draft={draft} onChange={updateDraft} />}
                    {activeGlobalTab === "typography" && <TypographyTab draft={draft} onChange={updateDraft} />}
                    {activeGlobalTab === "buttonsCards" && <ButtonsCardsTab draft={draft} onChange={updateDraft} />}
                    {activeGlobalTab === "layout" && <LayoutTab draft={draft} onChange={updateDraft} />}
                    {activeGlobalTab === "shop" && <ShopTab draft={draft} onChange={updateDraft} />}
                    {activeGlobalTab === "productCard" && <ProductCardTab draft={draft} onChange={updateDraft} />}
                    {activeGlobalTab === "productDetail" && <ProductDetailTab draft={draft} onChange={updateDraft} />}
                    {activeGlobalTab === "cart" && <CartTab draft={draft} onChange={updateDraft} />}
                    {activeGlobalTab === "popup" && <PopupTab draft={draft} onChange={updateDraft} />}
                    {activeGlobalTab === "navigation" && <NavigationTab {...navigation} />}
                  </div>
                </div>
              ) : (
                /* Category Menu View */
                <div className="space-y-4">
                  {GLOBAL_TAB_GROUPS.filter((group) => !(isCatalogue && group.groupName === "Cart")).map((group) => (
                    <div key={group.groupName} className="space-y-1.5">
                      <h3 className="px-1 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                        {group.groupName}
                      </h3>
                      {group.tabs.map((tab) => {
                        const Icon = tab.icon;
                        return (
                          <button
                            key={tab.key}
                            onClick={() => setActiveGlobalTab(tab.key)}
                            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-indigo-50/70 hover:text-indigo-600 dark:hover:bg-slate-800 transition-all cursor-pointer border border-slate-100 dark:border-slate-800 hover:border-indigo-200 dark:hover:border-indigo-900 bg-white dark:bg-slate-900/60 shadow-2xs"
                          >
                            <div className="flex items-center gap-2.5">
                              <Icon className="w-4 h-4 text-indigo-500 flex-shrink-0" />
                              {tab.label}
                            </div>
                            <span className="text-[11px] font-medium text-slate-400">Edit →</span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Panel: Live Storefront Preview */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-xs flex flex-col h-full min-h-[500px] xl:min-h-0">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 shrink-0">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 font-mono">
                Live Storefront Preview ({VIEWPORTS[viewport].label})
              </span>
            </div>

            <a
              href={previewSrc}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
            >
              Open Full Screen ↗
            </a>
          </div>

          <div
            ref={previewContainerRef}
            className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 flex justify-center items-center flex-1 min-h-0 relative w-full h-full"
          >
            {viewport === "mobile" && previewScale === 1 ? (
              <div
                style={{ width: "390px", height: "100%" }}
                className="relative shrink-0 shadow-lg rounded-xl overflow-hidden bg-white border border-slate-300 dark:border-slate-700"
              >
                <iframe
                  key={`${reloadKey}-${previewSurface}-${previewProductSlug ?? ""}`}
                  ref={iframeRef}
                  src={previewSrc}
                  title="Live Storefront Preview"
                  style={{ width: "100%", height: "100%", border: "none", background: "white" }}
                  onLoad={() => sendPreviewUpdate(draft)}
                />
              </div>
            ) : (
              <div className="w-full h-full relative overflow-hidden bg-white">
                <iframe
                  key={`${reloadKey}-${previewSurface}-${previewProductSlug ?? ""}`}
                  ref={iframeRef}
                  src={previewSrc}
                  title="Live Storefront Preview"
                  style={{
                    width: `${(1 / previewScale) * 100}%`,
                    height: `${(1 / previewScale) * 100}%`,
                    transform: `scale(${previewScale})`,
                    transformOrigin: "0 0",
                    border: "none",
                    background: "white",
                  }}
                  onLoad={() => sendPreviewUpdate(draft)}
                />
              </div>
            )}
          </div>
          <p className="text-[11px] text-slate-400 text-center shrink-0">
            {autoRefreshing
              ? "Updating preview…"
              : "Changes show in the preview right away. Save Draft keeps them; your live store only changes when you Publish."}
          </p>
        </div>
      </div>

      {/* Confirmation modal for Discard */}
      {confirmDiscardOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Discard Unsaved Draft Changes?</h3>
            <p className="text-sm text-slate-500">
              This will restore your draft configuration back to the currently published live storefront theme. Any unsaved edits will be lost.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <ButtonSecondary onClick={() => setConfirmDiscardOpen(false)}>Cancel</ButtonSecondary>
              <ButtonPrimary onClick={handleDiscardConfirmed} loading={saving}>
                Yes, Discard Draft
              </ButtonPrimary>
            </div>
          </div>
        </div>
      )}
      <AddSectionModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onAdd={handleAddSection}
        busy={saving}
      />
    </div>
  );
}
