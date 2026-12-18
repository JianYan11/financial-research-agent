// Story mode: short captions that explain the incident while the run plays.
import type { NewsEvent } from "./run";

/** Caption shown when each news item arrives. Keys are event ids from data/events.json. */
export const STORY: Record<string, string> = {
  peak: "10 月 6 日：英伟达股价创历史新高。大多数散户都很开心，一些大基金悄悄卖出了一点。",
  nyt_report: "10 月 29 日：《纽约时报》发布关于 CEO 的报道。快速交易者和卖空者最先反应，散户大多不以为意。",
  spy_claims: "11 月 6 日：新闻中出现间谍指控。虽然未经证实，但恐慌在朋友之间传开。",
  affair_admitted: "11 月 8 日（周日）：黄仁勋承认婚外情。股市休市，只有 24 小时加密平台交易者能动手，其他人只能等周一。",
  lawsuit: "11 月 9 日：遭到起诉。周末的消息在开盘时集中爆发，股价应声下跌。",
  resigns: "11 月 12 日：黄仁勋辞职。基金卖出，但散户蜂拥“抄底”。看，蓝队在壮大。",
  sec_report: "11 月 20 日：报道称市场监管机构正在审查会计账目。恐慌来袭：2008 年以来最差的一周。",
  returns: "11 月 23 日：黄仁勋重返 CEO 职位。卖空者被迫迅速买回（“逼空”），股价大涨。",
  more_affairs: "12 月 14 日：更多婚外情报道。疲惫的投资者选择放弃，股价最终跌到 10 月高点的一半左右。",
};

export const STORY_END =
  "故事结束。模拟人群让股价下跌、反弹、再下跌，和真实股票一样。打开“数据”标签页，看看模拟有多接近真实。";

export function captionFor(ev: NewsEvent): string {
  return STORY[ev.id] ?? `${ev.title}。${ev.text}`;
}
