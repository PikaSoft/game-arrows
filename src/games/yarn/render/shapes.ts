/** A shape for each yarn colour, so that no two depend on colour alone. Fits a circle of radius r. */
export function drawShape(ctx: CanvasRenderingContext2D, i: number, x: number, y: number, r: number): void {
  const poly = (n: number, turn = -Math.PI / 2, inner = 1) => {
    const m = inner < 1 ? n * 2 : n;
    for (let k = 0; k < m; k++) {
      const a = turn + (k / m) * Math.PI * 2;
      const q = inner < 1 && k % 2 ? r * inner : r;
      ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    ctx.closePath();
  };
  ctx.beginPath();
  switch (i) {
    case 0: // heart
      ctx.moveTo(x, y + r * 0.9);
      ctx.bezierCurveTo(x - r * 1.5, y - r * 0.1, x - r * 0.8, y - r * 1.2, x, y - r * 0.4);
      ctx.bezierCurveTo(x + r * 0.8, y - r * 1.2, x + r * 1.5, y - r * 0.1, x, y + r * 0.9);
      break;
    case 1: // dot
      ctx.arc(x, y, r * 0.72, 0, Math.PI * 2);
      break;
    case 2: // star
      poly(5, -Math.PI / 2, 0.45);
      break;
    case 3: // triangle
      poly(3);
      break;
    case 4: // plus
      ctx.rect(x - r * 0.28, y - r * 0.85, r * 0.56, r * 1.7);
      ctx.rect(x - r * 0.85, y - r * 0.28, r * 0.57, r * 0.56);
      ctx.rect(x + r * 0.28, y - r * 0.28, r * 0.57, r * 0.56);
      break;
    case 5: // drop
      ctx.moveTo(x, y - r);
      ctx.bezierCurveTo(x + r * 1.1, y + r * 0.2, x + r * 0.6, y + r * 0.95, x, y + r * 0.95);
      ctx.bezierCurveTo(x - r * 0.6, y + r * 0.95, x - r * 1.1, y + r * 0.2, x, y - r);
      break;
    case 6: // square
      ctx.rect(x - r * 0.66, y - r * 0.66, r * 1.32, r * 1.32);
      break;
    case 7: // moon
      ctx.arc(x, y, r * 0.88, Math.PI * 0.28, Math.PI * 1.72);
      ctx.quadraticCurveTo(x - r * 0.35, y, x + r * 0.56, y + r * 0.68);
      break;
    case 8: // ring
      ctx.arc(x, y, r * 0.82, 0, Math.PI * 2);
      ctx.arc(x, y, r * 0.42, 0, Math.PI * 2, true);
      break;
    case 9: // two bars
      ctx.rect(x - r * 0.75, y - r * 0.65, r * 1.5, r * 0.45);
      ctx.rect(x - r * 0.75, y + r * 0.2, r * 1.5, r * 0.45);
      break;
    case 10: // diamond
      poly(4);
      break;
    default: // hourglass
      ctx.moveTo(x - r * 0.75, y - r * 0.85);
      ctx.lineTo(x + r * 0.75, y - r * 0.85);
      ctx.lineTo(x - r * 0.75, y + r * 0.85);
      ctx.lineTo(x + r * 0.75, y + r * 0.85);
      ctx.closePath();
  }
  ctx.fill();
}
