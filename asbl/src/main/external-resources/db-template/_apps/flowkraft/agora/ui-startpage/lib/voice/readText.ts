import type { BoardSlide } from "../hub-window/boardSlides";
import { speakable } from "./spokenForm";

/*
 * What R reads aloud (decision 35): on the Plans tab the slide shown, as a person would say it (its markdown's words, no code, no tables, no
 * addresses), in the voice of the plan's agent; on an agent tab the board's card shown, in that agent's voice: where it is ("Doing 1 of 3"),
 * then the card as a sentence (boardSlides.ts `spoken`: its title, its lines, its own notes; the plan tags are left out: they are file names).
 */
export const planSlideSpoken = (slideText: string): string => speakable(slideText);

export function boardCardSpoken(s: BoardSlide): string {
  return speakable([`${s.stamp.replace(/\s+/g, " ").trim()}.`, s.spoken].join("\n"));
}
