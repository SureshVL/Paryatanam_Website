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

  useEffect(() => {
    let active = true;
    if (resolvedPublicUrl || !targetFileId || !accessToken) {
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
    targetFileId,
    accessToken,
    matchingPhoto?.mimeType,
    matchingPhoto?.thumbnailLink,
    thumbnailLink,
  ]);

  return (
    <img
      src={resolvedPublicUrl || driveUrl || fallbackSrc}
      alt={alt}
      className={className}
      {...rest}
    />
  );
}
