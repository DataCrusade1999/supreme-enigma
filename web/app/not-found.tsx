import { NothingHere } from "../components/site/NothingHere";
import SiteLayout from "./(site)/layout";

/** Every address no route answers. It is outside the (site) group, so it brings
 * that group's layout along. */
export default function NotFound() {
  return (
    <SiteLayout>
      <NothingHere />
    </SiteLayout>
  );
}
