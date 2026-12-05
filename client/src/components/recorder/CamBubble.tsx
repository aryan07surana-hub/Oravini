import { useEffect, useRef } from "react";

export type CamShape = "circle" | "rounded" | "square" | "full";
export type CamSize = "sm" | "md" | "lg";

const GOLD = "#2e78ef";

/**
 * Draggable live camera bubble shown while recording (Loom-style).
 * Shapes: circle, rounded square, square, full-width strip.
 * Mirror flips the preview horizontally (matches what gets recorded).
 */
export default function CamBubble({
  videoRef, position, onPositionChange, size, shape, mirror, dragging, setDragging,
}: {
  videoRef: React.RefObject<HTMLVideoElement>;
  position: { x: number; y: number };
  onPositionChange: (p: { x: number; y: number }) => void;
  size: CamSize;
  shape: CamShape;
  mirror?: boolean;
  dragging: boolean;
  setDragging: (d: boolean) => void;
}) {
  const sizeMap = { sm: 120, md: 168, lg: 220 };
  const px = sizeMap[size];
  const dragOffsetRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
    dragOffsetRef.current = {
      dx: e.clientX - (rect.left + rect.width / 2),
      dy: e.clientY - (rect.top + rect.height / 2),
    };
    setDragging(true);
  };

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => {
      const cx = e.clientX - dragOffsetRef.current.dx;
      const cy = e.clientY - dragOffsetRef.current.dy;
      onPositionChange({
        x: Math.max(0.05, Math.min(0.95, cx / window.innerWidth)),
        y: Math.max(0.05, Math.min(0.95, cy / window.innerHeight)),
      });
    };
    const onUp = () => setDragging(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
  }, [dragging, onPositionChange, setDragging]);

  const borderRadius = shape === "circle" ? "50%" : shape === "rounded" ? "18%" : shape === "square" ? "4px" : "12px 12px 0 0";

  // Full-width strip pins to the bottom of the window; drag moves it vertically.
  const style: React.CSSProperties = shape === "full"
    ? {
        left: 0, right: 0, bottom: 0, width: "100%", height: Math.round(px * 0.75),
        borderRadius,
        border: "none",
        borderTop: `3px solid ${GOLD}`,
        boxShadow: `0 -8px 32px rgba(0,0,0,0.5)`,
        cursor: dragging ? "grabbing" : "grab",
      }
    : {
        left: position.x * window.innerWidth - px / 2,
        top: position.y * window.innerHeight - px / 2,
        width: px, height: px,
        borderRadius,
        border: `3px solid ${GOLD}`,
        boxShadow: `0 8px 32px rgba(0,0,0,0.5), 0 0 0 ${dragging ? "4px" : "0px"} ${GOLD}55`,
        cursor: dragging ? "grabbing" : "grab",
        transition: dragging ? "none" : "box-shadow 0.2s",
      };

  return (
    <div
      onMouseDown={handleMouseDown}
      className="fixed z-[9995] overflow-hidden shadow-2xl select-none"
      style={style}>
      <video
        ref={videoRef}
        autoPlay muted playsInline
        className="w-full h-full object-cover pointer-events-none"
        style={mirror ? { transform: "scaleX(-1)" } : undefined}
      />
      {shape !== "full" && (
        <div className="absolute top-1.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full text-[9px] font-semibold pointer-events-none"
          style={{ background: "rgba(0,0,0,0.6)", color: "#fff", opacity: dragging ? 1 : 0.7 }}>
          {dragging ? "DRAGGING" : "DRAG ME"}
        </div>
      )}
    </div>
  );
}
