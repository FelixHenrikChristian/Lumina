import { useCallback, useEffect, useRef, useState } from "react";
import type { FileItem } from "../core/models";
import { useLumina } from "../state/store";

/**
 * Lazy card preview: returns [ref, url, onError]. Put the ref on the card's
 * preview container and the handler on the <img>.
 *
 * The desktop adapter hands back a lumina-thumb:// URL that the main
 * process answers with a cached, bounded JPEG, so the image is fetched and
 * decoded by Chromium off the main thread like any network image. Web
 * adapters have no thumbnail pipeline and still stream the original bytes
 * through a Blob for images. Either way nothing is requested until the
 * card scrolls near the viewport, and a failed load falls back to the glyph.
 */
export function useLazyThumbnail(
  file: FileItem,
): [React.RefObject<HTMLDivElement | null>, string | null, () => void] {
  const getBlob = useLumina((s) => s.getBlob);
  const getThumbnailUrl = useLumina((s) => s.getThumbnailUrl);
  const ref = useRef<HTMLDivElement | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const onError = useCallback(() => setUrl(null), []);
  // Listings are rebuilt on every reload, so the FileItem identity churns
  // while the file itself is unchanged; key the effect on what matters.
  const fileRef = useRef(file);
  fileRef.current = file;
  const { path, name, previewKind, modified, size } = file;

  useEffect(() => {
    setUrl(null);
    if (previewKind === "none") return;
    const el = ref.current;
    if (!el) return;

    let cancelled = false;
    let objectUrl: string | null = null;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        const current = fileRef.current;
        void getThumbnailUrl(current).then((thumbnail) => {
          if (cancelled) return;
          if (thumbnail) {
            setUrl(thumbnail);
            return;
          }
          if (current.previewKind !== "image") return;
          void getBlob(current.path).then((blob) => {
            if (cancelled || !blob) return;
            objectUrl = URL.createObjectURL(blob);
            setUrl(objectUrl);
          });
        });
      },
      { rootMargin: "300px" },
    );
    observer.observe(el);

    return () => {
      cancelled = true;
      observer.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path, name, previewKind, modified, size, getBlob, getThumbnailUrl]);

  return [ref, url, onError];
}
