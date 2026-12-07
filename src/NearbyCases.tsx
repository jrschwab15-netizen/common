import {legacyTypes,reportType} from "../supabase/functions/_shared/report-taxonomy";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "./lib";
import { publicPoint, type MapIssue } from "./map-data";
import { usePublicReportPhotos } from "./usePublicReportPhotos";

type NearbyIssue = MapIssue & { public_details?: boolean; media_approved?: boolean };

const commonWords = new Set("about along also and are around been being both from had has have here into just near next only other over report seen some than that the their them then there these they this those very was were what when where which while will with would".split(" "));

function descriptionWords(description: string) {
  const words = description.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(words.filter(word => word.length >= 3 && !commonWords.has(word)).map(word => {
    if (word.length < 4) return word;
    if (/[^aeiou]ies$/.test(word)) return word.slice(0, -3) + "y";
    if (/(?:ches|shes|xes|sses)$/.test(word)) return word.slice(0, -2);
    return word.replace(/([^s])s$/, "$1");
  }));
}

function nearbyMatches(rows: NearbyIssue[], lat: number, lng: number, category: string) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  return rows.flatMap(issue => {
    const point = publicPoint(issue.public_point);
    if (!point || reportType(issue.category).id !== reportType(category).id || issue.maintenance_status === "verified_fixed") return [];
    const arc = Math.sin(radians(point[0] - lat) / 2) ** 2
      + Math.cos(radians(lat)) * Math.cos(radians(point[0])) * Math.sin(radians(point[1] - lng) / 2) ** 2;
    const distance = 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, arc)));
    return distance <= 30 ? [{ ...issue, distance }] : [];
  }).sort((a, b) => a.distance - b.distance);
}

function matchDescription(candidates: ReturnType<typeof nearbyMatches>, description: string) {
  const draftWords = descriptionWords(description);
  if (!draftWords.size) return candidates;
  return candidates.flatMap(issue => {
    const words = descriptionWords(issue.public_note ?? "");
    if (!words.size) return [{ issue, score: 0 }];
    const shared = [...words].filter(word => draftWords.has(word)).length;
    const minimum = Math.min(words.size, draftWords.size) >= 4 ? 2 : 1;
    return shared >= minimum ? [{ issue, score: shared / Math.min(words.size, draftWords.size) }] : [];
  }).sort((a, b) => b.score - a.score).map(({ issue }) => issue);
}

export default function NearbyCases({ lat, lng, category, description }: {
  lat: number; lng: number; category: string; description: string;
}) {
  const [rows, setRows] = useState<NearbyIssue[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [partial, setPartial] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setState("loading");
    setRows([]);
    setPartial(false);
    void (async () => {
      try {
        const collected: NearbyIssue[] = [];
        for (let offset = 0; offset < 5000; offset += 500) {
          const { data, error } = await supabase.from("issues")
            .select("id,public_id,title,category,public_location,public_point,maintenance_status,first_reported_at,public_note,public_details,media_approved")
            .eq("publication_status", "published").in("category", [reportType(category).id,...Object.keys(legacyTypes).filter(value=>legacyTypes[value]===reportType(category).id)])
            .neq("maintenance_status", "verified_fixed").not("public_point", "is", null)
            .order("id").range(offset, offset + 499).abortSignal(controller.signal);
          if (controller.signal.aborted) return;
          if (error) throw error;
          collected.push(...data);
          if (data.length < 500) break;
          if (offset === 4500) setPartial(true);
        }
        setRows(collected);
        setState("ready");
      } catch {
        if (!controller.signal.aborted) setState("error");
      }
    })();
    return () => controller.abort();
  }, [category]);

  const nearby = nearbyMatches(rows, lat, lng, category);
  const matches = matchDescription(nearby, description);
  const photos = usePublicReportPhotos(nearby);
  if (state === "ready" && !matches.length && !partial) return null;

  return <aside className="nearby-cases" aria-label="Nearby existing cases">
    <h2>Already reported nearby?</h2>
    {state === "loading" ? <p role="status">Checking nearby reports…</p>
      : state === "error" ? <p role="status">Nearby reports could not be checked. You can still continue.</p>
      : <>
        <p>Browse nearby open reports in this category, or continue with your own report.</p>
        {matches.map(issue => <article key={issue.id}>
          {photos[issue.public_id] && <img src={photos[issue.public_id]} alt={`Report photo for ${issue.title}`} loading="lazy" />}
          <div>
            <strong>{issue.title}</strong>
            <small>About {Math.round(issue.distance)} m away · {issue.public_location}</small>
            {issue.public_note?.trim() && <p className="nearby-case-description">{issue.public_note}</p>}
            <Link to={`/issues/${issue.public_id}`}>Check existing case →</Link>
            <Link to={`/issues/${issue.public_id}?action=still-there`}>Confirm it is still there</Link>
          </div>
        </article>)}
        {partial && <p>Some nearby reports may be missing.</p>}
      </>}
  </aside>;
}
