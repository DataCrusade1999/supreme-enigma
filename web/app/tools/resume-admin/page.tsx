"use client";
import { useRef, useState } from "react";
import NextLink from "next/link";
import { Button, Link, StatusBadge, TextArea } from "@datacrusade1999/riso-tape/react";
import { Band, Section } from "../../../components/tools/Band";
import { DropZone } from "../../../components/tools/DropZone";
import { ErrorText } from "../../../components/tools/ErrorText";
import { ToolBanner } from "../../../components/tools/ToolBanner";
import { ToolFrame } from "../../../components/tools/ToolFrame";
import { isRefusal } from "../../../lib/refusals";
import { resumeSchema } from "../../../lib/resume-schema";

type Status = "idle" | "uploading" | "extracting" | "review" | "publishing" | "done" | "error";

export default function ResumeAdminPage() {
  const [status, setStatus] = useState<Status>("idle");
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [wasRead, setWasRead] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [json, setJson] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [schemaError, setSchemaError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Validated as you type against the same schema the server enforces, so a
  // typo is caught before Publish rather than by a 422.
  function onJsonChange(next: string) {
    setJson(next);
    try {
      const parsed = resumeSchema.safeParse(JSON.parse(next));
      setSchemaError(parsed.success ? null : parsed.error.issues[0].message);
    } catch {
      setSchemaError("Not valid JSON");
    }
  }

  async function handleFile(file: File) {
    // Before anything is cleared: a dropped file skips the picker's filter, and
    // the wrong kind isn't a wish to abandon the draft in the editor.
    if (file.type !== "application/pdf") {
      setFileError("That file isn't a PDF.");
      return;
    }
    setFileError(null);
    setWasRead(false);
    setFileName(file.name);
    setError(null);
    // Cleared before the presign rather than after it. `draftId` advances to the
    // new draft the moment the presign returns, so anything still in the editor
    // belongs to a draft the operator has moved on from — and a settled failure
    // after that point (a 502 from extract, say) re-enables the buttons with the
    // previous draft's JSON under the new draft's id. Choosing a new file is an
    // explicit abandon of the old one, so dropping its edits is the intent.
    setJson("");
    setSchemaError(null);
    setDraftId(null);
    try {
      setStatus("uploading");
      const urlRes = await fetch("/api/resume/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contentType: file.type, size: file.size }),
      });
      if (!urlRes.ok) {
        const { error: message } = await urlRes.json().catch(() => ({ error: null }));
        throw new Error(
          urlRes.status === 413
            ? "That PDF is over the 5 MB limit."
            : typeof message === "string" ? message : "Could not start the upload.",
        );
      }
      const { draftId: id, uploadUrl } = await urlRes.json();
      // Recorded as soon as it exists, not after extraction succeeds. The PDF
      // is in S3 from the PUT below onward; losing its id would mean
      // re-uploading and paying for another extraction just to retry.
      setDraftId(id);

      const put = await fetch(uploadUrl, {
        method: "PUT",
        body: file,
        headers: { "Content-Type": file.type },
      });
      if (!put.ok) throw new Error("The upload was rejected by storage.");

      setStatus("extracting");
      const extractRes = await fetch("/api/resume/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draftId: id }),
      });
      const extracted = await extractRes.json().catch(() => ({}));

      if (!extractRes.ok || !extracted.resume) {
        // A 422 means the model replied but the result failed the schema. The
        // route returns what it actually got as `raw`; putting that in the
        // editor lets the owner fix it by hand instead of re-extracting.
        if (extractRes.status === 422 && extracted.raw) {
          setJson(JSON.stringify(extracted.raw, null, 2));
          onJsonChange(JSON.stringify(extracted.raw, null, 2));
          setError("The extraction did not match the schema. Correct it below.");
          setWasRead(true);
          setStatus("review");
          return;
        }
        throw new Error(typeof extracted.error === "string" ? extracted.error : "Extraction failed.");
      }

      setJson(JSON.stringify(extracted.resume, null, 2));
      setSchemaError(null);
      setWasRead(true);
      setStatus("review");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
      setStatus("error");
    }
  }

  // Returns whether the save landed. Publish depends on this answer: if the
  // draft PUT fails and publish runs anyway, the publish route promotes
  // whatever JSON is already in S3 — the pre-correction extraction — while the
  // UI reports success, silently discarding the owner's edits.
  async function save(): Promise<boolean> {
    // `busy` disables both buttons while this runs, so a throw escaping here
    // would leave them disabled and the status stuck on the in-flight text with
    // no way back but a reload — the same wedge the empty-editor guard above
    // exists to prevent. handleFile already wraps its fetches for this reason.
    let res: Response;
    try {
      res = await fetch("/api/resume/draft", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draftId, resume: JSON.parse(json) }),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error while saving.");
      setStatus("error");
      return false;
    }
    if (!res.ok) {
      const { error: message } = await res.json().catch(() => ({ error: null }));
      setError(isRefusal(message) ? message : "The server rejected those corrections.");
      setStatus("error");
      return false;
    }
    return true;
  }

  async function publish() {
    setStatus("publishing");
    // Stop here on a failed save — save() has already set the error state.
    if (!(await save())) return;

    let res: Response;
    try {
      res = await fetch("/api/resume/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draftId }),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error while publishing.");
      setStatus("error");
      return;
    }
    if (!res.ok) {
      const { error: message } = await res.json().catch(() => ({ error: null }));
      setError(typeof message === "string" ? message : "Publishing failed.");
      setStatus("error");
      return;
    }
    setStatus("done");
  }

  // Anything in flight that makes the draftId and the editor's contents
  // disagree, or that a second write would race. Deliberately not "error":
  // a failed publish is retried from this same page with the same draft, and
  // the publish route's half-finished path explicitly asks for that retry.
  // Staleness after a failed upload is handled at the source, in handleFile.
  const busy = status === "uploading" || status === "extracting" || status === "publishing";

  // draftId is set as soon as the presign returns, so the second section also
  // renders after a failed upload or extraction — with an empty editor and no
  // schemaError yet. Gating on the editor's contents too keeps both actions off
  // until there is something to act on; without it, save() reaches JSON.parse("")
  // inside an async onClick and the page sticks on "Publishing…" forever.
  //
  // `busy` covers the other half: uploading a second PDF sets draftId to the new
  // draft immediately, while the editor still holds the previous one's JSON until
  // extraction returns. Acting in that window would write the old content under
  // the new id.
  const empty = json.trim().length === 0;
  const locked = Boolean(schemaError) || empty || busy;

  // Said where the reader is: beside the file until something has been read out
  // of it, in the second section after that.
  const problem = error ? (
    <p role="alert" className="tool-error">
      <ErrorText error={error} />
    </p>
  ) : null;

  return (
    <ToolFrame tool="resume-admin">
      <ToolBanner
        tool="resume-admin"
        title="Resume admin"
        lead="Upload a PDF, check what was read out of it, then publish. The PDF and the extracted JSON both go live; the previous pair is archived."
      />

      <Band>
        <Section label="1. Upload">
          <DropZone row disabled={busy} onFile={handleFile}>
            <p className="tool-file-name">{fileName ?? "No PDF yet"}</p>
            {status === "uploading" && <span>Uploading…</span>}
            {status === "extracting" && <span>Reading the PDF…</span>}
            {empty && problem}
            {wasRead && status !== "done" && <StatusBadge status="live" label="Read, check it" size="chip" />}
            {fileError && (
              <p role="alert" className="tool-error">
                {fileError}
              </p>
            )}
            <Button
              variant={fileName ? "secondary" : "primary"}
              disabled={busy}
              onClick={() => inputRef.current?.click()}
            >
              {fileName ? "Choose another PDF" : "Choose a PDF"}
            </Button>
            <label htmlFor="resume-file" className="sr-only">
              Resume PDF
            </label>
            {/* Off the tab order: the button opens it, and it has no look of its
              * own to show the focus. */}
            <input
              id="resume-file"
              ref={inputRef}
              type="file"
              accept="application/pdf"
              disabled={busy}
              tabIndex={-1}
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                // Or picking the same file again, after another was dropped, does nothing.
                e.target.value = "";
                if (file) handleFile(file);
              }}
            />
          </DropZone>
        </Section>
      </Band>

      {status !== "idle" && draftId && (
        <Band>
          <Section
            label="2. Check and publish"
            aside={
              <Link asChild>
                <NextLink href={`/tools/resume-admin/preview/${draftId}`}>Preview the page</NextLink>
              </Link>
            }
          >
            {status === "review" && !empty ? problem : null}
            <TextArea
              label="Extracted content"
              helper="Fix anything the PDF reader got wrong."
              error={schemaError ?? undefined}
              value={json}
              onChange={(e) => onJsonChange(e.target.value)}
              spellCheck={false}
              rows={20}
              textAreaClassName="tool-code"
            />
            <div className="flex flex-wrap items-center gap-4">
              <Button variant="primary" onClick={publish} disabled={locked}>
                Publish
              </Button>
              <Button onClick={save} disabled={locked}>
                Save draft
              </Button>
              {status === "publishing" && <span>Publishing…</span>}
              {status === "done" && <StatusBadge status="live" label="Published" size="chip" />}
              {status === "error" && !empty ? problem : null}
            </div>
          </Section>
        </Band>
      )}
    </ToolFrame>
  );
}
