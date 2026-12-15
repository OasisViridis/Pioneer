import type { CatalogWarning } from '../../shared/contracts/catalog';

export interface CatalogNoticeProps {
  warnings: CatalogWarning[];
  stale: boolean;
  error: string | null;
}

export function CatalogNotice({
  warnings,
  stale,
  error,
}: CatalogNoticeProps): React.JSX.Element | null {
  if (warnings.length === 0 && error === null) return null;

  return (
    <section aria-label="目录提示" className="catalog-notice" role="status">
      {stale ? <strong>当前显示上次扫描结果。</strong> : null}
      {error !== null ? <p>{error}</p> : null}
      {warnings.length > 0 ? (
        <ul>
          {warnings.map((warning) => (
            <li key={`${warning.code}:${warning.path}`}>{warning.message}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
