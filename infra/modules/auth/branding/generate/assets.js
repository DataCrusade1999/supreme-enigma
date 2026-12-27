// Writes the logo and background SVGs in infra/modules/auth/branding/ for Cognito's
// managed login. Managed login has no font setting, so the site's type is
// outlined to paths here. Colours are web/app/globals.css.
const fs = require('fs');
const path = require('path');
const fontkit = require('fontkit');

const out = path.join(__dirname, '..');
const bricolage = fontkit.openSync(
  require.resolve('@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-standard-normal.woff2'),
);
// The site's names and its titles: the same typeface, at two widths.
const bold = bricolage.getVariation({ wght: 800, wdth: 100, opsz: 18 });
const title = bricolage.getVariation({ wght: 800, wdth: 75, opsz: 52 });

const PAPER = '#ffffff', INK = '#0a0a0f', RED = '#ff4326', YELLOW = '#ffc400', GREEN = '#00695c';
// The door's own shades, as in web/public/art/door-ajar-day.webp.
const RED_SIDE = '#d6311a', ROOM = '#ffefb8', KNOB = '#dba400';

// By night the page is pale blue, but the form stays a white card.
const MODES = {
  light: { ground: PAPER, title: '#d91e00', shadows: [YELLOW, INK] },
  dark: { ground: '#dde1ff', title: '#1a0be0', shadows: [RED, INK] },
};

const r1 = (n) => Math.round(n * 10) / 10;

/** The outlines of a line of text, and how wide it is. */
function text(font, s, x, y, size) {
  const k = size / font.unitsPerEm;
  const run = font.layout(s);
  let at = x;
  const d = run.glyphs.map((glyph, i) => {
    const place = run.positions[i];
    const shape = glyph.path.scale(k, -k).translate(at + place.xOffset * k, y - place.yOffset * k);
    at += place.xAdvance * k;
    return shape.toSVG().replace(/-?\d+\.\d+/g, (n) => r1(+n));
  });
  return { d: d.join(''), width: at - x };
}

function svg(w, h, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n${body.join('\n')}\n</svg>\n`;
}
const fill = (colour, d) => `<path fill="${colour}" d="${d}"/>`;
const line = (d, width = 1.5, colour = INK) =>
  `<path fill="none" stroke="${colour}" stroke-width="${width}" stroke-linejoin="round" d="${d}"/>`;

// PAGE_HEADER_LOGO: the name in the site's header. Cognito draws it 40px high,
// at most 160px wide, and rejects anything wider than 4:1. A 156x40 box stays
// under both and renders at 1:1.
function headerLogo() {
  const name = text(bold, 'Ashutosh Pandey', 0, 26, 18);
  if (name.width > 156) throw new Error('header name wider than 156px');
  return svg(156, 40, [fill(INK, name.d)]);
}

// FORM_LOGO: a site title, with its two hard shadows. Cognito draws it 60px
// high, at most 240px wide, so this 236x60 box renders at 1:1.
function formLogo(c) {
  const size = 56, step = size * 0.042;
  const at = (n) => text(title, 'Tools', n * step, 48 + n * step, size).d;
  return svg(236, 60, [fill(c.shadows[1], at(2)), fill(c.shadows[0], at(1)), fill(c.title, at(0))]);
}

// PAGE_BACKGROUND: the door of /login, ajar, with its light over the page. It
// is drawn to cover the window, so the door keeps clear of the form's column.
function background(c) {
  const W = 1440, H = 900, x = 966, y = 470;
  const rays = (from, opacity) => {
    const d = [];
    for (let turn = from; turn < from + 360; turn += 30) {
      const corner = (deg) => {
        const a = ((deg - 90) * Math.PI) / 180;
        return `${r1(x + Math.cos(a) * 1300)} ${r1(y + Math.sin(a) * 1300)}`;
      };
      d.push(`M${x} ${y}L${corner(turn)}L${corner(turn + 5.8)}Z`);
    }
    return `<path fill="url(#light)" opacity="${opacity}" d="${d.join('')}"/>`;
  };
  const globe = [24, 46].flatMap((rx) => [
    `<ellipse cx="1040" cy="467" rx="${rx}" ry="62" fill="none" stroke="${PAPER}" stroke-width="3.5"/>`,
  ]);
  const box = (bx, by) => [
    `<rect x="${bx}" y="${by}" width="34" height="27" fill="${RED}" stroke="${INK}" stroke-width="1.5"/>`,
    `<rect x="${bx + 4}" y="${by + 10}" width="15" height="6" fill="${PAPER}"/>`,
  ];
  return svg(W, H, [
    '<defs>',
    `<radialGradient id="light" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="620"><stop offset=".26" stop-color="${YELLOW}" stop-opacity=".8"/><stop offset="1" stop-color="${YELLOW}" stop-opacity=".26"/></radialGradient>`,
    '<clipPath id="room"><path d="M828 216L1105 214L1104 755L828 755Z"/></clipPath>',
    '</defs>',
    fill(c.ground, `M0 0H${W}V${H}H0Z`),
    rays(-3, 1),
    rays(12, 0.5),
    // The lamp.
    `<path fill="${YELLOW}" stroke="${INK}" stroke-width="4" d="M937 147a29 29 0 0 1 58 0Z"/>`,
    fill(INK, 'M923 146H1009V160H923Z'),
    // The light on the floor, then the frame and the room behind it.
    fill(YELLOW, 'M917 700H1103L1290 900H560L842 757Z'),
    fill(PAPER, 'M800 187L1135 184L1133 755H1104V214L828 216V748H803Z'),
    fill(ROOM, 'M828 216L1105 214L1103 703L828 700Z'),
    '<g clip-path="url(#room)">',
    `<circle cx="1040" cy="467" r="62" fill="${GREEN}" stroke="${PAPER}" stroke-width="3.5"/>`,
    '<g transform="rotate(16 1040 467)">',
    ...globe,
    line('M1040 405V529M978 467H1102M986 437H1094M986 497H1094', 3.5, PAPER),
    '</g>',
    ...box(940, 469),
    ...box(1041, 443),
    fill(INK, 'M1035 528H1045V544H1072Q1084 546 1084 557H996Q996 546 1008 544H1035Z'),
    fill(INK, 'M932 556H1110V573H932ZM938 573H959V720H938ZM1093 573H1110V723H1093Z'),
    '</g>',
    line('M828 216L1105 214V755', 2),
    line('M803 748L800 187L1135 184L1133 756H1104', 6),
    // The door, half open towards the reader.
    fill(RED_SIDE, 'M897 191H915L916 800L897 801Z'),
    fill(RED, 'M821 212L897 191V801L824 747Z'),
    line('M821 212L897 191H915L916 800L897 801L824 747ZM897 191V801', 2),
    line('M826 268L882 258V486L827 474ZM828 521L882 537V732L829 700Z'),
    `<circle cx="926" cy="511" r="19" fill="${KNOB}" stroke="${INK}" stroke-width="4"/>`,
    fill(RED_SIDE, 'M897 480H915V545H897Z'),
    `<circle cx="874" cy="511" r="20" fill="${KNOB}" stroke="${INK}" stroke-width="4"/>`,
  ]);
}

for (const [mode, c] of Object.entries(MODES)) {
  fs.writeFileSync(path.join(out, `header-logo-${mode}.svg`), headerLogo());
  fs.writeFileSync(path.join(out, `form-logo-${mode}.svg`), formLogo(c));
  fs.writeFileSync(path.join(out, `background-${mode}.svg`), background(c));
}
console.log(fs.readdirSync(out).filter((n) => n.endsWith('.svg')).map((n) => `${n} ${fs.statSync(path.join(out, n)).size}`).join('\n'));
