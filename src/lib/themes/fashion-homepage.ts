import type { HomepageSectionConfig, HomepageSectionType } from "@/types/homepage-section";

/**
 * "Fashion / Editorial" starting store: the same header and footer as the standard store -
 * only the content is image-led (full-width product rows, big collection tiles, lookbook
 * banners) and the demo catalogue is women's clothing shot on models.
 * Chosen in Super Admin -> Create Store.
 *
 * Pictures: free Pexels photos (Pexels License - free for commercial use, no attribution
 * required) by Muneeb Malhotra, Lahore. They are only a starting point: the merchant replaces
 * the demo products and pictures with their own. Every section hides itself when its
 * pictures/products are removed.
 */
export type StorefrontLayoutKey = "standard" | "fashion";

export function isStorefrontLayoutKey(v: unknown): v is StorefrontLayoutKey {
  return v === "standard" || v === "fashion";
}

/** Pexels CDN picture at a given width (the CDN resizes; next/image re-optimises). */
export const pexels = (id: number, w: number) => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${w}`;

export interface InstallerSection {
  type: HomepageSectionType;
  title: string;
  order: number;
  config: HomepageSectionConfig;
}

export interface FashionCategoryDef {
  name: string;
  slug: string;
  description: string;
  image: string;
}

export const FASHION_CATEGORIES: FashionCategoryDef[] = [
  { name: "Lawn Collection", slug: "lawn-collection", description: "Breezy printed and embroidered lawn for everyday summer.", image: pexels(20777200, 900) },
  { name: "Embroidered", slug: "embroidered", description: "Thread-work and chikankari suits with dupattas.", image: pexels(20777165, 900) },
  { name: "Formals", slug: "formals", description: "Rich colours and detailing for evenings and events.", image: pexels(27317244, 900) },
  { name: "Printed Essentials", slug: "printed-essentials", description: "Easy printed suits you will wear on repeat.", image: pexels(32347591, 900) },
];

export interface FashionProductDef {
  name: string;
  description: string;
  /** Price in PKR; converted for stores in another currency. */
  pricePkr: number;
  compareAtPkr?: number;
  sku: string;
  categoryIndex: number;
  images: string[];
  isFeatured?: boolean;
  isNewArrival?: boolean;
  isBestSeller?: boolean;
  isOnSale?: boolean;
}

const two = (a: number, b?: number) => (b ? [pexels(a, 1000), pexels(b, 1000)] : [pexels(a, 1000)]);

export const FASHION_PRODUCTS: FashionProductDef[] = [
  { name: "Aqua Chikankari Lawn", description: "Three-piece lawn suit with chikankari front, embroidered sleeves and a printed chiffon dupatta.", pricePkr: 8990, sku: "FSH-001", categoryIndex: 1, images: two(20777168, 20777169), isNewArrival: true, isFeatured: true },
  { name: "Midnight Embroidered Suit", description: "Deep navy suit with tonal thread-work, straight trousers and a flowing organza dupatta.", pricePkr: 12500, sku: "FSH-002", categoryIndex: 2, images: two(20777172, 20777170), isFeatured: true },
  { name: "Sky Blue Lawn 3-Piece", description: "Printed lawn shirt with an embroidered neckline, matching trousers and a lawn dupatta.", pricePkr: 6490, compareAtPkr: 7990, sku: "FSH-003", categoryIndex: 0, images: two(20777201, 20777203), isNewArrival: true, isOnSale: true },
  { name: "Rose Petal Embroidered", description: "Blush suit with black contrast embroidery and scalloped hems.", pricePkr: 9450, sku: "FSH-004", categoryIndex: 1, images: two(25184995, 25185001), isNewArrival: true, isFeatured: true },
  { name: "Sage Mist Lawn", description: "Soft sage lawn with a printed border, cigarette trousers and a light dupatta.", pricePkr: 5990, sku: "FSH-005", categoryIndex: 0, images: two(25184999, 25185005), isBestSeller: true, isNewArrival: true },
  { name: "Teal Paisley Printed", description: "All-over paisley print with a bold contrast dupatta - an everyday favourite.", pricePkr: 4990, sku: "FSH-006", categoryIndex: 3, images: two(25184993), isNewArrival: true },
  { name: "Lilac Garden Lawn", description: "Floral lawn in lilac and grey with a printed chiffon dupatta.", pricePkr: 5490, sku: "FSH-007", categoryIndex: 0, images: two(25184996), isBestSeller: true, isFeatured: true },
  { name: "Navy Heritage Formal", description: "Navy formal with gold detailing, wide trousers and a jewel-toned dupatta.", pricePkr: 14900, sku: "FSH-008", categoryIndex: 2, images: two(31874456, 31874448), isFeatured: true, isBestSeller: true },
  { name: "Mint Bloom Embroidered", description: "Mint suit with pastel floral embroidery and a printed dupatta.", pricePkr: 7990, sku: "FSH-009", categoryIndex: 1, images: two(20791990), isBestSeller: true },
  { name: "Indigo Block Print", description: "Indigo block-printed shirt with straight trousers - easy and light.", pricePkr: 4490, compareAtPkr: 5490, sku: "FSH-010", categoryIndex: 3, images: two(20792002), isOnSale: true },
];

export const FASHION_HERO_BANNERS = [
  {
    title: "The Summer Lawn Edit",
    subtitle: "Breezy prints and fine embroidery, made for long days",
    ctaText: "Shop the edit",
    desktop: pexels(25184992, 1920),
    mobile: pexels(25184999, 900),
  },
  {
    title: "Festive Formals",
    subtitle: "Rich colours and detailing for every celebration",
    ctaText: "Explore formals",
    desktop: pexels(32347590, 1920),
    mobile: pexels(31874448, 900),
  },
  {
    title: "New Arrivals",
    subtitle: "Fresh embroidered pieces, just landed",
    ctaText: "Shop new in",
    desktop: pexels(20777171, 1920),
    mobile: pexels(20777169, 900),
  },
];

/** PKR demo prices, converted roughly for stores that sell in another currency. */
export function fashionPrice(pkr: number, currency: string | undefined): number {
  if (!currency || currency.toUpperCase() === "PKR") return pkr;
  return Math.max(5, Math.round(pkr / 280));
}

export function fashionHomepageSections(categories: { name: string; slug: string; image?: string }[]): InstallerSection[] {
  const tiles = categories
    .filter((c) => c.image)
    .slice(0, 6)
    .map((c, i) => ({
      id: `cat-${i + 1}`,
      image: c.image ?? "",
      title: c.name,
      href: `/category/${c.slug}`,
      isActive: true,
    }));

  const sections: Omit<InstallerSection, "order">[] = [
    { type: "hero", title: "Hero Slider", config: {} },
    {
      type: "productGrid",
      title: "New Arrivals",
      config: {
        heading: "New Arrivals",
        productSource: "newArrivals",
        mode: "auto",
        layout: "carousel",
        fullWidth: true,
        headingAlign: "left",
        columns: 4,
        aspect: "portrait",
        limit: 10,
      },
    },
    {
      type: "imageTiles",
      title: "Shop by Collection",
      config: {
        heading: "Shop by Collection",
        layout: "carousel",
        fullWidth: true,
        headingAlign: "left",
        columns: 3,
        aspect: "portrait",
        labelStyle: "pill",
        items: tiles,
      },
    },
    {
      type: "imageBanner",
      title: "Lookbook Banner",
      config: {
        layout: "full",
        height: "large",
        textPosition: "bottom-left",
        imageUrl: pexels(31874451, 1920),
        imageMobileUrl: pexels(25184996, 900),
        badgeText: "LOOKBOOK",
        heading: "Effortless every day",
        subHeading: "Soft colours, fine prints and easy silhouettes.",
        buttonText: "Shop now",
        buttonHref: "/collection",
      },
    },
    {
      type: "productGrid",
      title: "Bestsellers",
      config: {
        heading: "Bestsellers",
        productSource: "bestSellers",
        mode: "auto",
        layout: "grid",
        fullWidth: true,
        headingAlign: "left",
        columns: 4,
        aspect: "portrait",
        limit: 8,
        viewAllText: "View all",
        viewAllHref: "/collection",
      },
    },
    {
      type: "imageBanner",
      title: "The Edit",
      config: {
        layout: "split-left",
        imageUrl: pexels(20777200, 1400),
        badgeText: "THE EDIT",
        heading: "Made to be noticed",
        subHeading: "Embroidered suits and rich fabrics for every occasion.",
        buttonText: "Explore",
        buttonHref: "/collection",
      },
    },
    {
      type: "productGrid",
      title: "Featured",
      config: {
        heading: "Featured",
        productSource: "featured",
        mode: "auto",
        layout: "carousel",
        fullWidth: true,
        headingAlign: "left",
        columns: 4,
        aspect: "portrait",
        limit: 8,
      },
    },
    { type: "newsletter", title: "Newsletter", config: { heading: "Join our list", subHeading: "New drops and offers, first." } },
  ];

  return sections.map((s, i) => ({ ...s, order: i }));
}
