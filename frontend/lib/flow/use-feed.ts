"use client";

import { useEffect, useState } from "react";
import { openFeed } from "./feed.ts";
import type { Feed, FlowId } from "./types.ts";

const EMPTY: Feed = { state: "connecting", blocks: [], stories: [], wires: [] };

export function useFeed(flow: FlowId): Feed {
  const [held, setHeld] = useState({ flow, feed: EMPTY });
  useEffect(() => openFeed(flow, (feed) => setHeld({ flow, feed })), [flow]);
  // Until the new feed has spoken, the other flow's stories must not show.
  return held.flow === flow ? held.feed : EMPTY;
}
