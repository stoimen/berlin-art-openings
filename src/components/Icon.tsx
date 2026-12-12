const paths = {
  search:
    'M10.5 4a6.5 6.5 0 1 0 4.03 11.6l4.43 4.44 1.42-1.42-4.44-4.43A6.5 6.5 0 0 0 10.5 4Zm0 2a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Z',
  close: 'm6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4 6.4 5Z',
  locate:
    'M11 2h2v2.07A8 8 0 0 1 19.93 11H22v2h-2.07A8 8 0 0 1 13 19.93V22h-2v-2.07A8 8 0 0 1 4.07 13H2v-2h2.07A8 8 0 0 1 11 4.07V2Zm1 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm0 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z',
  refresh:
    'M17.65 6.35A7.95 7.95 0 0 0 12 4a8 8 0 1 0 7.75 10h-2.1A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35Z',
  bookmark: 'M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1Zm1 2v12.33l5-3.21 5 3.21V5H7Z',
  bookmarkFilled: 'M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1Z',
  calendar:
    'M8 2h2v2h4V2h2v2h3a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3V2Zm10 8H6v9h12v-9ZM6 6v2h12V6H6Z',
  share:
    'M18 2a3 3 0 1 1-2.24 5l-6.83 3.9a3 3 0 0 1 0 2.2l6.83 3.9A3 3 0 1 1 15 19c0-.26.03-.52.1-.76l-6.84-3.9a3 3 0 1 1 0-4.68l6.84-3.9A3 3 0 0 1 18 2Z',
  pin: 'M12 2a7 7 0 0 1 7 7c0 5.25-7 13-7 13S5 14.25 5 9a7 7 0 0 1 7-7Zm0 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z',
  external:
    'M14 3h7v7h-2V6.41l-8.29 8.3-1.42-1.42L17.59 5H14V3ZM5 5h6v2H6v11h11v-5h2v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z',
  sliders:
    'M4 6h9.17a3 3 0 0 1 5.66 0H20v2h-1.17a3 3 0 0 1-5.66 0H4V6Zm0 10h1.17a3 3 0 0 1 5.66 0H20v2h-9.17a3 3 0 0 1-5.66 0H4v-2Z',
  list: 'M4 5h2v2H4V5Zm4 0h12v2H8V5Zm-4 6h2v2H4v-2Zm4 0h12v2H8v-2Zm-4 6h2v2H4v-2Zm4 0h12v2H8v-2Z',
  map: 'M15 4.12 9 2 3 4.12V22l6-2.12L15 22l6-2.12V2l-6 2.12ZM10 4.4l4 1.41v13.8l-4-1.41V4.4Zm-5 1.13 3-1.06v13.79l-3 1.06V5.53Zm11 .3 3-1.06v13.79l-3 1.06V5.83Z',
  chevron: 'm12 15.4-6-6L7.4 8l4.6 4.6L16.6 8 18 9.4l-6 6Z',
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={paths[name]} />
    </svg>
  );
}
