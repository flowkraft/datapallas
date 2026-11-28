/** A key's badge next to the button it works ("P", "Alt+1"): the letter keys work alone while not typing, Alt+the letter anywhere. */
export function Key({ k }: { k: string }) {
  return <kbd className="kbd kbd-xs ml-1 opacity-70 font-mono" aria-hidden="true">{k}</kbd>;
}
