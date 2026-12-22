export type HomepageSectionType =
  | "hero"
  | "discoverMore"
  | "howItWork"
  | "promo"
  | "featuredProducts"
  | "newArrivals"
  | "bestSellers"
  | "onSale"
  | "exploreGrid"
  | "largeProductSlider"
  | "collections"
  | "featureItemsGrid"
  | "blog"
  | "testimonials"
  | "newsletter"
  | "brands"
  | "socialGallery"
  // Image-led "editorial" sections (fashion / lookbook stores). Each one has a `layout`
  // option so a merchant can switch between looks without losing content.
  | "imageBanner"
  | "imageTiles"
  | "productGrid";

/** Layout keys of the image-led sections. Unknown values fall back to the first one. */
export const IMAGE_BANNER_LAYOUTS = ["full", "split-left", "split-right", "boxed"] as const;
export type ImageBannerLayout = (typeof IMAGE_BANNER_LAYOUTS)[number];
export const IMAGE_TILES_LAYOUTS = ["grid", "mosaic", "carousel"] as const;
export type ImageTilesLayout = (typeof IMAGE_TILES_LAYOUTS)[number];
export const PRODUCT_GRID_LAYOUTS = ["grid", "carousel"] as const;
export type ProductGridLayout = (typeof PRODUCT_GRID_LAYOUTS)[number];
export const PRODUCT_GRID_SOURCES = ["all", "newArrivals", "featured", "bestSellers", "onSale"] as const;
export type ProductGridSource = (typeof PRODUCT_GRID_SOURCES)[number];

/** Generic content tile used by tile-list sections (discoverMore, howItWork, socialGallery). */
export interface HomepageTile {
  id: string;
  image?: string;
  /** Short emoji/text icon, used instead of (or alongside) an image for lightweight tiles like How It Works steps. */
  icon?: string;
  title?: string;
  subtitle?: string;
  href?: string;
  badge?: string;
  isActive?: boolean;
  color?: string;
  buttonText?: string;
  showButton?: boolean;
}

export interface HomepageSectionConfig {
  heading?: string;
  subHeading?: string;
  /** "auto" (default) keeps the existing flag/homepage-flag-based query; "manual" uses categoryIds/productIds below. */
  mode?: "auto" | "manual";
  categoryIds?: string[];
  productIds?: string[];
  brandIds?: string[];
  testimonialIds?: string[];
  postIds?: string[];
  bannerIds?: string[];
  limit?: number;
  /** Grid layout controls for category/grid-style sections (exploreGrid, collections). */
  columns?: number;
  showProductCount?: boolean;
  showViewAll?: boolean;
  showDate?: boolean;
  showReadMore?: boolean;
  readMoreText?: string;
  viewAllText?: string;
  viewAllHref?: string;
  buttonText?: string;
  buttonHref?: string;
  secondaryButtonText?: string;
  secondaryButtonHref?: string;
  imageUrl?: string;
  badgeText?: string;
  placeholderText?: string;
  /** Only used by type "promo" - picks which of the 3 promo banner layouts/placements to render. */
  variant?: 1 | 2 | 3;
  /** Per-section Product Card Style override ("default" | "minimal" | "bold-grid" | "editorial" | "deal-card" | "trend-glass" | "sleek-pill" | "lookbook"). */
  cardVariant?: string;
  /** Tile content for discoverMore, howItWork, socialGallery, imageTiles. */
  items?: HomepageTile[];
  /** imageBanner: ImageBannerLayout; imageTiles: ImageTilesLayout; productGrid: ProductGridLayout. */
  layout?: string;
  /** imageBanner: optional separate portrait image for phones. */
  imageMobileUrl?: string;
  /** imageBanner height: "medium" (~60vh), "large" (~80vh, default), "screen" (full viewport). */
  height?: "medium" | "large" | "screen";
  /** imageBanner text placement over/next to the image. */
  textPosition?: "center" | "bottom-left" | "bottom-center";
  /** imageTiles / productGrid image shape. */
  aspect?: "portrait" | "square" | "landscape";
  /** imageTiles: title under the picture or on top of it. */
  labelStyle?: "below" | "overlay" | "pill";
  /** imageTiles / productGrid: centred title (default) or the small left-aligned fashion title. */
  headingAlign?: "center" | "left";
  /** productGrid: which products the automatic mode shows. */
  productSource?: ProductGridSource;
  /** imageBanner / imageTiles / productGrid: stretch edge to edge instead of the page container. */
  fullWidth?: boolean;
}

export interface HomepageSection {
  id: string;
  type: HomepageSectionType;
  title: string;
  order: number;
  isActive: boolean;
  config: HomepageSectionConfig;
  createdAt?: number;
  updatedAt?: number;
}
