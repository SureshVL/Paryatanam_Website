import React, { useEffect, useState } from "react";
import { Image as ImageIcon } from "lucide-react";
import { fetchDriveImageBlobUrl } from "@/lib/google-drive";
import { useDriveMedia, type WebsiteImageSlotKey } from "@/lib/drive-media-context";

interface SmartImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  slotKey?: WebsiteImageSlotKey;
  driveFileId?: string;
  publicUrl?: string;
  webUrl?: string;
  preferOriginal?: boolean;
  thumbnailLink?: string;
  fallbackSrc: string;
  fallbackMode?: "src" | "hide" | "placeholder";
  onBroken?: () => void;
}

function appendRetryParam(url: string, attempt: number): string {
  if (!url || url.startsWith("data:") || url.startsWith("blob:")) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}retry=${attempt}`;
}

export function SmartImage({
  slotKey,
  driveFileId,
  publicUrl,
  webUrl,
  preferOriginal = false,
  thumbnailLink,
  fallbackSrc,
  fallbackMode = "src",
  onBroken,
  alt = "",
  className = "",
  ...rest
}: SmartImageProps) {
  const { accessToken, slotAssignments, photos } = useDriveMedia();
  const assigned = slotKey ? slotAssignments[slotKey] : undefined;
  const resolvedPublicUrl = publicUrl ?? assigned?.publicUrl;
  const targetFileId = driveFileId ?? assigned?.fileId;

  const matchingPhoto = photos.find(
    (p) =>
      (targetFileId && (p.driveFileId === targetFileId || p.id === targetFileId)) ||
      (resolvedPublicUrl && p.publicUrl === resolvedPublicUrl)
  );
  const resolvedWebUrl = !preferOriginal
    ? webUrl ?? assigned?.webUrl ?? matchingPhoto?.webUrl
    : undefined;

  const [driveUrl, setDriveUrl] = useState<string | null>(null);
  const [webFailed, setWebFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [primaryFailed, setPrimaryFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  useEffect(() => {
    setWebFailed(false);
    setRetryCount(0);
    setPrimaryFailed(false);
    setFallbackFailed(false);
  }, [resolvedWebUrl, resolvedPublicUrl, driveUrl, fallbackSrc]);

  const activeWeb = resolvedWebUrl && !webFailed ? resolvedWebUrl : null;
  const hasActiveUrl = Boolean(activeWeb) || (Boolean(resolvedPublicUrl) && !primaryFailed);

  useEffect(() => {
    let active = true;
    if (hasActiveUrl || !targetFileId || !accessToken) {
      setDriveUrl(null);
      return;
    }

    fetchDriveImageBlobUrl(targetFileId, accessToken, {
      mimeType: matchingPhoto?.mimeType,
      thumbnailLink: thumbnailLink ?? matchingPhoto?.thumbnailLink,
    }).then((url) => {
      if (active) {
        setDriveUrl(url);
      }
    });

    return () => {
      active = false;
    };
  }, [
    hasActiveUrl,
    targetFileId,
    accessToken,
    matchingPhoto?.mimeType,
    matchingPhoto?.thumbnailLink,
    thumbnailLink,
  ]);

  const activePrimary =
    activeWeb ||
    (resolvedPublicUrl && !primaryFailed
      ? retryCount > 0
        ? appendRetryParam(resolvedPublicUrl, retryCount)
        : resolvedPublicUrl
      : null);

  const activeDrive = driveUrl && !primaryFailed ? driveUrl : null;
  const isUsingFallback = !activePrimary && !activeDrive;

  if ((isUsingFallback && fallbackMode === "hide") || (isUsingFallback && fallbackFailed)) {
    if (fallbackMode === "hide") {
      return null;
    }
    return (
      <div
        role="img"
        aria-label={alt || "Travel photograph"}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-muted via-muted/80 to-secondary/15 p-4 text-center text-muted-foreground ${className}`}
      >
        <ImageIcon className="h-6 w-6 opacity-50 mb-1.5" />
        {alt && <span className="text-xs font-medium line-clamp-2 max-w-[16rem]">{alt}</span>}
      </div>
    );
  }

  const srcToRender = activePrimary || activeDrive || fallbackSrc;

  return (
    <img
      src={srcToRender}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={(e) => {
        if (activeWeb) {
          setWebFailed(true);
        } else if (!isUsingFallback && retryCount === 0 && resolvedPublicUrl) {
          setRetryCount(1);
        } else if (!isUsingFallback) {
          setPrimaryFailed(true);
          if (fallbackMode === "hide") {
            onBroken?.();
          }
        } else {
          setFallbackFailed(true);
          onBroken?.();
        }
        rest.onError?.(e);
      }}
      {...rest}
    />
  );
}
