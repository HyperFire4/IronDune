/**
 * The Irondune badge (v1.6): a steel shield with a camo rim, a tank on a dune at sunset and a star.
 * The same art makes the favicon and the app icons (see public/icons). Plain SVG markup, so it can be
 * drawn many times with different ids.
 */
const camo = {"a":"M4 18C4 19 4 20 4 21C3 21 0 21 -1 20C-2 20 -4 20 -4 19C-5 18 -5 17 -4 17C-4 16 -2 15 -1 15C0 15 2 16 3 16C3 16 3 17 4 18ZM44 18C44 19 44 20 44 21C43 21 40 21 39 20C38 20 36 20 36 19C35 18 35 17 36 17C36 16 38 15 39 15C40 15 42 16 43 16C43 16 43 17 44 18ZM13 29C13 29 12 30 11 30C11 31 9 31 8 31C7 31 6 30 5 30C5 29 5 28 6 28C6 27 7 27 8 27C9 26 11 26 12 26C12 27 13 28 13 29ZM28 22C28 23 28 24 27 24C26 25 23 26 22 26C21 26 21 24 20 23C20 22 19 22 20 21C20 20 21 19 22 19C24 19 27 19 28 19C29 20 29 21 28 22ZM8 15C8 16 6 17 4 18C2 19 1 20 -1 20C-3 20 -7 19 -8 18C-8 17 -6 15 -5 14C-4 13 -3 10 -1 10C0 10 2 12 4 13C5 14 8 15 8 15ZM48 15C48 16 46 17 44 18C42 19 41 20 39 20C37 20 33 19 32 18C32 17 34 15 35 14C36 13 37 10 39 10C40 10 42 12 44 13C45 14 48 15 48 15ZM35 32C35 33 34 34 32 35C31 36 29 37 27 37C25 37 21 36 20 35C19 34 20 31 21 30C22 29 24 27 27 27C29 27 33 27 34 28C36 29 36 31 35 32Z","b":"M22 10C22 11 23 13 22 14C21 14 17 15 16 14C14 14 13 13 12 12C11 11 10 9 11 8C11 8 14 8 16 8C18 8 21 7 21 7C22 8 22 9 22 10ZM4 22C4 23 4 25 3 25C2 26 -1 26 -3 25C-5 25 -8 25 -9 24C-10 23 -10 21 -9 20C-8 19 -5 19 -3 19C-1 18 1 18 3 19C4 19 4 21 4 22ZM44 22C44 23 44 25 43 25C42 26 39 26 37 25C35 25 32 25 31 24C30 23 30 21 31 20C32 19 35 19 37 19C39 18 41 18 43 19C44 19 44 21 44 22ZM23 9C23 10 24 11 23 11C23 11 21 11 20 11C19 10 18 10 17 10C17 9 16 9 17 8C17 8 19 7 20 7C21 7 22 7 23 7C23 8 23 8 23 9ZM9 15C9 16 8 17 7 17C6 18 4 18 3 18C2 18 2 17 1 16C1 15 -1 14 -1 14C-0 13 2 12 3 12C4 12 6 12 7 13C8 13 9 14 9 15ZM49 15C49 16 48 17 47 17C46 18 44 18 43 18C42 18 42 17 41 16C41 15 39 14 39 14C40 13 42 12 43 12C44 12 46 12 47 13C48 13 49 14 49 15Z","c":"M30 15C30 16 29 17 27 18C26 19 23 19 21 18C19 18 17 17 16 17C15 16 16 14 17 13C18 12 19 10 21 10C22 9 26 11 27 11C29 12 30 14 30 15ZM2 6C2 7 0 8 -1 8C-2 8 -3 8 -4 8C-6 8 -8 8 -8 7C-9 7 -8 6 -7 5C-7 4 -6 3 -5 3C-4 3 -2 4 -1 4C0 4 2 5 2 6ZM42 6C42 7 40 8 39 8C38 8 37 8 36 8C34 8 32 8 32 7C31 7 32 6 33 5C33 4 34 3 35 3C36 3 38 4 39 4C40 4 42 5 42 6ZM25 9C25 10 24 11 23 11C22 12 21 11 20 11C18 11 17 11 16 10C16 10 17 9 17 8C18 8 18 7 19 7C20 6 22 7 23 8C24 8 25 9 25 9ZM4 1C4 1 3 2 2 2C1 3 -0 3 -1 3C-2 3 -3 2 -3 2C-3 1 -4 0 -4 -0C-3 -1 -2 -2 -1 -2C-0 -2 2 -1 2 -1C3 -0 4 0 4 1ZM4 41C4 41 3 42 2 42C1 43 -0 43 -1 43C-2 43 -3 42 -3 42C-3 41 -4 40 -4 40C-3 39 -2 38 -1 38C-0 38 2 39 2 39C3 40 4 40 4 41ZM44 1C44 1 43 2 42 2C41 3 40 3 39 3C38 3 37 2 37 2C37 1 36 0 36 -0C37 -1 38 -2 39 -2C40 -2 42 -1 42 -1C43 -0 44 0 44 1ZM44 41C44 41 43 42 42 42C41 43 40 43 39 43C38 43 37 42 37 42C37 41 36 40 36 40C37 39 38 38 39 38C40 38 42 39 42 39C43 40 44 40 44 41ZM37 7C37 8 35 9 34 9C32 10 31 10 29 10C28 10 25 9 25 8C24 8 23 6 24 5C25 4 27 4 29 3C31 3 32 4 34 4C35 5 37 6 37 7Z"};

const SHIELD = 'M64 5 L117 17 V60 C117 93 94 113 64 124 C34 113 11 93 11 60 V17 Z';
const INNER = 'M64 20 L104 29 V61 C104 85 87 101 64 110 C41 101 24 85 24 61 V29 Z';
export function emblemMarkup(id: string, simple = false): string {
  return `
<defs>
  <linearGradient id="${id}-steel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8b989e"/><stop offset="0.45" stop-color="#3f4a4f"/><stop offset="1" stop-color="#1b2124"/></linearGradient>
  <pattern id="${id}-camo" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="#424a2a"/><path d="${camo.a}" fill="#66703c"/><path d="${camo.b}" fill="#7d6c46"/><path d="${camo.c}" fill="#1f2117"/></pattern>
  <linearGradient id="${id}-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a1411"/><stop offset="0.45" stop-color="#7a3518"/><stop offset="0.8" stop-color="#f08a36"/><stop offset="1" stop-color="#ffc06a"/></linearGradient>
  <linearGradient id="${id}-dune" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e2c48a"/><stop offset="1" stop-color="#9c7444"/></linearGradient>
  <clipPath id="${id}-in"><path d="${INNER}"/></clipPath>
</defs>
<path d="${SHIELD}" fill="#0b0e0f" transform="translate(0 3)" opacity="0.55"/>
<path d="${SHIELD}" fill="url(#${id}-steel)"/>
<path d="M64 10 L112 21 V60 C112 90 91 108 64 118 C37 108 16 90 16 60 V21 Z" fill="url(#${id}-camo)"/>
<path d="M64 10 L112 21 V60 C112 90 91 108 64 118 C37 108 16 90 16 60 V21 Z" fill="none" stroke="#000" stroke-opacity="0.45" stroke-width="1.5"/>
<g clip-path="url(#${id}-in)">
  <rect x="20" y="16" width="90" height="100" fill="url(#${id}-sky)"/>
  <circle cx="64" cy="74" r="20" fill="#ffd58a" opacity="0.9"/>

  <path d="M18 84 C36 72 52 70 70 76 C84 80 96 76 110 70 V116 H18 Z" fill="#7e5a33"/>
  <path d="M18 92 C34 82 52 80 68 86 C84 92 98 88 110 82 V116 H18 Z" fill="url(#${id}-dune)"/>
  <path d="M18 102 C38 94 58 96 76 102 C90 106 100 104 110 100 V116 H18 Z" fill="#b58a52"/>
  <g fill="#14110d">
    <rect x="40" y="76" width="34" height="7" rx="3.5"/>
    <path d="M38 76 l4 -7 h28 l6 7 z"/>
    <path d="M48 69 q8 -10 17 0 z"/>
    <rect x="58" y="62.5" width="25" height="3.4" transform="rotate(-28 60 64)"/>
  </g>
  ${simple ? '' : '<path d="M83 51 l7 -6 -2 5 6 0 -6 4 4 4 -7 -3z" fill="#ffe39a"/>'}
</g>
<path d="${INNER}" fill="none" stroke="#e9dcb4" stroke-width="2.2"/>
<path d="M64 3 l3.2 6.6 7.3 1 -5.3 5.1 1.3 7.2 -6.5 -3.4 -6.5 3.4 1.3 -7.2 -5.3 -5.1 7.3 -1z" fill="#f2b632" stroke="#2a2006" stroke-width="1.2" stroke-linejoin="round"/>
${simple ? '' : [[19, 25], [109, 25], [26, 86], [102, 86]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6" fill="#c8d2d6" stroke="#1a1f22" stroke-width="1"/>`).join('')}
<path d="${SHIELD}" fill="none" stroke="#0b0e0f" stroke-width="2.5"/>`;
}
