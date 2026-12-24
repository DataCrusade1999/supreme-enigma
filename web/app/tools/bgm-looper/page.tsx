"use client";
import NextLink from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Chip, Link, ProgressBar, StatusBadge } from "@datacrusade1999/riso-tape/react";
import { Band, Fact, Facts, Section } from "../../../components/tools/Band";
import { DropZone } from "../../../components/tools/DropZone";
import { ToolBanner } from "../../../components/tools/ToolBanner";
import { ToolFrame } from "../../../components/tools/ToolFrame";
import { ACCESS_EMAIL, requestAccessHref } from "../../../lib/authz/access-request";
import { decodePeaks } from "../../../lib/decode-audio";
import type { LoopResult } from "../../../lib/looper";
import { canRetry, errorText, isRefusal } from "../../../lib/refusals";

type Status = "idle" | "decoding" | "uploading" | "processing" | "done" | "error";

// The four steps the page can honestly report. Server-side work is one opaque
// Lambda invoke, so "processing" is a single step rather than a fake sub-progress.
const STEPS = [
  {
    id: "decoding",
    title: "Read in your browser",
    detail: "Decoded to peaks locally. The bars are this file, not a stand-in.",
  },
  {
    id: "uploading",
    title: "Upload",
    detail: "Straight to S3 with a presigned URL. It never passes through the page's server.",
  },
  {
    id: "processing",
    title: "Loop, crossfade, normalize",
    detail: "Beat-aligned loop point, 50 ms equal-power fade across the seam, −14 LUFS out.",
  },
] as const;

/** What the page says while each step runs. */
const RUNNING: Partial<Record<Status, string>> = {
  decoding: "Reading the waveform",
  uploading: "Uploading",
  processing: "Looping the track",
};

const STEP_ORDER: Status[] = ["decoding", "uploading", "processing", "done"];

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function Waveform({
  peaks,
  progress,
  onClick,
}: {
  peaks: number[];
  progress: number;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
}) {
  return (
    <div className="tool-wave" data-seek={onClick ? true : undefined} onClick={onClick}>
      {peaks.map((peak, i) => (
        <span
          key={i}
          data-bar
          data-played={i < progress * peaks.length || undefined}
          // A silent bar still gets a 2px rest line, so the waveform reads as a
          // track rather than as an empty box.
          style={{ height: `max(2px, ${Math.round(peak * 100)}%)` }}
        />
      ))}
    </div>
  );
}

export default function Home() {
  const [status, setStatus] = useState<Status>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [result, setResult] = useState<LoopResult | null>(null);
  // A message, or the code of a refusal.
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [expiresIn, setExpiresIn] = useState<number | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  const handleFile = useCallback(async (picked: File) => {
    setFile(picked);
    setError(null);
    setResult(null);
    setExpiresIn(null);
    setPlaying(false);
    setProgress(0);

    // Cleared before the await, not after: decoding a large file takes long
    // enough that the previous track's bars would otherwise sit under the new
    // file's name, presented as if they were it.
    setPeaks([]);

    setStatus("decoding");
    const localPeaks = await decodePeaks(picked);
    setPeaks(localPeaks ?? []);

    try {
      setStatus("uploading");
      const urlRes = await fetch("/api/looper/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: picked.name,
          contentType: picked.type,
          size: picked.size,
        }),
      });
      // The route rejects an oversized or malformed request with 413/400 and no
      // uploadUrl. Without this check that surfaces as a generic failure later,
      // or a PUT to undefined, instead of the reason the file was refused.
      if (!urlRes.ok) {
        const { error } = await urlRes.json().catch(() => ({ error: null }));
        throw new Error(
          urlRes.status === 413
            ? "That file is over the 50 MB limit."
            : (error ?? "Could not start the upload."),
        );
      }
      const { key, uploadUrl } = await urlRes.json();

      const put = await fetch(uploadUrl, {
        method: "PUT",
        body: picked,
        headers: { "Content-Type": picked.type },
      });
      // Processing uses up one of a member's grants, so it must not start
      // without a file.
      if (!put.ok) throw new Error("The upload was rejected by storage.");

      setStatus("processing");
      const processRes = await fetch("/api/looper/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key }),
      });
      if (!processRes.ok) {
        const { error } = await processRes.json().catch(() => ({ error: null }));
        throw new Error(isRefusal(error) ? error : "Processing failed");
      }
      const loop: LoopResult = await processRes.json();

      setResult(loop);
      if (loop.peaks.length > 0) setPeaks(loop.peaks);
      setStatus("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
      setStatus("error");
    }
  }, []);

  // The played bars follow real playback rather than a fixed animation, so they
  // always end where the track actually is.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !playing) return;

    let frame = 0;
    const tick = () => {
      if (audio.duration > 0) setProgress(audio.currentTime / audio.duration);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  useEffect(() => {
    if (!result) return;
    const expiry = new Date(result.expiresAt).getTime();
    const update = () => setExpiresIn(Math.max(0, Math.round((expiry - Date.now()) / 1000)));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [result]);

  const busy = status === "decoding" || status === "uploading" || status === "processing";
  const stepIndex = STEP_ORDER.indexOf(status);
  // The pipeline's figure when it sent one, the element's own otherwise.
  const playerDuration = result?.durationSec || duration;

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      // play() rejects on an expired presigned link, among other things — the
      // transport must not flip to Pause over silence.
      audio.play().then(
        () => setPlaying(true),
        () => setPlaying(false),
      );
    } else {
      audio.pause();
      setPlaying(false);
    }
  }

  function seek(e: React.MouseEvent<HTMLDivElement>) {
    const audio = audioRef.current;
    if (!audio || !audio.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    audio.currentTime = ratio * audio.duration;
    setProgress(ratio);
  }

  return (
    <ToolFrame tool="bgm-looper">
      <ToolBanner
        tool="bgm-looper"
        title="BGM Looper"
        lead={
          status === "idle"
            ? "Upload a background-music track and get back a seamlessly looping, loudness-normalized version: beat-aligned loop point, equal-power crossfade, computed by a Python DSP pipeline on AWS Lambda."
            : undefined
        }
      />

      <Band>
        <div className="flex flex-col gap-5">
          {file && status !== "idle" && (
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
              <h2 className="tool-file-name">{file.name}</h2>
              {result?.hasMetadata && (
                <p>
                  {formatTime(result.durationSec)}, {(result.sampleRate / 1000).toFixed(1)} kHz
                  {result.channels === 2 ? " stereo" : " mono"}
                </p>
              )}
            </div>
          )}

          {peaks.length > 0 && status !== "idle" && (
            <Waveform
              peaks={peaks}
              progress={status === "done" ? progress : 0}
              onClick={status === "done" ? seek : undefined}
            />
          )}

          {busy && (
            <>
              <ProgressBar
                value={Math.round(((stepIndex + 1) / STEPS.length) * 100)}
                label={`${RUNNING[status]}, step ${stepIndex + 1} of ${STEPS.length}`}
              />
              <p className="tool-note max-w-[60ch]">
                {status === "decoding"
                  ? "Decoded in your browser to draw this. Nothing has been uploaded yet."
                  : "This runs on a Lambda that cold-starts occasionally, so a first run can take a few seconds longer than the rest. You can leave the tab open."}
              </p>
            </>
          )}

          {status === "done" && result && (
            <>
              {/* Hidden native element: it is the actual player, driven by the
                * button below so the controls match the rest of the page. */}
              <audio
                ref={audioRef}
                src={result.downloadUrl}
                loop
                className="hidden"
                onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
              />
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <Button onClick={togglePlay}>{playing ? "Pause" : "Play"}</Button>
                <p className="tabular-nums">
                  {formatTime(progress * playerDuration)} / {formatTime(playerDuration)}
                </p>
                <StatusBadge status="live" label="Looping" size="chip" />
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-4">
                <Button asChild variant="primary">
                  <a href={result.downloadUrl} download>
                    Download the loop
                  </a>
                </Button>
                <Button onClick={() => inputRef.current?.click()}>Loop another track</Button>
              </div>

              <p className="tool-note">
                {expiresIn === 0
                  ? "This download link has expired. Loop the track again for a fresh one."
                  : `This download link expires in ${formatTime(expiresIn ?? 0)}.`}{" "}
                The file itself is deleted within 24 hours.
              </p>
            </>
          )}

          {status === "error" && (
            <>
              <div role="alert" className="flex flex-col gap-2">
                <p className="tool-error">{errorText(error)}</p>
                {canRetry(error) ? (
                  <p className="max-w-[60ch]">
                    No loop came back. Your file is still on this page, so try it again or pick
                    a different one. Anything that reached the bucket is deleted within 24
                    hours either way.
                  </p>
                ) : error === "unauthorized" ? (
                  <p>
                    <Link inline asChild>
                      <NextLink href="/login?next=/tools/bgm-looper">Sign in</NextLink>
                    </Link>
                  </p>
                ) : (
                  <p>
                    To ask for more, write to{" "}
                    <Link inline href={requestAccessHref("Access request: BGM Looper looper:process")}>
                      {ACCESS_EMAIL}
                    </Link>
                    .
                  </p>
                )}
              </div>
              {canRetry(error) && (
                <div className="flex flex-wrap items-center gap-4">
                  <Button variant="primary" onClick={() => file && handleFile(file)}>
                    Try this file again
                  </Button>
                  <Button onClick={() => inputRef.current?.click()}>Choose a different file</Button>
                </div>
              )}
            </>
          )}

          {(status === "idle" || status === "error") && (
            <DropZone data-testid="drop-zone" onFile={handleFile}>
              <h2 className="tool-heading">Drop a track here</h2>
              <p>WAV, MP3, FLAC or M4A, one file at a time</p>
              <Button
                variant={status === "idle" ? "primary" : "secondary"}
                onClick={() => inputRef.current?.click()}
              >
                Choose a file
              </Button>
            </DropZone>
          )}

          <label htmlFor="bgm-file" className="sr-only">
            Choose a BGM file
          </label>
          {/* Off the tab order: the buttons open it, and it has no look of its
            * own to show the focus. */}
          <input
            id="bgm-file"
            ref={inputRef}
            type="file"
            accept="audio/*"
            disabled={busy}
            tabIndex={-1}
            className="sr-only"
            onChange={(e) => {
              const picked = e.target.files?.[0];
              // Cleared so picking the SAME track again still fires change —
              // otherwise "Loop another track" is dead for the one file you
              // most want to re-run once its download link has expired.
              e.target.value = "";
              if (picked) handleFile(picked);
            }}
          />

          {status === "idle" && (
            <p className="tool-note">
              Your upload and the looped result are deleted within 24 hours. Download links
              stay live for five minutes.
            </p>
          )}
        </div>
      </Band>

      {status === "done" && result?.hasMetadata ? (
        <Band>
          <Section label="What the pipeline decided">
            <Facts>
              <Fact name="Cut from">
                {result.loopStartSec === null || result.loopEndSec === null
                  ? "whole track"
                  : `${formatTime(result.loopStartSec)} to ${formatTime(result.loopEndSec)}`}
              </Fact>
              <Fact name="Tempo used">
                {result.tempoBpm === null ? "no beat grid found" : `${result.tempoBpm} BPM`}
              </Fact>
              <Fact name="Crossfade">{`${result.crossfadeMs} ms equal-power`}</Fact>
              <Fact name="Output level">{`−${Math.abs(result.targetLufs)} LUFS`}</Fact>
            </Facts>
            <p className="tool-note max-w-[60ch]">
              All four come back from the pipeline with the peak data that drew the waveform.
              The bars are the file you are about to download.
            </p>
          </Section>
        </Band>
      ) : (
        <Band>
          <Section label="What happens to your file">
            <ol className="grid gap-x-10 gap-y-8 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <li
                  key={step.id}
                  aria-current={i === stepIndex ? "step" : undefined}
                  className="flex flex-col items-start gap-2"
                >
                  <div className="flex items-center gap-3">
                    <span className="tool-step-number">{i + 1}</span>
                    {i === stepIndex ? <Chip>Running</Chip> : null}
                    {i < stepIndex ? <Chip tone="outline">Done</Chip> : null}
                  </div>
                  <h3 className="text-xl font-bold">{step.title}</h3>
                  <p>{step.detail}</p>
                </li>
              ))}
            </ol>
          </Section>
        </Band>
      )}
    </ToolFrame>
  );
}
