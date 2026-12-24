"use client";
import { useEffect, useRef } from "react";
import QRCode from "qrcode";
import { Button, Dialog, DialogContent } from "@datacrusade1999/riso-tape/react";

// Shows a freshly made peer config once. The parent drops the config from its
// state in onClose, so closing this is the last place the private key lives.
export function NewPeerConfig({ config, filename, onClose }: { config: string; filename: string; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className="tool-dialog"
        data-theme="light"
        title="New device config"
        description="This is the only time this key is shown."
        // The key can't be shown again, so only the Close button closes this.
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
        footer={
          <>
            <Button onClick={onClose}>Close</Button>
            <Download config={config} filename={filename} />
          </>
        }
      >
        <QrCode config={config} />
        <p>
          Scan it on the phone, or download the .conf and import it in the WireGuard app, then delete the file.
        </p>
      </DialogContent>
    </Dialog>
  );
}

// These two are components because the dialog adds its content after the first
// render, so an effect in the dialog itself would run before they exist.

function QrCode({ config }: { config: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) void QRCode.toCanvas(ref.current, config, { errorCorrectionLevel: "M" }).catch(() => {});
  }, [config]);
  return <canvas ref={ref} role="img" aria-label="WireGuard config QR code" className="mx-auto max-w-full" />;
}

function Download({ config, filename }: { config: string; filename: string }) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([config], { type: "text/plain" }));
    if (ref.current) ref.current.href = url;
    return () => URL.revokeObjectURL(url);
  }, [config]);
  return (
    <Button asChild variant="primary">
      <a ref={ref} download={filename}>Download .conf</a>
    </Button>
  );
}
