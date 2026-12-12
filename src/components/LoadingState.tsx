import { useI18n } from '../i18n-context';

export function LoadingState() {
  const { copy } = useI18n();

  return (
    <div className="loading" aria-live="polite" aria-busy="true">
      <p className="visually-hidden">{copy.loading}</p>
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="row row-skeleton" aria-hidden="true">
          <span className="sk sk-time" />
          <span className="sk-lines">
            <span className="sk sk-short" />
            <span className="sk sk-long" />
            <span className="sk sk-medium" />
          </span>
        </div>
      ))}
    </div>
  );
}
