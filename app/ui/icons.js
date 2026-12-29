'use strict';
const drawings = {
  chat:'<path d="M20.5 11a8.6 8.6 0 0 1-9 8.3c-1.2 0-2.45-.23-3.5-.63L3 21l1.35-5.12A8 8 0 0 1 2.5 11a8.69 8.69 0 0 1 9-8.35 8.67 8.67 0 0 1 9 8.35Z"/><path d="M7.5 9.2h8m-8 4h5.8"/>',
  more:'<path stroke-width="4" d="M5 12h.01M12 12h.01M19 12h.01"/>',
  up:'<path d="m5 15 7-7 7 7"/>',
  paperclip:'<path d="m16.5 6.5-9.7 9.7a2.1 2.1 0 1 0 3 3l10-10a4 4 0 1 0-5.6-5.6L3.7 14.1a5.55 5.55 0 0 0 7.85 7.85L21 12.5" transform="translate(.3 -.9) scale(.96)"/>',
  smile:'<circle cx="12" cy="12" r="9"/><path d="M8.5 14a4.1 4.1 0 0 0 7 0M8.6 9h.15M15.2 9h.15"/>',
  landscape:'<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9" r="1.5"/><path d="m3 17 4-4 3 3 6-6 5 5"/>',
  quote:'<path d="M4 14a9.5 9.5 0 0 1 6-9v3q-3.6 1.6-3 4h3v7H4Zm10 0a9.5 9.5 0 0 1 6-9v3q-3.6 1.6-3 4h3v7h-6Z"/>',
  send:'<path fill="currentColor" d="m2.8 3.9 18.3 7.2q1.3.9 0 1.8L2.8 20.1q-1 .4-.7-.8L4 13l10-1-10-1-1.9-6.3q-.3-1.2.7-.8Z" stroke="none"/>',
  double:'<path d="m1.5 13 3.5 3.5m3.4-2.3L16 6.6m-9.8 6.2 4.4 4.4L22 5.8"/>',
  back:'<path d="M19 12H4m6-6-6 6 6 6"/>',
  recording:'<path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6h-1Zm0 0v6h7M8 14v2m4-4v6m4-4v2"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-4"/>',
  wave:'<path d="M3 10v4M7.5 6v12M12 3v18M16.5 7v10M21 10v4"/>',
  clock:'<path d="M3.4 9A9 9 0 1 1 3 14m.2-10v5h5M12 7v5l3.5 2"/>',
  bookmark:'<path d="M7 3h10a2 2 0 0 1 2 2v16l-7-4.5L5 21V5a2 2 0 0 1 2-2Z"/>',
  settings:'<path d="m10 3 4-.1.8 2.2 1.8 1 2.4-.3 2 3.5-1.5 1.9v1.9L21 15l-2 3.4-2.5-.3-1.6 1-1 2.1h-4L9 19l-1.8-1-2.4.3-2-3.5 1.6-1.9V11L3 9.1l2-3.4 2.3.4 1.8-1Z"/><circle cx="12" cy="12" r="3.3"/>',
  volume:'<path d="M3 9h4l5-4v14l-5-4H3ZM16 8.4a5 5 0 0 1 0 7.2m2.7-10a9 9 0 0 1 0 12.8"/>',
  mute:'<path d="M3 9h4l5-4v14l-5-4H3ZM16 9l6 6m-6 0 6-6"/>',
  mic:'<rect x="8.5" y="2" width="7" height="13" rx="3.5"/><path d="M5 10.5v1a7 7 0 0 0 14 0v-1m-7 8V22m-3 0h6"/>',
  spark:'<path d="M10 3c.9 5.6 2.2 7 7.5 8-5.3 1-6.6 2.4-7.5 8-1.1-5.6-2.4-7-8-8 5.6-1 6.9-2.4 8-8ZM19 2v5m-2.5-2.5h5M19 16v5m-2.5-2.5h5"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  context:'<path d="M14 4H6a3 3 0 0 0-3 3v13l4-3h10a3 3 0 0 0 3-3v-3M7 9h5m-5 4h3m9-11v6m-3-3h6"/>',
  arrowUp:'<path d="M12 20V4M5 11l7-7 7 7"/>',
  rotate:'<path d="M3 5v5h5m13 9v-5h-5M3.5 10A8.7 8.7 0 0 1 20 8m.5 6A8.7 8.7 0 0 1 4 16"/>',
  diagonal:'<path d="M6 18 18 6M7 6h11v11"/>',
  left:'<path d="M21 12H3m7-7-7 7 7 7"/>',
  plus:'<path d="M12 4v16M4 12h16"/>',
  play:'<path d="M6 4.8C6 3.6 7 3 8.2 3.7l12 7.1c1 .6 1 1.8 0 2.4l-12 7.1C7 21 6 20.4 6 19.2Z" fill="currentColor" stroke="none"/>',
  pause:'<rect x="5" y="4" width="5" height="16" rx="1.5" fill="currentColor" stroke="none"/><rect x="14" y="4" width="5" height="16" rx="1.5" fill="currentColor" stroke="none"/>',
  stop:'<rect x="5" y="5" width="14" height="14" rx="2.6" stroke="none" fill="currentColor"/>',
  edit:'<path d="m15 5 4 4M4 20l5-1 12-12a1.7 1.7 0 0 0 0-2l-2-2a1.6 1.6 0 0 0-2 0L5 15Z"/>',
  copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8.5v.1"/>',
  trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1.2 13a2 2 0 0 0 2 2h7.6a2 2 0 0 0 2-2L19 6m-9 4v7m4-7v7"/>',
  search:'<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
  close:'<path d="M6 6l12 12M6 18 18 6"/>',
  shield:'<path d="M12 2 4 5v5c0 6 3 9 8 12 5-3 8-6 8-12V5ZM8.5 12l2.3 2.4 4.8-5"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  correct:'<path d="M10 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-5M9 15l4-1L22 5l-3-3-9 9ZM16 5l3 3"/>',
  translate:'<path d="M2 5h12M8 2v3m4 0c0 5-4 10-9 12M5 8c1 3 3 5 6 6m1 7 5-12 5 12m-8-4h6"/>',
  mixed:'<path d="M13 14H8l-5 3V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3M7 8h6M7 11h3"/><path d="M13 10h7a2 2 0 0 1 2 2v9l-4-2h-5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2Z" fill="var(--icon-fill,white)"/><path d="M14 14h5"/>',
  word:'<path d="M12 6Q8 3 2 4.5V19q5-1.5 10 1 5-2.5 10-1V4.5Q16 3 12 6Zm0 0v14M5 8h3M5 11h3m8-3h3m-3 3h3"/>',
  speed:'<path d="M4 16a8.2 8.2 0 0 1 16 0M3 17h18m-15 0v2m12-2v2M2 15v-2m18-3a2.2 2.2 0 1 1 1.4 4M8 11h.1M13 9h.1M10 14h.1"/>',
  right:'<path d="m9 5 7 7-7 7"/>',
  loader:'<path d="M12 3a9 9 0 1 1-9 9"/>',
  light:'<path d="M9 17c0-3-4-4-4-9a7 7 0 0 1 14 0c0 5-4 6-4 9Zm1 4h4"/>',
};
function setIcon(el, name) {
  el.dataset.i = name;
  el.setAttribute('aria-hidden','true');
  el.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + drawings[name] + '</svg>';
}
function icon(name){
  const i = document.createElement('i');
  setIcon(i,name);
  return i;
}
document.querySelectorAll('[data-i]').forEach(i => setIcon(i,i.dataset.i));

