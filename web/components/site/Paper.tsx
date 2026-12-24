/** The creases, grain and worn ink of the page, behind its text. Styled in
 * globals.css, where a page with data-plain-paper goes without. */
export function Paper() {
  return (
    <div aria-hidden="true" className="paper">
      <div className="paper-wear" />
      <div className="paper-tooth" />
      <div className="paper-crease" />
      <div className="paper-grain" />
    </div>
  );
}
