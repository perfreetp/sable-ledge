import type { JSX } from 'solid-js';

const S = (children: JSX.Element, vb = '0 0 24 24'): JSX.Element => (
  <svg viewBox={vb} width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{children}</svg>
);

export const IconMap = () => S(<><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z" /><path d="M9 4v14M15 6v14" /></>);
export const IconRoute = () => S(<><circle cx="6" cy="6" r="2.4" /><circle cx="18" cy="18" r="2.4" /><path d="M8.4 6H15a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h6.6" /></>);
export const IconLayers = () => S(<><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /><path d="m3 17 9 5 9-5" /></>);
export const IconCompare = () => S(<><rect x="3" y="4" width="7" height="16" rx="1.5" /><rect x="14" y="4" width="7" height="16" rx="1.5" /><path d="M10 12h4" /></>);
export const IconShare = () => S(<><circle cx="18" cy="5" r="2.6" /><circle cx="6" cy="12" r="2.6" /><circle cx="18" cy="19" r="2.6" /><path d="m8.3 10.8 7.4-4.3M8.3 13.2l7.4 4.3" /></>);
export const IconBus = () => S(<><rect x="4" y="4" width="16" height="13" rx="2.5" /><path d="M4 11h16" /><circle cx="8" cy="17.5" r="1.6" /><circle cx="16" cy="17.5" r="1.6" /><path d="M7 4V2.5M17 4V2.5" /></>);
export const IconMetro = () => S(<><rect x="5" y="3" width="14" height="14" rx="4" /><path d="M5 10h14" /><circle cx="9" cy="13.5" r="1" /><circle cx="15" cy="13.5" r="1" /><path d="m8 20 2-3M16 20l-2-3" /></>);
export const IconWalk = () => S(<><circle cx="13" cy="4.5" r="2" /><path d="M11 8l-2 4 3 2v5M11 8l3 2 3 1M14 14l-1 5" /></>);
export const IconPopulation = () => S(<><circle cx="9" cy="8" r="3" /><path d="M3.5 20a5.5 5.5 0 0 1 11 0" /><circle cx="17" cy="9" r="2.4" /><path d="M15.5 14.2a4.5 4.5 0 0 1 5 3.8" /></>);
export const IconRoad = () => S(<><path d="M7 3 5 21M17 3l2 18" /><path d="M12 4v3M12 11v3M12 18v2" /></>);
export const IconLabel = () => S(<><path d="M3 7v10l7 3 11-5V5L10 2 3 7Z" /><circle cx="16" cy="10" r="1.4" /></>);
export const IconReset = () => S(<><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></>);
export const IconCopy = () => S(<><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>);
export const IconDownload = () => S(<><path d="M12 3v12" /><path d="m7 11 5 5 5-5" /><path d="M4 21h16" /></>);
export const IconImage = () => S(<><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="m4 17 5-4 4 3 3-2 4 3" /></>);
export const IconReport = () => S(<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>);
export const IconClose = () => S(<><path d="M6 6l12 12M18 6 6 18" /></>);
export const IconSearch = () => S(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>);
export const IconSwap = () => S(<><path d="M7 4 3 8l4 4" /><path d="M3 8h13a4 4 0 0 1 4 4" /><path d="m17 20 4-4-4-4" /><path d="M21 16H8a4 4 0 0 1-4-4" /></>);
