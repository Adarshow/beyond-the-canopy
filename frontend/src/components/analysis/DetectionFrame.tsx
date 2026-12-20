import type { Tone } from "../../lib/analysis";
import type { DetectionBox } from "../../types/cameraTrap";
import { Icon } from "../ui/Icon";

const boxColor: Record<Tone, string> = {
  primary: "border-primary",
  novel: "border-lime-highlight",
  warning: "border-warning",
  muted: "border-on-surface-variant",
};

interface DetectionFrameProps {
  image?: string;
  alt: string;
  boxes: DetectionBox[];
  showBoxes: boolean;
}

/** Boxes are positioned in frame fractions, so the image keeps its own aspect ratio instead of being cropped. */
export function DetectionFrame({ image, alt, boxes, showBoxes }: DetectionFrameProps) {
  return (
    <div className="relative rounded overflow-hidden border border-outline bg-surface-container-low h-96 flex items-center justify-center">
      {image ? (
        <div className="relative">
          <img src={image} alt={alt} className="block max-h-96 max-w-full w-auto h-auto" />
          {showBoxes &&
            boxes.map((box) => (
              <div
                key={box.id}
                className={`absolute border-[2.5px] rounded ${boxColor[box.tone]} pointer-events-none`}
                style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.width * 100}%`, height: `${box.height * 100}%` }}
              >
                <span
                  className={`absolute left-[-2.5px] ${box.y < 0.08 ? "top-0" : "bottom-full mb-0.5"} whitespace-nowrap px-gutter-sm py-0.5 rounded-sm bg-surface-forest border ${boxColor[box.tone]} font-mono text-[11px] leading-4 text-on-surface`}
                >
                  {box.label}
                </span>
              </div>
            ))}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-gutter-sm text-on-surface-variant">
          <Icon name="no_photography" className="text-display-lg" />
          <span className="font-body text-body-sm">No frame image available</span>
        </div>
      )}
    </div>
  );
}
