import React from "react";
import ThemeProductCardAdapter from "@/components/theme/ThemeProductCardAdapter";
import Pagination from "@/shared/Pagination/Pagination";
import { searchProducts } from "@/lib/firebase/repositories/products";
import { getCategories } from "@/lib/firebase/repositories/categories";
import { getFilterFacets } from "@/lib/firebase/repositories/products";
import { categoriesWithProducts } from "@/lib/filters/facets";
import { getActiveThemeConfig } from "@/lib/theme/theme-repository";
import { GRID_GAP_WIDE } from "@/lib/theme/grid";
import {
  parseProductSearchParams,
  buildPageHref,
  type RawSearchParams,
} from "@/lib/filters/parse-search-params";
import SidebarFilters from "@/components/SidebarFilters";
import FilterSidebarPanel from "@/components/FilterSidebarPanel";

export const dynamic = "force-dynamic";

const PageCollection2 = async ({
  searchParams,
}: {
  searchParams: RawSearchParams;
}) => {
  const params = parseProductSearchParams(searchParams, (await getActiveThemeConfig()).collection?.productsPerPage);
  const [{ products, totalPages }, allCategories, theme, facets] = await Promise.all([
    searchProducts(params),
    getCategories(),
    getActiveThemeConfig(),
    getFilterFacets(),
  ]);
  const categories = categoriesWithProducts(allCategories, facets);

  return (
    <div className={`nc-PageCollection2`}>
      <div className="container py-16 lg:pb-28 lg:pt-20 space-y-16 sm:space-y-20 lg:space-y-28">
        <div className="space-y-10 lg:space-y-14">
          {/* HEADING */}
          <div className="max-w-screen-sm">
            {/* Linked from every store's menu ("Best Sellers"/"Collections"): a real listing of the
                store's own products with filters - the old template heading/copy was demo text. */}
            <h1 className="block text-2xl sm:text-3xl lg:text-4xl font-semibold">
              All products
            </h1>
          </div>

          <hr className="border-slate-200 dark:border-slate-700" />
          <main>
            {/* LOOP ITEMS */}
            <div className="flex flex-col lg:flex-row">
              <div className="w-full lg:w-64 xl:w-72 shrink-0 mb-8 lg:mb-0 lg:mr-10">
                {/* Same card + scrolling as /collection (FilterSidebarPanel). */}
                <FilterSidebarPanel>
                  <SidebarFilters categories={categories} availableColors={facets.colors} availableSizes={facets.sizes} priceRange={facets.priceRange} />
                </FilterSidebarPanel>
              </div>
              <div className="flex-1 ">
                <div className={`flex-1 grid sm:grid-cols-2 xl:grid-cols-3 ${GRID_GAP_WIDE}`}>
                  {products.map((item) => (
                    <ThemeProductCardAdapter data={item} productCardSettings={theme.productCard} key={item.id} />
                  ))}
                </div>
                {!products.length && (
                  <p className="mt-10 text-center text-slate-500 dark:text-slate-400">
                    No products match these filters.
                  </p>
                )}
                <div className="flex mt-12 lg:mt-16 justify-center">
                  <Pagination
                    currentPage={params.page ?? 1}
                    totalPages={totalPages}
                    buildHref={(page) => `/collection-2${buildPageHref(searchParams, page)}`}
                  />
                </div>
              </div>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
};

export default PageCollection2;
