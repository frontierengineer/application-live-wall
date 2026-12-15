// A number on its way somewhere: pulled to where it goes as by a spring that never swings past it, so a tile that is
// sent on before it has arrived bends its path and never jerks.

export interface Spring { at: number; to: number; speed: number }

export const resting = (at: number): Spring => ({ at, to: at, speed: 0 });

const CLOSE_ENOUGH = 0.0002;

// Moves it on by some seconds, and answers whether it is still on its way. A higher pull arrives sooner.
export function advance(spring: Spring, pull: number, seconds: number): boolean {
  const away = spring.at - spring.to;
  const push = spring.speed + pull * away;
  const left = Math.exp(-pull * seconds);
  spring.at = spring.to + (away + push * seconds) * left;
  spring.speed = (spring.speed - pull * push * seconds) * left;
  if (Math.abs(spring.at - spring.to) > CLOSE_ENOUGH || Math.abs(spring.speed) > CLOSE_ENOUGH * 10) return true;
  arrive(spring);
  return false;
}

export function arrive(spring: Spring): void {
  spring.at = spring.to;
  spring.speed = 0;
}

// The Design System sets every duration to nothing when the person, or their operating system, asks for less motion.
export const motionReduced = (): boolean => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--frontier-duration-page')) === 0;
