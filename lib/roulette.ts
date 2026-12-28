/** Opens the Roulette dialog (components/roulette/roulette-dialog.tsx, mounted once in the layout). */
export const ROULETTE_EVENT = "lf:roulette";

export function openRoulette() {
  window.dispatchEvent(new Event(ROULETTE_EVENT));
}
