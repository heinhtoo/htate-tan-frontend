/* eslint-disable @typescript-eslint/no-unused-expressions */
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { usePolling } from "@/hooks/use-pooling";
import { isAdmin } from "@/lib/authHelper";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { useQuery } from "@tanstack/react-query";
import { isBefore } from "date-fns";
import { FilterX, Plus, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { getBrands } from "../brand/brand.action";
import { getCategories } from "../category/category.action";
import { getLastUpdatedAt, getProducts } from "../product/product.action";
import type { ProductResponse } from "../product/product.response";
import { getSetting } from "../setting/setting.action";
import { SettingKey } from "../setting/setting.response";
import { usePosStore } from "./pos.store";
import { UnitSelectionSheet } from "./unit-conversion.sheet";

const POS_PAGE_SIZE = 48;

function POSProductSection({
  addToCart,
}: {
  addToCart: (
    product: ProductResponse,
    multiplier: number,
    unitName: string,
  ) => void;
  isCustomer: boolean;
}) {
  const [selectedCategory, setSelectedCategory] = useState<number>(-1);
  const [selectedBrand, setSelectedBrand] = useState<number>(-1);
  const [searchQuery, setSearchQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(POS_PAGE_SIZE);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [selectedProductForUnit, setSelectedProductForUnit] =
    useState<ProductResponse | null>(null);

  const { lastUpdatedAt, setLastUpdatedAt } = usePosStore();
  const user = useAuthStore((s) => s.user);
  const userIsAdmin = !!isAdmin(user);

  const { data: PRODUCTS, refetch } = useQuery({
    queryKey: ["product-all"],
    queryFn: () =>
      getProducts({ page: "0", size: "300", s: "", q: "" }).then(
        (r) => r.response,
      ),
  });

  const { data: forceCartPriceUpdate, refetch: refetchForcePriceSetting } =
    useQuery({
      queryKey: [SettingKey.CartPriceForceUpdate],
      queryFn: async () => {
        const data = await getSetting({
          settingKey: SettingKey.CartPriceForceUpdate,
        });
        if (data.response) {
          return data.response.result.payload.value;
        }
        return "true";
      },
      // Keep in sync across devices when admin toggles the setting
      refetchInterval: 15_000,
      // Staff never force-updates open cart prices
      enabled: userIsAdmin,
    });

  // Admin: follow Force Cart Price Update setting (default ON).
  // Staff: never rewrite open cart lines — keep the price already in cart
  // (the catalog/admin price at the time the item was added).
  const shouldForceCartPriceUpdate = forceCartPriceUpdate === undefined || forceCartPriceUpdate === null
      ? true
      : String(forceCartPriceUpdate).toLowerCase() === "true";    

  usePolling(async () => {
    const res = await getLastUpdatedAt();
    const serverTime = res.response?.data.lastUpdatedAt;

    if (!serverTime) return;

    if (isBefore(lastUpdatedAt, serverTime)) {
      const tasks: Promise<unknown>[] = [refetch()];
      if (userIsAdmin) tasks.push(refetchForcePriceSetting());
      await Promise.all(tasks);
    }

    setLastUpdatedAt(serverTime);
  }, 3000);

  useEffect(() => {
    if (!PRODUCTS?.data) return;
    usePosStore.getState().syncProducts(PRODUCTS.data, {
      forcePriceUpdate: shouldForceCartPriceUpdate,
    });
  }, [PRODUCTS, shouldForceCartPriceUpdate]);

  const { data: CATEGORIES } = useQuery({
    queryKey: ["categories-all"],
    queryFn: () =>
      getCategories({ page: "0", size: "0", s: "", q: "" }).then(
        (r) => r.response,
      ),
  });
  const { data: BRANDS } = useQuery({
    queryKey: ["brands-all"],
    queryFn: () =>
      getBrands({ page: "0", size: "0", s: "", q: "" }).then((r) => r.response),
  });
  const [isUnitSheetOpen, setIsUnitSheetOpen] = useState(false);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (
      PRODUCTS?.data?.filter((p) => {
        const matchCat =
          selectedCategory === -1 || p.category.id === selectedCategory;
        const matchBrand = selectedBrand === -1 || p.brand.id === selectedBrand;
        const matchSearch =
          !q ||
          p.name.toLowerCase().includes(q) ||
          (p.sku || "").toLowerCase().includes(q);
        return matchCat && matchBrand && matchSearch;
      }) ?? []
    );
  }, [PRODUCTS, selectedCategory, selectedBrand, searchQuery]);

  // Reset window when filters/search change
  useEffect(() => {
    setVisibleCount(POS_PAGE_SIZE);
  }, [selectedCategory, selectedBrand, searchQuery]);

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, visibleCount),
    [filteredProducts, visibleCount],
  );
  const hasMore = visibleCount < filteredProducts.length;

  // Precompute brand/category availability with Sets (avoid O(n*m) .find per badge)
  const categoryIdsInView = useMemo(() => {
    if (selectedBrand === -1) return null;
    const ids = new Set<number>();
    for (const p of PRODUCTS?.data ?? []) {
      if (p.brand.id === selectedBrand) ids.add(p.category.id);
    }
    return ids;
  }, [PRODUCTS?.data, selectedBrand]);

  const brandIdsInView = useMemo(() => {
    if (selectedCategory === -1) return null;
    const ids = new Set<number>();
    for (const p of PRODUCTS?.data ?? []) {
      if (p.category.id === selectedCategory) ids.add(p.brand.id);
    }
    return ids;
  }, [PRODUCTS?.data, selectedCategory]);

  const sortedCategories = useMemo(
    () =>
      [...(CATEGORIES?.data ?? [])]
        .sort((a, b) => a.name.localeCompare(b.name))
        .filter((item) => !categoryIdsInView || categoryIdsInView.has(item.id)),
    [CATEGORIES?.data, categoryIdsInView],
  );

  const sortedBrands = useMemo(
    () =>
      [...(BRANDS?.data ?? [])]
        .sort((a, b) => a.name.localeCompare(b.name))
        .filter((item) => !brandIdsInView || brandIdsInView.has(item.id)),
    [BRANDS?.data, brandIdsInView],
  );

  return (
    <>
      <main className="flex-1 flex flex-col min-w-0 h-screen lg:h-[calc(100vh-theme(spacing.16))]">
        <header className="bg-white p-4 space-y-4 shadow-sm z-10 shrink-0">
          <div className="flex items-center gap-3">
            <div className="relative flex-1 group">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 group-focus-within:text-primary transition-colors" />
              <Input
                ref={searchInputRef}
                placeholder="Find products... (Ctrl + F)"
                className="pl-11 h-12 bg-slate-50 border-none rounded-2xl focus-visible:ring-2 focus-visible:ring-primary/20 text-base"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            {(selectedCategory !== -1 ||
              selectedBrand !== -1 ||
              searchQuery) && (
              <Button
                variant="ghost"
                className="h-12 rounded-2xl text-red-500 hover:text-red-600 hover:bg-red-50 font-bold"
                onClick={() => {
                  setSelectedCategory(-1);
                  setSelectedBrand(-1);
                  setSearchQuery("");
                }}
              >
                <FilterX className="h-4 w-4 mr-2" /> Reset
              </Button>
            )}
          </div>

          <div className="space-y-3">
            {/* Categories Section */}
            <div className="flex items-center gap-3">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest w-16 shrink-0">
                Category
              </span>
              <div className="w-full whitespace-nowrap max-w-[70vw] overflow-x-auto">
                <div className="flex gap-2 pb-2">
                  <Badge
                    variant={selectedCategory === -1 ? "default" : "secondary"}
                    className="px-4 py-1.5 cursor-pointer rounded-full transition-all border-none"
                    onClick={() => setSelectedCategory(-1)}
                  >
                    All Categories
                  </Badge>
                  {sortedCategories.map((cat) => (
                    <Badge
                      key={cat.id}
                      variant={
                        selectedCategory === cat.id ? "default" : "secondary"
                      }
                      className={`px-4 py-1.5 cursor-pointer rounded-full transition-all border-none ${selectedCategory === cat.id ? "shadow-lg shadow-blue-200" : ""}`}
                      onClick={() => setSelectedCategory(cat.id)}
                    >
                      {cat.name}
                    </Badge>
                  ))}
                </div>
              </div>
            </div>

            {/* Brands Section */}
            <div className="flex items-center gap-3">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest w-16 shrink-0">
                Brand
              </span>
              <div className="w-full whitespace-nowrap max-w-[70vw] overflow-x-auto">
                <div className="flex gap-2 pb-2">
                  <Badge
                    variant={selectedBrand === -1 ? "default" : "secondary"}
                    className="px-4 py-1.5 cursor-pointer rounded-full transition-all border-none"
                    onClick={() => setSelectedBrand(-1)}
                  >
                    All Brands
                  </Badge>
                  {sortedBrands.map((brand) => (
                    <Badge
                      key={brand.id}
                      variant={
                        selectedBrand === brand.id ? "default" : "secondary"
                      }
                      className={`px-4 py-1.5 cursor-pointer rounded-full transition-all border-none ${selectedBrand === brand.id ? "shadow-lg shadow-blue-200" : ""}`}
                      onClick={() => setSelectedBrand(brand.id)}
                    >
                      {brand.name}
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </header>

        <div className="flex-1 bg-slate-50 overflow-hidden flex flex-col relative">
          <div className="px-6 pt-4 shrink-0 flex justify-between items-center">
            <h2 className="text-xs font-bold text-slate-400 uppercase tracking-widest">
              Showing {visibleProducts.length} of {filteredProducts.length}{" "}
              Products
            </h2>
          </div>

          <ScrollArea className="flex-1 p-4 lg:p-6 max-h-[65vh] ">
            <div className="grid grid-cols-2 xl:grid-cols-6 gap-5 pb-28 lg:pb-0">
              {visibleProducts.map((product) => (
                <Card
                  key={product.id}
                  className="group p-0 flex flex-col border-none shadow-sm hover:shadow-2xl hover:-translate-y-1 transition-all cursor-pointer rounded-md overflow-hidden bg-white"
                  onClick={() => {
                    product.unitConversions?.length
                      ? (setSelectedProductForUnit(product),
                        setIsUnitSheetOpen(true))
                      : addToCart(product, 1, "Unit");
                  }}
                >
                  <div className="aspect-square bg-slate-50/50 flex items-center justify-center relative overflow-hidden">
                    <img
                      src={product.imagePath}
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 h-full w-full object-contain group-hover:scale-110 transition-transform duration-300"
                    />
                    <div className="absolute top-3 right-3 flex flex-col items-end gap-1">
                      <Badge className="bg-white/80 text-slate-900 backdrop-blur-md border-none text-[9px] font-bold uppercase">
                        {product.brand.name}
                      </Badge>
                      {/* Visual Stock Indicator */}
                      <Badge
                        className={cn(
                          "border-none text-[9px] font-bold",
                          product.totalCurrentStock <= 0
                            ? "bg-red-500 text-white"
                            : product.totalCurrentStock < 5
                              ? "bg-orange-100 text-orange-600"
                              : "bg-emerald-100 text-emerald-600",
                        )}
                      >
                        Stock: {product.totalCurrentStock}
                      </Badge>
                    </div>
                  </div>
                  <div className="p-4 flex flex-col flex-1">
                    <h3 className="text-xs font-bold text-slate-800 mb-2 leading-relaxed h-8">
                      {product.name} [{product.sku}]
                    </h3>
                    <div className="flex items-end justify-between mt-auto">
                      <div>
                        <p className="text-[10px] font-bold text-slate-400 uppercase mb-0.5">
                          Price
                        </p>
                        <p className="text-sm font-black text-primary tracking-tight">
                          {product.price.toLocaleString()} Ks
                        </p>
                      </div>
                      <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center group-hover:bg-primary group-hover:text-white transition-colors">
                        <Plus className="h-4 w-4" />
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
            {hasMore && (
              <div className="py-6 flex justify-center">
                <Button
                  variant="outline"
                  className="rounded-full"
                  onClick={() =>
                    setVisibleCount((prev) =>
                      Math.min(prev + POS_PAGE_SIZE, filteredProducts.length),
                    )
                  }
                >
                  Load more ({filteredProducts.length - visibleCount} left)
                </Button>
              </div>
            )}
          </ScrollArea>
        </div>
      </main>
      {selectedProductForUnit && (
        <UnitSelectionSheet
          product={selectedProductForUnit}
          isOpen={isUnitSheetOpen}
          onOpenChange={setIsUnitSheetOpen}
          onSelectUnit={(unitName, multiplier) => {
            addToCart(selectedProductForUnit, multiplier, unitName);
            setSelectedProductForUnit(null);
          }}
        />
      )}
    </>
  );
}

export default POSProductSection;
