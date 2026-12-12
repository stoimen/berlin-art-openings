import type { EventCategory, FilterState } from '../types';
import { useI18n } from '../i18n-context';
import { Icon } from './Icon';

const categories: EventCategory[] = ['opening', 'talk', 'performance', 'screening', 'other'];

type FilterBarProps = {
  value: FilterState;
  activeFilterCount: number;
  onChange: (next: FilterState) => void;
  onOpenPanel: () => void;
};

export function FilterBar({ value, activeFilterCount, onChange, onOpenPanel }: FilterBarProps) {
  const { copy } = useI18n();

  function toggleCategory(category: EventCategory) {
    const selected = value.categories.includes(category)
      ? value.categories.filter((item) => item !== category)
      : [...value.categories, category];
    onChange({ ...value, categories: selected });
  }

  return (
    <div className="chips" role="group" aria-label={copy.categories.label}>
      {categories.map((category) => (
        <button
          key={category}
          type="button"
          className={`chip chip-${category}`}
          aria-pressed={value.categories.includes(category)}
          onClick={() => toggleCategory(category)}
        >
          {copy.categories.names[category]}
        </button>
      ))}
      <button
        type="button"
        className="chip"
        aria-pressed={value.savedOnly}
        onClick={() => onChange({ ...value, savedOnly: !value.savedOnly })}
      >
        <Icon name={value.savedOnly ? 'bookmarkFilled' : 'bookmark'} />
        {copy.categories.saved}
      </button>
      <button type="button" className="chip chip-panel" onClick={onOpenPanel} aria-haspopup="dialog">
        <Icon name="sliders" />
        {copy.categories.filters}
        {activeFilterCount > 0 ? <span className="badge">{activeFilterCount}</span> : null}
      </button>
    </div>
  );
}
