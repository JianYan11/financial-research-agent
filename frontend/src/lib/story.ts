// Story mode: short captions that explain the incident while the run plays.
import type { NewsEvent } from "./run";

/** Caption shown when each news item arrives. Keys are event ids from data/events.json. */
export const STORY: Record<string, string> = {
  peak: "October 6: Nvidia is at a record high. Most small investors are happy. Some big funds quietly sell a little.",
  nyt_report: "October 29: The New York Times reports on the CEO. Fast traders and short sellers react first. Small investors mostly shrug.",
  spy_claims: "November 6: Spy claims appear in the news. They are not proven, but fear spreads from friend to friend.",
  affair_admitted: "Sunday, November 8: Huang admits an affair. The stock market is closed, so only 24-hour crypto traders can act. Everyone else waits for Monday.",
  lawsuit: "November 9: A lawsuit. The price falls at the open, because the weekend news hits all at once.",
  resigns: "November 12: Huang resigns. Funds sell, but small investors rush in to 'buy the dip'. Watch the blue team grow.",
  sec_report: "November 20: A report says the market regulator is looking at the accounting. Panic: the worst week since 2008.",
  returns: "November 23: Huang comes back as CEO. Short sellers must buy back fast (a 'short squeeze'), and the price jumps.",
  more_affairs: "December 14: More affair reports. Tired investors give up, and the price ends near half of its October top.",
};

export const STORY_END =
  "The end. The simulated crowd fell, bounced and fell again, like the real stock. Open the Stats tab to see how close it came.";

export function captionFor(ev: NewsEvent): string {
  return STORY[ev.id] ?? `${ev.title}. ${ev.text}`;
}
