import NextLink from "next/link";
import { Button, Link } from "@datacrusade1999/riso-tape/react";
import { Buoy } from "../components/home/Ship";
import { PageTitle } from "../components/site/PageTitle";
import SiteLayout from "./(site)/layout";

/** Every address with nothing at it. It replaces the (site) group's layout as
 * well as its page, so it brings that layout along. */
export default function NotFound() {
  return (
    <SiteLayout>
      <PageTitle>Page not found</PageTitle>
      <p className="mt-8 text-lg">There is nothing at this address.</p>
      <p className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4">
        <Button asChild variant="primary">
          <NextLink href="/">Go to the home page</NextLink>
        </Button>
        <Link asChild>
          <NextLink href="/projects">See the projects</NextLink>
        </Link>
      </p>
      <div aria-hidden="true" className="adrift">
        <Buoy />
      </div>
    </SiteLayout>
  );
}
