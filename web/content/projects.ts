export type Project = {
  slug: string;
  name: string;
  /** One or two sentences: the home page, the project list and nowhere else. */
  summary: string;
  /** Paragraphs for the project's own page. */
  about: string[];
  /** The first is the page's main action. May be empty. */
  links: { label: string; href: string }[];
  builtWith: string[];
  facts?: { label: string; value: string }[];
  /** In the order they happen. */
  steps?: { title: string; detail: string }[];
  /** Path under /public, e.g. "/demos/bgm-looper.gif". Unset until a real
   * recording exists. */
  demoGif?: string;
};

// The private network's entry says what it does and how it is watched, and
// nothing else: no hostname, address, region, client name or count, and no link
// to its source, which names some of them. projects.test.ts checks that.
export const projects: Project[] = [
  {
    slug: "this-website",
    name: "This website",
    summary:
      "Three copies in three accounts. A change has to pass on two before it reaches this one.",
    about: [
      "The site runs as three copies: dev, stage and production. Each one has its own AWS account, and none of them can reach into another.",
      "Terraform builds all three. GitHub and Vercel sign in to AWS with short-lived credentials, so there are no AWS access keys to leak or rotate.",
    ],
    links: [
      { label: "Read the source", href: "https://github.com/DataCrusade1999/supreme-enigma" },
      {
        label: "Read the changelog",
        href: "https://github.com/DataCrusade1999/supreme-enigma/blob/main/CHANGELOG.md",
      },
    ],
    builtWith: ["Next.js", "TypeScript", "Terraform", "GitHub Actions", "AWS", "Vercel"],
    steps: [
      { title: "dev", detail: "Scanned, linted and tested." },
      { title: "stage", detail: "Used by hand, then tested again on Windows and macOS." },
      { title: "main", detail: "What you are looking at." },
    ],
  },
  {
    slug: "riso-tape",
    name: "riso-tape",
    summary:
      "The design system behind this page. Every colour pair is checked and every release is signed.",
    about: [
      "A design system that looks like two-colour print: hard shadows, dots, and type printed slightly out of register. It has three themes, each with a light and a dark form.",
      "Every change is checked for contrast on every pair of text and background colours. Every release on GitHub carries a signed record of how it was built.",
    ],
    links: [
      { label: "Open riso-tape's site", href: "https://riso-tape.ashutosh-pandey.is-a.dev/" },
      { label: "Read the source", href: "https://github.com/DataCrusade1999/riso-tape" },
    ],
    builtWith: ["TypeScript", "React", "Radix", "three.js", "Design Tokens"],
    facts: [
      { label: "Themes", value: "Overprint, Bands, Gazette" },
      { label: "Licence", value: "MIT" },
    ],
  },
  {
    slug: "private-network",
    name: "Private network",
    summary: "A VPN with its own encrypted DNS, and an alarm for when it stops answering.",
    about: [
      "A WireGuard VPN and a DNS resolver on one small server. The resolver answers over an encrypted connection, blocks ad and tracking domains, and looks names up itself. If that fails it falls back to a public resolver.",
      "A separate check connects to it from outside, the way a phone would. The alarm also goes off when the certificate is close to expiring, or when the server stops reporting.",
    ],
    links: [],
    builtWith: ["WireGuard", "Pi-hole", "Unbound", "dnsdist", "Terraform", "AWS Lambda"],
    facts: [
      { label: "Checked", value: "Every 5 minutes" },
      { label: "Alarm", value: "After 2 failed checks" },
      { label: "Security updates", value: "Installed automatically" },
    ],
  },
  {
    slug: "bgm-looper",
    name: "BGM Looper",
    summary: "Turns a music track into one that loops without a seam.",
    about: [
      "Upload a background-music track and get back a seamlessly looping, loudness-normalized version — beat-aligned loop point, equal-power crossfade, computed by a Python DSP pipeline on AWS Lambda.",
    ],
    links: [{ label: "Open the tool", href: "/tools/bgm-looper" }],
    builtWith: ["Next.js", "TypeScript", "Python 3.12", "AWS Lambda", "S3"],
    facts: [
      { label: "Loudness target", value: "−14.0 LUFS" },
      { label: "Crossfade", value: "50 ms" },
      { label: "Silence trim", value: "top_db 40" },
    ],
    // The pipeline's real order, read from lambda/src/looper/: pipeline.py runs
    // trim_silence(top_db=40.0) → normalize_loudness(target_lufs=-14.0) →
    // find_loop_point (librosa beat tracking) → crossfade_loop, whose fade_sec
    // defaults to 0.05 and whose sin/cos ramps make it equal-power.
    steps: [
      {
        title: "Trim at top_db 40",
        detail: "Leading and trailing near-silence comes off before anything else.",
      },
      {
        title: "Normalize to −14.0 LUFS",
        detail: "One loudness target, so every track comes back at the same level.",
      },
      {
        title: "Beat-aligned loop point",
        detail: "Beat-tracked candidates are scored on how well the tail matches the head.",
      },
      {
        title: "50 ms equal-power crossfade",
        detail: "Sine/cosine ramps blend the tail into the head at constant power.",
      },
    ],
  },
];
