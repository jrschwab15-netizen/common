import { Link } from "react-router-dom";

export function ReportActions({ publicId }: { publicId: string }) {
  const path = `/issues/${encodeURIComponent(publicId)}`;
  return <nav className="report-card-actions" aria-label="Report actions">
    <Link to={path}>View report</Link>
    <Link to={`${path}?action=still-there`}>Still there</Link>
    <Link to={`${path}?action=fixed`}>Mark as fixed</Link>
    <Link to={`${path}?action=follow`}>Follow</Link>
  </nav>;
}
