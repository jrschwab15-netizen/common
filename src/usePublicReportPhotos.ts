import { useEffect, useState } from "react";
import { api } from "./lib";

export function usePublicReportPhotos(issues: { public_id: string; public_details?: boolean; media_approved?: boolean }[]) {
  const photoIds = issues.filter(issue => issue.public_details || issue.media_approved).map(issue => issue.public_id).join(",");
  const [photos, setPhotos] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!photoIds) return;
    let current = true;
    const ids = photoIds.split(",");
    void (async () => {
      for (let offset = 0; current && offset < ids.length; offset += 40) {
        try {
          const urls = await api<Record<string, string>>("issue-list-photos", {
            public_ids: ids.slice(offset, offset + 40),
          });
          if (current) setPhotos(previous => ({ ...previous, ...urls }));
        } catch {
          // The text and case links remain usable if preview photos fail.
        }
      }
    })();
    return () => { current = false; };
  }, [photoIds]);
  return photos;
}
