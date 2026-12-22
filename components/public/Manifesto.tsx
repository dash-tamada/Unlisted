"use client";

import Link from "next/link";
import { MazeMark } from "@/components/brand/MazeMark";
import { lightUp, useScene, walkMaze } from "@/components/motion/scene";

const LINES = [
  { text: "not on any list.", gold: false },
  { text: "worth finding.", gold: true },
];
const BODY =
  "Considered evenings, hidden rooms and people worth meeting. UNLISTEDD is a home for meaningful offline experiences. The journey is part of the appeal.";

const WORDS = LINES.map((l) => l.text.split(" "));
const HEAD_COUNT = WORDS.flat().length;
/** The paragraph shares the span of a few headline words, so it reads as one
 *  breath rather than a word-by-word crawl. */
const wordAt = (i: number) => (i < HEAD_COUNT ? i : HEAD_COUNT + (i - HEAD_COUNT) * 0.16);

/** The brand's statement as a pinned scene: scrolling walks the maze behind
 *  the words and brings each word up out of the dark in turn. */
export function Manifesto() {
  const ref = useScene<HTMLElement>("pin", (el) => {
    const maze = walkMaze(el);
    const words = lightUp(el.querySelectorAll<HTMLElement>(".lit"), { span: 15, at: wordAt, floor: 0.1 });
    const button = lightUp(el.querySelectorAll<HTMLElement>(".manifesto__go"), { span: 15, at: () => 9.5 });
    return (p) => {
      maze(p);
      words(p);
      button(p);
    };
  });
  return (
    <section ref={ref} className="manifesto">
      <div className="manifesto__stage">
        <MazeMark mode="progress" className="manifesto__maze" />
        <div className="relative mx-auto w-full max-w-7xl px-4 sm:px-6">
          <h2 className="statement text-[clamp(3.25rem,10vw,9.5rem)] !leading-[0.98] text-on-surface">
            {LINES.map((line, l) => (
              <span key={line.text} className={line.gold ? "block text-primary" : "block"}>
                {WORDS[l].map((w) => (
                  <span key={w} className="lit">
                    {w}{" "}
                  </span>
                ))}
              </span>
            ))}
          </h2>
          <p className="mt-8 max-w-xl font-statement text-xl font-light leading-snug text-on-surface sm:mt-12 sm:text-2xl">
            {BODY.split(" ").map((w, i) => (
              <span key={i} className="lit">
                {w}{" "}
              </span>
            ))}
          </p>
          <Link href="/events" className="manifesto__go btn-door eyebrow mt-10">
            Find your way in
          </Link>
        </div>
      </div>
    </section>
  );
}