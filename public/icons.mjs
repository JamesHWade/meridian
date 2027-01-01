const paths = {
  sessions: 'M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm3 4 3 3-3 3m6-1h4',
  map: 'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3Zm7-3v17m6-14v17',
  cities:
    'M2 21h20M4 20V10h5V3.5l3-1.7 3 1.7V10h5v10M2 7v3h2m3-3v3m10-3v3m5-3v3h-2m-10 11v-5a2 2 0 0 1 4 0v5m-2-15v3',
  tasks:
    'M8 4H5a1 1 0 0 0-1 1v16h16V5a1 1 0 0 0-1-1h-3M8 2h8v4H8ZM8 11l1 1 2-2m3 1h3m-9 5 1 1 2-2m3 1h3',
  quill: 'M3 21 16 8M6 18l1-7 7-7q3-3 8-2 1 5-3 9l-5 1 2 2-4 3Z',
  book: 'M12 6Q7 2 2 4v15q6-2 10 2 4-4 10-2V4q-6-2-10 2v15',
  plus: 'M12 4v16M4 12h16',
  minus: 'M4 12h16',
  cross: 'M5 5l14 14m0-14L5 19',
  check: 'M4 12l5 5L20 6',
  left: 'm15 5-7 7 7 7',
  right: 'm9 5 7 7-7 7',
  up: 'm5 15 7-7 7 7',
  down: 'm5 9 7 7 7-7',
  search: 'M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0Zm-2 5 6 6',
  settings:
    'm9 4 1-2h4l1 2 2 1 2-.2 2 3.4-1.4 2v3.6l1.4 2-2 3.4-2-.2-2 1-1 2h-4l-1-2-2-1-2 .2-2-3.4 1.4-2v-3.6L3 8.2l2-3.4L7 5Zm6.5 8a3.5 3.5 0 1 0-7 0 3.5 3.5 0 1 0 7 0',
  sound: 'M3 9h4l6-5v16l-6-5H3Zm13-1q4 4 0 8m3-11q6 7 0 14',
  mute: 'M2 9h4l6-5v16l-6-5H2Zm14 1 6 6m0-6-6 6',
  pin: 'M12 22s8-8 8-13a8 8 0 0 0-16 0c0 5 8 13 8 13Zm3-13a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
  target:
    'M20 12a8 8 0 1 0-16 0 8 8 0 1 0 16 0M12 1.8v4.5m10.2 5.7h-4.5M12 22.2v-4.5M1.8 12h4.5m7.7 0a2 2 0 1 0-4 0 2 2 0 1 0 4 0',
  expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  collapse: 'M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6',
  hammer: 'm3 19 10-10 3 3L6 22Zm6-13 5-4 5 5-1 2 4 2-4 4-1-3Z',
  edit: 'M4 16 17 3l4 4L8 20l-5 1Zm10-10 4 4',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  out: 'M14 3h7v7m0-7L10 14m0-10H4v16h16v-6',
  repeat: 'M21 6v5h-5M3 18v-5h5m-5 0a9 9 0 0 0 17 3M21 11A9 9 0 0 0 4 8',
  compass: 'm17 6-3 8-8 3 3-8Zm5 6a10 10 0 1 0-20 0 10 10 0 1 0 20 0',
  info: 'M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0M10 11h2v6m-2 0h4M12 7h.01',
  help: 'M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3h.01',
  lock: 'M5 10h14v11H5Zm3 0V7a4 4 0 0 1 8 0v3m-4 5v2',
  flag: 'M5 22V3q4-2 7 0t8 0v10q-4 2-8 0t-7 0',
  copy: 'M8 8h13v13H8ZM4 16H3V3h13v1',
  clock: 'M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0M12 6v6l4 2',
  download: 'M3 15v6h18v-6M12 2v13m-5-5 5 5 5-5',
  archive: 'M3 3h18v4H3ZM5 7v14h14V7m-9 5h4',
  scroll:
    'M5 16V6a3 3 0 0 1 3-3h12a2 2 0 0 1 2 2v3h-5m0 10V6q0-3 3-3M2 16h11v3a2 2 0 1 0 4 0v-3M2 16v3a2 2 0 0 0 2 2h11M9 8h4m-4 4h4',
  star: 'm12 1.8 2.5 7.7L22.2 12l-7.7 2.5L12 22.2l-2.5-7.7L1.8 12l7.7-2.5Z',
  tree: 'M12 2 6 10h3l-5 7h16l-5-7h3ZM12 17v5',
  shield: 'M12 2 3 5v5q0 7 9 12 9-5 9-12V5ZM8 11l3 3 5-6',
  branch:
    'M5 7v10m14-10v1q0 5-7 5t-7 4M8 4a3 3 0 1 0-6 0 3 3 0 1 0 6 0m14 0a3 3 0 1 0-6 0 3 3 0 1 0 6 0M8 20a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
  flask: 'M8 2h8m-6 0v8L4 19q-1 3 2 3h12q3 0 2-3l-6-9V2M8 14h8',
  anchor: 'M15 5a3 3 0 1 0-6 0 3 3 0 1 0 6 0m-3 3v14m-4-11h8m-14 3q2 8 10 8t10-8M2 18v-4l4 2m12 0 4-2v4',
  lantern: 'M10 3a2 2 0 0 1 4 0M7 6h10l1 12H6Zm-1 12h12v3H6Zm6-9q-3 3 0 6 3-3 0-6',
  crate: 'm3 7 9-4 9 4v10l-9 4-9-4Zm0 0 9 4 9-4m-9 4v10',
  letter: 'M3 5h18v14H3Zm0 1 9 8 9-8',
  beacon: 'm8 21 2-12h4l2 12ZM9 9h6M10 9V5h4v4M5 21h14M6 4 3 3m3 4-3 1m15-4 3-1m-3 4 3 1',
  scaffold: 'M5 22V4m14 18V4M3 8h18M3 15h18M5 8l14 7M5 15l14 7',
  mist: 'M3 8q3-3 6 0t6 0 6 0M3 13q3-3 6 0t6 0 6 0M3 18q3-3 6 0t6 0 6 0',
  crown: 'M3 7l5 4 4-8 4 8 5-4-3 10H6ZM7 21h10',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10ZM12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4',
  moon: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z',
  cloud: 'M7 18h10a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.2 8.7 3.8 3.8 0 0 0 7 18Zm1 3-1 2m5-2-1 2m5-2-1 2',
  sparkle: 'M12 5l1.9 5.1L19 12l-5.1 1.9L12 19l-1.9-5.1L5 12l5.1-1.9ZM19 5l.7 1.8L21.5 7.5l-1.8.7L19 10l-.7-1.8-1.8-.7 1.8-.7Z',
  camera: 'M4 8h3l2-3h6l2 3h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Zm8 2.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7Z',
  palette: 'M12 3a9 9 0 1 0 0 18h1.5a2.5 2.5 0 0 0 0-5H12a2 2 0 0 1 0-4h4.5A4.5 4.5 0 0 0 21 7.5 4.5 4.5 0 0 0 12 3Zm-4.5 7h.01M9.5 6.5h.01M14.5 6.5h.01',
  music: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm12-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  eye: 'M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12Zm10-2.8a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 1 0 0-5.6Z',
  board: 'M4 4h16v12H4Zm4 12v5m8-5v5M8 8h8M8 12h5',
  flame: 'M12 2c.5 3.6-2.8 5.2-2.8 8.3a3.8 3.8 0 0 0 7.6 0c0-1.6-.7-3-1.6-4.2 2.4 1.3 4.3 4 4.3 7.2a7.5 7.5 0 1 1-15 0C4.5 9.2 7.5 5.4 12 2Z',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7l1-8Z',
  key: 'M14 10a4 4 0 1 1 3.5-6 4 4 0 0 1-3.5 6Zm-2 2-8 8v-3h3v-3h3l2-2',
  bug: 'M9 9h6v7a3 3 0 0 1-6 0V9Zm1-3a2 2 0 0 1 4 0v3h-4V6ZM4 12h5m6 0h5M5 8l4 2m10-2-4 2M5 17l4-2m10 2-4-2',
  broom: 'M19 3 9 13m-5 4 4-4 3 3-4 4-3-1Zm4-1 5 5',
  globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20ZM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20',
  heart: 'M12 20s-7-4.5-9-8.5C1.5 8.5 3.8 5 7.2 5c2 0 3.6 1 4.8 2.6C13.2 6 14.8 5 16.8 5 20.2 5 22.5 8.5 21 11.5 19 15.5 12 20 12 20Z',
  megaphone: 'M4 10v2a1 1 0 0 0 1 1h2l4 5h2l-2-5h2l7 3V6l-7 3H5a1 1 0 0 0-1 1Z',
}
export function icon(name, size = 20) {
  return (
    '<svg aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    paths[name] +
    '"/></svg>'
  )
}
export const meridianIcon = '<img class="meridianIcon" src="art/compass.svg" width="80" height="80" alt="">'
export const coin =
  '<span class="coin" aria-hidden="true"><svg viewBox="0 0 12 12" width="11" height="11"><path fill="currentColor" d="M6 1l1.4 3.6L11 6 7.4 7.4 6 11 4.6 7.4 1 6l3.6-1.4Z"/></svg></span>'
export const gem = '<span class="gem" aria-hidden="true"></span>'
export function sun() {
  return (
    '<svg viewBox="0 0 80 80" aria-hidden="true"><g fill="#f5ce78" stroke="#8c5a24" stroke-width="0.5">' +
    Array.from(
      { length: 16 },
      (_, i) =>
        '<path transform="rotate(' +
        i * 22.5 +
        ' 40 40)" d="M40 ' +
        (i % 2 ? 10 : 3) +
        ' 44 23 40 21 36 23Z"/>',
    ).join('') +
    '</g><circle cx="40" cy="40" r="16" fill="#f8ce76"/><circle cx="40" cy="40" r="12" fill="none" stroke="#fff2b7" stroke-width="1.2"/></svg>'
  )
}
