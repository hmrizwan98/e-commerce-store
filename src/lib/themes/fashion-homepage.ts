import type { HomepageSectionConfig, HomepageSectionType } from "@/types/homepage-section";

/**
 * "Fashion / Editorial" starting homepage: the same header, footer, hero slides and theme
 * colours as the standard store - only the middle of the homepage is image-led (big banners,
 * picture tiles and a tall-picture product grid). Chosen in Super Admin -> Create Store.
 *
 * The stock pictures are only a starting point (the merchant swaps them in
 * Appearance -> Customize). Every section keeps working - and hides itself - when its
 * pictures/products are removed.
 */
export type StorefrontLayoutKey = "standard" | "fashion";

export function isStorefrontLayoutKey(v: unknown): v is StorefrontLayoutKey {
  return v === "standard" || v === "fashion";
}

const img = (id: string, w: number) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;

export interface InstallerSection {
  type: HomepageSectionType;
  title: string;
  order: number;
  config: HomepageSectionConfig;
}

export function fashionHomepageSections(categories: { name: string; slug: string; image?: string }[]): InstallerSection[] {
  const tiles = categories
    .filter((c) => c.image)
    .slice(0, 4)
    .map((c, i) => ({
      id: `cat-${i + 1}`,
      image: (c.image ?? "").replace(/w=\d+/, "w=900"),
      title: c.name,
      href: `/category/${c.slug}`,
      buttonText: "Shop now",
      showButton: true,
      isActive: true,
    }));

  const sections: Omit<InstallerSection, "order">[] = [
    { type: "hero", title: "Hero Slider", config: {} },
    {
      type: "imageTiles",
      title: "Shop by Collection",
      config: { heading: "Shop by Collection", layout: "grid", aspect: "portrait", labelStyle: "below", items: tiles },
    },
    {
      type: "productGrid",
      title: "New In",
      config: { heading: "New In", productSource: "all", mode: "auto", columns: 4, aspect: "portrait", limit: 8, viewAllText: "View all", viewAllHref: "/collection" },
    },
    {
      type: "imageBanner",
      title: "The Edit",
      config: {
        layout: "split-left",
        imageUrl: img("photo-1515886657613-9f3515b0c78f", 1400),
        badgeText: "THE EDIT",
        heading: "Made to be noticed",
        subHeading: "Easy silhouettes and rich fabrics for every occasion.",
        buttonText: "Explore",
        buttonHref: "/collection",
      },
    },
    {
      type: "productGrid",
      title: "Featured",
      config: { heading: "Featured", productSource: "featured", mode: "auto", columns: 4, aspect: "portrait", limit: 4 },
    },
    {
      type: "imageBanner",
      title: "Lookbook Banner",
      config: {
        layout: "full",
        height: "large",
        textPosition: "bottom-left",
        imageUrl: img("photo-1490481651871-ab68de25d43d", 1920),
        badgeText: "NEW SEASON",
        heading: "The new collection is here",
        buttonText: "Shop now",
        buttonHref: "/collection",
      },
    },
    { type: "newsletter", title: "Newsletter", config: { heading: "Join our list", subHeading: "New drops and offers, first." } },
  ];

  return sections.map((s, i) => ({ ...s, order: i }));
}
