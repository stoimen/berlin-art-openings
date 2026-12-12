import { useI18n } from '../i18n-context';
import { Icon } from './Icon';

export type FeedView = 'list' | 'map';

type ViewToggleProps = {
  value: FeedView;
  onChange: (view: FeedView) => void;
};

export function ViewToggle({ value, onChange }: ViewToggleProps) {
  const { copy } = useI18n();
  return (
    <div className="view-toggle" role="group" aria-label={copy.view.label}>
      <button type="button" aria-pressed={value === 'list'} onClick={() => onChange('list')}>
        <Icon name="list" />
        {copy.view.list}
      </button>
      <button type="button" aria-pressed={value === 'map'} onClick={() => onChange('map')}>
        <Icon name="map" />
        {copy.view.map}
      </button>
    </div>
  );
}
