import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { JsonLd } from "./JsonLd";

it("can't be closed early by a title that holds a script tag", () => {
  const data = { "@type": "BlogPosting", headline: "</script><b>hi</b>" };
  const { container } = render(<JsonLd data={data} />);
  const script = container.querySelector('script[type="application/ld+json"]')!;
  expect(script.innerHTML).not.toContain("<");
  expect(JSON.parse(script.innerHTML)).toEqual({ "@context": "https://schema.org", ...data });
});
