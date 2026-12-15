import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Link2,
  LogOut,
  Maximize2,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Wand2,
  X,
} from "lucide-react";
import { PageShell } from "@/components/site/PageShell";
import { PageHero } from "@/components/site/PageHero";
import { DuplicateReviewPanel } from "@/components/admin/DuplicateReviewPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { SmartImage } from "@/components/site/SmartImage";
import {
  useDriveMedia,
  WEBSITE_IMAGE_SLOTS,
  type UnifiedPhoto,
  type WebsiteImageSlotKey,
} from "@/lib/drive-media-context";
import destHimalaya from "@/assets/dest-himalaya.jpg";
import heroTemple from "@/assets/hero-temple.jpg";
import destKerala from "@/assets/dest-kerala.jpg";
import destLadakh from "@/assets/dest-ladakh.jpg";
import destRajasthan from "@/assets/dest-rajasthan.jpg";
import destVaranasi from "@/assets/dest-varanasi.jpg";
import destGoa from "@/assets/dest-goa.jpg";
import destTemple from "@/assets/dest-temple.jpg";
import heritageHampi from "@/assets/heritage-hampi.jpg";
import foodThali from "@/assets/food-thali.jpg";
import foodChaat from "@/assets/food-chaat.jpg";
import destFood from "@/assets/dest-food.jpg";
import newsletterBg from "@/assets/newsletter-bg.jpg";

const SLOT_FALLBACKS: Record<WebsiteImageSlotKey, string> = {
  heroTemple,
  destKerala,
  destLadakh,
  destRajasthan,
  destVaranasi,
  destGoa,
  destHimalaya,
  destTemple,
  heritageHampi,
  foodThali,
  foodChaat,
  destFood,
  newsletterBg,
};

export const Route = { component: DrivePhotosPage };

function formatFileSize(bytes: number) {
  if (!bytes) return "";
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.round(bytes / 1000)} KB`;
}

function DrivePhotosPage() {
  const {
    googleUser,
    needsAuth,
    isConnecting,
    isLoadingPhotos,
    isUploading,
    isSyncingWebsite,
    isCachingDrive,
    isSyncingVps,
    isIdentifyingPhotos,
    isSavingVpsConfig,
    isScanningDuplicates,
    isRemovingDuplicates,
    isVerifyingServing,
    isOptimizingWebp,
    duplicateScanResult,
    needsIdentificationCount,
    driveSyncProgress,
    vpsSyncProgress,
    uploadProgress,
    lastUploadSummary,
    failedUploads,
    mediaDiagnostics,
    serveCheckResult,
    driveError,
    storageMode,
    vpsHost,
    vpsError,
    backupCount,
    preferredAccountEmail,
    setPreferredAccountEmail,
    photos,
    drivePhotos,
    folders,
    selectedFolderId,
    setSelectedFolderId,
    searchQuery,
    setSearchQuery,
    slotAssignments,
    connectGoogleDrive,
    disconnectGoogleDrive,
    refreshPhotos,
    refreshSiteMedia,
    verifyPhotoServing,
    optimizeMissingWebp,
    identifyAllPhotos,
    scanDuplicates,
    removeDuplicates,
    clearDuplicateScan,
    saveVpsConfig,
    disconnectVpsConfig,
    syncToVps,
    uploadLocalPhotos,
    retryFailedUploads,
    clearFailedUploads,
    importGooglePhotosLink,
    deleteUploadedPhoto,
    assignPhotoToSlot,
    clearSlot,
    clearAllSlots,
    autoAssignBestHighResPhotos,
  } = useDriveMedia();

  const [resFilter, setResFilter] = useState<"all" | "4k" | "fullhd" | "landscape">("all");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [shareLink, setShareLink] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [showVpsGuide, setShowVpsGuide] = useState(false);
  const [copiedVpsCmd, setCopiedVpsCmd] = useState<string | null>(null);
  const [vpsUrlInput, setVpsUrlInput] = useState("https://paryatanambharati.com");
  const [vpsTokenInput, setVpsTokenInput] = useState("");
  const [lightboxPhoto, setLightboxPhoto] = useState<UnifiedPhoto | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const copyCommand = async (key: string, command: string) => {
    try {
      await navigator.clipboard.writeText(command);
      setCopiedVpsCmd(key);
      window.setTimeout(() => {
        setCopiedVpsCmd((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const heroImageUrl = useMemo(() => {
    const landscapeReal = photos.find((p) => p.publicUrl && p.orientation === "landscape");
    const anyReal = photos.find((p) => p.publicUrl);
    return landscapeReal?.publicUrl || anyReal?.publicUrl || destHimalaya;
  }, [photos]);

  const filteredPhotos = useMemo(() => {
    return photos.filter((p) => {
      if (resFilter === "4k") return p.resolutionTier === "4K+";
      if (resFilter === "fullhd") return p.resolutionTier === "4K+" || p.resolutionTier === "Full HD";
      if (resFilter === "landscape") return p.orientation === "landscape";
      if (searchQuery.trim() && (p.source === "upload" || p.source === "google-photos")) {
        return p.name.toLowerCase().includes(searchQuery.trim().toLowerCase());
      }
      return true;
    });
  }, [photos, resFilter, searchQuery]);

  const assignedCount = Object.keys(slotAssignments).length;

  const handleAutoReplaceAll = async () => {
    const count = await autoAssignBestHighResPhotos();
    setStatusMessage(
      `Matched ${count} verified entity slot(s) cleanly. Remaining unmapped high-resolution photos stay featured in the Hero Marquee.`
    );
  };

  const handleFilesSelected = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setUploadError(null);
    setStatusMessage(null);
    try {
      const saved = await uploadLocalPhotos(files);
      if (saved.length > 0) {
        const unifiedSaved: UnifiedPhoto[] = saved.map((u) => ({
          id: u.id,
          source: "upload",
          uploadId: u.id,
          publicUrl: u.url,
          name: u.identifiedTitle || u.name,
          identifiedTitle: u.identifiedTitle,
          aiCategory: u.aiCategory,
          aiLocation: u.aiLocation,
          aiSummary: u.aiSummary,
          matchedSlotKey: u.matchedSlotKey,
          mimeType: u.mimeType,
          sizeBytes: u.sizeBytes,
          width: u.width,
          height: u.height,
          megapixels: u.megapixels,
          resolutionTier: u.resolutionTier,
          orientation: u.orientation,
        }));
        const allAvailable = [...unifiedSaved, ...photos.filter((p) => !unifiedSaved.some((s) => s.id === p.id))];
        const count = await autoAssignBestHighResPhotos(allAvailable);
        setStatusMessage(
          `Saved ${saved.length} photo(s) to the server, updated ${count} homepage slot(s), and verified live URL delivery.`
        );
      } else {
        setStatusMessage(
          "Checked all dropped photos: matching files are already saved on this server (0 redundant uploads)."
        );
      }
    } catch (err: any) {
      setUploadError(err?.message || "Failed to upload selected photos.");
    }
  };

  const connectedEmail = googleUser?.email || "";
  const isWrongAccount =
    !needsAuth &&
    preferredAccountEmail.trim() &&
    connectedEmail &&
    connectedEmail.toLowerCase() !== preferredAccountEmail.trim().toLowerCase();

  return (
    <PageShell>
      <PageHero
        eyebrow="Real Photography Studio"
        title="High-resolution photos for Paryatanam Bharati"
        description="Upload photos directly from your computer or Google Photos, identify scenes with AI, and sync everything straight to your Hostinger VPS."
        image={heroImageUrl}
        crumbs={[{ label: "Home", to: "/" }, { label: "Real Photos" }]}
      />

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 space-y-10">
        {/* Connection & Google Account Card */}
        <div className="surface-card p-6 sm:p-8 space-y-6">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-3 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
                <span
                  className={`font-medium ${
                    storageMode === "vps-connected"
                      ? "text-emerald-700"
                      : storageMode === "vps-error"
                      ? "text-amber-700"
                      : "text-foreground"
                  }`}
                >
                  {storageMode === "vps-connected"
                    ? `VPS Hosted (${vpsHost || "paryatanambharati.com"})`
                    : storageMode === "vps-error"
                    ? `VPS Unreachable (${vpsHost || "Fallback Active"})`
                    : "Local Storage + Browser Backup"}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-emerald-700">
                  {needsAuth ? "Media Archive Ready" : "Google Drive Connected"}
                </span>
                {photos.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-foreground">
                      {photos.length} High-Res Photos Saved
                    </span>
                  </>
                )}
                {assignedCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {assignedCount} / {WEBSITE_IMAGE_SLOTS.length} Website Slots Active
                    </span>
                  </>
                )}
                {isCachingDrive && driveSyncProgress && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-primary">
                      Caching {driveSyncProgress.cached} / {driveSyncProgress.total} Drive photos for offline reloads...
                    </span>
                  </>
                )}
              </div>

              <h2 className="text-h2 text-foreground">
                {needsAuth
                  ? "Upload your real photos or connect Google Drive"
                  : `Connected as ${googleUser?.displayName || connectedEmail || "Google User"}`}
              </h2>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5 text-primary" /> Optional Account Hint:
                </label>
                <Input
                  type="email"
                  value={preferredAccountEmail}
                  onChange={(e) => setPreferredAccountEmail(e.target.value)}
                  placeholder="Leave blank to pick account in popup"
                  className="h-8 w-72 text-xs"
                />
                {!needsAuth && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => connectGoogleDrive(preferredAccountEmail)}
                    disabled={isConnecting}
                  >
                    Switch Google Account
                  </Button>
                )}
              </div>

              <div className="text-xs text-muted-foreground leading-relaxed rounded-md bg-muted/60 px-3.5 py-2.5 border border-border space-y-1.5">
                <p>
                  <strong>Seeing &ldquo;Error 403: access_denied&rdquo; for paryatan886@gmail.com?</strong>{" "}
                  Your Google Cloud OAuth app is in <em>Testing</em> mode, so Google only allows the project owner account (e.g.{" "}
                  <code className="text-[11px]">sureshforu@gmail.com</code>) unless extra emails are added as Test Users.
                </p>
                <p>
                  <strong>Fastest ways to display your photos right now:</strong>{" "}
                  (1) Drop downloaded Google Photos into the uploader below (works immediately, no verification needed),{" "}
                  (2) share your Drive folder with your developer Google account and sign in with it, or{" "}
                  (3) add <code className="text-[11px]">paryatan886@gmail.com</code> under{" "}
                  <a
                    href="https://console.cloud.google.com/auth/audience?project=gen-lang-client-0452885146"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline font-medium text-primary"
                  >
                    Google Cloud Console → Audience → Test users
                  </a>.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {needsAuth ? (
                <GoogleSignInButton
                  onClick={() => connectGoogleDrive(preferredAccountEmail)}
                  disabled={isConnecting}
                  label={
                    isConnecting
                      ? "Connecting..."
                      : preferredAccountEmail.trim()
                      ? `Connect ${preferredAccountEmail.trim()}`
                      : "Sign in with Google"
                  }
                />
              ) : (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => refreshPhotos()}
                    disabled={isLoadingPhotos}
                  >
                    <RefreshCw className={`h-4 w-4 ${isLoadingPhotos ? "animate-spin" : ""}`} />
                    Refresh Drive
                  </Button>
                  <Button variant="ghost" size="sm" onClick={disconnectGoogleDrive}>
                    <LogOut className="h-4 w-4" /> Disconnect
                  </Button>
                </>
              )}

              {photos.length > 0 && (
                <>
                  <Button
                    variant={needsIdentificationCount > 0 ? "default" : "outline"}
                    size="lg"
                    onClick={async () => {
                      setUploadError(null);
                      try {
                        const res = await identifyAllPhotos(needsIdentificationCount === 0);
                        setStatusMessage(
                          `Identified ${res.identified} photo(s) out of ${res.total} and refreshed Galleries, Blogs, Testimonies, and Homepage slots!`
                        );
                      } catch (err: any) {
                        setUploadError(err?.message || "Could not identify photos.");
                      }
                    }}
                    disabled={isIdentifyingPhotos || isSyncingWebsite}
                  >
                    <Sparkles className={`h-4 w-4 ${isIdentifyingPhotos ? "animate-pulse" : ""}`} />
                    {isIdentifyingPhotos
                      ? "Identifying Photos..."
                      : needsIdentificationCount > 0
                      ? `Identify & Name All Photos (${needsIdentificationCount})`
                      : "Re-Identify All Photos (AI)"}
                  </Button>
                  <Button
                    variant="outline"
                    size="lg"
                    onClick={async () => {
                      setUploadError(null);
                      try {
                        await scanDuplicates(2);
                      } catch (err: any) {
                        setUploadError(err?.message || "Could not scan for duplicates.");
                      }
                    }}
                    disabled={isScanningDuplicates || isRemovingDuplicates || isIdentifyingPhotos}
                  >
                    <Copy className="h-4 w-4" />
                    {isScanningDuplicates ? "Scanning..." : "Find Duplicates"}
                  </Button>
                  <Button
                    variant="hero"
                    size="lg"
                    onClick={handleAutoReplaceAll}
                    disabled={isSyncingWebsite}
                  >
                    <Wand2 className="h-4 w-4" />{" "}
                    {isSyncingWebsite ? "Publishing to Site..." : "Replace All Website Pics"}
                  </Button>
                </>
              )}
            </div>
          </div>

          {isWrongAccount && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-500/40 bg-amber-50 px-4 py-3 text-xs text-amber-950">
              <span className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
                Signed in as <strong>{connectedEmail}</strong> instead of{" "}
                <strong>{preferredAccountEmail}</strong>. Click Switch Account to pick{" "}
                <strong>{preferredAccountEmail}</strong>.
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => connectGoogleDrive(preferredAccountEmail)}
              >
                Connect {preferredAccountEmail}
              </Button>
            </div>
          )}

          {!needsAuth && !isLoadingPhotos && drivePhotos.length === 0 && (
            <div className="flex items-start gap-2.5 rounded-md border border-amber-500/30 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Connected to <strong>{connectedEmail}</strong>, and Google Drive has{" "}
                <strong>0 image files</strong> right now (your photos in the screenshot are in{" "}
                <em>Google Photos</em> rather than <em>Google Drive</em>). Drop your downloaded
                Google Photos below or save them to Google Drive to feature them right away.
              </span>
            </div>
          )}

          {/* Hostinger VPS Storage Status & Direct Connect Form */}
          <div
            className={`rounded-xl border px-4 py-4 text-xs space-y-3.5 ${
              storageMode === "vps-connected"
                ? "border-emerald-500/30 bg-emerald-50/70 text-emerald-950"
                : storageMode === "vps-error"
                ? "border-amber-500/40 bg-amber-50/80 text-amber-950"
                : "border-border bg-muted/50 text-foreground"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                {storageMode === "vps-connected" ? (
                  <Server className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <HardDrive className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                )}
                <div className="space-y-0.5">
                  <p className="font-semibold">
                    {storageMode === "vps-connected"
                      ? `Permanent VPS Media Hosting Active (${vpsHost})`
                      : storageMode === "vps-error"
                      ? `VPS Connection Issue (${vpsHost})`
                      : "Connect Your Hostinger VPS Storage (paryatanambharati.com)"}
                  </p>
                  <p className="text-muted-foreground">
                    {storageMode === "vps-connected"
                      ? "Uploads, identified metadata, and homepage slots are synced directly on your VPS over HTTPS."
                      : storageMode === "vps-error"
                      ? vpsError || "Could not reach your VPS receiver right now. Using local storage until connection succeeds."
                      : "Enter your VPS domain and upload token below to test live connectivity and push all real photos directly to your Hostinger VPS."}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {storageMode === "vps-connected" && (backupCount > 0 || photos.length > 0) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isSyncingVps}
                    onClick={async () => {
                      setUploadError(null);
                      try {
                        const result = await syncToVps();
                        setStatusMessage(
                          `Pushed ${result.synced} photo(s) to VPS storage (${result.total} total hosted on ${vpsHost || "your VPS"}).`
                        );
                      } catch (err: any) {
                        setUploadError(err?.message || "Failed to push photos to VPS.");
                      }
                    }}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isSyncingVps ? "animate-spin" : ""}`} />
                    {isSyncingVps
                      ? vpsSyncProgress
                        ? `Pushing ${vpsSyncProgress.synced}/${vpsSyncProgress.total}...`
                        : "Pushing to VPS..."
                      : `Push All ${photos.length} Photos to VPS`}
                  </Button>
                )}

                {storageMode === "vps-connected" && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isSavingVpsConfig}
                    onClick={() => disconnectVpsConfig()}
                  >
                    Disconnect VPS
                  </Button>
                )}

                {storageMode === "vps-error" && (
                  <Button type="button" variant="outline" size="sm" onClick={() => refreshSiteMedia()}>
                    <RefreshCw className="h-3.5 w-3.5" /> Retry VPS
                  </Button>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowVpsGuide((v) => !v)}
                >
                  {showVpsGuide ? (
                    <>
                      Hide VPS Setup <ChevronUp className="h-3.5 w-3.5" />
                    </>
                  ) : (
                    <>
                      VPS Receiver Setup <ChevronDown className="h-3.5 w-3.5" />
                    </>
                  )}
                </Button>
              </div>
            </div>

            {storageMode !== "vps-connected" && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setUploadError(null);
                  try {
                    const health = await saveVpsConfig(vpsUrlInput, vpsTokenInput);
                    setVpsTokenInput("");
                    setStatusMessage(
                      `Connected to VPS (${health.vpsHost || vpsUrlInput}). Click "Push All Photos to VPS" to upload your library.`
                    );
                  } catch (err: any) {
                    setUploadError(err?.message || "Could not connect to VPS.");
                  }
                }}
                className="grid grid-cols-1 gap-2 sm:grid-cols-[1.2fr_1fr_auto] pt-1"
              >
                <Input
                  type="url"
                  required
                  value={vpsUrlInput}
                  onChange={(e) => setVpsUrlInput(e.target.value)}
                  placeholder="https://paryatanambharati.com"
                  className="h-9 bg-background text-xs"
                />
                <Input
                  type="password"
                  required
                  value={vpsTokenInput}
                  onChange={(e) => setVpsTokenInput(e.target.value)}
                  placeholder="VPS_MEDIA_TOKEN secret"
                  className="h-9 bg-background text-xs"
                />
                <Button
                  type="submit"
                  variant="default"
                  size="sm"
                  className="h-9"
                  disabled={isSavingVpsConfig || !vpsUrlInput.trim() || !vpsTokenInput.trim()}
                >
                  <Server className="h-3.5 w-3.5" />
                  {isSavingVpsConfig ? "Testing VPS..." : "Connect & Test VPS"}
                </Button>
              </form>
            )}

            {mediaDiagnostics && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-[11px] tabular-nums">
                <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                  <span
                    className={`font-medium ${
                      mediaDiagnostics.isProduction ? "text-emerald-700" : "text-amber-700"
                    }`}
                  >
                    Runtime: {mediaDiagnostics.isProduction ? "Production" : "Dev Mode (Vite Watch)"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Storage:{" "}
                    <strong className="text-foreground">
                      {mediaDiagnostics.storageKind === "external-persistent"
                        ? "Persistent External Folder"
                        : "Project Local Folder"}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {(mediaDiagnostics.webpSeedOnlyCount ?? 0) > 0 &&
                    (mediaDiagnostics.originalFileCount ?? 0) === 0 ? (
                      <>
                        Files on disk:{" "}
                        <strong className="text-foreground">
                          {mediaDiagnostics.diskFileCount}
                        </strong>{" "}
                        / {mediaDiagnostics.seedCount || 82} curated (WebP seed)
                      </>
                    ) : (mediaDiagnostics.webpSeedOnlyCount ?? 0) > 0 ? (
                      <>
                        Files on disk:{" "}
                        <strong className="text-foreground">
                          {mediaDiagnostics.originalFileCount}
                        </strong>{" "}
                        4K +{" "}
                        <strong className="text-foreground">
                          {mediaDiagnostics.webpSeedOnlyCount}
                        </strong>{" "}
                        WebP seed
                      </>
                    ) : (
                      <>
                        Files on disk:{" "}
                        <strong className="text-foreground">
                          {mediaDiagnostics.diskFileCount}
                        </strong>{" "}
                        / {mediaDiagnostics.seedCount || 82} curated
                      </>
                    )}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    WebP Cards (1600px):{" "}
                    <strong
                      className={
                        mediaDiagnostics.pendingOptimizationCount === 0 &&
                        mediaDiagnostics.activePhotoCount > 0
                          ? "text-emerald-700"
                          : "text-foreground"
                      }
                    >
                      {mediaDiagnostics.optimizedCount}/{mediaDiagnostics.activePhotoCount}
                    </strong>
                    {mediaDiagnostics.optimizedOriginalBytes > 0 &&
                    mediaDiagnostics.totalWebBytes > 0 ? (
                      <>
                        {" "}
                        (
                        {Math.max(
                          0,
                          Math.round(
                            ((mediaDiagnostics.optimizedOriginalBytes -
                              mediaDiagnostics.totalWebBytes) /
                              mediaDiagnostics.optimizedOriginalBytes) *
                              100
                          )
                        )}
                        % smaller · {formatFileSize(mediaDiagnostics.optimizedOriginalBytes)} →{" "}
                        {formatFileSize(mediaDiagnostics.totalWebBytes)})
                      </>
                    ) : mediaDiagnostics.totalWebBytes > 0 ? (
                      <> ({formatFileSize(mediaDiagnostics.totalWebBytes)} via Git WebP seed)</>
                    ) : null}
                  </span>
                  {serveCheckResult && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-medium ${
                          serveCheckResult.ok ? "text-emerald-700" : "text-destructive"
                        }`}
                      >
                        HTTPS Delivery:{" "}
                        {serveCheckResult.ok
                          ? `Verified (${serveCheckResult.status})`
                          : `Failed (${serveCheckResult.status || "Network"})`}
                      </span>
                    </>
                  )}
                </div>

                {photos.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {(mediaDiagnostics.pendingOptimizationCount > 0 ||
                      mediaDiagnostics.isOptimizingWebp ||
                      isOptimizingWebp) && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-[11px]"
                        disabled={isOptimizingWebp || mediaDiagnostics.isOptimizingWebp}
                        onClick={async () => {
                          setUploadError(null);
                          try {
                            const res = await optimizeMissingWebp(false);
                            setStatusMessage(
                              `Optimized ${res.generatedCount} photo(s) to 1600px WebP (saved ${formatFileSize(
                                res.savedBytes
                              )}).`
                            );
                          } catch (err: any) {
                            setUploadError(err?.message || "WebP optimization failed.");
                          }
                        }}
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${
                            isOptimizingWebp || mediaDiagnostics.isOptimizingWebp ? "animate-spin" : ""
                          }`}
                        />
                        {isOptimizingWebp || mediaDiagnostics.isOptimizingWebp
                          ? "Optimizing WebP..."
                          : `Optimize Pending WebP (${mediaDiagnostics.pendingOptimizationCount})`}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-[11px]"
                      disabled={isVerifyingServing}
                      onClick={() => void verifyPhotoServing()}
                    >
                      <RefreshCw className={`h-3 w-3 ${isVerifyingServing ? "animate-spin" : ""}`} />
                      {isVerifyingServing ? "Checking..." : "Verify Live Image URL"}
                    </Button>
                  </div>
                )}
              </div>
            )}

            {serveCheckResult && !serveCheckResult.ok && serveCheckResult.checkedUrl && (
              <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-[11px] text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">Live Photo Delivery Warning</p>
                  <p>{serveCheckResult.error}</p>
                  <p className="text-muted-foreground">
                    Ensure Nginx passes <code>/uploads/site-photos/</code> directly to Node port 3000 without a conflicting static <code>.jpg</code> regex location block, and run PM2 in production mode without <code>--watch</code>.
                  </p>
                </div>
              </div>
            )}

            {mediaDiagnostics && !mediaDiagnostics.isProduction && (
              <div className="flex items-start gap-2 rounded-md border border-amber-500/35 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950">
                <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Server is currently running in <strong>Development Mode</strong>. On your Hostinger VPS, start with{" "}
                  <code>npm run build &amp;&amp; pm2 start npm --name paryatanam -- start</code> (without <code>--watch</code>) so uploads never trigger mid-batch restarts.
                </span>
              </div>
            )}

            {showVpsGuide && (
              <div className="rounded-lg border border-border bg-background p-4 space-y-4 text-[11px] leading-relaxed text-muted-foreground">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-foreground">
                      Full-App VPS Pull, Persistent Media &amp; Production Deploy (paryatanambharati.com)
                    </p>
                    <span className="text-[11px] text-muted-foreground">
                      Runtime photos stay safe in /var/www/paryatanam-media
                    </span>
                  </div>
                  <p>
                    Run this once on your Hostinger VPS to create the persistent external photo directory (auto-detected by the server), pull the latest build, compile production assets, and start PM2 in non-watch production mode:
                  </p>
                  <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/50 px-3 py-2 font-mono text-[11px] text-foreground">
                    <code className="overflow-x-auto whitespace-nowrap">
                      mkdir -p /var/www/paryatanam-media &amp;&amp; git checkout -- backend/data/site-media.json &amp;&amp; git pull origin main &amp;&amp; npm install &amp;&amp; npm run build &amp;&amp; (pm2 delete paryatanam 2&gt;/dev/null || true) &amp;&amp; pm2 start npm --name paryatanam -- start --update-env
                    </code>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 shrink-0 px-2 text-[11px]"
                      onClick={() =>
                        copyCommand(
                          "unblock",
                          "mkdir -p /var/www/paryatanam-media && git checkout -- backend/data/site-media.json && git pull origin main && npm install && npm run build && (pm2 delete paryatanam 2>/dev/null || true) && pm2 start npm --name paryatanam -- start --update-env"
                        )
                      }
                    >
                      {copiedVpsCmd === "unblock" ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> Copy
                        </>
                      )}
                    </Button>
                  </div>
                  <p>
                    For routine deployments afterward (keeping all 82 uploaded photos untouched in <code>/var/www/paryatanam-media</code>):
                  </p>
                  <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/50 px-3 py-2 font-mono text-[11px] text-foreground">
                    <code className="overflow-x-auto whitespace-nowrap">
                      git pull origin main &amp;&amp; npm install &amp;&amp; npm run build &amp;&amp; pm2 restart paryatanam --update-env
                    </code>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 shrink-0 px-2 text-[11px]"
                      onClick={() =>
                        copyCommand(
                          "routine",
                          "git pull origin main && npm install && npm run build && pm2 restart paryatanam --update-env"
                        )
                      }
                    >
                      {copiedVpsCmd === "routine" ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> Copy
                        </>
                      )}
                    </Button>
                  </div>
                  <p>
                    Important: Never enable PM2 <code>--watch</code> in production, and verify your Nginx config proxies both <code>/uploads/</code> and <code>/api/</code> to port 3000 before static file rules. All 82 curated 1600px WebP photos from Git automatically copy into <code>/var/www/paryatanam-media</code> on startup, and dropping 4K originals below upgrades any photo in place.
                  </p>
                </div>

                <div className="border-t border-border pt-3 space-y-2">
                  <p className="font-semibold text-foreground">
                    Optional Standalone Media Receiver Mode
                  </p>
                  <ol className="list-decimal pl-4 space-y-1">
                    <li>
                      Start <code>vps-media-server/server.mjs</code> with PM2 using your server-only{" "}
                      <code>VPS_MEDIA_TOKEN</code> secret.
                    </li>
                    <li>
                      Include the <code>/uploads/site-photos/</code> and <code>/media-api/</code> blocks from{" "}
                      <code>vps-media-server/nginx-media.conf</code> in Nginx and run{" "}
                      <code>sudo nginx -t &amp;&amp; sudo systemctl reload nginx</code>.
                    </li>
                    <li>
                      Enter <code>https://paryatanambharati.com</code> and your token above, test the connection, and push photos over HTTPS.
                    </li>
                  </ol>
                </div>
              </div>
            )}
          </div>

          {photos.length === 0 && !isUploading && !isLoadingPhotos && (
            <div className="flex items-start gap-2.5 rounded-md border border-amber-500/40 bg-amber-50/70 px-4 py-3 text-xs text-amber-950 leading-relaxed">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>
                  {storageMode === "vps-connected"
                    ? "No image files stored on your VPS yet:"
                    : "No image files stored on this server yet:"}
                </strong>{" "}
                {storageMode === "vps-connected"
                  ? "Drop your photos below or connect Google Drive once to push them straight to your Hostinger VPS over HTTPS."
                  : "Git syncs the 82-photo catalog (titles, blogs, and slots) without copying large image binaries. Drop your photo folder in the uploader below once (4K originals upload automatically in chunks) to restore all 82 real photos across the Hero Marquee, Signature Destinations, Galleries, and Blogs."}
              </span>
            </div>
          )}

          {driveError && (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {driveError}
            </div>
          )}

          {/* Google Photos Shared Album Link Importer */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setUploadError(null);
              try {
                const imported = await importGooglePhotosLink(shareLink);
                setShareLink("");
                if (imported.length > 0) {
                  const unifiedImported: UnifiedPhoto[] = imported.map((u) => ({
                    id: u.id,
                    source: "google-photos",
                    uploadId: u.id,
                    publicUrl: u.url,
                    webUrl: u.webUrl,
                    webSizeBytes: u.webSizeBytes,
                    name: u.name,
                    mimeType: u.mimeType,
                    sizeBytes: u.sizeBytes,
                    width: u.width,
                    height: u.height,
                    megapixels: u.megapixels,
                    resolutionTier: u.resolutionTier,
                    orientation: u.orientation,
                  }));
                  const allAvailable = [
                    ...unifiedImported,
                    ...photos.filter((p) => !unifiedImported.some((s) => s.id === p.id)),
                  ];
                  const count = await autoAssignBestHighResPhotos(allAvailable);
                  setStatusMessage(
                    `Imported ${imported.length} high-res photo(s) from Google Photos and updated ${count} website slots!`
                  );
                }
              } catch (err: any) {
                setUploadError(err?.message || "Failed to import Google Photos link.");
              }
            }}
            className="rounded-xl border border-border bg-muted/40 p-5 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-semibold text-foreground flex items-center gap-2">
                <Link2 className="h-4 w-4 text-primary" />
                Import directly from Google Photos (Share Link)
              </label>
              <span className="text-xs text-muted-foreground">
                In Google Photos (photos.google.com) → Select photos → Share → Create link
              </span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <Input
                value={shareLink}
                onChange={(e) => setShareLink(e.target.value)}
                placeholder="Paste https://photos.app.goo.gl/... or https://photos.google.com/share/..."
                className="h-10 flex-1 bg-background text-xs"
              />
              <Button
                type="submit"
                variant="hero"
                size="default"
                className="shrink-0"
                disabled={isUploading || isSyncingWebsite || !shareLink.trim()}
              >
                {isUploading ? "Importing Google Photos..." : "Import & Apply to Site"}
              </Button>
            </div>
          </form>

          {/* Direct Drag-and-Drop Photo Uploader (Works immediately with downloaded Google Photos!) */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFilesSelected(e.dataTransfer.files);
            }}
            className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
              isDragging
                ? "border-primary bg-primary/5"
                : "border-border bg-muted/30 hover:border-primary/50"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                handleFilesSelected(e.target.files);
                e.target.value = "";
              }}
            />
            <div className="flex flex-col items-center gap-2">
              <span className="grid h-11 w-11 place-items-center rounded-full bg-primary/10 text-primary">
                <Upload className="h-5 w-5" />
              </span>
              <p className="text-sm font-semibold text-foreground">
                Drop your real photos here (from Google Photos or your computer)
              </p>
              <p className="text-xs text-muted-foreground max-w-lg">
                Select multiple JPG, PNG, or WebP photos — we automatically rank the sharpest 4K &amp;
                Full HD shots and publish them across the homepage so every visitor sees them.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2"
                disabled={isUploading || isSyncingWebsite}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-4 w-4" />
                {isUploading && uploadProgress
                  ? `Processing ${uploadProgress.processed} / ${uploadProgress.total}...`
                  : isUploading
                  ? "Uploading & Ranking..."
                  : "Choose Photos to Upload"}
              </Button>
            </div>
          </div>

          {uploadProgress && (
            <div className="rounded-xl border border-border bg-card p-4 space-y-2.5 text-xs tabular-nums">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-foreground">
                  {uploadProgress.phase === "hashing"
                    ? "Step 1/3 · Checking for already-saved photos..."
                    : uploadProgress.phase === "verifying"
                    ? "Step 3/3 · Verifying live HTTPS image serving..."
                    : `Step 2/3 · Uploading (${uploadProgress.processed} / ${uploadProgress.total})`}
                </span>
                <span className="text-muted-foreground">
                  Uploaded {uploadProgress.uploaded} · Skipped {uploadProgress.skipped} · Failed {uploadProgress.failed}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-primary transition-all duration-150"
                  style={{
                    width: `${
                      uploadProgress.total > 0
                        ? Math.min(100, Math.round((uploadProgress.processed / uploadProgress.total) * 100))
                        : 0
                    }%`,
                  }}
                />
              </div>
              <p className="truncate text-[11px] text-muted-foreground">
                Current: {uploadProgress.currentFilename}
              </p>
            </div>
          )}

          {lastUploadSummary && !uploadProgress && (lastUploadSummary.skipped > 0 || lastUploadSummary.uploaded > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground tabular-nums">
              <span>
                Last batch: <strong className="text-foreground">{lastUploadSummary.uploaded} uploaded</strong> ·{" "}
                <strong className="text-foreground">{lastUploadSummary.skipped} skipped</strong> (already on server) ·{" "}
                <strong className={lastUploadSummary.failed > 0 ? "text-destructive" : "text-foreground"}>
                  {lastUploadSummary.failed} failed
                </strong>
              </span>
              <span>Total processed: {lastUploadSummary.total}</span>
            </div>
          )}

          {failedUploads.length > 0 && !isUploading && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-destructive flex items-center gap-1.5">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {failedUploads.length} photo(s) failed during upload
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      setUploadError(null);
                      try {
                        const retried = await retryFailedUploads();
                        if (retried.length > 0) {
                          await autoAssignBestHighResPhotos();
                          setStatusMessage(`Retried and saved ${retried.length} photo(s) cleanly.`);
                        }
                      } catch (err: any) {
                        setUploadError(err?.message || "Retry failed.");
                      }
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Retry Failed ({failedUploads.length})
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={clearFailedUploads}>
                    Dismiss
                  </Button>
                </div>
              </div>
              <ul className="max-h-36 overflow-y-auto space-y-1 text-[11px] text-muted-foreground">
                {failedUploads.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-foreground">{item.filename}</span>
                    <span className="truncate text-destructive">{item.reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {uploadError && (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {uploadError}
            </div>
          )}

          {statusMessage && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-500/30 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                {statusMessage}
              </span>
              <Button asChild variant="outline" size="sm">
                <Link to="/">Preview Homepage →</Link>
              </Button>
            </div>
          )}
        </div>

        <DuplicateReviewPanel
          scanResult={duplicateScanResult}
          isScanning={isScanningDuplicates}
          isRemoving={isRemovingDuplicates}
          onRemoveSelected={async (removeIds, slotTransfers) => {
            const res = await removeDuplicates(removeIds, slotTransfers);
            setStatusMessage(
              `Removed ${res.removedCount} duplicate photo(s). ${res.remainingCount} unique real photo(s) remain across Galleries, Blogs, and the Hero Marquee.`
            );
          }}
          onRescan={async () => {
            await scanDuplicates(2);
          }}
          onClose={clearDuplicateScan}
        />

        {/* Active Website Image Slots Overview */}
        <div className="surface-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-overline text-secondary flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5" /> Live Website Photo Mapping
              </p>
              <h3 className="text-h3 text-foreground mt-1">
                Homepage &amp; Gallery Image Slots ({assignedCount} customized)
              </h3>
            </div>
            {assignedCount > 0 && (
              <Button variant="outline" size="sm" onClick={clearAllSlots}>
                <RotateCcw className="h-3.5 w-3.5" /> Reset All to Defaults
              </Button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {WEBSITE_IMAGE_SLOTS.map((slot) => {
              const assigned = slotAssignments[slot.key];
              return (
                <div
                  key={slot.key}
                  className="group relative overflow-hidden rounded-lg border border-border bg-card"
                >
                  <div className="aspect-[16/10] w-full overflow-hidden bg-muted">
                    <SmartImage
                      slotKey={slot.key}
                      fallbackSrc={SLOT_FALLBACKS[slot.key]}
                      alt={slot.label}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="p-2.5">
                    <p className="text-xs font-semibold text-foreground truncate">{slot.label}</p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {assigned
                        ? `${assigned.name}${assigned.width ? ` (${assigned.width}×${assigned.height})` : ""}`
                        : `${slot.section} · Default`}
                    </p>
                  </div>
                  {assigned && (
                    <button
                      type="button"
                      onClick={() => clearSlot(slot.key)}
                      title="Revert to default photo"
                      className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-black/70 text-white hover:bg-black"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* High-Resolution Photo Browser (Uploaded + Google Drive) */}
        {(photos.length > 0 || !needsAuth) && (
          <div className="space-y-5">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) =>
                      e.key === "Enter" && !needsAuth && refreshPhotos(selectedFolderId, searchQuery)
                    }
                    placeholder="Search photo filenames..."
                    className="h-9 w-64 pl-9"
                  />
                </div>

                {!needsAuth && (
                  <>
                    <div className="flex items-center gap-1.5">
                      <FolderOpen className="h-4 w-4 text-muted-foreground" />
                      <select
                        value={selectedFolderId}
                        onChange={(e) => {
                          const nextFolder = e.target.value;
                          setSelectedFolderId(nextFolder);
                          refreshPhotos(nextFolder, searchQuery);
                        }}
                        className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground"
                      >
                        <option value="all">All Drive Photos</option>
                        {folders.map((folder) => (
                          <option key={folder.id} value={folder.id}>
                            Folder: {folder.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => refreshPhotos(selectedFolderId, searchQuery)}
                    >
                      Apply Filter
                    </Button>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: "all", label: `All (${photos.length})` },
                  { id: "4k", label: "4K UHD" },
                  { id: "fullhd", label: "Full HD+" },
                  { id: "landscape", label: "Landscape" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setResFilter(tab.id as any)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      resFilter === tab.id
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {isLoadingPhotos ? (
              <div className="surface-card p-12 text-center text-sm text-muted-foreground">
                Scanning your Google Drive and ranking highest-resolution photos...
              </div>
            ) : filteredPhotos.length === 0 ? (
              <div className="surface-card p-12 text-center space-y-2">
                <ImageIcon className="h-8 w-8 text-muted-foreground mx-auto" />
                <p className="text-sm font-medium text-foreground">
                  No matching photos found yet.
                </p>
                <p className="text-xs text-muted-foreground">
                  Upload photos above or switch Google Drive folders.
                </p>
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {filteredPhotos.map((photo) => (
                  <article
                    key={photo.id}
                    className="surface-card overflow-hidden flex flex-col"
                  >
                    <div
                      onClick={() => setLightboxPhoto(photo)}
                      className="group relative aspect-[16/10] cursor-pointer overflow-hidden bg-muted"
                    >
                      <SmartImage
                        driveFileId={photo.driveFileId}
                        publicUrl={photo.publicUrl}
                        webUrl={photo.webUrl}
                        thumbnailLink={photo.thumbnailLink}
                        fallbackSrc={heroTemple}
                        alt={photo.name}
                        className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 ${
                          photo.orientation === "portrait" ? "object-top" : "object-center"
                        }`}
                      />
                      <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
                        <Badge className="bg-black/75 text-white hover:bg-black/75">
                          {photo.resolutionTier}
                          {photo.megapixels > 0 ? ` · ${photo.megapixels} MP` : ""}
                        </Badge>
                        <Badge className="bg-white/90 text-foreground hover:bg-white/90 text-[10px]">
                          {photo.source === "drive"
                            ? "Drive"
                            : photo.source === "google-photos"
                            ? "Google Photos"
                            : "Uploaded"}
                        </Badge>
                      </div>
                      <div className="absolute right-2.5 top-2.5 flex items-center gap-1.5">
                        {photo.uploadId && (
                          <button
                            type="button"
                            aria-label="Remove uploaded photo"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteUploadedPhoto(photo.uploadId!);
                            }}
                            className="grid h-8 w-8 place-items-center rounded-full bg-black/65 text-white opacity-0 transition-opacity hover:bg-destructive group-hover:opacity-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label="Preview high-res"
                          className="grid h-8 w-8 place-items-center rounded-full bg-black/65 text-white opacity-0 transition-opacity group-hover:opacity-100"
                        >
                          <Maximize2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                      <div>
                        <p className="text-sm font-semibold text-foreground truncate" title={photo.name}>
                          {photo.name}
                        </p>
                        {(photo.aiCategory || photo.aiLocation) && (
                          <p className="mt-0.5 truncate text-[11px] font-medium text-primary">
                            {[photo.aiCategory, photo.aiLocation].filter(Boolean).join(" · ")}
                          </p>
                        )}
                        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
                          {photo.width > 0 && (
                            <span>
                              {photo.width}×{photo.height}px
                            </span>
                          )}
                          {photo.isWebpSeedOnly ? (
                            <span className="font-medium text-emerald-700">
                              · WebP Seed (1600px) ·{" "}
                              {formatFileSize(photo.webSizeBytes || photo.sizeBytes)}
                            </span>
                          ) : (
                            <>
                              {photo.sizeBytes > 0 && <span>· {formatFileSize(photo.sizeBytes)}</span>}
                              {photo.webSizeBytes && photo.webSizeBytes > 0 ? (
                                <span className="font-medium text-emerald-700">
                                  · {formatFileSize(photo.webSizeBytes)} WebP
                                </span>
                              ) : null}
                            </>
                          )}
                          {photo.cameraModel && (
                            <span className="inline-flex items-center gap-1">
                              · <Camera className="h-3 w-3" /> {photo.cameraModel}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-border">
                        <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                          Use on website section:
                        </label>
                        <select
                          defaultValue=""
                          onChange={async (e) => {
                            const slot = e.target.value as WebsiteImageSlotKey;
                            if (slot) {
                              e.target.value = "";
                              await assignPhotoToSlot(slot, photo);
                              setStatusMessage(
                                `Published "${photo.name}" to ${
                                  WEBSITE_IMAGE_SLOTS.find((s) => s.key === slot)?.label
                                }.`
                              );
                            }
                          }}
                          className="w-full h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
                        >
                          <option value="" disabled>
                            Assign to website slot...
                          </option>
                          {WEBSITE_IMAGE_SLOTS.map((slot) => (
                            <option key={slot.key} value={slot.key}>
                              {slot.label} ({slot.section})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* High-Res Lightbox Modal */}
      {lightboxPhoto && (
        <div
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-5xl w-full overflow-hidden rounded-xl bg-charcoal text-white shadow-2xl border border-white/10"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <div>
                <p className="text-sm font-semibold">{lightboxPhoto.name}</p>
                <p className="text-xs text-white/70">
                  {lightboxPhoto.width}×{lightboxPhoto.height}px ·{" "}
                  {lightboxPhoto.isWebpSeedOnly
                    ? `WebP Seed (1600px) · ${formatFileSize(
                        lightboxPhoto.webSizeBytes || lightboxPhoto.sizeBytes
                      )}`
                    : `${lightboxPhoto.resolutionTier} · ${formatFileSize(lightboxPhoto.sizeBytes)}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="grid h-8 w-8 place-items-center rounded-full bg-white/10 hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-hidden bg-black flex items-center justify-center">
              <SmartImage
                driveFileId={lightboxPhoto.driveFileId}
                publicUrl={lightboxPhoto.publicUrl}
                preferOriginal
                thumbnailLink={lightboxPhoto.thumbnailLink}
                fallbackSrc={heroTemple}
                alt={lightboxPhoto.name}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
