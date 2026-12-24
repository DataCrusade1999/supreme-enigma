/** Where the content editor puts a picture added to a post or an issue, for
 * `options.image` in keystatic.config.ts. It adds a folder per entry to both. */
export function pictures(collection: "blog" | "newsletter") {
  const publicPath = `/pictures/${collection}`;
  return {
    // From the root of the repository, as the collections' own paths are.
    directory: `web/public${publicPath}`,
    publicPath,
    // Called once, when the picture is added. The time keeps two apart: the
    // editor replaces a picture of the same name, and pasted ones are all image.png.
    transformFilename: (original: string) => {
      const dot = original.lastIndexOf(".");
      const [name, extension] = dot < 0 ? [original, ""] : [original.slice(0, dot), original.slice(dot)];
      const safe = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      return `${safe || "picture"}-${Date.now().toString(36)}${extension.toLowerCase()}`;
    },
  };
}

/** An email has no site to look a "/path" up on, so Markdown sent as one needs
 * its pictures and links written out in full. */
export function withFullAddresses(markdown: string, host: string) {
  return markdown.replace(/\]\(\/(?!\/)/g, `](https://${host}/`);
}
