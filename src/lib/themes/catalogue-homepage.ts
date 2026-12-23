/**
 * Starting content for a "Catalogue website" (Super Admin -> Create Store -> Website type:
 * Catalogue). A showcase site for machinery / wholesale / services: big photo hero, "Products we
 * deal" category tiles, product rows with specs, and an enquiry call-to-action - no cart.
 *
 * Pictures: free Pexels photos (Pexels License - free for commercial use, no attribution
 * required). They are only a starting point; the merchant replaces products and pictures with
 * their own. Every section hides itself when its pictures/products are removed.
 */
import { pexels, type InstallerSection } from "./fashion-homepage";

export interface CatalogueCategoryDef {
  name: string;
  slug: string;
  description: string;
  image: string;
}

export const CATALOGUE_CATEGORIES: CatalogueCategoryDef[] = [
  { name: "Excavators", slug: "excavators", description: "Crawler excavators and backhoe loaders for digging and trenching.", image: pexels(12230651, 1000) },
  { name: "Dozers", slug: "dozers", description: "Track dozers for clearing, pushing and grading.", image: pexels(15363842, 1000) },
  { name: "Wheel Loaders", slug: "wheel-loaders", description: "Wheel loaders for loading, stockpiles and yard work.", image: pexels(28753112, 1000) },
  { name: "Motor Graders", slug: "motor-graders", description: "Graders for road building and fine levelling.", image: pexels(37701411, 1000) },
  { name: "Rollers", slug: "rollers", description: "Single-drum and tandem rollers for soil and asphalt.", image: pexels(15456924, 1000) },
];

export interface CatalogueProductDef {
  name: string;
  description: string;
  /** Kept on the product (the merchant may turn prices on), hidden by default. */
  pricePkr: number;
  sku: string;
  categoryIndex: number;
  images: string[];
  /** Shown as the Specifications table and on the card (first two). */
  specs: [string, string][];
  isFeatured?: boolean;
  isNewArrival?: boolean;
}

const pics = (...ids: number[]) => ids.map((id) => pexels(id, 1200));

export const CATALOGUE_PRODUCTS: CatalogueProductDef[] = [
  {
    name: "CAT 320 Excavator – 2015",
    description: "20-ton crawler excavator in good working order. Strong hydraulics, smooth swing and travel. Recently serviced, ready to work.",
    pricePkr: 18500000,
    sku: "MCH-001",
    categoryIndex: 0,
    images: pics(12230651, 30155539),
    specs: [["Year", "2015"], ["Hours", "8,400"], ["Operating weight", "21,000 kg"], ["Engine", "CAT C7.1, 121 kW"], ["Condition", "Good, serviced"]],
    isFeatured: true,
    isNewArrival: true,
  },
  {
    name: "Backhoe Loader – 2018",
    description: "Backhoe loader with front bucket and rear digger. Ideal for trenching, loading and small site work.",
    pricePkr: 9800000,
    sku: "MCH-002",
    categoryIndex: 0,
    images: pics(10832001, 5998894),
    specs: [["Year", "2018"], ["Hours", "4,200"], ["Operating weight", "8,200 kg"], ["Condition", "Very good"]],
    isNewArrival: true,
  },
  {
    name: "CAT D6 Dozer – 2012",
    description: "Track dozer with straight blade and ripper. Undercarriage at around 60%. Strong engine, no leaks.",
    pricePkr: 24000000,
    sku: "MCH-003",
    categoryIndex: 1,
    images: pics(15363842, 15363869),
    specs: [["Year", "2012"], ["Hours", "11,300"], ["Operating weight", "20,500 kg"], ["Blade", "Straight, with ripper"], ["Condition", "Good"]],
    isFeatured: true,
  },
  {
    name: "Komatsu D65 Dozer – 2008",
    description: "Reliable mid-size dozer for clearing and grading. Blade and tracks in working condition.",
    pricePkr: 16500000,
    sku: "MCH-004",
    categoryIndex: 1,
    images: pics(13923406, 16075869),
    specs: [["Year", "2008"], ["Hours", "14,800"], ["Operating weight", "19,000 kg"], ["Condition", "Working"]],
    isNewArrival: true,
  },
  {
    name: "CAT 950 Wheel Loader – 2016",
    description: "Wheel loader with 3.3 m³ bucket. Good tyres, air-conditioned cab, ready for quarry or yard work.",
    pricePkr: 21000000,
    sku: "MCH-005",
    categoryIndex: 2,
    images: pics(28753112, 28753109),
    specs: [["Year", "2016"], ["Hours", "9,100"], ["Bucket", "3.3 m³"], ["Tyres", "70%"], ["Condition", "Very good"]],
    isFeatured: true,
    isNewArrival: true,
  },
  {
    name: "Wheel Loader 966 – 2014",
    description: "Large wheel loader for heavy loading. Strong lift, clean engine bay.",
    pricePkr: 19500000,
    sku: "MCH-006",
    categoryIndex: 2,
    images: pics(28753111, 15363831),
    specs: [["Year", "2014"], ["Hours", "12,600"], ["Bucket", "4.0 m³"], ["Condition", "Good"]],
  },
  {
    name: "CAT 140 Motor Grader – 2011",
    description: "Motor grader with 14 ft moldboard and rear ripper. Smooth controls, good for road work.",
    pricePkr: 17500000,
    sku: "MCH-007",
    categoryIndex: 3,
    images: pics(37701411, 8809464),
    specs: [["Year", "2011"], ["Hours", "10,200"], ["Moldboard", "14 ft"], ["Condition", "Good"]],
    isFeatured: true,
    isNewArrival: true,
  },
  {
    name: "Motor Grader – 1998",
    description: "Older grader, well maintained and working daily. A budget option for levelling jobs.",
    pricePkr: 7500000,
    sku: "MCH-008",
    categoryIndex: 3,
    images: pics(10643009, 15325452),
    specs: [["Year", "1998"], ["Hours", "18,000"], ["Moldboard", "12 ft"], ["Condition", "Working"]],
  },
  {
    name: "Single Drum Roller – 2017",
    description: "Vibratory single-drum soil compactor. Drum and vibration system in good order.",
    pricePkr: 8900000,
    sku: "MCH-009",
    categoryIndex: 4,
    images: pics(15456924),
    specs: [["Year", "2017"], ["Hours", "5,600"], ["Drum width", "2.1 m"], ["Condition", "Very good"]],
    isNewArrival: true,
  },
  {
    name: "Tandem Asphalt Roller – 2019",
    description: "Tandem vibratory roller for asphalt. Water spray system working, low hours.",
    pricePkr: 7200000,
    sku: "MCH-010",
    categoryIndex: 4,
    images: pics(12230518, 12274274),
    specs: [["Year", "2019"], ["Hours", "2,900"], ["Drum width", "1.3 m"], ["Condition", "Excellent"]],
    isFeatured: true,
  },
];

export const CATALOGUE_HERO_BANNERS = [
  {
    title: "We have a machine for you",
    subtitle: "Excavators, dozers, loaders, graders and rollers - inspected and ready to work.",
    ctaText: "See our machines",
    desktop: pexels(28753111, 1920),
    mobile: pexels(28753111, 900),
  },
  {
    title: "Buy or sell heavy machinery",
    subtitle: "Tell us what you need - we reply within one working day.",
    ctaText: "Browse products",
    desktop: pexels(30155539, 1920),
    mobile: pexels(30155539, 900),
  },
  {
    title: "Built for tough jobs",
    subtitle: "Machines for construction, roads, mining and farms.",
    ctaText: "View all",
    desktop: pexels(15363869, 1920),
    mobile: pexels(15363869, 900),
  },
];

/** Same price rule as the fashion demo: PKR as is, other currencies roughly converted. */
export function cataloguePrice(pkr: number, currency: string | undefined): number {
  if (!currency || currency.toUpperCase() === "PKR") return pkr;
  return Math.max(5, Math.round(pkr / 280));
}

export function catalogueHomepageSections(categories: { name: string; slug: string; image?: string }[]): InstallerSection[] {
  const tiles = categories
    .filter((c) => c.image)
    .slice(0, 8)
    .map((c, i) => ({ id: `cat-${i + 1}`, image: c.image ?? "", title: c.name, href: `/category/${c.slug}`, isActive: true }));

  const sections: Omit<InstallerSection, "order">[] = [
    { type: "hero", title: "Hero Slider", config: {} },
    {
      type: "imageTiles",
      title: "Products We Deal",
      config: {
        heading: "Products we deal",
        subHeading: "Pick a category to see every machine we have.",
        layout: "grid",
        headingAlign: "left",
        columns: 3,
        aspect: "landscape",
        labelStyle: "overlay",
        items: tiles,
      },
    },
    {
      type: "productGrid",
      title: "Latest Machines",
      config: {
        heading: "Latest machines",
        productSource: "newArrivals",
        mode: "auto",
        layout: "grid",
        headingAlign: "left",
        columns: 4,
        aspect: "landscape",
        limit: 8,
        viewAllText: "View all",
        viewAllHref: "/collection",
      },
    },
    {
      type: "imageBanner",
      title: "Enquiry Banner",
      config: {
        layout: "full",
        height: "medium",
        textPosition: "center",
        imageUrl: pexels(1579356, 1920),
        imageMobileUrl: pexels(1579356, 900),
        badgeText: "BUY OR SELL",
        heading: "Looking for a heavy machine?",
        subHeading: "Tell us what you need, or the machine you want to sell. We reply within one working day.",
        buttonText: "Send a message",
        buttonHref: "/contact",
      },
    },
    {
      type: "productGrid",
      title: "Featured Machines",
      config: {
        heading: "Featured machines",
        productSource: "featured",
        mode: "auto",
        layout: "carousel",
        headingAlign: "left",
        columns: 4,
        aspect: "landscape",
        limit: 8,
      },
    },
    {
      type: "imageBanner",
      title: "About Banner",
      config: {
        layout: "split-left",
        imageUrl: pexels(28941149, 1400),
        badgeText: "WHY US",
        heading: "Inspected, honest and ready to work",
        subHeading: "Every machine is checked before it is listed, with real photos, hours and condition.",
        buttonText: "Contact us",
        buttonHref: "/contact",
      },
    },
  ];
  return sections.map((s, order) => ({ ...s, order }));
}
