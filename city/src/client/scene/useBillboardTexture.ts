import { useEffect, useState } from "react";
import * as THREE from "three";

export function useBillboardTexture(
  imageUrl: string | undefined,
  fallbackTexture: THREE.CanvasTexture,
): THREE.Texture {
  const [remoteTexture, setRemoteTexture] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    if (!imageUrl) {
      setRemoteTexture((prev) => {
        prev?.dispose();
        return null;
      });
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";

    img.onload = () => {
      if (cancelled) return;
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;

      setRemoteTexture((prev) => {
        prev?.dispose();
        return tex;
      });
    };

    img.onerror = () => {
      if (cancelled) return;
      setRemoteTexture((prev) => {
        prev?.dispose();
        return null;
      });
    };

    img.src = imageUrl;

    return () => {
      cancelled = true;
    };
  }, [imageUrl]);

  useEffect(() => {
    return () => {
      remoteTexture?.dispose();
    };
  }, [remoteTexture]);

  return remoteTexture ?? fallbackTexture;
}
