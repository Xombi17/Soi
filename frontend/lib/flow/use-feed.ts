"use client";

import { useEffect, useState } from "react";
import { openFeed } from "./feed.ts";
import type { Feed } from "./types.ts";

const EMPTY: Feed = { state: "connecting", blocks: [], stories: [], wires: [] };

export function useFeed(): Feed {
  const [feed, setFeed] = useState(EMPTY);
  useEffect(() => openFeed(setFeed), []);
  return feed;
}
