export type SandTool = "sand" | "shape" | "light";

export interface SandSample {
  /** Position in normalized canvas coordinates. */
  x: number;
  y: number;
  /** Brush radius normalized against the shorter canvas edge. */
  radius: number;
  pressure: number;
  /** Pointer velocity in CSS pixels per millisecond. */
  speed: number;
  /** Milliseconds spent around the current point. */
  dwell: number;
  angle: number;
  seed: number;
}

export interface StrokeCommand {
  type: "stroke";
  tool: SandTool;
  samples: SandSample[];
}

export interface ClearCommand {
  type: "clear";
}

export type SandCommand = StrokeCommand | ClearCommand;

export interface CanvasMetrics {
  width: number;
  height: number;
  pixelRatio: number;
}

export const BRUSH_MIN = 8;
export const BRUSH_MAX = 120;
export const BRUSH_DEFAULT = 36;

const TAU = Math.PI * 2;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const mulberry32 = (seed: number) => {
  let value = seed >>> 0;

  return () => {
    value += 0x6d2b79f5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
};

const resolveSample = (sample: SandSample, width: number, height: number) => ({
  x: sample.x * width,
  y: sample.y * height,
  radius: clamp(sample.radius * Math.min(width, height), 3, 72),
});

const paintGrain = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  aspect: number,
  angle: number,
  color: string,
) => {
  context.fillStyle = color;

  if (radius < 0.54) {
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    return;
  }

  context.beginPath();
  context.ellipse(x, y, radius, Math.max(0.28, radius * aspect), angle, 0, TAU);
  context.fill();
};

const grainColor = (
  random: () => number,
  darkness: number,
  opacityBoost = 0,
) => {
  const palette = [
    [226, 151, 45],
    [205, 119, 31],
    [178, 87, 25],
    [142, 65, 23],
    [103, 46, 22],
    [69, 34, 23],
  ] as const;
  const impurity = random() < 0.045;

  if (impurity) {
    const alpha = clamp(0.28 + darkness * 0.34 + random() * 0.2 + opacityBoost, 0, 0.92);
    return `rgba(${38 + Math.round(random() * 24)}, ${27 + Math.round(random() * 14)}, ${20 + Math.round(random() * 9)}, ${alpha})`;
  }

  const paletteIndex = clamp(
    Math.floor(random() * 2.9 + darkness * 3.4),
    0,
    palette.length - 1,
  );
  const [red, green, blue] = palette[paletteIndex];
  const alpha = clamp(0.2 + darkness * 0.27 + random() * 0.18 + opacityBoost, 0.18, 0.86);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
};

const drawSandSample = (
  context: CanvasRenderingContext2D,
  sample: SandSample,
  width: number,
  height: number,
) => {
  const point = resolveSample(sample, width, height);
  const random = mulberry32(sample.seed);
  const speed = clamp(sample.speed / 1.9, 0, 1);
  const stillness = 1 - speed;
  const dwell = clamp(sample.dwell / 1800, 0, 1);
  const pressure = clamp(sample.pressure, 0.12, 1);
  const darkness = clamp(stillness * 0.55 + dwell * 0.58 + pressure * 0.12, 0, 1);
  const amount = clamp(
    Math.round(point.radius * (0.42 + stillness * 0.82 + dwell * 1.72) * (0.72 + pressure * 0.72)),
    5,
    128,
  );

  context.save();
  context.globalCompositeOperation = "source-over";

  for (let index = 0; index < amount; index += 1) {
    const scattered = random() < 0.16 + speed * 0.13;
    const radial = scattered
      ? 0.86 + Math.pow(random(), 0.58) * 0.62
      : Math.sqrt(random()) * 0.91;
    const theta = random() * TAU;
    const alongStroke = 1 + speed * 0.54;
    const localX = Math.cos(theta) * radial * point.radius * alongStroke;
    const localY = Math.sin(theta) * radial * point.radius * (0.92 - speed * 0.14);
    const cosine = Math.cos(sample.angle);
    const sine = Math.sin(sample.angle);
    const x = point.x + localX * cosine - localY * sine;
    const y = point.y + localX * sine + localY * cosine;
    const grainRadius =
      (0.34 + Math.pow(random(), 1.7) * 0.98) *
      (0.84 + pressure * 0.32) *
      (scattered ? 0.78 : 1);
    const aspect = 0.48 + random() * 0.48;
    const opacityBoost = dwell * 0.08;

    paintGrain(
      context,
      x,
      y,
      grainRadius,
      aspect,
      random() * TAU,
      grainColor(random, darkness, opacityBoost),
    );

    // A few paired grains create tiny clusters without turning into a soft spray.
    if (!scattered && random() < 0.075 + dwell * 0.06) {
      const pairRadius = grainRadius * (0.28 + random() * 0.35);
      paintGrain(
        context,
        x + (random() - 0.5) * 2.4,
        y + (random() - 0.5) * 2.4,
        pairRadius,
        0.62 + random() * 0.3,
        random() * TAU,
        grainColor(random, clamp(darkness + 0.12, 0, 1), opacityBoost),
      );
    }
  }

  context.restore();
};

const traceJaggedEllipse = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  rotation: number,
  random: () => number,
) => {
  const segments = 22;
  const cosine = Math.cos(rotation);
  const sine = Math.sin(rotation);

  context.beginPath();
  for (let index = 0; index <= segments; index += 1) {
    const theta = (index / segments) * TAU;
    const roughness = 0.9 + random() * 0.2;
    const localX = Math.cos(theta) * radiusX * roughness;
    const localY = Math.sin(theta) * radiusY * roughness;
    const px = x + localX * cosine - localY * sine;
    const py = y + localX * sine + localY * cosine;
    if (index === 0) context.moveTo(px, py);
    else context.lineTo(px, py);
  }
  context.closePath();
};

const drawShapeSample = (
  context: CanvasRenderingContext2D,
  sample: SandSample,
  width: number,
  height: number,
) => {
  const point = resolveSample(sample, width, height);
  const random = mulberry32(sample.seed);
  const pressure = clamp(sample.pressure, 0.15, 1);
  const cosine = Math.cos(sample.angle);
  const sine = Math.sin(sample.angle);

  context.save();
  context.globalCompositeOperation = "destination-out";
  context.globalAlpha = 0.34 + pressure * 0.34;
  context.fillStyle = "#000";
  traceJaggedEllipse(
    context,
    point.x,
    point.y,
    point.radius * 0.66,
    point.radius * 0.3,
    sample.angle,
    random,
  );
  context.fill();

  const pockmarks = Math.max(5, Math.round(point.radius * 0.48));
  for (let index = 0; index < pockmarks; index += 1) {
    const theta = random() * TAU;
    const radial = 0.32 + random() * 0.66;
    const x = point.x + Math.cos(theta) * radial * point.radius;
    const y = point.y + Math.sin(theta) * radial * point.radius * 0.64;
    paintGrain(context, x, y, 0.5 + random() * 1.8, 0.58 + random() * 0.35, theta, "rgba(0,0,0,.66)");
  }
  context.restore();

  // Compact displaced sand into two crisp ridges along the sides of the furrow.
  context.save();
  context.globalCompositeOperation = "source-over";
  const ridgeAmount = Math.max(7, Math.round(point.radius * 0.82));
  for (let index = 0; index < ridgeAmount; index += 1) {
    const side = random() > 0.5 ? 1 : -1;
    const along = (random() - 0.5) * point.radius * 1.42;
    const across = side * point.radius * (0.38 + random() * 0.26);
    const x = point.x + along * cosine - across * sine;
    const y = point.y + along * sine + across * cosine;
    const radius = 0.42 + random() * 0.96;
    paintGrain(
      context,
      x,
      y,
      radius,
      0.45 + random() * 0.42,
      sample.angle + random() * 0.8,
      grainColor(random, 0.72, 0.03),
    );
  }
  context.restore();
};

const drawLightSample = (
  context: CanvasRenderingContext2D,
  sample: SandSample,
  width: number,
  height: number,
) => {
  const point = resolveSample(sample, width, height);
  const random = mulberry32(sample.seed);
  const pressure = clamp(sample.pressure, 0.15, 1);

  context.save();
  context.globalCompositeOperation = "destination-out";
  context.globalAlpha = 0.58 + pressure * 0.32;
  context.fillStyle = "#000";
  traceJaggedEllipse(
    context,
    point.x,
    point.y,
    point.radius * 0.76,
    point.radius * 0.7,
    sample.angle,
    random,
  );
  context.fill();

  const edgeCuts = Math.max(8, Math.round(point.radius * 0.65));
  for (let index = 0; index < edgeCuts; index += 1) {
    const theta = random() * TAU;
    const radial = 0.62 + random() * 0.5;
    const x = point.x + Math.cos(theta) * radial * point.radius;
    const y = point.y + Math.sin(theta) * radial * point.radius;
    paintGrain(context, x, y, 0.6 + random() * 2.2, 0.58 + random() * 0.36, theta, "rgba(0,0,0,.78)");
  }
  context.restore();
};

export const drawSample = (
  context: CanvasRenderingContext2D,
  tool: SandTool,
  sample: SandSample,
  width: number,
  height: number,
) => {
  if (tool === "sand") drawSandSample(context, sample, width, height);
  if (tool === "shape") drawShapeSample(context, sample, width, height);
  if (tool === "light") drawLightSample(context, sample, width, height);
};

export const replayCommands = (
  context: CanvasRenderingContext2D,
  commands: SandCommand[],
  width: number,
  height: number,
) => {
  context.save();
  context.globalCompositeOperation = "source-over";
  context.clearRect(0, 0, width, height);
  context.restore();

  commands.forEach((command) => {
    if (command.type === "clear") {
      context.clearRect(0, 0, width, height);
      return;
    }
    command.samples.forEach((sample) => drawSample(context, command.tool, sample, width, height));
  });
};

export const hasVisibleArtwork = (commands: SandCommand[]) => {
  let hasArtwork = false;
  commands.forEach((command) => {
    if (command.type === "clear") hasArtwork = false;
    else if (command.tool === "sand" && command.samples.length > 0) hasArtwork = true;
  });
  return hasArtwork;
};

export const drawBacklight = (
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
) => {
  const glow = context.createRadialGradient(
    width * 0.48,
    height * 0.42,
    Math.min(width, height) * 0.04,
    width * 0.5,
    height * 0.48,
    Math.max(width, height) * 0.78,
  );
  glow.addColorStop(0, "#fff1a8");
  glow.addColorStop(0.42, "#ffdc70");
  glow.addColorStop(0.78, "#f5b943");
  glow.addColorStop(1, "#d98525");
  context.fillStyle = glow;
  context.fillRect(0, 0, width, height);

  const random = mulberry32(0x5a17c0de);
  const flecks = Math.min(1800, Math.round((width * height) / 780));
  for (let index = 0; index < flecks; index += 1) {
    const bright = random() > 0.58;
    const alpha = 0.025 + random() * 0.055;
    const radius = 0.22 + random() * 0.58;
    paintGrain(
      context,
      random() * width,
      random() * height,
      radius,
      0.5 + random() * 0.45,
      random() * TAU,
      bright ? `rgba(255,247,193,${alpha})` : `rgba(126,67,20,${alpha})`,
    );
  }

  const vignette = context.createRadialGradient(
    width * 0.5,
    height * 0.48,
    Math.min(width, height) * 0.2,
    width * 0.5,
    height * 0.48,
    Math.max(width, height) * 0.74,
  );
  vignette.addColorStop(0, "rgba(95,45,10,0)");
  vignette.addColorStop(0.72, "rgba(95,45,10,0.025)");
  vignette.addColorStop(1, "rgba(82,38,10,0.18)");
  context.fillStyle = vignette;
  context.fillRect(0, 0, width, height);
};
