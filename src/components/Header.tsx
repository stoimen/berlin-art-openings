import type { LocationPermissionStatus } from '../types';
import { useI18n } from '../i18n-context';
import { Icon } from './Icon';

type HeaderProps = {
  search: string;
  onSearchChange: (value: string) => void;
  locationStatus: LocationPermissionStatus;
  onRequestLocation: () => void;
  isRefreshing: boolean;
  onRefresh: () => void;
};

export function Header({
  search,
  onSearchChange,
  locationStatus,
  onRequestLocation,
  isRefreshing,
  onRefresh,
}: HeaderProps) {
  const { locale, setLocale, copy, getLanguageName } = useI18n();
  const locationLabel = copy.header.locationAction(locationStatus);

  return (
    <header className="site-header">
      <div className="header-inner">
        <a className="brand" href="#top" aria-label={copy.documentTitle}>
          Berlin <span>Art</span> Openings
        </a>

        <label className="search">
          <span className="visually-hidden">{copy.header.searchLabel}</span>
          <Icon name="search" />
          <input
            id="search"
            type="search"
            value={search}
            placeholder={copy.header.searchPlaceholder}
            autoComplete="off"
            onChange={(event) => onSearchChange(event.target.value)}
          />
          {search ? (
            <button
              type="button"
              className="search-clear"
              onClick={() => onSearchChange('')}
              aria-label={copy.header.clearSearch}
            >
              <Icon name="close" />
            </button>
          ) : null}
        </label>

        <div className="header-actions">
          <div className="lang" role="group" aria-label={copy.languageToggleLabel}>
            {(['en', 'de'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={locale === value}
                title={getLanguageName(value)}
                onClick={() => setLocale(value)}
              >
                {value.toUpperCase()}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`icon-button${locationStatus === 'granted' ? ' is-on' : ''}`}
            onClick={onRequestLocation}
            disabled={locationStatus === 'loading' || locationStatus === 'unsupported'}
            aria-label={locationLabel}
            title={locationLabel}
          >
            <Icon name="locate" />
          </button>
          <button
            type="button"
            className={`icon-button${isRefreshing ? ' is-spinning' : ''}`}
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label={isRefreshing ? copy.header.refreshing : copy.header.refresh}
            title={copy.header.refresh}
          >
            <Icon name="refresh" />
          </button>
        </div>
      </div>
    </header>
  );
}
