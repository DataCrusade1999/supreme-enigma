import type { ComponentProps, ReactNode } from "react";

/** A dashed box that takes one dropped file. Its button opens the file picker. */
export function DropZone({
  onFile,
  disabled = false,
  row = false,
  children,
  ...rest
}: {
  onFile: (file: File) => void;
  disabled?: boolean;
  /** Its parts beside each other. */
  row?: boolean;
  children: ReactNode;
} & ComponentProps<"div">) {
  return (
    <div
      {...rest}
      className="tool-drop"
      data-row={row || undefined}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        // Even when it takes nothing: the browser would open the file instead.
        e.preventDefault();
        const dropped = e.dataTransfer.files?.[0];
        if (dropped && !disabled) onFile(dropped);
      }}
    >
      {children}
    </div>
  );
}
