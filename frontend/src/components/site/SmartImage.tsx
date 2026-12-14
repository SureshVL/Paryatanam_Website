import React, { useEffect, useState } from "react";
import { fetchDriveImageBlobUrl } from "@/lib/google-drive";
import { useDriveMedia, type WebsiteImageSlotKey } from "@/lib/drive-media-context";

interface SmartImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  slotKey?: WebsiteImageSlotKey;
  driveFileId?: string;
  publicUrl?: string;
  thumbnailLink?: string;
  fallbackSrc: string;
}

export function SmartImage({
  slotKey,
  driveFileId,
  publicUrl,
  thumbnailLink,
  fallbackSrc,
  alt = "",
  className = "",
  ...rest
}: SmartImageProps) {
  const { accessToken, slotAssignments, photos } = useDriveMedia();
  const assigned = slotKey ? slotAssignments[slotKey] : undefined;
  const resolvedPublicUrl = publicUrl ?? assigned?.publicUrl;
  const targetFileId = driveFileId ?? assigned?.fileId;

  const matchingPhoto = targetFileId
    ? photos.find((p) => p.driveFileId === targetFileId || p.id === targetFileId)
    : undefined;

  const [driveUrl, setDriveUrl] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    setFailedSrc(null);
  }, [resolvedPublicUrl, driveUrl]);

  useEffect(() => {
    let active = true;
    if ((resolvedPublicUrl && failedSrc !== resolvedPublicUrl) || !targetFileId || !accessToken) {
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
    resolvedPublicUrl,
    failedSrc,
    targetFileId,
    accessToken,
    matchingPhoto?.mimeType,
    matchingPhoto?.thumbnailLink,
    thumbnailLink,
  ]);

  const activePrimary =
    resolvedPublicUrl && resolvedPublicUrl !== failedSrc ? resolvedPublicUrl : null;
  const activeDrive = driveUrl && driveUrl !== failedSrc ? driveUrl : null;
  const srcToRender = activePrimary || activeDrive || fallbackSrc;

  return (
    <img
      src={srcToRender}
      alt={alt}
      className={className}
      onError={(e) => {
        if (srcToRender !== fallbackSrc) {
          setFailedSrc(srcToRender);
        }
        rest.onError?.(e);
      }}
      {...rest}
    />
  );
}
