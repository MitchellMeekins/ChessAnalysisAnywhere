type GameRef = {
  key: string;
  id: string;
  player: string;
  recordUrl: string;
  platform: string;
};
type Receipt = {
  id: string;
  key: string;
  metadata: Record<string, string>;
  state: "saved" | "pending";
  created: number;
  url?: string;
  queued?: number;
};
type Library = {
  records?: Receipt[];
  events?: unknown[];
  lichessCooldown?: number;
};
type Wire = {
  type: string;
  tabId: number;
  pageUrl?: string;
  key?: string;
  player?: string;
  pgn?: string;
  saveForReview?: boolean;
  action?: string;
  id?: string;
};
declare const navigation: EventTarget;
