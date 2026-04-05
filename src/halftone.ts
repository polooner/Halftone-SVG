export interface HalftoneParams {
  spacing: number;
  dotRadius: number;
  threshold: number;
  dotColor: string;
  invert: boolean;
  variableSize: boolean;
  variableSizeFactor: number;
  gridType: 'square' | 'hex';
  background: boolean;
  backgroundColor: string;
}

export interface Dot {
  cx: number;
  cy: number;
  r: number;
}

export interface HalftoneResult {
  svg: string;
  dots: Dot[];
  dotCount: number;
  width: number;
  height: number;
}

export const DEFAULT_PARAMS: HalftoneParams = {
  spacing: 7,
  dotRadius: 3.0,
  threshold: 128,
  dotColor: '#171717',
  invert: false,
  variableSize: false,
  variableSizeFactor: 0.5,
  gridType: 'square',
  background: false,
  backgroundColor: '#ffffff',
};

/**
 * Generate halftone dots from RGBA pixel data.
 * Returns dot positions and an SVG string.
 */
export function generateHalftone(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  params: HalftoneParams
): HalftoneResult {
  const { spacing, dotRadius, threshold, dotColor, invert, variableSize, variableSizeFactor, gridType, background, backgroundColor } = params;

  const dots: Dot[] = [];
  const rows = Math.ceil(height / spacing);
  const cols = Math.ceil(width / spacing);

  for (let r = 0; r < rows; r++) {
    const isOddRow = r % 2 === 1;
    const xOffset = gridType === 'hex' && isOddRow ? spacing / 2 : 0;

    for (let c = 0; c < cols; c++) {
      const px = Math.round(c * spacing + spacing / 2 + xOffset);
      const py = Math.round(r * spacing + spacing / 2);

      if (px >= width || py >= height || px < 0 || py < 0) continue;

      const idx = (py * width + px) * 4;
      const alpha = pixels[idx + 3];

      const shouldPlace = invert ? alpha < threshold : alpha >= threshold;

      if (shouldPlace) {
        let r = dotRadius;
        if (variableSize) {
          // Scale radius based on alpha intensity
          const intensity = invert ? (255 - alpha) / 255 : alpha / 255;
          r = dotRadius * (variableSizeFactor + (1 - variableSizeFactor) * intensity);
        }
        dots.push({ cx: px, cy: py, r });
      }
    }
  }

  if (dots.length === 0) {
    return { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>', dots: [], dotCount: 0, width: 1, height: 1 };
  }

  // Compute tight bounding box
  const maxR = Math.max(...dots.map((d) => d.r));
  const pad = maxR + 1;
  const minX = Math.min(...dots.map((d) => d.cx)) - pad;
  const maxX = Math.max(...dots.map((d) => d.cx)) + pad;
  const minY = Math.min(...dots.map((d) => d.cy)) - pad;
  const maxY = Math.max(...dots.map((d) => d.cy)) + pad;
  const svgW = maxX - minX;
  const svgH = maxY - minY;

  // Check if all dots share the same radius (use <use> optimization)
  const allSameRadius = dots.every((d) => Math.abs(d.r - dots[0].r) < 0.01);

  let circlesStr: string;
  if (allSameRadius && dots.length > 50) {
    const sharedR = dots[0].r.toFixed(2);
    const uses = dots
      .map(
        (d) =>
          `<use href="#d" x="${(d.cx - minX).toFixed(1)}" y="${(d.cy - minY).toFixed(1)}"/>`
      )
      .join('\n  ');
    circlesStr = `<defs><circle id="d" r="${sharedR}" fill="${dotColor}"/></defs>\n  ${uses}`;
  } else {
    circlesStr = dots
      .map(
        (d) =>
          `<circle cx="${(d.cx - minX).toFixed(1)}" cy="${(d.cy - minY).toFixed(1)}" r="${d.r.toFixed(2)}" fill="${dotColor}"/>`
      )
      .join('\n  ');
  }

  let bgStr = '';
  if (background) {
    bgStr = `<rect width="${svgW.toFixed(1)}" height="${svgH.toFixed(1)}" fill="${backgroundColor}"/>\n  `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW.toFixed(1)} ${svgH.toFixed(1)}" fill="none">
  ${bgStr}${circlesStr}
</svg>`;

  return { svg, dots, dotCount: dots.length, width: svgW, height: svgH };
}

/**
 * Generate dots only (for canvas preview, without building SVG string).
 */
export function generateDots(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  params: HalftoneParams
): Dot[] {
  const { spacing, dotRadius, threshold, invert, variableSize, variableSizeFactor, gridType } = params;

  const dots: Dot[] = [];
  const rows = Math.ceil(height / spacing);
  const cols = Math.ceil(width / spacing);

  for (let r = 0; r < rows; r++) {
    const isOddRow = r % 2 === 1;
    const xOffset = gridType === 'hex' && isOddRow ? spacing / 2 : 0;

    for (let c = 0; c < cols; c++) {
      const px = Math.round(c * spacing + spacing / 2 + xOffset);
      const py = Math.round(r * spacing + spacing / 2);

      if (px >= width || py >= height || px < 0 || py < 0) continue;

      const idx = (py * width + px) * 4;
      const alpha = pixels[idx + 3];

      const shouldPlace = invert ? alpha < threshold : alpha >= threshold;

      if (shouldPlace) {
        let dotR = dotRadius;
        if (variableSize) {
          const intensity = invert ? (255 - alpha) / 255 : alpha / 255;
          dotR = dotRadius * (variableSizeFactor + (1 - variableSizeFactor) * intensity);
        }
        dots.push({ cx: px, cy: py, r: dotR });
      }
    }
  }

  return dots;
}
