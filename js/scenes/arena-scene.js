import { CANVAS_WIDTH, CANVAS_HEIGHT } from '../config.js';
import { state } from '../state.js';
import {
  createGorgonaBoss, resetGorgonaBoss,
  updateGorgonaBoss, drawGorgonaBoss,
  serializeGorgonaBoss, syncGorgonaBoss
} from '../bosses/gorgona.js';

const boss = createGorgonaBoss(
  CANVAS_WIDTH / 2,
  CANVAS_HEIGHT / 2,
  Math.hypot(CANVAS_WIDTH, CANVAS_HEIGHT),
  false
);

export const arenaScene = {
  id: 'arena',
  name: 'Arena',
  folder: 'Rooms',
  width: CANVAS_WIDTH,
  height: CANVAS_HEIGHT,
  useCamera: false,
  obstacles: [],
  boss,

  onEnter(now) {
    resetGorgonaBoss(boss, this.width / 2, this.height / 2, Math.hypot(this.width, this.height), now);
  },

  update(now, onLocalPetrified) {
    updateGorgonaBoss(boss, state.players, this.obstacles, now, onLocalPetrified);
  },

  drawFloor(ctx) {
    ctx.fillStyle = '#181b24';
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.strokeStyle = '#252a36';
    ctx.lineWidth = 1;
    for (let x = 30; x < this.width; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
      ctx.stroke();
    }
    for (let y = 30; y < this.height; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }
    drawGorgonaBoss(ctx, boss, this.obstacles, performance.now());
  },

  drawHud() {},

  serialize(now) {
    return serializeGorgonaBoss(boss, now);
  },

  sync(data, now) {
    syncGorgonaBoss(boss, data, now);
  }
};
