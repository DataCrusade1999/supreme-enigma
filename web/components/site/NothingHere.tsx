import NextLink from "next/link";
import { Button, Link } from "@datacrusade1999/riso-tape/react";
import { Buoy } from "../home/Ship";
import { PageTitle } from "./PageTitle";

/** What an address with nothing at it shows, under the site's header. */
export function NothingHere() {
  return (
    <>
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
    </>
  );
}
