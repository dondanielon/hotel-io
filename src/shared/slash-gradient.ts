let gradientCanvas: HTMLCanvasElement | null = null;

export function getSlashGradientCanvas(): HTMLCanvasElement {
  if (gradientCanvas) return gradientCanvas;

  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const context = canvas.getContext("2d") as CanvasRenderingContext2D;
  const image = context.createImageData(size, size);
  const values = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      const along = Math.pow(Math.sin(Math.PI * u), 1.4);
      const across = Math.pow(Math.sin(Math.PI * v), 0.75);
      const edge = 0.35 + 0.65 * Math.pow(Math.abs(2 * v - 1), 3);
      values[y * size + x] = along * across * edge;
    }
  }

  const peak = values.reduce((max, value) => Math.max(max, value), 0);
  values.forEach((value, index) => {
    const level = Math.round((255 * value) / peak);
    image.data.set([level, level, level, 255], index * 4);
  });

  context.putImageData(image, 0, 0);
  gradientCanvas = canvas;

  return canvas;
}
