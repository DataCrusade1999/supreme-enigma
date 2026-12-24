// The flat drawings of the harbour's buildings, one for each project. Their
// inks are the --draw-* variables in globals.css, which follow the mode.
const frame = {
  "aria-hidden": true,
  viewBox: "0 0 360 380",
  preserveAspectRatio: "xMidYMax meet",
} as const;

function Lighthouse() {
  return (
    <svg {...frame} className="overflow-visible">
      <path
        className="draw-beam"
        d="M112 106L-300 20V200zM128 106L1700 4V236z"
      />
      <path d="M88 380l14-240h36l14 240z" fill="var(--site-red)" />
      <path d="M98 210l2-34h40l2 34zM93 292l2-36h50l2 36z" fill="var(--draw-dark)" />
      <path d="M84 128h72v14H84z" fill="var(--draw-dark)" />
      <path d="M104 88h32v40h-32z" fill="var(--draw-glass)" />
      <path d="M96 90q24-44 48 0z" fill="var(--draw-body)" />
      <path d="M112 346h16v34h-16z" fill="var(--site-paper)" />
      <path d="M176 304h136v76H176z" fill="var(--draw-body)" />
      <path d="M164 306l36-44h88l36 44z" fill="var(--draw-dark)" />
      <path d="M196 326h26v26h-26zM264 326h26v26h-26z" fill="var(--draw-glass)" />
    </svg>
  );
}

function PrintWorks() {
  const roof = "M34 380V256l66-54v54l66-54v54l66-54v178z";
  return (
    <svg {...frame}>
      <path d="M272 120h34v260h-34z" fill="var(--site-red)" />
      <path d="M266 112h46v16h-46zM272 160h34v14h-34z" fill="var(--draw-dark)" />
      <path d={roof} fill="var(--site-red)" transform="translate(9 -7)" />
      <path d={roof} fill="var(--draw-body)" />
      <path d="M56 284h40v30H56zM114 284h40v30h-40zM172 284h40v30h-40z" fill="var(--draw-glass)" />
      <path d="M108 336h52v44h-52z" fill="var(--site-paper)" />
    </svg>
  );
}

function RadioMast() {
  return (
    <svg {...frame}>
      <path
        d="M128 78a34 34 0 0 1 0-48M192 78a34 34 0 0 0 0-48M108 96a62 62 0 0 1 0-84M212 96a62 62 0 0 0 0-84"
        fill="none"
        stroke="var(--site-red)"
        strokeWidth="9"
      />
      <circle cx="160" cy="54" r="13" fill="var(--site-red)" />
      <path
        d="M160 66L104 380M160 66l56 314M143 162h34M130 236h60M116 312h88M143 162l47 74M177 162l-47 74M130 236l74 76M190 236l-74 76M116 312l100 68M204 312l-100 68"
        fill="none"
        stroke="var(--draw-dark)"
        strokeWidth="7"
      />
      <path d="M230 304h100v76H230z" fill="var(--draw-body)" />
      <path d="M222 290h116v18H222z" fill="var(--draw-dark)" />
      <path d="M250 326h26v24h-26zM290 326h22v54h-22z" fill="var(--draw-glass)" />
    </svg>
  );
}

const PODS = [0, 45, 90, 135, 180, 225, 270, 315];

function FerrisWheel() {
  return (
    <svg {...frame}>
      <path
        d="M180 206L112 380M180 206l68 174M84 376h192"
        fill="none"
        stroke="var(--draw-dark)"
        strokeWidth="10"
      />
      <g className="draw-wheel">
        <circle cx="180" cy="206" r="112" fill="none" stroke="var(--draw-body)" strokeWidth="11" />
        <path
          d="M180 94v224M68 206h224M101 127l158 158M259 127L101 285"
          stroke="var(--draw-body)"
          strokeWidth="5"
        />
        {PODS.map((turn) => (
          <circle
            key={turn}
            cx="180"
            cy="94"
            r="19"
            fill="var(--site-red)"
            transform={`rotate(${turn} 180 206)`}
          />
        ))}
      </g>
      <circle cx="180" cy="206" r="15" fill="var(--draw-dark)" />
    </svg>
  );
}

/** In the order of content/projects.ts. */
export const BUILDINGS: Record<string, () => React.JSX.Element> = {
  "this-website": Lighthouse,
  "riso-tape": PrintWorks,
  "private-network": RadioMast,
  "bgm-looper": FerrisWheel,
};
