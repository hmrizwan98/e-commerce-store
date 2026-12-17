import React from "react";
import { getDraftThemeConfig } from "@/lib/theme/theme-repository";
import { getAllHomepageSectionsForAdmin } from "@/lib/firebase/repositories/homepage-sections";
import { getAllCategoriesForAdmin } from "@/lib/firebase/repositories/categories";
import { getAllBrandsForAdmin } from "@/lib/firebase/repositories/brands";
import { getAllPagesForAdmin } from "@/lib/firebase/repositories/pages";
import { getProducts, searchAdminProducts } from "@/lib/firebase/repositories/products";
import { getMenu } from "@/lib/firebase/repositories/menus";
import { getBlogPostsPageForAdmin } from "@/lib/firebase/repositories/blog-posts";
import { getAllTestimonialsForAdmin } from "@/lib/firebase/repositories/testimonials";
import { adminCached } from "@/lib/cache/admin-cache";
import CustomizeShell from "./CustomizeShell";
import { baselineFromLive, planSectionPublish, type SectionConflict } from "@/lib/theme/homepage-sections-sync";

export const dynamic = "force-dynamic";

/**
 * Picker lists for the editor (only id / name / slug are used). Cached in the Store Admin
 * cache - any product or category write clears it - so re-opening the Customizer doesn't
 * re-read 100 products and every category each time.
 */
const getProductPickerOptions = adminCached("customizerProductOptions", async () =>
  (await searchAdminProducts({ pageSize: 100 })).products.map((p) => ({ id: p.id, name: p.name }))
);
const getCategoryPickerOptions = adminCached("customizerCategoryOptions", async () =>
  (await getAllCategoriesForAdmin()).map((c) => ({ id: c.id, name: c.name, slug: c.slug, isDeleted: c.isDeleted === true }))
);

export default async function AdminCustomizePage() {
  const [
    draftTheme,
    homepageSections,
    categories,
    featuredProductOptions,
    headerMenuItems,
    footerMenuItems,
    pages,
    brands,
    menuProducts,
    { posts: blogPosts },
    testimonials,
  ] = await Promise.all([
    getDraftThemeConfig(),
    getAllHomepageSectionsForAdmin(),
    getCategoryPickerOptions(),
    getProductPickerOptions(),
    getMenu("header"),
    getMenu("footer"),
    getAllPagesForAdmin(),
    getAllBrandsForAdmin(),
    getProducts(200),
    getBlogPostsPageForAdmin({ limit: 100 }),
    getAllTestimonialsForAdmin(),
  ]);

  // Is the draft's copy of the homepage sections still based on the live sections? (They can be
  // changed elsewhere after the copy was taken.) Conflicts are shown in the editor and block an
  // accidental overwrite on Publish.
  let sectionsBaseline: Record<string, number> | null = baselineFromLive(homepageSections);
  let sectionConflicts: SectionConflict[] = [];
  if (draftTheme.homepageSections) {
    const plan = planSectionPublish({
      live: homepageSections,
      draft: draftTheme.homepageSections,
      baseline: draftTheme.homepageSectionsBaseline ?? null,
      draftUpdatedAt: (draftTheme as { updatedAt?: number }).updatedAt,
    });
    sectionConflicts = plan.conflicts;
    sectionsBaseline = draftTheme.homepageSectionsBaseline ?? (plan.conflicts.length ? null : baselineFromLive(homepageSections));
  }

  const cleanDraftTheme = JSON.parse(JSON.stringify(draftTheme));
  const cleanSections = JSON.parse(JSON.stringify(homepageSections));
  const cleanHeaderMenu = JSON.parse(JSON.stringify(headerMenuItems));
  const cleanFooterMenu = JSON.parse(JSON.stringify(footerMenuItems));

  return (
    <CustomizeShell
      initialDraft={cleanDraftTheme}
      sectionsSync={JSON.parse(JSON.stringify({ baseline: sectionsBaseline, conflicts: sectionConflicts }))}
      homepage={{
        sections: cleanSections,
        categoryOptions: categories.map((c) => ({ id: c.id, name: c.name })),
        productOptions: featuredProductOptions.map((p) => ({ id: p.id, name: p.name })),
        blogOptions: blogPosts.map((b) => ({ id: b.id, name: b.title })),
        brandOptions: brands.filter((b) => !b.isDeleted).map((b) => ({ id: b.id, name: b.name })),
        testimonialOptions: testimonials.map((t) => ({ id: t.id, name: `${t.clientName} (${t.rating ?? 5}★) - "${t.content.substring(0, 30)}..."` })),
      }}
      navigation={{
        headerItems: cleanHeaderMenu,
        footerItems: cleanFooterMenu,
        options: {
          pages: pages.filter((p) => p.isActive).map((p) => ({ slug: p.slug, title: p.title })),
          categories: categories.filter((c) => !c.isDeleted).map((c) => ({ slug: c.slug, name: c.name })),
          brands: brands.filter((b) => !b.isDeleted).map((b) => ({ slug: b.slug, name: b.name })),
          products: menuProducts.map((p) => ({ slug: p.slug, name: p.name })),
        },
      }}
    />
  );
}
