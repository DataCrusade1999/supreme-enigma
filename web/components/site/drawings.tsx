// The drawings at the top of the inner pages and on the about page. Their inks
// are the --draw-* and --site-* variables, as on the home page.
const stand = { viewBox: "0 0 360 340", preserveAspectRatio: "xMidYMax meet" } as const;

export function Crane() {
  return (
    <svg {...stand}>
      <path d="M196 294h148v46H196z" fill="var(--site-red)" />
      <path
        d="M214 302v30M232 302v30M250 302v30M268 302v30M286 302v30M304 302v30M322 302v30"
        stroke="var(--draw-dark)"
        strokeWidth="4"
      />
      <path
        d="M22 340L62 150M158 340L118 150M34 284h112M34 284l100-66M146 284L46 218"
        fill="none"
        stroke="var(--site-red)"
        strokeWidth="11"
      />
      <path d="M50 118h84v40H50z" fill="var(--draw-body)" />
      <path d="M98 126h28v18H98z" fill="var(--draw-glass)" />
      <path d="M82 20h18v100H82z" fill="var(--draw-body)" />
      <path
        d="M8 62h336M8 82h336M24 62l20 20 20-20 20 20 20-20 20 20 20-20 20 20 20-20 20 20 20-20 20 20 20-20 20 20 20-20 20 20 20-20"
        fill="none"
        stroke="var(--draw-dark)"
        strokeWidth="6"
      />
      <path d="M91 22L20 62M91 22l200 40" fill="none" stroke="var(--draw-dark)" strokeWidth="4" />
      <path d="M0 58h40v40H0z" fill="var(--draw-body)" />
      <path
        d="M270 84v56M270 140l-54 26M270 140l54 26"
        fill="none"
        stroke="var(--draw-dark)"
        strokeWidth="4"
      />
      <circle cx="270" cy="140" r="8" fill="var(--draw-dark)" />
      <path d="M208 166h124v48H208z" fill="var(--site-yellow)" stroke="var(--draw-dark)" strokeWidth="4" />
      <path
        d="M228 174v32M249 174v32M270 174v32M291 174v32M312 174v32"
        stroke="var(--draw-dark)"
        strokeWidth="4"
      />
    </svg>
  );
}

export function LetterBox() {
  return (
    <svg {...stand}>
      <path d="M96 318h168v22H96z" fill="var(--draw-dark)" />
      <path d="M108 96h144v222H108z" fill="var(--site-red)" />
      <path d="M96 74h168v24H96z" fill="var(--draw-dark)" />
      <path d="M108 74q0-46 72-46t72 46z" fill="var(--site-red)" />
      <path d="M126 122h108v18H126z" fill="var(--draw-dark)" />
      <g transform="rotate(-7 180 118)">
        <path d="M138 50h92v78h-92z" fill="var(--site-yellow)" stroke="var(--draw-dark)" strokeWidth="5" />
        <path d="M138 50l46 40 46-40" fill="none" stroke="var(--draw-dark)" strokeWidth="5" />
      </g>
      <path d="M126 129h108v12H126z" fill="var(--draw-dark)" />
      <path d="M140 170h80v62h-80z" fill="var(--site-paper)" />
      <path d="M150 184h60M150 200h60M150 216h38" stroke="var(--site-ink)" strokeWidth="6" />
      <path d="M96 292h168v12H96z" fill="var(--draw-dark)" />
      <path
        d="M286 74q16-20 34 0q18-20 34 0M20 130q12-15 26 0q14-15 26 0"
        fill="none"
        stroke="currentcolor"
        strokeWidth="6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** A lamp on the quay, lit over a bench with something to read on it. */
export function Lamp() {
  return (
    <svg viewBox="0 0 500 300" preserveAspectRatio="xMidYMax meet">
      <path d="M196 74L70 300h302L262 74z" fill="var(--site-yellow)" opacity="0.55" />
      <path d="M398 300V62q0-34-34-34H250" fill="none" stroke="var(--draw-body)" strokeWidth="14" />
      <path d="M372 288h52v12h-52z" fill="var(--site-ink)" />
      <path d="M229 16v18" stroke="var(--site-ink)" strokeWidth="8" />
      <path d="M196 74q0-44 33-44t33 44z" fill="var(--site-red)" />
      <path
        d="M212 74h34q0 14-17 14t-17-14z"
        fill="var(--site-paper)"
        stroke="var(--site-ink)"
        strokeWidth="4"
      />
      <path d="M112 232h220v14H112zM130 246h14v54h-14zM300 246h14v54h-14z" fill="var(--draw-body)" />
      <g transform="rotate(-7 220 200)">
        <path d="M168 154h100v74H168z" fill="var(--site-paper)" stroke="var(--site-ink)" strokeWidth="5" />
        <path d="M182 172h46M182 188h70M182 204h58" stroke="var(--site-ink)" strokeWidth="6" />
        <path d="M238 164h18v14h-18z" fill="var(--site-red)" />
      </g>
    </svg>
  );
}

export function NoticeBoard() {
  return (
    <svg {...stand} className="draw-board">
      <path d="M54 60h16v280H54zM290 60h16v280h-16z" fill="var(--draw-dark)" />
      <path d="M22 74L180 22l158 52v18H22z" fill="var(--site-red)" />
      <path d="M36 92h288v170H36z" fill="var(--draw-body)" />
      <g transform="rotate(-4 110 170)">
        <path d="M62 112h92v118H62z" fill="var(--site-paper)" />
        <path d="M74 136h66M74 154h66M74 172h44M74 190h66" stroke="var(--site-ink)" strokeWidth="6" />
        <circle cx="108" cy="116" r="8" fill="var(--site-red)" />
      </g>
      <g transform="rotate(3 230 160)">
        <path d="M182 110h112v72H182z" fill="var(--draw-note)" />
        <path d="M196 134h84M196 152h56" stroke="var(--site-ink)" strokeWidth="6" />
        <circle cx="238" cy="114" r="8" fill="var(--site-red)" />
      </g>
      <g transform="rotate(-2 230 222)">
        <path d="M196 196h84v52h-84z" fill="var(--site-paper)" />
        <path d="M208 214h60M208 230h40" stroke="var(--site-ink)" strokeWidth="6" />
        <circle cx="238" cy="199" r="8" fill="var(--site-green)" />
      </g>
    </svg>
  );
}

/** A chart on an easel: a route with a buoy at each stop. */
export function Chart() {
  return (
    <svg {...stand}>
      <path d="M84 60L34 340M276 60l50 280M180 40v300" stroke="var(--draw-dark)" strokeWidth="12" />
      <path d="M40 32h280v206H40z" fill="var(--site-paper)" stroke="var(--draw-dark)" strokeWidth="8" />
      <path
        d="M44 36h92q14 34-18 48t-30 40-44 26zM316 234h-96q-2-34 32-42t34-40 30-24z"
        fill="var(--site-green)"
      />
      <path
        d="M96 196q44 24 74-16t44-58 72-44"
        fill="none"
        stroke="var(--site-ink)"
        strokeWidth="7"
        strokeDasharray="3 15"
        strokeLinecap="round"
      />
      <circle cx="96" cy="196" r="13" fill="var(--site-yellow)" stroke="var(--site-ink)" strokeWidth="5" />
      <circle cx="180" cy="168" r="13" fill="var(--site-yellow)" stroke="var(--site-ink)" strokeWidth="5" />
      <path d="M272 62l30 30M302 62l-30 30" stroke="var(--site-red)" strokeWidth="11" strokeLinecap="round" />
      <path d="M30 238h300v14H30z" fill="var(--draw-dark)" />
    </svg>
  );
}

const small = { "aria-hidden": true, viewBox: "0 0 240 170" } as const;

export function Hammer() {
  return (
    <svg {...small}>
      <g transform="rotate(38 120 90)">
        <path d="M108 52h22v122h-22z" fill="var(--site-red)" />
        <path d="M66 18h88l22 16v14l-22 6H66z" fill="var(--draw-dark)" />
        <path d="M54 14h16v44H54z" fill="var(--draw-dark)" />
      </g>
      <path
        d="M22 160h72M34 142v18M52 142v18M70 142v18"
        stroke="var(--draw-dark)"
        strokeWidth="8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Lens() {
  return (
    <svg {...small}>
      <path d="M150 108l60 50" stroke="var(--site-red)" strokeWidth="24" strokeLinecap="round" />
      <circle cx="102" cy="76" r="62" fill="var(--site-paper)" stroke="var(--draw-dark)" strokeWidth="13" />
      <path
        d="M72 78l22 24 40-46"
        fill="none"
        stroke="var(--site-green)"
        strokeWidth="15"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Gauge() {
  return (
    <svg {...small}>
      <path
        d="M22 146a98 98 0 0 1 196 0z"
        fill="var(--site-paper)"
        stroke="var(--draw-dark)"
        strokeWidth="11"
        strokeLinejoin="round"
      />
      <path
        d="M48 128l16 5M66 88l12 11M104 64l5 16M144 66l-6 15"
        stroke="var(--site-ink)"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path d="M168 92a68 68 0 0 1 20 40" fill="none" stroke="var(--site-green)" strokeWidth="13" />
      <path d="M120 142l46-38" stroke="var(--site-red)" strokeWidth="11" strokeLinecap="round" />
      <circle cx="120" cy="142" r="13" fill="var(--site-ink)" />
    </svg>
  );
}
