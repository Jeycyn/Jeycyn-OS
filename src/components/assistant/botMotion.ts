/**
 * Pure movement model for the floating assistant. No DOM or React here so it can be unit-tested.
 * The bot drifts at a constant, deliberately slow speed, bounces off the screen edges and
 * gently changes heading every few seconds so its path feels organic.
 */

export const BOT_SPEED_PX_PER_SEC = 16;

export interface BotBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface BotState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Time (seconds, same clock as `nowSec`) of the next gentle heading change. */
  nextTurnAtSec: number;
}

type Rand = () => number;

function velocityFromAngle(angle: number): { vx: number; vy: number } {
  return {
    vx: Math.cos(angle) * BOT_SPEED_PX_PER_SEC,
    vy: Math.sin(angle) * BOT_SPEED_PX_PER_SEC,
  };
}

export function clampBotToBounds(state: BotState, bounds: BotBounds): BotState {
  return {
    ...state,
    x: Math.min(Math.max(state.x, bounds.minX), Math.max(bounds.minX, bounds.maxX)),
    y: Math.min(Math.max(state.y, bounds.minY), Math.max(bounds.minY, bounds.maxY)),
  };
}

export function createBotState(bounds: BotBounds, nowSec: number, rand: Rand): BotState {
  const { vx, vy } = velocityFromAngle(rand() * Math.PI * 2);
  return clampBotToBounds(
    {
      x: bounds.minX + rand() * Math.max(0, bounds.maxX - bounds.minX),
      y: bounds.minY + rand() * Math.max(0, bounds.maxY - bounds.minY),
      vx,
      vy,
      nextTurnAtSec: nowSec + 4 + rand() * 6,
    },
    bounds
  );
}

export function stepBot(
  state: BotState,
  dtSec: number,
  bounds: BotBounds,
  nowSec: number,
  rand: Rand
): BotState {
  // A background tab can hand us a huge delta; cap it so the bot never teleports.
  const dt = Math.min(Math.max(dtSec, 0), 0.1);

  let { x, y, vx, vy, nextTurnAtSec } = state;

  if (nowSec >= nextTurnAtSec) {
    const heading = Math.atan2(vy, vx) + (rand() - 0.5) * Math.PI * 0.9;
    ({ vx, vy } = velocityFromAngle(heading));
    nextTurnAtSec = nowSec + 4 + rand() * 6;
  }

  x += vx * dt;
  y += vy * dt;

  if (x < bounds.minX) {
    x = bounds.minX;
    vx = Math.abs(vx);
  } else if (x > bounds.maxX) {
    x = bounds.maxX;
    vx = -Math.abs(vx);
  }
  if (y < bounds.minY) {
    y = bounds.minY;
    vy = Math.abs(vy);
  } else if (y > bounds.maxY) {
    y = bounds.maxY;
    vy = -Math.abs(vy);
  }

  return { x, y, vx, vy, nextTurnAtSec };
}
