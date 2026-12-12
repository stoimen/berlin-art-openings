import { useI18n } from '../i18n-context';

type EmptyStateProps = {
  hasFilters: boolean;
  savedOnly: boolean;
  favoriteCount: number;
  onReset: () => void;
};

export function EmptyState({ hasFilters, savedOnly, favoriteCount, onReset }: EmptyStateProps) {
  const { copy } = useI18n();
  const message =
    savedOnly && favoriteCount === 0
      ? copy.emptyState.savedEmpty
      : hasFilters
        ? copy.emptyState.filtered
        : copy.emptyState.datasetEmpty;

  return (
    <section className="state" aria-live="polite">
      <h2>{copy.emptyState.title}</h2>
      <p>{message}</p>
      {hasFilters ? (
        <button type="button" className="button-secondary" onClick={onReset}>
          {copy.emptyState.reset}
        </button>
      ) : null}
    </section>
  );
}
