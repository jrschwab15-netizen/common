import { useEffect, useState } from "react";
import { ReportActions } from "./ReportActions";
import { ageLabel, api } from "./lib";
import type { MapIssue } from "./map-data";

export type PinPreviewPosition = {
  left: number;
  top: number;
  width: number;
  pinX: number;
  pinY: number;
};

export default function MapReportPreview({ reports, position, close }: {
  reports: MapIssue[];
  position: PinPreviewPosition;
  close: () => void;
}) {
  const [photos, setPhotos] = useState<Record<string, string>>({});
  useEffect(() => {
    let current = true;
    const ids = reports.slice(0, 40).map(report => report.public_id);
    void api<Record<string, string>>("issue-list-photos", { public_ids: ids })
      .then(result => { if (current) setPhotos(result); })
      .catch(() => {});
    return () => { current = false; };
  }, [reports]);

  const { left, top, width, pinX, pinY } = position;
  const endX = Math.max(left, Math.min(pinX, left + width));
  const endY = top + 28;
  const dx = endX - pinX;
  const dy = endY - pinY;
  return <>
    <span className="map-preview-connector" aria-hidden="true" style={{
      left: pinX,
      top: pinY,
      width: Math.hypot(dx, dy),
      transform: `rotate(${Math.atan2(dy, dx)}rad)`,
    }} />
    <div className="city-selected-case map-report-preview" style={{ left, top, width }}>
      <button className="case-close" aria-label="Close map report" onClick={close}>×</button>
      {reports.length > 1 && <p className="map-preview-group-count">{reports.length} reports at this spot</p>}
      {reports.map(issue => (
        <article className="map-preview-item" key={issue.id}>
          {photos[issue.public_id] && <img src={photos[issue.public_id]} alt={`Report photo for ${issue.title}`} />}
          <div className="map-preview-copy">
            <span className="eyebrow">{issue.category}</span>
            <h3>{issue.title}</h3>
            <p>{issue.public_location}</p>
            <span className="map-preview-status" data-closed={issue.maintenance_status === "verified_fixed"}>
              {issue.maintenance_status.replaceAll("_", " ")}
            </span>
            {issue.public_note && <p className="map-preview-note">{issue.public_note}</p>}
            <div className="map-preview-meta">
              <span>{ageLabel(issue.first_reported_at, issue.verified_fixed_at)}</span>
            </div>
            <ReportActions publicId={issue.public_id} />
          </div>
        </article>
      ))}
    </div>
  </>;
}
