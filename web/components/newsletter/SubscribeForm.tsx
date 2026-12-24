import { Button, TextField } from "@datacrusade1999/riso-tape/react";

const BUTTONDOWN_USERNAME = "DataCrusade1999";

export function SubscribeForm({
  variant = "page",
}: {
  variant?: "page" | "rail";
}) {
  return (
    <form
      aria-label="Subscribe to the newsletter"
      method="post"
      action={`https://buttondown.com/api/emails/embed-subscribe/${BUTTONDOWN_USERNAME}`}
      target="_blank"
      className={
        variant === "rail"
          ? "mt-6 grid gap-4 border-t border-line pt-5"
          : "mt-16 flex max-w-xl flex-wrap items-end gap-4"
      }
    >
      <TextField
        label="Get new issues by email"
        type="email"
        name="email"
        placeholder="you@example.com"
        autoComplete="email"
        required
        className="min-w-0 flex-[1_1_16rem]"
        inputClassName="bg-transparent"
      />
      <Button type="submit" variant="primary">
        Subscribe
      </Button>
    </form>
  );
}
