"use client";
import { useQuery } from "@tanstack/react-query";
import type { Hex } from "@ethcm/api";
import { readTerms } from "@/lib/live/booking/api";
import { itemOf, termsMatch } from "@/lib/live/booking/check";

/** The terms from the API, only when they are the text the booking's hash covers. */
export function useTerms(id: Hex | undefined, termsHash: Hex | undefined, on = true) {
  const query = useQuery({
    queryKey: ["booking-terms", id, termsHash],
    queryFn: async ({ signal }) => {
      const text = await readTerms(id!, signal);
      return termsMatch(text, termsHash!) ? text : null;
    },
    enabled: on && !!id && !!termsHash,
    staleTime: Infinity,
    retry: 1,
  });
  const { data } = query;
  return { text: data ?? undefined, item: data ? itemOf(data) : undefined, wrong: data === null, failed: query.isError, retry: query.refetch };
}

export function Terms({ id, termsHash }: { id: Hex; termsHash: Hex }) {
  const terms = useTerms(id, termsHash);
  return (
    <details className="bk-evidence">
      <summary>Read the terms</summary>
      {terms.text ? <p>{terms.text}</p>
        : terms.wrong ? <p role="alert">The server&apos;s text does not match this booking, so it is not shown.</p>
        : terms.failed ? <><p role="alert">Could not read the terms.</p><button type="button" className="btn line small" onClick={() => terms.retry()}>Try again</button></>
        : <p role="status">Reading the terms</p>}
    </details>
  );
}
