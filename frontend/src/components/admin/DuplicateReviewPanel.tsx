import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Check, CheckCircle2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SmartImage } from "@/components/site/SmartImage";
import heroTemple from "@/assets/hero-temple.jpg";
import {
  WEBSITE_IMAGE_SLOTS,
  type DuplicateCluster,
  type DuplicatePhotoItem,
  type DuplicateScanResult,
} from "@/lib/drive-media-context";

type DuplicateReviewPanelProps = {
  scanResult: DuplicateScanResult | null;
  isScanning: boolean;
  isRemoving: boolean;
  onRemoveSelected: (
    removeIds: string[],
    slotTransfers: Record<string, string>
  ) => Promise<void>;
  onRescan: () => Promise<void>;
  onClose: () => void;
};

function formatFileSize(bytes: number) {
  if (!bytes) return "";
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.round(bytes / 1000)} KB`;
}

function slotLabelsFor(item: DuplicatePhotoItem) {
  if (!item.activeSlotKeys || item.activeSlotKeys.length === 0) return null;
  return item.activeSlotKeys
    .map((key) => WEBSITE_IMAGE_SLOTS.find((s) => s.key === key)?.label || key)
    .join(", ");
}

export function DuplicateReviewPanel({
  scanResult,
  isScanning,
  isRemoving,
  onRemoveSelected,
  onRescan,
  onClose,
}: DuplicateReviewPanelProps) {
  const [selectedToTrim, setSelectedToTrim] = useState<Set<string>>(() => new Set());
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!scanResult) {
      setSelectedToTrim(new Set());
      return;
    }
    const defaults = new Set<string>();
    for (const cluster of scanResult.clusters) {
      for (const dup of cluster.duplicates) {
        defaults.add(dup.id);
      }
    }
    setSelectedToTrim(defaults);
    setActionError(null);
  }, [scanResult]);

  const clusters = scanResult?.clusters ?? [];

  const { selectedCount, totalDuplicateCandidates, totalSizeBytesToFree, slotTransfers } =
    useMemo(() => {
      let candidates = 0;
      let bytesToFree = 0;
      const transfers: Record<string, string> = {};

      for (const cluster of clusters) {
        const allItems = [...cluster.keepers, ...cluster.duplicates];
        const keptInCluster = allItems.filter((item) => !selectedToTrim.has(item.id));
        const trimmedInCluster = allItems.filter((item) => selectedToTrim.has(item.id));
        candidates += cluster.duplicates.length;

        const fallbackKeeper = keptInCluster[0];
        for (const removedItem of trimmedInCluster) {
          bytesToFree += removedItem.sizeBytes || 0;
          if (fallbackKeeper) {
            transfers[removedItem.id] = fallbackKeeper.id;
          }
        }
      }

      return {
        selectedCount: selectedToTrim.size,
        totalDuplicateCandidates: candidates,
        totalSizeBytesToFree: bytesToFree,
        slotTransfers: transfers,
      };
    }, [clusters, selectedToTrim]);

  if (!isScanning && !scanResult) {
    return null;
  }

  const toggleItemTrim = (cluster: DuplicateCluster, targetId: string) => {
    const allItems = [...cluster.keepers, ...cluster.duplicates];
    setSelectedToTrim((prev) => {
      const next = new Set(prev);
      if (next.has(targetId)) {
        next.delete(targetId);
        return next;
      }
      // Prevent deleting every single photo in a cluster — always leave at least 1 keeper
      const wouldRemainKept = allItems.some(
        (item) => item.id !== targetId && !next.has(item.id)
      );
      if (!wouldRemainKept) {
        return prev;
      }
      next.add(targetId);
      return next;
    });
  };

  const selectAllSuggested = () => {
    const next = new Set<string>();
    for (const cluster of clusters) {
      for (const dup of cluster.duplicates) {
        next.add(dup.id);
      }
    }
    setSelectedToTrim(next);
  };

  const handleConfirmRemoval = async () => {
    if (selectedToTrim.size === 0) return;
    setActionError(null);
    try {
      await onRemoveSelected(Array.from(selectedToTrim), slotTransfers);
    } catch (err: any) {
      setActionError(err?.message || "Failed to remove selected duplicates.");
    }
  };

  return (
    <section
      aria-label="Duplicate Review"
      className="surface-card overflow-hidden border border-border"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 px-6 py-5 border-b border-border">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
            <span className="font-semibold text-foreground">Duplicate Review</span>
            {scanResult && (
              <>
                <span aria-hidden="true">·</span>
                <span>{scanResult.totalPhotos} photos scanned</span>
                <span aria-hidden="true">·</span>
                <span>{clusters.length} duplicate group(s)</span>
                {selectedCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-foreground">
                      {selectedCount} selected to trim ({formatFileSize(totalSizeBytesToFree)})
                    </span>
                  </>
                )}
              </>
            )}
          </div>
          <h3 className="text-h3 text-foreground">
            {isScanning
              ? "Scanning for burst shots and repeated scenes..."
              : clusters.length === 0
              ? "Zero visual duplicates detected"
              : `Review ${totalDuplicateCandidates} redundant photos across ${clusters.length} scene groups`}
          </h3>
          <p className="text-xs text-muted-foreground">
            Sharpest landscape and highest-resolution photos are kept automatically. Uncheck or swap
            any card before confirming.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isScanning && clusters.length > 0 && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={selectAllSuggested}
                disabled={isRemoving}
              >
                Reset Suggested
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedToTrim(new Set())}
                disabled={isRemoving || selectedCount === 0}
              >
                Uncheck All
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={handleConfirmRemoval}
                disabled={isRemoving || selectedCount === 0}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {isRemoving
                  ? "Removing..."
                  : `Remove Selected (${selectedCount})`}
              </Button>
            </>
          )}
          {!isScanning && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRescan}
              disabled={isRemoving}
            >
              Re-scan
            </Button>
          )}
          <button
            type="button"
            aria-label="Close duplicate review"
            onClick={onClose}
            disabled={isRemoving}
            className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {isScanning ? (
        <div className="px-6 py-12 text-center space-y-2">
          <p className="text-sm font-medium text-foreground">
            Comparing visual hashes and scene composition across your photo archive...
          </p>
          <p className="text-xs text-muted-foreground">
            Identifying burst pairs, alternate crops, and repetitive flower or monument series.
          </p>
        </div>
      ) : clusters.length === 0 ? (
        <div className="px-6 py-10 text-center space-y-2">
          <CheckCircle2 className="h-7 w-7 text-emerald-600 mx-auto" />
          <p className="text-sm font-semibold text-foreground">
            Zero visual duplicates detected
          </p>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Every photo in your {scanResult?.totalPhotos ?? 0}-image library depicts a distinct
            framing or scene.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border">
          {scanResult?.aiError && (
            <div className="px-6 py-3 bg-amber-50/70 text-xs text-amber-950 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
              <span>{scanResult.aiError}</span>
            </div>
          )}

          {actionError && (
            <div className="px-6 py-3 bg-destructive/10 text-xs text-destructive flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{actionError}</span>
            </div>
          )}

          {clusters.map((cluster) => {
            const allItems = [...cluster.keepers, ...cluster.duplicates];
            const trimCount = allItems.filter((item) => selectedToTrim.has(item.id)).length;
            const keepCount = allItems.length - trimCount;

            return (
              <div key={cluster.clusterId} className="px-6 py-5 space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-foreground">
                      {cluster.sceneLabel}
                    </h4>
                    <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
                      <span>
                        {cluster.reason === "near-identical"
                          ? "Burst / Near-Identical Match"
                          : "Same Scene Series"}
                      </span>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-emerald-700 font-medium">Keep {keepCount}</span>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className={trimCount > 0 ? "text-destructive font-medium" : ""}>
                        Trim {trimCount}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {allItems.map((item) => {
                    const isMarkedTrim = selectedToTrim.has(item.id);
                    const willLeaveEmpty =
                      !isMarkedTrim &&
                      !allItems.some(
                        (other) => other.id !== item.id && !selectedToTrim.has(other.id)
                      );
                    const slotLabel = slotLabelsFor(item);
                    const orientationLabel =
                      item.orientation === "landscape"
                        ? "Landscape"
                        : item.orientation === "portrait"
                        ? "Portrait"
                        : "Square";

                    return (
                      <div
                        key={item.id}
                        className={`overflow-hidden rounded-lg border transition-colors ${
                          isMarkedTrim
                            ? "border-destructive/40 bg-destructive/[0.03]"
                            : "border-emerald-600/40 bg-emerald-50/20"
                        }`}
                      >
                        <div className="relative aspect-[16/10] bg-muted overflow-hidden">
                          <SmartImage
                            publicUrl={item.url}
                            fallbackSrc={heroTemple}
                            alt={item.name}
                            className={`h-full w-full object-cover ${
                              item.orientation === "portrait" ? "object-top" : "object-center"
                            } ${isMarkedTrim ? "opacity-75" : ""}`}
                          />
                        </div>

                        <div className="p-3 space-y-2.5">
                          <div className="space-y-1">
                            <p
                              className="text-xs font-semibold text-foreground truncate"
                              title={item.name}
                            >
                              {item.name}
                            </p>
                            <p className="text-[11px] text-muted-foreground tabular-nums">
                              <span
                                className={`font-semibold ${
                                  isMarkedTrim ? "text-destructive" : "text-emerald-700"
                                }`}
                              >
                                {isMarkedTrim ? "Trim" : "Keep"}
                              </span>
                              <span className="mx-1" aria-hidden="true">
                                ·
                              </span>
                              <span>{orientationLabel}</span>
                              {item.width > 0 && (
                                <>
                                  <span className="mx-1" aria-hidden="true">
                                    ·
                                  </span>
                                  <span>
                                    {item.width}×{item.height}
                                  </span>
                                </>
                              )}
                              {item.sizeBytes > 0 && (
                                <>
                                  <span className="mx-1" aria-hidden="true">
                                    ·
                                  </span>
                                  <span>{formatFileSize(item.sizeBytes)}</span>
                                </>
                              )}
                            </p>
                            {slotLabel && (
                              <p className="text-[11px] text-primary font-medium truncate">
                                Assigned to {slotLabel}
                                {isMarkedTrim ? " (transfers to Keeper)" : ""}
                              </p>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={isRemoving || willLeaveEmpty}
                            onClick={() => toggleItemTrim(cluster, item.id)}
                            className={`w-full flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                              isMarkedTrim
                                ? "border-destructive/40 bg-background text-destructive hover:bg-destructive/10"
                                : "border-border bg-background text-foreground hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed"
                            }`}
                          >
                            {isMarkedTrim ? (
                              <>
                                <Trash2 className="h-3.5 w-3.5" />
                                Marked for Removal (Click to Keep)
                              </>
                            ) : (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                {willLeaveEmpty ? "Primary Keeper" : "Keep Photo (Click to Trim)"}
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
