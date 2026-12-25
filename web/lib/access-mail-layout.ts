export type EmailRow = { tool: string; detail: string; button?: { label: string; href: string } };

export type EmailParts = {
  heading: string;
  /** For good news: a word on the first card, and a line of flags over the letter. */
  celebrate?: string;
  intro?: string;
  rows: EmailRow[];
  after?: string;
  footer: string[];
};

// The site's colours (app/globals.css). Mail programs know no variables.
const PAPER = "#ffffff";
const INK = "#0a0a0f";
const RED = "#ff4326";
const RED_TEXT = "#d91e00";
const YELLOW = "#ffc400";
const GREEN = "#00695c";
const BLUE = "#1a0be0";
const PALE = "#dde1ff";
const SANS = "'Bricolage Grotesque', 'Segoe UI', Helvetica, Arial, sans-serif";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Text with the site's address as a link of our own. Mail programs link a bare address
 * themselves, in a blue that can't be read on the blue footer. */
const prose = (s: string, colour: string) =>
  esc(s).replace(
    /\b(?:[a-z0-9-]+\.)+(?:com|app)\b(?:\/[\w-]+)*/g,
    (address) => `<a href="https://${address}" style="color:${colour};text-decoration:underline;">${address}</a>`,
  );

const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

/** A row of the letter. `bgcolor` is for Outlook, which ignores some styles. */
const cell = (style: string, inner: string, ground = PAPER) =>
  `<tr><td bgcolor="${ground}" style="background-color:${ground};${style}">${inner}</td></tr>`;

/** The site's hard shadow: mail programs drop box-shadow, so it is two thicker borders. */
const raised = (edge: number) =>
  `border:2px solid ${INK};border-right-width:${edge}px;border-bottom-width:${edge}px;`;

const containers = (colours: string[]) =>
  `<table ${TABLE} align="right"><tr>${colours
    .map(
      (colour) =>
        `<td width="42" height="20" bgcolor="${colour}" style="width:42px;height:20px;background-color:${colour};border:2px solid ${INK};font-size:0;line-height:0;">&nbsp;</td>`,
    )
    .join("")}</tr></table>`;

/** The name, and containers on the quay with the sea under it. */
const top = [
  cell(
    "padding:28px 32px 0;",
    `<table ${TABLE} width="100%"><tr><td valign="middle" style="padding-bottom:12px;font:800 20px ${SANS};color:${INK};">Ashutosh Pandey</td><td align="right" valign="bottom">${containers([RED, YELLOW])}<br clear="all" style="line-height:0;font-size:0;">${containers([PALE, GREEN, RED])}</td></tr></table>`,
  ),
  cell("height:6px;font-size:0;line-height:0;", "&nbsp;", INK),
  cell("height:22px;font-size:0;line-height:0;", "&nbsp;", GREEN),
].join("");

/** Signal flags on a line, as ships hang them on a good day. Two colours each: top, bottom. */
const FLAGS = [
  [RED, RED],
  [PAPER, BLUE],
  [YELLOW, YELLOW],
  [GREEN, PALE],
  [BLUE, BLUE],
  [YELLOW, RED],
  [PALE, PALE],
  [RED, PAPER],
  [GREEN, GREEN],
  [BLUE, YELLOW],
];

const flagRow = (half: 0 | 1) =>
  `<tr>${FLAGS.map(
    (flag) =>
      `<td width="7%" height="16" bgcolor="${flag[half]}" style="width:7%;height:16px;background-color:${flag[half]};border:solid ${INK};border-width:0 2px ${half * 2}px;font-size:0;line-height:0;">&nbsp;</td>`,
  ).join('<td style="font-size:0;line-height:0;">&nbsp;</td>')}</tr>`;

const flags =
  cell("height:14px;font-size:0;line-height:0;", "&nbsp;") +
  cell("height:3px;font-size:0;line-height:0;", "&nbsp;", INK) +
  cell("padding:0 12px;", `<table ${TABLE} width="100%" style="table-layout:fixed;">${flagRow(0)}${flagRow(1)}</table>`);

/** A tab on the card's top edge. */
const tab = (word: string) =>
  `<table ${TABLE} style="margin-left:20px;"><tr><td bgcolor="${GREEN}" style="background-color:${GREEN};border:2px solid ${INK};border-bottom-width:0;border-radius:6px 6px 0 0;padding:6px 14px;font:800 16px/1.2 ${SANS};color:${PAPER};">${esc(word)}</td></tr></table>`;

function rowHtml(r: EmailRow): string {
  const button = r.button
    ? `<table ${TABLE} style="margin-top:16px;"><tr><td bgcolor="${RED}" style="background-color:${RED};${raised(5)}border-radius:6px;"><a href="${esc(r.button.href)}" style="display:inline-block;padding:11px 20px;font:700 16px ${SANS};color:${INK};text-decoration:none;">${esc(r.button.label)}</a></td></tr></table>`
    : "";
  return `<table ${TABLE} width="100%"><tr><td bgcolor="${YELLOW}" style="background-color:${YELLOW};${raised(6)}border-radius:6px;padding:20px 22px 22px;"><div style="font:800 24px/1.2 ${SANS};color:${INK};">${esc(r.tool)}</div><div style="padding-top:4px;font:400 16px/1.5 ${SANS};color:${INK};">${esc(r.detail)}</div>${button}</td></tr></table>`;
}

export function renderEmail(p: EmailParts): { html: string; text: string } {
  const blocks = [
    ...(p.celebrate ? [flags] : []),
    top,
    cell(`padding:32px 32px 0;font:800 34px/1.12 ${SANS};color:${RED_TEXT};`, prose(p.heading, RED_TEXT)),
    ...(p.intro ? [cell(`padding:16px 32px 0;font:400 17px/1.55 ${SANS};color:${INK};`, prose(p.intro, INK))] : []),
    ...p.rows.map((r, i) => cell("padding:24px 32px 0;", (p.celebrate && i === 0 ? tab(p.celebrate) : "") + rowHtml(r))),
    ...(p.after ? [cell(`padding:22px 32px 0;font:400 16px/1.55 ${SANS};color:${INK};`, prose(p.after, INK))] : []),
    cell("height:36px;font-size:0;line-height:0;", "&nbsp;"),
    cell(`padding:20px 32px 24px;font:400 14px/1.6 ${SANS};color:${PAPER};`, p.footer.map((line) => prose(line, PAPER)).join("<br>"), BLUE),
  ];

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"></head><body bgcolor="${PAPER}" style="margin:0;padding:0;background-color:${PAPER};"><table ${TABLE} width="100%"><tr><td align="center"><table ${TABLE} width="600" style="width:100%;max-width:600px;">${blocks.join("")}</table></td></tr></table></body></html>`;

  const text = [
    p.heading,
    ...(p.intro ? ["", p.intro] : []),
    ...p.rows.flatMap((r) => ["", r.tool, r.detail, ...(r.button ? [`${r.button.label}: ${r.button.href}`] : [])]),
    ...(p.after ? ["", p.after] : []),
    "",
    ...p.footer,
  ].join("\n");

  return { html, text };
}
