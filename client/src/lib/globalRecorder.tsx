import { getCameraStream, cameraErrorMessage } from "@/lib/cameraAccess";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import CamBubble, { type CamShape, type CamSize } from "@/components/recorder/CamBubble";
import { Pause, Play, Square, Mic, MicOff, Circle, Square as SquareIcon, RectangleHorizontal, FlipHorizontal2, Minus } from "lucide-react";

export type RecMode = "screen" | "screen_cam" | "cam_only";

const GOLD = "#2e78ef";

interface GlobalRecorderApi {
  phase: "idle" | "countdown" | "recording" | "paused";
  time: number;
  mode: RecMode;
  micOn: boolean;
  camShape: CamShape;
  camSize: CamSize;
  camMirror: boolean;
  setCamShape: (s: CamShape) => void;
  setCamSize: (s: CamSize) => void;
  setCamMirror: (m: boolean) => void;
  start: (mode: RecMode, micOn: boolean) => Promise<void>;
  togglePause: () => void;
  toggleMic: () => void;
  stop: () => void;
}

const GlobalRecorderContext = createContext<GlobalRecorderApi | null>(null);

export function useGlobalRecorder() {
  const ctx = useContext(GlobalRecorderContext);
  if (!ctx) throw new Error("useGlobalRecorder must be used inside GlobalRecorderProvider");
  return ctx;
}

function fmtTime(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Global, Loom-style recorder: start from the sidebar popover anywhere in the
 * app, floating bar while recording, and the moment recording stops a share
 * link is created and copied while the upload finishes in the background.
 */
export function GlobalRecorderProvider({ children }: { children: React.ReactNode }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [phase, setPhase] = useState<"idle" | "countdown" | "recording" | "paused">("idle");
  const [countdown, setCountdown] = useState(3);
  const [time, setTime] = useState(0);
  const [mode, setMode] = useState<RecMode>("screen");
  const [micOn, setMicOn] = useState(true);
  const [camShape, setCamShape] = useState<CamShape>("circle");
  const [camSize, setCamSize] = useState<CamSize>("md");
  const [camMirror, setCamMirror] = useState(false);
  const [camPosition, setCamPosition] = useState({ x: 0.97, y: 0.97 });
  const [draggingCam, setDraggingCam] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamsRef = useRef<MediaStream[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const animRef = useRef<number | null>(null);
  const liveCamRef = useRef<HTMLVideoElement>(null);
  const camStreamRef = useRef<MediaStream | null>(null);

  // Settings the render loop reads every frame (switchable mid-recording)
  const camShapeRef = useRef(camShape); camShapeRef.current = camShape;
  const camSizeRef = useRef(camSize); camSizeRef.current = camSize;
  const camMirrorRef = useRef(camMirror); camMirrorRef.current = camMirror;
  const camPositionRef = useRef(camPosition); camPositionRef.current = camPosition;
  const modeRef = useRef(mode); modeRef.current = mode;

  const cleanup = useCallback(() => {
    if (animRef.current) { cancelAnimationFrame(animRef.current); animRef.current = null; }
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    streamsRef.current.forEach((s) => s.getTracks().forEach((t) => { try { t.stop(); } catch {} }));
    streamsRef.current = [];
    camStreamRef.current = null;
  }, []);

  const actuallyStart = useCallback(async (chosenMode: RecMode, mic: boolean) => {
    const streams: MediaStream[] = [];
    try {
      let screenStream: MediaStream | null = null;
      let camStream: MediaStream | null = null;

      if (chosenMode !== "cam_only") {
        screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: 30 } as MediaTrackConstraints,
          audio: false,
        });
        streams.push(screenStream);
      }
      if (chosenMode !== "screen") {
        try {
          camStream = await getCameraStream({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
          streams.push(camStream);
          camStreamRef.current = camStream;
          if (liveCamRef.current) {
            liveCamRef.current.srcObject = camStream;
            liveCamRef.current.play().catch(() => {});
          }
        } catch (camErr: any) {
          if (chosenMode === "screen_cam" && screenStream) {
            // Screen is already shared: keep going without the camera instead of failing the whole recording.
            toast({ title: "Camera unavailable, recording screen only", description: cameraErrorMessage(camErr) });
            camStream = null;
          } else {
            throw camErr;
          }
        }
      }
      let micStream: MediaStream | null = null;
      if (mic) {
        try {
          micStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
          streams.push(micStream);
        } catch {
          toast({ title: "Mic unavailable", description: "Recording without microphone audio." });
        }
      }

      // Browser "Stop sharing" button ends the screen track → stop the recording.
      screenStream?.getVideoTracks()[0]?.addEventListener("ended", () => stopRef.current());

      let recordStream: MediaStream;
      if (chosenMode === "screen") {
        recordStream = screenStream!;
        micStream?.getAudioTracks().forEach((t) => recordStream.addTrack(t));
      } else {
        // Canvas composition for screen_cam (screen + bubble) and cam_only (cover-fit cam)
        const srcSettings = (chosenMode === "cam_only" ? camStream! : screenStream!).getVideoTracks()[0].getSettings();
        const sw = srcSettings.width || 1920;
        const sh = srcSettings.height || 1080;
        const aspect = sw / sh;
        let outW = 1920, outH = 1080;
        if (aspect >= 16 / 9) outH = Math.round(outW / aspect);
        else outW = Math.round(outH * aspect);
        outW -= outW % 2; outH -= outH % 2;

        const screenVid = document.createElement("video");
        screenVid.muted = true; screenVid.playsInline = true;
        if (screenStream) { screenVid.srcObject = screenStream; await screenVid.play().catch(() => {}); }
        const camVid = document.createElement("video");
        camVid.muted = true; camVid.playsInline = true;
        if (camStream) { camVid.srcObject = camStream; await camVid.play().catch(() => {}); }

        const canvas = document.createElement("canvas");
        canvas.width = outW; canvas.height = outH;
        const ctx = canvas.getContext("2d", { alpha: false });
        if (!ctx) throw new Error("Canvas unavailable");

        const drawCamInto = (bx: number, by: number, bw: number, bh: number) => {
          if (!camVid || camVid.readyState < 2) return;
          const camAspect = (camVid.videoWidth || 16) / (camVid.videoHeight || 9);
          const boxAspect = bw / bh;
          let cw = camVid.videoWidth, ch = camVid.videoHeight, cx = 0, cy = 0;
          if (camAspect > boxAspect) { cw = ch * boxAspect; cx = (camVid.videoWidth - cw) / 2; }
          else { ch = cw / boxAspect; cy = (camVid.videoHeight - ch) / 2; }
          if (camMirrorRef.current) {
            ctx.save();
            ctx.translate(bx + bw / 2, 0);
            ctx.scale(-1, 1);
            ctx.drawImage(camVid, cx, cy, cw, ch, -bw / 2, by, bw, bh);
            ctx.restore();
          } else {
            ctx.drawImage(camVid, cx, cy, cw, ch, bx, by, bw, bh);
          }
        };

        const renderFrame = () => {
          if (modeRef.current === "cam_only") {
            ctx.fillStyle = "#000"; ctx.fillRect(0, 0, outW, outH);
            drawCamInto(0, 0, outW, outH);
          } else {
            if (screenVid.readyState >= 2) {
              const sAspect = (screenVid.videoWidth || outW) / (screenVid.videoHeight || outH);
              const oAspect = outW / outH;
              let dw = outW, dh = outH, dx = 0, dy = 0;
              if (sAspect > oAspect) { dh = outW / sAspect; dy = (outH - dh) / 2; }
              else if (sAspect < oAspect) { dw = outH * sAspect; dx = (outW - dw) / 2; }
              ctx.fillStyle = "#000"; ctx.fillRect(0, 0, outW, outH);
              ctx.drawImage(screenVid, dx, dy, dw, dh);
            } else {
              ctx.fillStyle = "#000"; ctx.fillRect(0, 0, outW, outH);
            }
            // Camera bubble
            if (camStreamRef.current && camVid.readyState >= 2) {
              const shape = camShapeRef.current;
              const sizeFrac = { sm: 0.16, md: 0.22, lg: 0.30 }[camSizeRef.current];
              if (shape === "full") {
                const bh = Math.floor(outH * (sizeFrac + 0.1));
                const by = outH - bh;
                ctx.save();
                ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 24;
                ctx.fillStyle = "#000"; ctx.fillRect(0, by, outW, bh);
                ctx.restore();
                ctx.save();
                ctx.beginPath(); ctx.rect(0, by, outW, bh); ctx.clip();
                drawCamInto(0, by, outW, bh);
                ctx.restore();
              } else {
                const bubbleSize = Math.floor(outH * sizeFrac);
                const margin = Math.floor(outH * 0.025);
                const cxB = Math.max(bubbleSize / 2 + margin, Math.min(outW - bubbleSize / 2 - margin, camPositionRef.current.x * outW));
                const cyB = Math.max(bubbleSize / 2 + margin, Math.min(outH - bubbleSize / 2 - margin, camPositionRef.current.y * outH));
                const bx = cxB - bubbleSize / 2, by = cyB - bubbleSize / 2;
                const buildPath = () => {
                  ctx.beginPath();
                  if (shape === "circle") ctx.arc(cxB, cyB, bubbleSize / 2, 0, Math.PI * 2);
                  else if (shape === "rounded") {
                    const r = bubbleSize * 0.18;
                    ctx.moveTo(bx + r, by);
                    ctx.lineTo(bx + bubbleSize - r, by); ctx.quadraticCurveTo(bx + bubbleSize, by, bx + bubbleSize, by + r);
                    ctx.lineTo(bx + bubbleSize, by + bubbleSize - r); ctx.quadraticCurveTo(bx + bubbleSize, by + bubbleSize, bx + bubbleSize - r, by + bubbleSize);
                    ctx.lineTo(bx + r, by + bubbleSize); ctx.quadraticCurveTo(bx, by + bubbleSize, bx, by + bubbleSize - r);
                    ctx.lineTo(bx, by + r); ctx.quadraticCurveTo(bx, by, bx + r, by);
                  } else ctx.rect(bx, by, bubbleSize, bubbleSize);
                  ctx.closePath();
                };
                ctx.save();
                ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = bubbleSize * 0.12; ctx.shadowOffsetY = bubbleSize * 0.04;
                ctx.fillStyle = "#000"; buildPath(); ctx.fill();
                ctx.restore();
                ctx.save();
                buildPath(); ctx.clip();
                drawCamInto(bx, by, bubbleSize, bubbleSize);
                ctx.restore();
              }
            }
          }
          animRef.current = requestAnimationFrame(renderFrame);
        };
        renderFrame();

        recordStream = canvas.captureStream(30);
        micStream?.getAudioTracks().forEach((t) => recordStream.addTrack(t));
      }

      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
        ? "video/webm;codecs=vp9,opus"
        : MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
          ? "video/webm;codecs=vp8,opus"
          : "video/webm";
      const mr = new MediaRecorder(recordStream, { mimeType, videoBitsPerSecond: 4_000_000 });
      mediaRecorderRef.current = mr;
      chunksRef.current = [];
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType });
        cleanup();
        setPhase("idle");
        instantShare(blob);
      };
      mr.start(1000);
      streamsRef.current = streams;
      setTime(0);
      timerRef.current = setInterval(() => setTime((t) => t + 1), 1000);
      setPhase("recording");
    } catch (err: any) {
      streams.forEach((s) => s.getTracks().forEach((t) => { try { t.stop(); } catch {} }));
      cleanup();
      setPhase("idle");
      if (err?.name !== "NotAllowedError") {
        toast({ title: "Could not start recording", description: cameraErrorMessage(err), variant: "destructive" });
      }
    }
  }, [cleanup, queryClient, toast]);

  const start = useCallback(async (chosenMode: RecMode, mic: boolean) => {
    if (phase !== "idle") return;
    setMode(chosenMode);
    setMicOn(mic);
    setPhase("countdown");
    setCountdown(3);
    // 3-2-1 countdown, then start
    let n = 3;
    const iv = setInterval(() => {
      n -= 1;
      if (n <= 0) {
        clearInterval(iv);
        actuallyStart(chosenMode, mic);
      } else setCountdown(n);
    }, 1000);
  }, [phase, actuallyStart]);

  const instantShare = useCallback(async (blob: Blob) => {
    let shareUrl = "";
    try {
      const res = await fetch("/api/screen-recordings/draft", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: "{}",
      });
      if (!res.ok) throw new Error("draft failed");
      const draft = await res.json();
      shareUrl = `${window.location.origin}/watch-video/${draft.id}`;
      try {
        await navigator.clipboard.writeText(shareUrl);
        toast({ title: "Link copied!", description: "Share it now — your video keeps uploading in the background." });
      } catch {
        toast({ title: "Your share link is ready", description: shareUrl });
      }
      const formData = new FormData();
      formData.append("video", blob, `screen-recording-${Date.now()}.webm`);
      const up = await fetch(`/api/screen-recordings/${draft.id}/upload`, { method: "POST", body: formData, credentials: "include" });
      if (!up.ok) throw new Error("upload failed");
      queryClient.invalidateQueries({ queryKey: ["/api/screen-recordings"] });
      toast({ title: "Recording ready", description: "AI titles, chapters and captions are being generated automatically." });
    } catch {
      toast({ title: "Upload failed", description: shareUrl ? `Your link (${shareUrl}) is saved but the video did not upload. Record again.` : "Could not create the recording.", variant: "destructive" });
    }
  }, [queryClient, toast]);

  const stop = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  }, []);
  const stopRef = useRef(stop); stopRef.current = stop;

  const togglePause = useCallback(() => {
    const mr = mediaRecorderRef.current;
    if (!mr) return;
    if (mr.state === "recording") {
      mr.pause();
      if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
      setPhase("paused");
    } else if (mr.state === "paused") {
      mr.resume();
      timerRef.current = setInterval(() => setTime((t) => t + 1), 1000);
      setPhase("recording");
    }
  }, []);

  const toggleMic = useCallback(() => {
    const next = !micOn;
    setMicOn(next);
    streamsRef.current.forEach((s) => s.getAudioTracks().forEach((t) => { t.enabled = next; }));
  }, [micOn]);

  const active = phase === "recording" || phase === "paused";

  return (
    <GlobalRecorderContext.Provider value={{
      phase, time, mode, micOn, camShape, camSize, camMirror,
      setCamShape, setCamSize, setCamMirror, start, togglePause, toggleMic, stop,
    }}>
      {children}

      {/* Countdown overlay */}
      {phase === "countdown" && (
        <div className="fixed inset-0 z-[9996] flex items-center justify-center pointer-events-none" style={{ background: "rgba(0,0,0,0.55)" }}>
          <div className="w-24 h-24 rounded-full flex items-center justify-center text-5xl font-black text-white"
            style={{ background: `${GOLD}22`, border: `3px solid ${GOLD}` }}>
            {countdown}
          </div>
        </div>
      )}

      {/* Draggable cam bubble preview while recording */}
      {active && mode === "screen_cam" && (
        <CamBubble
          videoRef={liveCamRef}
          position={camPosition}
          onPositionChange={setCamPosition}
          size={camSize}
          shape={camShape}
          mirror={camMirror}
          dragging={draggingCam}
          setDragging={setDraggingCam}
        />
      )}

      {/* Floating recording bar */}
      {active && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[9996] flex items-center gap-2 px-4 py-2.5 rounded-2xl shadow-2xl"
          style={{ background: "#141419", border: "1px solid rgba(255,255,255,0.12)" }}>
          <span className={`w-2.5 h-2.5 rounded-full ${phase === "paused" ? "bg-yellow-400" : "bg-red-500 animate-pulse"}`} />
          <span className="text-sm font-mono font-semibold text-white min-w-[3.5rem]">{fmtTime(time)}</span>
          {phase === "paused" && <span className="text-[10px] font-bold text-yellow-400 uppercase">Paused</span>}
          <div className="w-px h-5 bg-white/10" />
          <button onClick={toggleMic} title={micOn ? "Mute mic" : "Unmute mic"}
            className="p-2 rounded-lg hover:bg-white/10 text-white/80">
            {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4 text-red-400" />}
          </button>
          {mode === "screen_cam" && (
            <>
              <button onClick={() => setCamShape(camShape === "circle" ? "rounded" : camShape === "rounded" ? "square" : camShape === "square" ? "full" : "circle")}
                title={`Bubble shape: ${camShape} (click to change)`}
                className="p-2 rounded-lg hover:bg-white/10 text-white/80">
                {camShape === "circle" ? <Circle className="w-4 h-4" /> : camShape === "full" ? <Minus className="w-4 h-4" /> : camShape === "square" ? <SquareIcon className="w-4 h-4" /> : <RectangleHorizontal className="w-4 h-4" />}
              </button>
              <button onClick={() => setCamSize(camSize === "sm" ? "md" : camSize === "md" ? "lg" : "sm")}
                title={`Bubble size: ${camSize} (click to change)`}
                className="px-2 py-2 rounded-lg hover:bg-white/10 text-[10px] font-bold text-white/80 uppercase">
                {camSize}
              </button>
              <button onClick={() => setCamMirror(!camMirror)} title={camMirror ? "Unmirror camera" : "Mirror camera"}
                className={`p-2 rounded-lg hover:bg-white/10 ${camMirror ? "text-blue-400" : "text-white/80"}`}>
                <FlipHorizontal2 className="w-4 h-4" />
              </button>
            </>
          )}
          <div className="w-px h-5 bg-white/10" />
          <button onClick={togglePause} title={phase === "paused" ? "Resume" : "Pause"}
            className="p-2 rounded-lg hover:bg-white/10 text-white/80">
            {phase === "paused" ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
          <button onClick={stop} title="Stop and get share link"
            className="p-2 rounded-lg text-white" style={{ background: "#ef4444" }}>
            <Square className="w-4 h-4" />
          </button>
        </div>
      )}
    </GlobalRecorderContext.Provider>
  );
}
