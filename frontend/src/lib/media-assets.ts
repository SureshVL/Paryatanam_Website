import heroTaj from "@/assets/hero-taj.jpg";
import heroTemple from "@/assets/hero-temple.jpg";
import destKerala from "@/assets/dest-kerala.jpg";
import destLadakh from "@/assets/dest-ladakh.jpg";
import destRajasthan from "@/assets/dest-rajasthan.jpg";
import destVaranasi from "@/assets/dest-varanasi.jpg";
import destGoa from "@/assets/dest-goa.jpg";
import destHimalaya from "@/assets/dest-himalaya.jpg";
import destTemple from "@/assets/dest-temple.jpg";
import heritageHampi from "@/assets/heritage-hampi.jpg";
import templeArchitecture from "@/assets/temple-architecture.jpg";
import foodThali from "@/assets/food-thali.jpg";
import foodChaat from "@/assets/food-chaat.jpg";
import destFood from "@/assets/dest-food.jpg";

export const BUNDLED_IMAGE_MAP: Record<string, string> = {
  heroTaj,
  heroTemple,
  destKerala,
  destLadakh,
  destRajasthan,
  destRaj: destRajasthan,
  destVaranasi,
  destGoa,
  destHimalaya,
  destTemple,
  heritageHampi,
  destHampi: heritageHampi,
  templeArchitecture,
  foodThali,
  foodChaat,
  destFood,
};

export function resolveSiteImageUrl(value?: string, fallbackKey = "heroTaj"): string {
  const defaultAsset = BUNDLED_IMAGE_MAP[fallbackKey] ?? heroTaj;
  if (!value) return defaultAsset;
  if (value in BUNDLED_IMAGE_MAP) {
    return BUNDLED_IMAGE_MAP[value];
  }
  if (value.startsWith("/") || value.startsWith("http") || value.startsWith("data:") || value.startsWith("blob:")) {
    return value;
  }
  return defaultAsset;
}

export function handleWebpWithOriginalFallback(
  imgEl: HTMLImageElement,
  originalValue?: string,
  fallbackKey = "heroTaj"
) {
  const originalSrc = originalValue ? resolveSiteImageUrl(originalValue, fallbackKey) : "";
  if (originalSrc && imgEl.dataset.fallbackOrigTried !== "1" && imgEl.src !== originalSrc) {
    imgEl.dataset.fallbackOrigTried = "1";
    imgEl.src = originalSrc;
    return;
  }
  const bundledFallback = BUNDLED_IMAGE_MAP[fallbackKey] ?? heroTaj;
  if (imgEl.dataset.fallbackStockTried !== "1") {
    imgEl.dataset.fallbackStockTried = "1";
    imgEl.src = bundledFallback;
  }
}
