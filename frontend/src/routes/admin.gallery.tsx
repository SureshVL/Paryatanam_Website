import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AdminShell } from "@/components/admin/AdminShell";
import { DuplicateReviewPanel } from "@/components/admin/DuplicateReviewPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { SmartImage } from "@/components/site/SmartImage";
import {
  useDriveMedia,
  WEBSITE_IMAGE_SLOTS,
  type WebsiteImageSlotKey,
} from "@/lib/drive-media-context";
import {
  FolderOpen,
  Search,
  Image as ImageIcon,
  Play,
  Wand2,
  RefreshCw,
  CheckCircle2,
  Copy,
  Upload,
  Link2,
  AlertCircle,
  Server,
  Sparkles,
} from "lucide-react";
import destKerala from "@/assets/dest-kerala.jpg";
import destLadakh from "@/assets/dest-ladakh.jpg";
import destRajasthan from "@/assets/dest-rajasthan.jpg";
import destVaranasi from "@/assets/dest-varanasi.jpg";
import destTemple from "@/assets/dest-temple.jpg";
import destFood from "@/assets/dest-food.jpg";
import destHimalaya from "@/assets/dest-himalaya.jpg";
import destGoa from "@/assets/dest-goa.jpg";
import heroTaj from "@/assets/hero-taj.jpg";
import heritageHampi from "@/assets/heritage-hampi.jpg";
import foodThali from "@/assets/food-thali.jpg";
import foodChaat from "@/assets/food-chaat.jpg";

export const Route = { component: GalleryPage };

const folders = [
  { name: "Google Drive (High-Res)", id: "drive" },
  { name: "Website Default Library", id: "default" },
];

const defaultMedia = [
  { src: heroTaj, title: "Taj at sunrise", type: "img" },
  { src: destKerala, title: "Alleppey backwaters", type: "img" },
  { src: destLadakh, title: "Pangong Lake", type: "img" },
  { src: destRajasthan, title: "Hawa Mahal", type: "img" },
  { src: destVaranasi, title: "Ghats of Varanasi", type: "img" },
  { src: destTemple, title: "Meenakshi gopuram", type: "img" },
  { src: heritageHampi, title: "Hampi ruins", type: "img" },
  { src: destHimalaya, title: "Himalayan pass", type: "vid" },
  { src: destGoa, title: "Palolem cove", type: "img" },
  { src: foodThali, title: "Rajasthani thali", type: "img" },
  { src: foodChaat, title: "Chandni Chowk chaat", type: "img" },
  { src: destFood, title: "Street food night", type: "vid" },
];

function GalleryPage() {
  const [sourceTab, setSourceTab] = useState<"drive" | "default">("drive");
  const [searchText, setSearchText] = useState("");
  const [assignedNotice, setAssignedNotice] = useState<string | null>(null);
  const [shareLink, setShareLink] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [vpsUrlInput, setVpsUrlInput] = useState("https://paryatanambharati.com");
  const [vpsTokenInput, setVpsTokenInput] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const {
    googleUser,
    needsAuth,
    isConnecting,
    isLoadingPhotos,
    isUploading,
    isSyncingWebsite,
    isIdentifyingPhotos,
    isSavingVpsConfig,
    isScanningDuplicates,
    isRemovingDuplicates,
    duplicateScanResult,
    needsIdentificationCount,
    driveError,
    storageMode,
    vpsHost,
    isSyncingVps,
    preferredAccountEmail,
    photos,
    folders: driveFolders,
    selectedFolderId,
    setSelectedFolderId,
    connectGoogleDrive,
    refreshPhotos,
    identifyAllPhotos,
    scanDuplicates,
    removeDuplicates,
    clearDuplicateScan,
    saveVpsConfig,
    syncToVps,
    uploadLocalPhotos,
    importGooglePhotosLink,
    assignPhotoToSlot,
    autoAssignBestHighResPhotos,
  } = useDriveMedia();

  const filteredDrivePhotos = photos.filter((p) =>
    p.name.toLowerCase().includes(searchText.toLowerCase())
  );

  const filteredDefaults = defaultMedia.filter((m) =>
    m.title.toLowerCase().includes(searchText.toLowerCase())
  );

  return (
    <AdminShell
      title="Gallery"
      breadcrumbs={[{ label: "Gallery" }]}
      actions={
        <>
          <Button asChild variant="outline" size="sm">
            <Link to="/drive-photos">Open Real Photo Studio</Link>
          </Button>
          {photos.length > 0 && (
            <>
              <Button
                variant={needsIdentificationCount > 0 ? "default" : "outline"}
                size="sm"
                disabled={isIdentifyingPhotos || isSyncingWebsite}
                onClick={async () => {
                  setImportError(null);
                  try {
                    const res = await identifyAllPhotos(needsIdentificationCount === 0);
                    setAssignedNotice(
                      `Identified ${res.identified} photo(s) out of ${res.total} and updated Galleries, Blogs, and Website slots.`
                    );
                  } catch (err: any) {
                    setImportError(err?.message || "Failed to identify photos.");
                  }
                }}
              >
                <Sparkles className="mr-1 h-4 w-4" />
                {isIdentifyingPhotos
                  ? "Identifying..."
                  : needsIdentificationCount > 0
                  ? `Identify Photos (${needsIdentificationCount})`
                  : "Re-Identify Photos"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={isScanningDuplicates || isRemovingDuplicates || isIdentifyingPhotos}
                onClick={async () => {
                  setImportError(null);
                  try {
                    await scanDuplicates(2);
                  } catch (err: any) {
                    setImportError(err?.message || "Failed to scan for duplicates.");
                  }
                }}
              >
                <Copy className="mr-1 h-4 w-4" />
                {isScanningDuplicates ? "Scanning..." : "Find Duplicates"}
              </Button>
              <Button
                variant="hero"
                size="sm"
                onClick={async () => {
                  const count = await autoAssignBestHighResPhotos();
                  setAssignedNotice(`Published high-res photos to ${count} homepage slots.`);
                }}
                disabled={isSyncingWebsite}
              >
                <Wand2 className="mr-1 h-4 w-4" />{" "}
                {isSyncingWebsite ? "Publishing..." : "Replace All Website Pics"}
              </Button>
            </>
          )}
        </>
      }
    >
      {assignedNotice && (
        <div className="mb-4 flex items-center justify-between rounded-md border border-emerald-500/30 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {assignedNotice}
          </span>
          <Link to="/" className="font-semibold underline">
            View Homepage →
          </Link>
        </div>
      )}

      {(isScanningDuplicates || duplicateScanResult) && (
        <div className="mb-6">
          <DuplicateReviewPanel
            scanResult={duplicateScanResult}
            isScanning={isScanningDuplicates}
            isRemoving={isRemovingDuplicates}
            onRemoveSelected={async (removeIds, slotTransfers) => {
              const res = await removeDuplicates(removeIds, slotTransfers);
              setAssignedNotice(
                `Removed ${res.removedCount} duplicate photo(s). ${res.remainingCount} unique photos remain.`
              );
            }}
            onRescan={async () => {
              await scanDuplicates(2);
            }}
            onClose={clearDuplicateScan}
          />
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="surface-card p-4 space-y-4">
          <div>
            <div className="text-overline text-[10px] text-muted-foreground">Library Sources</div>
            <ul className="mt-2 space-y-1">
              {folders.map((f) => (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={() => setSourceTab(f.id as "drive" | "default")}
                    className={`w-full flex items-center justify-between rounded-md px-2.5 py-2 text-sm text-left ${
                      sourceTab === f.id
                        ? "bg-primary/10 text-primary font-semibold"
                        : "text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <FolderOpen className="h-4 w-4" /> {f.name}
                    </span>
                    <span className="text-[11px]">
                      {f.id === "drive" ? photos.length : defaultMedia.length}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-md border border-border bg-muted/40 p-3 space-y-2 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <Server
                className={`h-3.5 w-3.5 ${
                  storageMode === "vps-connected" ? "text-emerald-600" : "text-muted-foreground"
                }`}
              />
              <span>
                {storageMode === "vps-connected"
                  ? `VPS: ${vpsHost || "Connected"}`
                  : storageMode === "vps-error"
                  ? "VPS Connection Issue"
                  : "Local + Browser Backup"}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {storageMode === "vps-connected"
                ? "Uploads & metadata push straight to your Hostinger VPS."
                : "Connect your VPS below to store all real photos on paryatanambharati.com."}
            </p>
            {storageMode === "vps-connected" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full h-7 text-[11px]"
                disabled={isSyncingVps}
                onClick={async () => {
                  const res = await syncToVps();
                  setAssignedNotice(`Synced ${res.synced} photo(s) to ${vpsHost || "VPS"}.`);
                }}
              >
                {isSyncingVps ? "Syncing..." : `Push ${photos.length} Photos to VPS`}
              </Button>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setImportError(null);
                  try {
                    const h = await saveVpsConfig(vpsUrlInput, vpsTokenInput);
                    setVpsTokenInput("");
                    setAssignedNotice(`Connected to ${h.vpsHost || vpsUrlInput}. Ready to push photos.`);
                  } catch (err: any) {
                    setImportError(err?.message || "Failed to connect VPS.");
                  }
                }}
                className="space-y-1.5 pt-1"
              >
                <Input
                  type="url"
                  required
                  value={vpsUrlInput}
                  onChange={(e) => setVpsUrlInput(e.target.value)}
                  placeholder="https://paryatanambharati.com"
                  className="h-7 text-[11px] bg-background"
                />
                <Input
                  type="password"
                  required
                  value={vpsTokenInput}
                  onChange={(e) => setVpsTokenInput(e.target.value)}
                  placeholder="VPS_MEDIA_TOKEN"
                  className="h-7 text-[11px] bg-background"
                />
                <Button
                  type="submit"
                  variant="outline"
                  size="sm"
                  className="w-full h-7 text-[11px]"
                  disabled={isSavingVpsConfig || !vpsUrlInput.trim() || !vpsTokenInput.trim()}
                >
                  {isSavingVpsConfig ? "Testing VPS..." : "Connect & Test VPS"}
                </Button>
              </form>
            )}
          </div>

          {sourceTab === "drive" && !needsAuth && driveFolders.length > 0 && (
            <div>
              <div className="text-overline text-[10px] text-muted-foreground">Drive Folders</div>
              <ul className="mt-2 space-y-1 max-h-64 overflow-y-auto">
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFolderId("all");
                      refreshPhotos("all");
                    }}
                    className={`w-full rounded-md px-2.5 py-1.5 text-xs text-left ${
                      selectedFolderId === "all"
                        ? "bg-muted font-semibold text-foreground"
                        : "text-muted-foreground hover:bg-muted/60"
                    }`}
                  >
                    All Drive Images
                  </button>
                </li>
                {driveFolders.map((df) => (
                  <li key={df.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFolderId(df.id);
                        refreshPhotos(df.id);
                      }}
                      className={`w-full truncate rounded-md px-2.5 py-1.5 text-xs text-left ${
                        selectedFolderId === df.id
                          ? "bg-muted font-semibold text-foreground"
                          : "text-muted-foreground hover:bg-muted/60"
                      }`}
                    >
                      {df.name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>

        <div className="surface-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                className="h-9 w-72 pl-9"
                placeholder="Search media…"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {sourceTab === "drive" && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={async (e) => {
                      const files = e.target.files;
                      if (files && files.length > 0) {
                        const saved = await uploadLocalPhotos(files);
                        setAssignedNotice(`Uploaded ${saved.length} photo(s) from Google Photos / computer.`);
                      }
                      e.target.value = "";
                    }}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8"
                    disabled={isUploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="mr-1.5 h-3.5 w-3.5" />
                    {isUploading ? "Uploading..." : "Upload Photos"}
                  </Button>
                </>
              )}
              {sourceTab === "drive" && !needsAuth && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8"
                  onClick={() => refreshPhotos()}
                  disabled={isLoadingPhotos}
                >
                  <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isLoadingPhotos ? "animate-spin" : ""}`} />
                  Sync Drive
                </Button>
              )}
            </div>
          </div>

          {sourceTab === "drive" ? (
            <div className="mt-4 space-y-4">
              {/* Google Photos Shared Album Importer */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setImportError(null);
                  try {
                    const imported = await importGooglePhotosLink(shareLink);
                    setShareLink("");
                    setAssignedNotice(
                      `Imported ${imported.length} high-res photo(s) from Google Photos! Click "Replace All Website Pics" to publish them.`
                    );
                  } catch (err: any) {
                    setImportError(err?.message || "Could not import Google Photos link.");
                  }
                }}
                className="rounded-lg border border-border bg-muted/40 p-3.5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Link2 className="h-3.5 w-3.5 text-primary" />
                    Import from Google Photos Share Link
                  </label>
                  <span className="text-[11px] text-muted-foreground">
                    In Google Photos → Select photos → Share → Create link
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    value={shareLink}
                    onChange={(e) => setShareLink(e.target.value)}
                    placeholder="Paste https://photos.app.goo.gl/... or https://photos.google.com/share/..."
                    className="h-9 flex-1 text-xs bg-background"
                  />
                  <Button
                    type="submit"
                    variant="default"
                    size="sm"
                    className="h-9 shrink-0"
                    disabled={isUploading || !shareLink.trim()}
                  >
                    {isUploading ? "Importing..." : "Import Google Photos"}
                  </Button>
                </div>
                {(importError || driveError) && (
                  <p className="text-xs text-destructive flex items-start gap-1.5 pt-1">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{importError || driveError}</span>
                  </p>
                )}
              </form>

              {photos.length === 0 && needsAuth ? (
                <div className="rounded-lg border border-dashed border-border p-10 text-center space-y-4">
                  <p className="text-sm font-semibold text-foreground">
                    Connect Google Drive, paste a Google Photos share link above, or upload photos
                  </p>
                  <p className="text-xs text-muted-foreground max-w-md mx-auto">
                    Images are automatically ranked by pixel dimensions (4K &amp; Full HD first) so you can
                    replace stock/AI pictures across the site.
                  </p>
                  <div className="flex flex-wrap justify-center gap-3">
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
                    <Button
                      variant="outline"
                      disabled={isUploading}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="mr-1.5 h-4 w-4" />
                      {isUploading ? "Uploading..." : "Upload from Computer"}
                    </Button>
                  </div>
                </div>
              ) : isLoadingPhotos && photos.length === 0 ? (
                <div className="p-10 text-center text-sm text-muted-foreground">
                  Loading high-resolution photos from Google Drive...
                </div>
              ) : filteredDrivePhotos.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-8 text-center space-y-3">
                  <p className="text-sm font-semibold text-foreground">
                    Connected to {googleUser?.email || "Google Drive"} — 0 image files found in Google Drive
                  </p>
                  <p className="text-xs text-muted-foreground max-w-lg mx-auto leading-relaxed">
                    Google Photos (<em>photos.google.com</em>) is stored separately from Google Drive (<em>drive.google.com</em>).
                    To bring your Google Photos here right now, either paste a <strong>Share → Create link</strong> URL in the box above, or download the photos and click <strong>Upload Photos</strong>.
                  </p>
                  <div className="flex justify-center pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isUploading}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="mr-1.5 h-4 w-4" />
                      {isUploading ? "Uploading..." : "Upload Downloaded Google Photos"}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredDrivePhotos.map((photo) => (
                  <div
                    key={photo.id}
                    className="overflow-hidden rounded-md border border-border bg-card flex flex-col"
                  >
                    <div className="relative aspect-[16/10] overflow-hidden bg-muted">
                      <SmartImage
                        driveFileId={photo.driveFileId}
                        publicUrl={photo.publicUrl}
                        thumbnailLink={photo.thumbnailLink}
                        fallbackSrc={heroTaj}
                        alt={photo.name}
                        className="h-full w-full object-cover"
                      />
                      <Badge className="absolute left-2 top-2 bg-black/75 text-white hover:bg-black/75 text-[10px]">
                        {photo.resolutionTier}
                        {photo.width > 0 ? ` · ${photo.width}×${photo.height}` : ""}
                      </Badge>
                    </div>
                    <div className="p-2.5 space-y-2">
                      <p className="truncate text-xs font-medium text-foreground">{photo.name}</p>
                      <select
                        defaultValue=""
                        onChange={async (e) => {
                          const slot = e.target.value as WebsiteImageSlotKey;
                          if (slot) {
                            e.target.value = "";
                            await assignPhotoToSlot(slot, photo);
                            setAssignedNotice(`Published "${photo.name}" to ${slot}.`);
                          }
                        }}
                        className="w-full h-7 rounded border border-input bg-background px-2 text-[11px]"
                      >
                        <option value="" disabled>
                          Assign to website slot...
                        </option>
                        {WEBSITE_IMAGE_SLOTS.map((slot) => (
                          <option key={slot.key} value={slot.key}>
                            {slot.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {filteredDefaults.map((m, i) => (
                <div
                  key={i}
                  className="img-zoom group relative aspect-square overflow-hidden rounded-md border border-border"
                >
                  <img
                    src={m.src}
                    alt={m.title}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/70 to-transparent p-2 text-[11px] text-white">
                    <span className="truncate">{m.title}</span>
                    <span className="grid h-5 w-5 place-items-center rounded-full bg-white/20 backdrop-blur">
                      {m.type === "vid" ? (
                        <Play className="h-3 w-3" />
                      ) : (
                        <ImageIcon className="h-3 w-3" />
                      )}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
