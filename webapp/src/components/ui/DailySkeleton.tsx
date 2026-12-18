export function DailyLoadingSkeleton({
  label,
  withHeader = false
}: {
  label: string;
  withHeader?: boolean;
}) {
  return (
    <div
      className={withHeader ? 'dashboard-page kalre-skeleton-page' : 'kalre-skeleton-group'}
      role="status"
      aria-label={label}
    >
      {withHeader && (
        <>
          <div className="ds-page-header" aria-hidden="true">
            <div className="ds-page-header-left">
              <div className="ds-page-header-titles">
                <div className="kalre-skeleton-bar kalre-skeleton-title" />
                <div className="kalre-skeleton-bar kalre-skeleton-subtitle" />
              </div>
            </div>
            <div className="ds-page-actions">
              <div className="kalre-skeleton-circle-sm" />
            </div>
          </div>
          <div className="kalre-skeleton-bar kalre-skeleton-datestrip" aria-hidden="true" />
        </>
      )}

      <div className="daily-overview kalre-skeleton-overview" aria-hidden="true">
        <div className="energy-hero kalre-skeleton-hero-block">
          <div className="energy-top">
            <div className="kalre-skeleton-hero-copy">
              <div className="kalre-skeleton-bar kalre-skeleton-kicker" />
              <div className="kalre-skeleton-bar kalre-skeleton-kcal" />
              <div className="kalre-skeleton-bar kalre-skeleton-sub" />
              <div className="kalre-skeleton-pills">
                <div className="kalre-skeleton-pill" />
                <div className="kalre-skeleton-pill" />
              </div>
            </div>
            <div className="kalre-skeleton-ring" />
          </div>
          <div className="energy-stats kalre-skeleton-stats">
            <div className="kalre-skeleton-stat" />
            <div className="kalre-skeleton-stat" />
            <div className="kalre-skeleton-stat" />
          </div>
        </div>
        <div className="daily-nutrients kalre-skeleton-nutrients">
          <div className="kalre-skeleton-bar kalre-skeleton-row-line" />
        </div>
      </div>

      <div className="card kalre-skeleton-quicklog" aria-hidden="true">
        <div className="kalre-skeleton-bar kalre-skeleton-section-title" />
        <div className="kalre-skeleton-modes">
          <div className="kalre-skeleton-mode" />
          <div className="kalre-skeleton-mode" />
          <div className="kalre-skeleton-mode" />
          <div className="kalre-skeleton-mode" />
        </div>
        <div className="kalre-skeleton-bar kalre-skeleton-input" />
      </div>

      <div className="card kalre-skeleton-diary" aria-hidden="true">
        <div className="kalre-skeleton-bar kalre-skeleton-section-title" />
        <div className="kalre-skeleton-bar kalre-skeleton-diary-row" />
        <div className="kalre-skeleton-bar kalre-skeleton-diary-row" />
      </div>
    </div>
  );
}
