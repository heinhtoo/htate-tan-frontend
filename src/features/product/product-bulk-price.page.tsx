import { PagePagination } from "@/components/shared/page-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ErrorResponse } from "@/lib/actionHelper";
import { formatCurrency } from "@/lib/currencyHelper";
import { cn } from "@/lib/utils";
import { useErrorStore } from "@/store/error.store";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ArrowDownRight,
  ArrowUpRight,
  FilterX,
  Loader2,
  RotateCcw,
  Save,
  Search,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { getBrands } from "../brand/brand.action";
import { getCategories } from "../category/category.action";
import ErrorPage from "../common/error.page";
import { bulkUpdateProductPrices, getProducts } from "./product.action";
import type { ProductResponse } from "./product.response";

const PAGE_SIZE = 50;

type PriceDraft = Record<number, string>;
type AdjustMode = "amount" | "percent";

function parsePrice(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

function adjustFromOriginal(
  original: number,
  value: number,
  opts: { isPercent: boolean; isIncrement: boolean },
): number {
  let next = original;
  if (opts.isPercent) {
    const delta = original * (value / 100);
    next = opts.isIncrement ? original + delta : original - delta;
  } else {
    next = opts.isIncrement ? original + value : original - value;
  }
  return Math.max(0, Math.round(next * 100) / 100);
}

function formatDelta(from: number, to: number) {
  const d = to - from;
  if (d === 0) return null;
  const sign = d > 0 ? "+" : "";
  return `${sign}${formatCurrency(d)}`;
}

function FilterChip({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors",
        active
          ? "bg-slate-900 text-white"
          : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50",
      )}
    >
      {children}
    </button>
  );
}

export default function ProductBulkPricePage() {
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState(-1);
  const [selectedBrand, setSelectedBrand] = useState(-1);
  const [drafts, setDrafts] = useState<PriceDraft>({});
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [adjustValue, setAdjustValue] = useState("500");
  const [adjustMode, setAdjustMode] = useState<AdjustMode>("amount");
  const [saving, setSaving] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const { data, error, refetch, isFetching } = useQuery({
    placeholderData: keepPreviousData,
    queryKey: ["product-bulk-price"],
    queryFn: async () => {
      const res = await getProducts({
        page: "0",
        size: "300",
        s: "sku_asc",
        q: "",
      });
      if (res.response) return res.response;
      throw res.error;
    },
  });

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const list = data?.data ?? [];
    if (list.length === 0) return;
    setDrafts((prev) => {
      const next: PriceDraft = { ...prev };
      for (const p of list) {
        if (next[p.id] === undefined) next[p.id] = String(p.price);
      }
      return next;
    });
  }, [data?.data]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.data ?? []).filter((p) => {
      const matchCat =
        selectedCategory === -1 || p.category?.id === selectedCategory;
      const matchBrand = selectedBrand === -1 || p.brand?.id === selectedBrand;
      const matchSearch =
        !q ||
        p.name?.toLowerCase().includes(q) ||
        (p.sku || "").toLowerCase().includes(q);
      return matchCat && matchBrand && matchSearch;
    });
  }, [data?.data, selectedCategory, selectedBrand, searchQuery]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, selectedCategory, selectedBrand]);

  const categoryIdsInView = useMemo(() => {
    if (selectedBrand === -1) return null;
    const ids = new Set<number>();
    for (const p of data?.data ?? []) {
      if (p.brand?.id === selectedBrand) ids.add(p.category.id);
    }
    return ids;
  }, [data?.data, selectedBrand]);

  const brandIdsInView = useMemo(() => {
    if (selectedCategory === -1) return null;
    const ids = new Set<number>();
    for (const p of data?.data ?? []) {
      if (p.category?.id === selectedCategory) ids.add(p.brand.id);
    }
    return ids;
  }, [data?.data, selectedCategory]);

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

  const hasActiveFilters =
    selectedCategory !== -1 || selectedBrand !== -1 || !!searchQuery.trim();

  const productById = useMemo(() => {
    const map = new Map<number, ProductResponse>();
    for (const p of data?.data ?? []) map.set(p.id, p);
    return map;
  }, [data?.data]);

  const changedItems = useMemo(() => {
    const items: {
      id: number;
      price: number;
      version: number;
      name: string;
    }[] = [];
    for (const p of data?.data ?? []) {
      const parsed = parsePrice(drafts[p.id] ?? String(p.price));
      if (parsed === null || parsed === p.price) continue;
      items.push({
        id: p.id,
        price: parsed,
        version: p.version,
        name: p.name,
      });
    }
    return items;
  }, [data?.data, drafts]);

  const invalidIds = useMemo(() => {
    const bad = new Set<number>();
    for (const p of data?.data ?? []) {
      const raw = drafts[p.id];
      if (raw === undefined) continue;
      if (parsePrice(raw) === null) bad.add(p.id);
    }
    return bad;
  }, [data?.data, drafts]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedProducts = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredProducts.slice(start, start + PAGE_SIZE);
  }, [filteredProducts, currentPage]);

  const clientPagination = useMemo(
    () => ({
      currentPage,
      totalPages,
      totalItems: filteredProducts.length,
      pageSize: PAGE_SIZE,
      hasNextPage: currentPage < totalPages,
      hasPreviousPage: currentPage > 1,
    }),
    [currentPage, totalPages, filteredProducts.length],
  );

  const allPageSelected =
    pagedProducts.length > 0 &&
    pagedProducts.every((p) => selectedIds.has(p.id));
  const somePageSelected =
    pagedProducts.some((p) => selectedIds.has(p.id)) && !allPageSelected;

  const toggleProductSelection = (productId: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const toggleSelectPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) pagedProducts.forEach((p) => next.delete(p.id));
      else pagedProducts.forEach((p) => next.add(p.id));
      return next;
    });
  };

  const selectFiltered = () => {
    setSelectedIds(new Set(filteredProducts.map((p) => p.id)));
  };

  const clearSelection = () => setSelectedIds(new Set());

  const setDraft = (product: ProductResponse, value: string) => {
    setDrafts((prev) => ({ ...prev, [product.id]: value }));
  };

  const applyAdjustToSelected = (opts: {
    value: number;
    isPercent: boolean;
    isIncrement: boolean;
  }) => {
    if (selectedIds.size === 0) {
      toast.info("Select products first.");
      return;
    }
    if (!Number.isFinite(opts.value) || opts.value < 0) {
      toast.error("Enter a valid non-negative value.");
      return;
    }

    setDrafts((prev) => {
      const next = { ...prev };
      for (const id of selectedIds) {
        const product = productById.get(id);
        if (!product) continue;
        next[id] = String(
          adjustFromOriginal(product.price, opts.value, opts),
        );
      }
      return next;
    });

    const label = opts.isPercent
      ? `${opts.isIncrement ? "+" : "−"}${opts.value}%`
      : `${opts.isIncrement ? "+" : "−"}${opts.value}`;
    toast.success(`Applied ${label} to ${selectedIds.size} product(s).`);
  };

  const applyAdjust = (isIncrement: boolean) => {
    applyAdjustToSelected({
      value: Number(adjustValue),
      isPercent: adjustMode === "percent",
      isIncrement,
    });
  };

  const resetSelected = () => {
    if (selectedIds.size === 0) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const id of selectedIds) {
        const product = productById.get(id);
        if (product) next[id] = String(product.price);
      }
      return next;
    });
  };

  const resetAll = () => {
    const next: PriceDraft = {};
    for (const p of data?.data ?? []) next[p.id] = String(p.price);
    setDrafts(next);
  };

  const resetOne = (product: ProductResponse) => {
    setDrafts((prev) => ({ ...prev, [product.id]: String(product.price) }));
  };

  const clearFilters = () => {
    setSelectedCategory(-1);
    setSelectedBrand(-1);
    setSearchQuery("");
    searchInputRef.current?.focus();
  };

  const handleSave = async () => {
    if (invalidIds.size > 0) {
      toast.error("Fix invalid prices before saving.");
      return;
    }
    if (changedItems.length === 0) {
      toast.info("No price changes to save.");
      return;
    }

    setSaving(true);
    try {
      const res = await bulkUpdateProductPrices({
        items: changedItems.map(({ id, price, version }) => ({
          id,
          price,
          version,
        })),
      });
      if (!res.response?.isSuccess) {
        useErrorStore.getState().setError(res.error as ErrorResponse);
        toast.error("Failed to update prices.");
        return;
      }
      const payload = res.response.result.payload;
      toast.success(
        payload.message || `Updated ${payload.updated} product price(s).`,
      );
      if (payload.skipped > 0) {
        toast.warning(
          `${payload.skipped} item(s) skipped (version mismatch). Refresh and retry.`,
        );
      }
      setDrafts({});
      setSelectedIds(new Set());
      await refetch();
    } catch (e) {
      useErrorStore.getState().setError(e as ErrorResponse);
      toast.error("Failed to update prices.");
    } finally {
      setSaving(false);
    }
  };

  if (error) {
    return <ErrorPage errors={[error]} />;
  }

  const presets =
    adjustMode === "amount"
      ? [
          { label: "+500", value: 500, isIncrement: true },
          { label: "−500", value: 500, isIncrement: false },
          { label: "+1000", value: 1000, isIncrement: true },
          { label: "−1000", value: 1000, isIncrement: false },
        ]
      : [
          { label: "+5%", value: 5, isIncrement: true },
          { label: "−5%", value: 5, isIncrement: false },
          { label: "+10%", value: 10, isIncrement: true },
          { label: "−10%", value: 10, isIncrement: false },
        ];

  return (
    <div className="m-3 md:m-4 flex flex-col gap-2 h-[calc(100dvh-5.5rem)] max-h-[calc(100dvh-5.5rem)] overflow-hidden">
      {/* Compact toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm shrink-0 space-y-2">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <Input
              ref={searchInputRef}
              placeholder="Search… (Ctrl + F)"
              className="pl-8 h-9 border-slate-200 bg-slate-50/80 rounded-lg text-sm"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          {changedItems.length > 0 && (
            <Badge className="shrink-0 bg-amber-100 text-amber-800 hover:bg-amber-100 border-0">
              {changedItems.length} pending
            </Badge>
          )}
          {hasActiveFilters && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 shrink-0 text-slate-500"
              onClick={clearFilters}
              title="Clear filters"
            >
              <FilterX className="h-4 w-4" />
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2 min-w-0">
          <span className="w-12 shrink-0 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Cat
          </span>
          <div className="flex-1 min-w-0 overflow-x-auto whitespace-nowrap scrollbar-thin">
            <div className="inline-flex gap-1.5 pb-0.5">
              <FilterChip
                active={selectedCategory === -1}
                onClick={() => setSelectedCategory(-1)}
              >
                All
              </FilterChip>
              {sortedCategories.map((cat) => (
                <FilterChip
                  key={cat.id}
                  active={selectedCategory === cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                >
                  {cat.name}
                </FilterChip>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 min-w-0">
          <span className="w-12 shrink-0 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Brand
          </span>
          <div className="flex-1 min-w-0 overflow-x-auto whitespace-nowrap">
            <div className="inline-flex gap-1.5 pb-0.5">
              <FilterChip
                active={selectedBrand === -1}
                onClick={() => setSelectedBrand(-1)}
              >
                All
              </FilterChip>
              {sortedBrands.map((brand) => (
                <FilterChip
                  key={brand.id}
                  active={selectedBrand === brand.id}
                  onClick={() => setSelectedBrand(brand.id)}
                >
                  {brand.name}
                </FilterChip>
              ))}
            </div>
          </div>
        </div>

        {/* Adjust row */}
        <div
          className={cn(
            "flex flex-wrap items-center gap-1.5 rounded-lg px-2 py-1.5",
            selectedIds.size > 0 ? "bg-slate-900" : "bg-slate-50",
          )}
        >
          <button
            type="button"
            className={cn(
              "text-xs font-semibold px-2 py-1 rounded-md shrink-0",
              selectedIds.size > 0
                ? "text-white hover:bg-white/10"
                : "text-slate-700 hover:bg-slate-200",
            )}
            onClick={selectFiltered}
            disabled={filteredProducts.length === 0}
          >
            {selectedIds.size > 0
              ? `${selectedIds.size} selected`
              : "Select all"}
          </button>
          {selectedIds.size > 0 && (
            <>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-7 w-7 text-white/80 hover:text-white hover:bg-white/10"
                onClick={resetSelected}
                title="Undo selected"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-7 w-7 text-white/80 hover:text-white hover:bg-white/10"
                onClick={clearSelection}
                title="Clear selection"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </>
          )}

          <div
            className={cn(
              "h-5 w-px mx-0.5",
              selectedIds.size > 0 ? "bg-white/20" : "bg-slate-200",
            )}
          />

          <div
            className={cn(
              "inline-flex rounded-md p-0.5",
              selectedIds.size > 0 ? "bg-white/10" : "bg-white ring-1 ring-slate-200",
            )}
          >
            <button
              type="button"
              className={cn(
                "rounded px-2 py-1 text-[11px] font-semibold",
                adjustMode === "amount"
                  ? "bg-white text-slate-900 shadow-sm"
                  : selectedIds.size > 0
                    ? "text-white/70"
                    : "text-slate-500",
              )}
              onClick={() => {
                setAdjustMode("amount");
                setAdjustValue("500");
              }}
            >
              Amt
            </button>
            <button
              type="button"
              className={cn(
                "rounded px-2 py-1 text-[11px] font-semibold",
                adjustMode === "percent"
                  ? "bg-white text-slate-900 shadow-sm"
                  : selectedIds.size > 0
                    ? "text-white/70"
                    : "text-slate-500",
              )}
              onClick={() => {
                setAdjustMode("percent");
                setAdjustValue("10");
              }}
            >
              %
            </button>
          </div>

          <div className="relative">
            <Input
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              className="h-7 w-20 tabular-nums rounded-md text-xs pr-6 bg-white border-slate-200"
              value={adjustValue}
              onChange={(e) => setAdjustValue(e.target.value)}
              onFocus={(e) => e.target.select()}
            />
            <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400">
              {adjustMode === "percent" ? "%" : "Ks"}
            </span>
          </div>

          <Button
            type="button"
            size="sm"
            className={cn(
              "h-7 px-2 text-xs",
              selectedIds.size > 0 &&
                "bg-emerald-500 hover:bg-emerald-400 text-white",
            )}
            variant={selectedIds.size > 0 ? "default" : "outline"}
            disabled={selectedIds.size === 0}
            onClick={() => applyAdjust(true)}
          >
            <ArrowUpRight className="h-3.5 w-3.5 mr-0.5" />
            Up
          </Button>
          <Button
            type="button"
            size="sm"
            className={cn(
              "h-7 px-2 text-xs",
              selectedIds.size > 0 &&
                "bg-rose-500 hover:bg-rose-400 text-white",
            )}
            variant={selectedIds.size > 0 ? "default" : "outline"}
            disabled={selectedIds.size === 0}
            onClick={() => applyAdjust(false)}
          >
            <ArrowDownRight className="h-3.5 w-3.5 mr-0.5" />
            Down
          </Button>

          <div className="flex gap-1 overflow-x-auto">
            {presets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() =>
                  applyAdjustToSelected({
                    value: preset.value,
                    isPercent: adjustMode === "percent",
                    isIncrement: preset.isIncrement,
                  })
                }
                className={cn(
                  "shrink-0 rounded px-2 py-1 text-[11px] font-semibold disabled:opacity-40",
                  selectedIds.size > 0
                    ? "bg-white/10 text-white hover:bg-white/20"
                    : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100",
                )}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 min-h-0 rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col">
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          <Table>
            <TableHeader className="sticky top-0 z-10 bg-slate-50 shadow-sm">
              <TableRow className="hover:bg-transparent border-slate-200">
                <TableHead className="w-12 pl-4 bg-slate-50">
                  <Checkbox
                    checked={
                      allPageSelected
                        ? true
                        : somePageSelected
                          ? "indeterminate"
                          : false
                    }
                    onCheckedChange={toggleSelectPage}
                    aria-label="Select page"
                  />
                </TableHead>
                <TableHead className="w-[110px] text-slate-500 font-semibold bg-slate-50">
                  SKU
                </TableHead>
                <TableHead className="text-slate-500 font-semibold bg-slate-50">
                  Product
                </TableHead>
                <TableHead className="w-[130px] text-slate-500 font-semibold bg-slate-50">
                  Brand
                </TableHead>
                <TableHead className="w-[130px] text-right text-slate-500 font-semibold bg-slate-50">
                  Current
                </TableHead>
                <TableHead className="w-[150px] text-slate-500 font-semibold bg-slate-50">
                  New price
                </TableHead>
                <TableHead className="w-[110px] text-right text-slate-500 font-semibold bg-slate-50">
                  Change
                </TableHead>
                <TableHead className="w-12 pr-4 bg-slate-50" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isFetching && !data ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-16">
                    <Loader2 className="h-5 w-5 animate-spin inline mr-2 text-slate-400" />
                    <span className="text-slate-500">Loading products…</span>
                  </TableCell>
                </TableRow>
              ) : pagedProducts.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className="text-center text-slate-400 py-16"
                  >
                    No products match your filters.
                  </TableCell>
                </TableRow>
              ) : (
                pagedProducts.map((product) => {
                  const draft = drafts[product.id] ?? String(product.price);
                  const parsed = parsePrice(draft);
                  const changed =
                    parsed !== null && parsed !== product.price;
                  const invalid = invalidIds.has(product.id);
                  const selected = selectedIds.has(product.id);
                  const delta =
                    parsed !== null
                      ? formatDelta(product.price, parsed)
                      : null;

                  return (
                    <TableRow
                      key={product.id}
                      className={cn(
                        "border-slate-100 transition-colors",
                        selected && "bg-slate-50",
                        changed && !selected && "bg-amber-50/40",
                        invalid && "bg-rose-50/70",
                      )}
                    >
                      <TableCell className="pl-4">
                        <Checkbox
                          checked={selected}
                          onCheckedChange={() =>
                            toggleProductSelection(product.id)
                          }
                          aria-label={`Select ${product.name}`}
                        />
                      </TableCell>
                      <TableCell className="font-mono text-xs text-slate-500">
                        {product.sku}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-slate-900">
                          {product.name}
                        </div>
                        <div className="text-xs text-slate-400">
                          {product.category?.name}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-slate-600">
                        {product.brand?.name}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-slate-600">
                        {formatCurrency(product.price)}
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          min={0}
                          step="any"
                          inputMode="decimal"
                          className={cn(
                            "h-9 w-full tabular-nums rounded-lg border-slate-200",
                            invalid &&
                              "border-rose-400 focus-visible:ring-rose-200",
                            changed &&
                              !invalid &&
                              "border-amber-400 bg-amber-50/50 focus-visible:ring-amber-200",
                          )}
                          value={draft}
                          onChange={(e) => setDraft(product, e.target.value)}
                          onFocus={(e) => e.target.select()}
                        />
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-sm font-medium">
                        {delta ? (
                          <span
                            className={cn(
                              parsed !== null && parsed > product.price
                                ? "text-emerald-600"
                                : "text-rose-600",
                            )}
                          >
                            {delta}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </TableCell>
                      <TableCell className="pr-4">
                        {changed && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-slate-400 hover:text-slate-700"
                            onClick={() => resetOne(product)}
                            title="Reset this price"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        <div className="shrink-0 border-t border-slate-100 px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60">
          <PagePagination
            pagination={clientPagination}
            onPageChange={setPage}
          />
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetAll}
              disabled={saving || changedItems.length === 0}
            >
              <RotateCcw className="h-4 w-4 mr-1.5" />
              Reset all
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-9 px-4 rounded-lg"
              onClick={handleSave}
              disabled={
                saving || changedItems.length === 0 || invalidIds.size > 0
              }
            >
              {saving ? (
                <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
              ) : (
                <Save className="h-4 w-4 mr-1.5" />
              )}
              Save {changedItems.length > 0 ? `${changedItems.length} ` : ""}
              price
              {changedItems.length === 1 ? "" : "s"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
