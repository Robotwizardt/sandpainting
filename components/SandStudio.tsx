"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  BRUSH_DEFAULT,
  BRUSH_MAX,
  BRUSH_MIN,
  drawBacklight,
  drawSample,
  hasVisibleArtwork,
  replayCommands,
  type CanvasMetrics,
  type SandCommand,
  type SandSample,
  type SandTool,
  type StrokeCommand,
} from "@/lib/sand-engine";

type IconName =
  | "sand"
  | "shape"
  | "light"
  | "pause"
  | "play"
  | "undo"
  | "clear"
  | "save";

interface ActivePointer {
  pointerId: number;
  pointerType: string;
  stroke: StrokeCommand;
  x: number;
  y: number;
  pressure: number;
  lastTime: number;
  lastMoveAt: number;
  lastDwellAt: number;
  velocity: number;
  angle: number;
}

interface DustStyle extends CSSProperties {
  "--dust-x": string;
  "--dust-y": string;
  "--dust-dx": string;
  "--dust-dy": string;
  "--dust-size": string;
  "--dust-delay": string;
}

const TOOL_META: Record<SandTool, { label: string; shortcut: string; description: string }> = {
  sand: { label: "落沙", shortcut: "A", description: "快则轻，停则厚" },
  shape: { label: "塑形", shortcut: "S", description: "推开沙层，收拢边缘" },
  light: { label: "透光", shortcut: "D", description: "扫去沙粒，露出背光" },
};

const TITLE_DUST: DustStyle[] = [
  [4, 63, -8, 5, 1.3, 60],
  [10, 21, -5, -7, 1, 210],
  [18, 75, -4, 8, 1.6, 90],
  [27, 10, -2, -8, 0.9, 330],
  [34, 68, 4, 7, 1.2, 160],
  [43, 24, 1, -9, 1.5, 20],
  [51, 79, -2, 7, 0.9, 270],
  [59, 15, 5, -7, 1.3, 120],
  [66, 66, 7, 5, 1.1, 370],
  [73, 28, 4, -8, 1.6, 180],
  [82, 78, 7, 7, 1.2, 40],
  [89, 18, 8, -5, 0.9, 300],
  [96, 60, 9, 4, 1.5, 140],
].map(([x, y, dx, dy, size, delay]) => ({
  "--dust-x": `${x}%`,
  "--dust-y": `${y}%`,
  "--dust-dx": `${dx}px`,
  "--dust-dy": `${dy}px`,
  "--dust-size": `${size}px`,
  "--dust-delay": `${delay}ms`,
}));

const Icon = ({ name }: { name: IconName }) => {
  const common = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  if (name === "sand") {
    return (
      <svg {...common}>
        <path d="M5 4h14M8 4c0 3 2.2 4.1 4 5.7C13.8 8.1 16 7 16 4" />
        <circle cx="8" cy="13" r=".8" fill="currentColor" stroke="none" />
        <circle cx="12.2" cy="16.2" r="1" fill="currentColor" stroke="none" />
        <circle cx="16.3" cy="12.7" r=".7" fill="currentColor" stroke="none" />
        <path d="M5.5 20c2-1.8 11-1.8 13 0" />
      </svg>
    );
  }

  if (name === "shape") {
    return (
      <svg {...common}>
        <path d="M5 16.8c2.4-1.1 3.2-4.9 6.1-5.4 2.7-.5 3.1 2.3 5.1 1.8 1.2-.3 2-1.3 2.8-2.4" />
        <path d="M4.5 20c3-1.2 5.6-.6 8.1-1.1 2.8-.5 4.8-1.9 6.9-4.1" />
        <circle cx="7" cy="7" r="2.2" />
      </svg>
    );
  }

  if (name === "light") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="3.5" />
        <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" />
      </svg>
    );
  }

  if (name === "pause") {
    return (
      <svg {...common}>
        <path d="M8.5 5.5v13M15.5 5.5v13" />
      </svg>
    );
  }

  if (name === "play") {
    return (
      <svg {...common}>
        <path d="m9 6 9 6-9 6V6Z" />
      </svg>
    );
  }

  if (name === "undo") {
    return (
      <svg {...common}>
        <path d="m8 7-4 4 4 4" />
        <path d="M5 11h8.3a5.7 5.7 0 0 1 0 11H10" />
      </svg>
    );
  }

  if (name === "clear") {
    return (
      <svg {...common}>
        <path d="m7.2 5.2 11.6 11.6-3 3H8.3l-4.1-4.1 9.1-9.1" />
        <path d="m4.2 15.7 5.7-5.7M14.8 20h5" />
      </svg>
    );
  }

  return (
    <svg {...common}>
      <path d="M5 3.5h12.5L20.5 6v14.5h-16v-17Z" />
      <path d="M8 3.5v6h8v-6M8 20.5v-7h9v7" />
    </svg>
  );
};

const isEditableTarget = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
};

const eventTime = (event: PointerEvent) => {
  const now = performance.now();
  return Math.abs(event.timeStamp - now) < 60_000 ? event.timeStamp : now;
};

const formatFileTimestamp = () => {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
};

export function SandStudio() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const brushCursorRef = useRef<HTMLDivElement>(null);
  const metricsRef = useRef<CanvasMetrics>({ width: 1, height: 1, pixelRatio: 1 });
  const commandsRef = useRef<SandCommand[]>([]);
  const activePointersRef = useRef(new Map<number, ActivePointer>());
  const seedRef = useRef(0x24c8a11d);
  const toolRef = useRef<SandTool>("sand");
  const pausedRef = useRef(false);
  const brushRef = useRef(BRUSH_DEFAULT);
  const hasArtworkRef = useRef(false);
  const keyboardCursorRef = useRef({ x: 0.5, y: 0.5 });

  const [tool, setTool] = useState<SandTool>("sand");
  const [paused, setPaused] = useState(false);
  const [brushSize, setBrushSize] = useState(BRUSH_DEFAULT);
  const [canUndo, setCanUndo] = useState(false);
  const [hasArtwork, setHasArtwork] = useState(false);
  const [status, setStatus] = useState("画台已就绪");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const announce = useCallback((message: string) => {
    setStatus(message);
    setError("");
  }, []);

  const getContext = useCallback(() => canvasRef.current?.getContext("2d") ?? null, []);

  const syncHistoryState = useCallback(() => {
    const visible = hasVisibleArtwork(commandsRef.current);
    hasArtworkRef.current = visible;
    setHasArtwork(visible);
    setCanUndo(commandsRef.current.length > 0);
  }, []);

  const redraw = useCallback(() => {
    const context = getContext();
    if (!context) return;
    const { width, height, pixelRatio } = metricsRef.current;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    replayCommands(context, commandsRef.current, width, height);
  }, [getContext]);

  const updateBrushCursor = useCallback((x: number, y: number, visible: boolean) => {
    const cursor = brushCursorRef.current;
    if (!cursor) return;
    const diameter = brushRef.current;
    cursor.style.width = `${diameter}px`;
    cursor.style.height = `${diameter}px`;
    cursor.style.transform = `translate3d(${x - diameter / 2}px, ${y - diameter / 2}px, 0)`;
    cursor.dataset.visible = visible ? "true" : "false";
  }, []);

  const commitPointer = useCallback(
    (pointerId: number, shouldSync = true) => {
      const active = activePointersRef.current.get(pointerId);
      if (!active) return false;
      activePointersRef.current.delete(pointerId);

      if (active.stroke.samples.length > 0) {
        commandsRef.current.push(active.stroke);
        if (shouldSync) syncHistoryState();
        return true;
      }
      return false;
    },
    [syncHistoryState],
  );

  const commitAllPointers = useCallback(() => {
    let changed = false;
    Array.from(activePointersRef.current.keys()).forEach((pointerId) => {
      changed = commitPointer(pointerId, false) || changed;
    });
    if (changed) syncHistoryState();
  }, [commitPointer, syncHistoryState]);

  const createSample = useCallback(
    (
      x: number,
      y: number,
      pressure: number,
      speed: number,
      dwell: number,
      angle: number,
    ): SandSample => {
      const metrics = metricsRef.current;
      seedRef.current = (seedRef.current + 0x9e3779b9) >>> 0;
      const pressureRadius = 0.72 + Math.sqrt(Math.max(0.1, pressure)) * 0.38;
      return {
        x: Math.min(1, Math.max(0, x / metrics.width)),
        y: Math.min(1, Math.max(0, y / metrics.height)),
        radius: ((brushRef.current / 2) * pressureRadius) / Math.min(metrics.width, metrics.height),
        pressure,
        speed,
        dwell,
        angle,
        seed: seedRef.current,
      };
    },
    [],
  );

  const paintSample = useCallback(
    (active: ActivePointer, sample: SandSample) => {
      const context = getContext();
      if (!context || pausedRef.current) return;
      const { width, height, pixelRatio } = metricsRef.current;
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      drawSample(context, active.stroke.tool, sample, width, height);
      active.stroke.samples.push(sample);
    },
    [getContext],
  );

  const changeTool = useCallback(
    (nextTool: SandTool) => {
      commitAllPointers();
      toolRef.current = nextTool;
      pausedRef.current = false;
      setTool(nextTool);
      setPaused(false);
      announce(`已切换至${TOOL_META[nextTool].label}模式`);
    },
    [announce, commitAllPointers],
  );

  const togglePause = useCallback(() => {
    commitAllPointers();
    const nextPaused = !pausedRef.current;
    pausedRef.current = nextPaused;
    setPaused(nextPaused);
    announce(nextPaused ? "沙画台已暂停，按 F 继续" : `继续${TOOL_META[toolRef.current].label}`);
  }, [announce, commitAllPointers]);

  const undo = useCallback(() => {
    commitAllPointers();
    if (commandsRef.current.length === 0) {
      announce("没有可撤回的操作");
      return;
    }
    const command = commandsRef.current.pop();
    redraw();
    syncHistoryState();
    announce(command?.type === "clear" ? "已恢复清空前的沙画" : "已撤回上一笔");
  }, [announce, commitAllPointers, redraw, syncHistoryState]);

  const clearCanvas = useCallback(() => {
    commitAllPointers();
    if (!hasArtworkRef.current) {
      announce("画台已经是空的");
      return;
    }
    commandsRef.current.push({ type: "clear" });
    const context = getContext();
    const { width, height, pixelRatio } = metricsRef.current;
    if (context) {
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.clearRect(0, 0, width, height);
    }
    syncHistoryState();
    announce("画布已清空，可撤回");
  }, [announce, commitAllPointers, getContext, syncHistoryState]);

  const saveImage = useCallback(async () => {
    if (isSaving) return;
    commitAllPointers();
    const source = canvasRef.current;
    if (!source) return;

    setIsSaving(true);
    setError("");
    try {
      const { width, height, pixelRatio } = metricsRef.current;
      const output = document.createElement("canvas");
      output.width = source.width;
      output.height = source.height;
      const context = output.getContext("2d");
      if (!context) throw new Error("无法创建图片画布");

      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      drawBacklight(context, width, height);
      context.imageSmoothingEnabled = false;
      context.drawImage(source, 0, 0, source.width, source.height, 0, 0, width, height);

      const blob = await new Promise<Blob>((resolve, reject) => {
        output.toBlob((result) => {
          if (result) resolve(result);
          else reject(new Error("浏览器未能生成 PNG 图片"));
        }, "image/png");
      });

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `流沙画台-${formatFileTimestamp()}.png`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      announce("图片已保存为 PNG");
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "保存图片时出现问题";
      setError(`${message}，请重试`);
    } finally {
      setIsSaving(false);
    }
  }, [announce, commitAllPointers, isSaving]);

  useEffect(() => {
    const surface = surfaceRef.current;
    const canvas = canvasRef.current;
    if (!surface || !canvas) return;

    let resizeFrame = 0;
    const resizeCanvas = () => {
      window.cancelAnimationFrame(resizeFrame);
      resizeFrame = window.requestAnimationFrame(() => {
        const bounds = surface.getBoundingClientRect();
        const width = Math.max(1, Math.round(bounds.width));
        const height = Math.max(1, Math.round(bounds.height));
        const maxBackingPixels = 12_000_000;
        const preferredRatio = Math.min(window.devicePixelRatio || 1, 2);
        const pixelRatio = Math.max(
          1,
          Math.min(preferredRatio, Math.sqrt(maxBackingPixels / Math.max(1, width * height))),
        );
        const backingWidth = Math.max(1, Math.round(width * pixelRatio));
        const backingHeight = Math.max(1, Math.round(height * pixelRatio));

        if (canvas.width === backingWidth && canvas.height === backingHeight) return;
        canvas.width = backingWidth;
        canvas.height = backingHeight;
        metricsRef.current = { width, height, pixelRatio };

        const context = canvas.getContext("2d");
        if (!context) return;
        context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        context.imageSmoothingEnabled = false;
        const activeStrokes = Array.from(activePointersRef.current.values()).map(
          (pointer) => pointer.stroke,
        );
        replayCommands(context, [...commandsRef.current, ...activeStrokes], width, height);
      });
    };

    const observer = new ResizeObserver(resizeCanvas);
    observer.observe(surface);
    window.addEventListener("resize", resizeCanvas);
    resizeCanvas();

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resizeCanvas);
      window.cancelAnimationFrame(resizeFrame);
    };
  }, []);

  useEffect(() => {
    let animationFrame = 0;
    const tick = (now: number) => {
      if (!pausedRef.current) {
        activePointersRef.current.forEach((active) => {
          if (
            active.stroke.tool === "sand" &&
            now - active.lastMoveAt > 64 &&
            now - active.lastDwellAt > 46
          ) {
            const dwell = Math.min(4_000, now - active.lastMoveAt);
            const sample = createSample(
              active.x,
              active.y,
              active.pressure,
              0,
              dwell,
              active.angle,
            );
            paintSample(active, sample);
            active.lastDwellAt = now;
          }
        });
      }
      animationFrame = window.requestAnimationFrame(tick);
    };
    animationFrame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(animationFrame);
  }, [createSample, paintSample]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target) || event.altKey) return;
      const commandModifier = event.ctrlKey || event.metaKey;

      if (commandModifier && event.code === "KeyZ") {
        event.preventDefault();
        if (!event.repeat) undo();
        return;
      }
      if (commandModifier && event.code === "KeyX") {
        event.preventDefault();
        if (!event.repeat) clearCanvas();
        return;
      }
      if (commandModifier && event.code === "KeyS") {
        event.preventDefault();
        if (!event.repeat) void saveImage();
        return;
      }
      if (commandModifier) return;

      if (event.code === "KeyA") {
        event.preventDefault();
        if (!event.repeat) changeTool("sand");
      } else if (event.code === "KeyS") {
        event.preventDefault();
        if (!event.repeat) changeTool("shape");
      } else if (event.code === "KeyD") {
        event.preventDefault();
        if (!event.repeat) changeTool("light");
      } else if (event.code === "KeyF") {
        event.preventDefault();
        if (!event.repeat) togglePause();
      }
    };

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [changeTool, clearCanvas, saveImage, togglePause, undo]);

  const pointerPosition = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const bounds = canvas.getBoundingClientRect();
    return {
      x: Math.min(bounds.width, Math.max(0, clientX - bounds.left)),
      y: Math.min(bounds.height, Math.max(0, clientY - bounds.top)),
    };
  }, []);

  const resolvePressure = useCallback((event: PointerEvent) => {
    if (event.pointerType !== "pen") return 0.78;
    return event.pressure > 0 ? Math.min(1, Math.max(0.12, event.pressure)) : 0.35;
  }, []);

  const processPointerMove = useCallback(
    (event: PointerEvent) => {
      const active = activePointersRef.current.get(event.pointerId);
      const point = pointerPosition(event.clientX, event.clientY);
      updateBrushCursor(point.x, point.y, event.pointerType !== "touch" || Boolean(active));
      if (!active || pausedRef.current) return;

      const time = eventTime(event);
      const deltaX = point.x - active.x;
      const deltaY = point.y - active.y;
      const distance = Math.hypot(deltaX, deltaY);
      const deltaTime = Math.min(32, Math.max(1, time - active.lastTime));
      const instantVelocity = distance / deltaTime;
      const velocityAlpha = 1 - Math.exp(-deltaTime / 32);
      active.velocity += (instantVelocity - active.velocity) * velocityAlpha;
      const pressure = resolvePressure(event);

      if (distance > 0.42) {
        const angle = Math.atan2(deltaY, deltaX);
        const spacing = Math.max(
          1.8,
          brushRef.current * 0.085 * (0.84 + Math.min(1, active.velocity / 2) * 0.32),
        );
        const steps = Math.min(28, Math.max(1, Math.ceil(distance / spacing)));
        for (let step = 1; step <= steps; step += 1) {
          const progress = step / steps;
          const sample = createSample(
            active.x + deltaX * progress,
            active.y + deltaY * progress,
            active.pressure + (pressure - active.pressure) * progress,
            active.velocity,
            0,
            angle,
          );
          paintSample(active, sample);
        }
        active.x = point.x;
        active.y = point.y;
        active.angle = angle;
        active.lastMoveAt = time;
      }

      active.pressure = pressure;
      active.lastTime = time;
    },
    [createSample, paintSample, pointerPosition, resolvePressure, updateBrushCursor],
  );

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      if ((event.pointerType === "mouse" && event.button !== 0) || pausedRef.current) {
        if (pausedRef.current) announce("当前已暂停，按 F 或点击继续");
        return;
      }
      if (
        event.pointerType === "touch" &&
        Array.from(activePointersRef.current.values()).some(
          (pointer) => pointer.pointerType === "pen",
        )
      ) {
        return;
      }
      if (toolRef.current !== "sand" && !hasArtworkRef.current) {
        announce(toolRef.current === "shape" ? "先落一些沙，再进行塑形" : "当前没有沙粒可以透光");
        return;
      }

      event.preventDefault();
      event.currentTarget.focus({ preventScroll: true });
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture can fail when the browser has already cancelled the contact.
      }

      const nativeEvent = event.nativeEvent;
      const point = pointerPosition(nativeEvent.clientX, nativeEvent.clientY);
      const time = eventTime(nativeEvent);
      const pressure = resolvePressure(nativeEvent);
      const active: ActivePointer = {
        pointerId: nativeEvent.pointerId,
        pointerType: nativeEvent.pointerType,
        stroke: { type: "stroke", tool: toolRef.current, samples: [] },
        x: point.x,
        y: point.y,
        pressure,
        lastTime: time,
        lastMoveAt: time,
        lastDwellAt: time,
        velocity: 0.35,
        angle: 0,
      };
      activePointersRef.current.set(nativeEvent.pointerId, active);
      updateBrushCursor(point.x, point.y, true);
      paintSample(active, createSample(point.x, point.y, pressure, 0.35, 0, 0));
    },
    [announce, createSample, paintSample, pointerPosition, resolvePressure, updateBrushCursor],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      event.preventDefault();
      const nativeEvent = event.nativeEvent;
      const coalesced = nativeEvent.getCoalescedEvents?.();
      const samples = coalesced && coalesced.length > 0 ? coalesced : [nativeEvent];
      samples.forEach(processPointerMove);
    },
    [processPointerMove],
  );

  const finishPointer = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      event.preventDefault();
      const committed = commitPointer(event.pointerId);
      if (committed) announce(`${TOOL_META[toolRef.current].label}笔触已完成`);
      if (event.pointerType === "touch") updateBrushCursor(0, 0, false);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        try {
          event.currentTarget.releasePointerCapture(event.pointerId);
        } catch {
          // The pointer may have been cancelled by the operating system.
        }
      }
    },
    [announce, commitPointer, updateBrushCursor],
  );

  const handlePointerHover = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      if (activePointersRef.current.has(event.pointerId)) return;
      const point = pointerPosition(event.clientX, event.clientY);
      updateBrushCursor(point.x, point.y, event.pointerType !== "touch");
    },
    [pointerPosition, updateBrushCursor],
  );

  const handleCanvasKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLCanvasElement>) => {
      const cursor = keyboardCursorRef.current;
      const step = event.shiftKey ? 24 : 7;
      const metrics = metricsRef.current;
      let moved = false;

      if (event.key === "ArrowLeft") {
        cursor.x = Math.max(0, cursor.x - step / metrics.width);
        moved = true;
      } else if (event.key === "ArrowRight") {
        cursor.x = Math.min(1, cursor.x + step / metrics.width);
        moved = true;
      } else if (event.key === "ArrowUp") {
        cursor.y = Math.max(0, cursor.y - step / metrics.height);
        moved = true;
      } else if (event.key === "ArrowDown") {
        cursor.y = Math.min(1, cursor.y + step / metrics.height);
        moved = true;
      }

      if (moved) {
        event.preventDefault();
        updateBrushCursor(cursor.x * metrics.width, cursor.y * metrics.height, true);
        return;
      }

      if ((event.key === " " || event.key === "Enter") && !event.repeat) {
        event.preventDefault();
        if (pausedRef.current) {
          announce("当前已暂停，按 F 继续");
          return;
        }
        if (toolRef.current !== "sand" && !hasArtworkRef.current) {
          announce("先在画台上落一些沙");
          return;
        }
        const stroke: StrokeCommand = { type: "stroke", tool: toolRef.current, samples: [] };
        const active: ActivePointer = {
          pointerId: -1,
          pointerType: "keyboard",
          stroke,
          x: cursor.x * metrics.width,
          y: cursor.y * metrics.height,
          pressure: 0.78,
          lastTime: performance.now(),
          lastMoveAt: performance.now(),
          lastDwellAt: performance.now(),
          velocity: 0,
          angle: 0,
        };
        const sample = createSample(active.x, active.y, active.pressure, 0, 420, 0);
        paintSample(active, sample);
        commandsRef.current.push(stroke);
        syncHistoryState();
        announce(`已用键盘${TOOL_META[toolRef.current].label}`);
      }
    },
    [announce, createSample, paintSample, syncHistoryState, updateBrushCursor],
  );

  const previewSize = Math.max(10, Math.min(46, Math.round(brushSize * 0.38)));

  return (
    <div className="sand-studio" data-paused={paused ? "true" : "false"}>
      <header className="topbar">
        <div className="brand-block">
          <div className="title-wrap">
            <h1>数字沙画台</h1>
            <span className="title-dust" aria-hidden="true">
              {TITLE_DUST.map((dust, index) => (
                <i key={index} style={dust} />
              ))}
            </span>
          </div>
          <p>以光为纸，以沙为墨</p>
        </div>

        <div className="toolbar" aria-label="沙画工具栏">
          <div className="tool-group" role="group" aria-label="绘制工具">
            {(Object.keys(TOOL_META) as SandTool[]).map((item) => (
              <button
                className="tool-button"
                data-active={tool === item && !paused ? "true" : "false"}
                type="button"
                key={item}
                aria-pressed={tool === item && !paused}
                aria-keyshortcuts={TOOL_META[item].shortcut}
                onClick={() => changeTool(item)}
              >
                <Icon name={item} />
                <span>{TOOL_META[item].label}</span>
                <kbd>{TOOL_META[item].shortcut}</kbd>
              </button>
            ))}
            <button
              className="tool-button pause-button"
              data-active={paused ? "true" : "false"}
              type="button"
              aria-pressed={paused}
              aria-keyshortcuts="F"
              onClick={togglePause}
            >
              <Icon name={paused ? "play" : "pause"} />
              <span>{paused ? "继续" : "暂停"}</span>
              <kbd>F</kbd>
            </button>
          </div>

          <div className="action-group" role="group" aria-label="文件与历史操作">
            <button
              className="icon-action"
              type="button"
              onClick={undo}
              disabled={!canUndo}
              aria-label="撤回上一笔"
              aria-keyshortcuts="Control+Z Meta+Z"
            >
              <Icon name="undo" />
              <span>撤回</span>
            </button>
            <button
              className="icon-action clear-action"
              type="button"
              onClick={clearCanvas}
              disabled={!hasArtwork}
              aria-label="清空画布"
              aria-keyshortcuts="Control+X Meta+X"
            >
              <Icon name="clear" />
              <span>清空</span>
            </button>
            <button
              className="icon-action save-action"
              type="button"
              onClick={() => void saveImage()}
              disabled={isSaving}
              aria-label={isSaving ? "正在保存图片" : "保存 PNG 图片"}
              aria-keyshortcuts="Control+S Meta+S"
            >
              <Icon name="save" />
              <span>{isSaving ? "保存中" : "保存"}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="workspace">
        <section className="table-frame" aria-label="暖光沙画台">
          <div className="frame-topline" aria-hidden="true">
            <span>流沙画台</span>
            <span>LIGHT TABLE · 01</span>
          </div>
          <div
            ref={surfaceRef}
            className="sand-surface"
            data-tool={tool}
            data-paused={paused ? "true" : "false"}
          >
            <canvas
              ref={canvasRef}
              className="sand-canvas"
              tabIndex={0}
              aria-label={`数字沙画画布，当前为${TOOL_META[tool].label}模式${paused ? "，已暂停" : ""}`}
              aria-describedby="canvas-instructions"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishPointer}
              onPointerCancel={finishPointer}
              onLostPointerCapture={finishPointer}
              onPointerEnter={handlePointerHover}
              onPointerLeave={() => {
                if (activePointersRef.current.size === 0) updateBrushCursor(0, 0, false);
              }}
              onFocus={() => {
                const cursor = keyboardCursorRef.current;
                const metrics = metricsRef.current;
                updateBrushCursor(cursor.x * metrics.width, cursor.y * metrics.height, true);
              }}
              onBlur={() => {
                if (activePointersRef.current.size === 0) updateBrushCursor(0, 0, false);
              }}
              onKeyDown={handleCanvasKeyDown}
            />
            <div ref={brushCursorRef} className="brush-cursor" data-visible="false" aria-hidden="true" />
            {!hasArtwork && (
              <div className="empty-prompt" aria-hidden="true">
                <span className="prompt-mark" />
                <p>触摸、落笔或按住鼠标开始落沙</p>
                <small>移动得快，沙痕轻；停得越久，积沙越深</small>
              </div>
            )}
            {paused && (
              <div className="pause-status" aria-hidden="true">
                <span /> 已暂停 · 按 F 继续
              </div>
            )}
            <span className="corner corner-a" aria-hidden="true" />
            <span className="corner corner-b" aria-hidden="true" />
            <span className="corner corner-c" aria-hidden="true" />
            <span className="corner corner-d" aria-hidden="true" />
          </div>
          <p id="canvas-instructions" className="sr-only">
            使用触摸、触控笔或鼠标拖动画沙。画布获得键盘焦点后，可用方向键移动笔触位置，按空格或回车落沙；按住 Shift
            可加快方向键移动。
          </p>
        </section>

        <aside className="brush-panel" aria-labelledby="brush-label">
          <div className="brush-heading">
            <span className="section-index">01</span>
            <div>
              <h2 id="brush-label">笔触大小</h2>
              <output htmlFor="brush-size">{brushSize} px</output>
            </div>
          </div>
          <div className="brush-preview" aria-hidden="true">
            <span style={{ "--preview-size": `${previewSize}px` } as CSSProperties} />
          </div>
          <div className="range-wrap">
            <span className="range-end range-large" aria-hidden="true" />
            <input
              id="brush-size"
              className="brush-range"
              type="range"
              min={BRUSH_MIN}
              max={BRUSH_MAX}
              step="1"
              value={brushSize}
              aria-valuetext={`${brushSize} 像素直径`}
              onChange={(event) => {
                const value = Number(event.target.value);
                brushRef.current = value;
                setBrushSize(value);
              }}
            />
            <span className="range-end range-small" aria-hidden="true" />
          </div>
          <p className="tool-note">
            <span>当前</span>
            {TOOL_META[tool].description}
          </p>
        </aside>
      </main>

      <footer className="shortcut-bar" aria-label="快捷键操作说明">
        <div className="shortcut-title">
          <span className="shortcut-line" aria-hidden="true" />
          快捷键
        </div>
        <div className="shortcut-list">
          <span><kbd>A</kbd> 落沙</span>
          <span><kbd>S</kbd> 塑形</span>
          <span><kbd>D</kbd> 透光</span>
          <span><kbd>F</kbd> 暂停</span>
          <span><kbd>Ctrl / ⌘ + Z</kbd> 撤回</span>
          <span><kbd>Ctrl / ⌘ + X</kbd> 清空</span>
          <span><kbd>Ctrl / ⌘ + S</kbd> 保存</span>
        </div>
        <div className="connection-state"><i aria-hidden="true" /> 画台就绪</div>
      </footer>

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {status}
      </div>
      {error && (
        <div className="error-toast" role="alert">
          {error}
          <button type="button" onClick={() => void saveImage()}>重试</button>
        </div>
      )}
    </div>
  );
}
