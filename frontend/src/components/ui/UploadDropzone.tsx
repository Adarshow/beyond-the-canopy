import { useId, useRef, useState, type DragEvent } from "react";
import { Icon } from "./Icon";

interface UploadDropzoneProps {
  accept: string;
  onFiles: (files: File[]) => void;
  title: string;
  hint: string;
  icon?: string;
  multiple?: boolean;
  disabled?: boolean;
  variant?: "compact" | "hero";
  browseLabel?: string;
}

export function UploadDropzone({
  accept,
  onFiles,
  title,
  hint,
  icon = "upload",
  multiple = false,
  disabled = false,
  variant = "compact",
  browseLabel = "Browse",
}: UploadDropzoneProps) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const hintId = useId();

  const take = (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (files.length > 0) onFiles(multiple ? files : files.slice(0, 1));
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    if (!disabled) take(event.dataTransfer.files);
  };

  const hero = variant === "hero";
  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={`border border-dashed rounded-lg bg-gradient-to-br from-surface-container-high/40 to-surface-container-low flex items-center justify-between transition-colors duration-state-change ${
        dragging ? "border-primary bg-surface-forest/40" : "border-outline hover:border-primary"
      } ${hero ? "p-6 flex-col sm:flex-row gap-gutter-lg" : "p-gutter-md gap-gutter-md"} ${disabled ? "opacity-60" : ""}`}
    >
      <div className={`flex items-center ${hero ? "gap-gutter-md" : "gap-gutter-sm"}`}>
        {hero ? (
          <div className="w-12 h-12 rounded-xl bg-primary/10 border border-primary/15 flex items-center justify-center shrink-0">
            <Icon name={icon} className="text-headline-md text-primary" />
          </div>
        ) : (
          <Icon name={icon} className="text-headline-md text-primary" />
        )}
        <div className={`flex flex-col ${hero ? "gap-gutter-xs" : ""}`}>
          <span className={hero ? "font-headline text-headline-sm text-on-surface" : "font-label text-label-md text-on-surface"}>{title}</span>
          <span id={hintId} className="font-body text-body-sm text-on-surface-variant">
            {hint}
          </span>
        </div>
      </div>
      <button
        type="button"
        disabled={disabled}
        aria-describedby={hintId}
        onClick={() => input.current?.click()}
        className={
          hero
            ? "shrink-0 inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-surface-container border border-outline text-on-surface hover:bg-surface-container-high font-label transition-colors duration-state-change disabled:cursor-not-allowed"
            : "shrink-0 px-gutter-md py-1.5 rounded bg-surface-container border border-outline text-label-sm font-label text-on-surface hover:bg-surface-container-high disabled:cursor-not-allowed"
        }
      >
        {hero && <Icon name="folder" className="text-headline-sm text-primary" />}
        <span className={hero ? "text-label-md" : undefined}>{browseLabel}</span>
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          take(event.target.files);
          event.target.value = "";
        }}
      />
    </div>
  );
}
