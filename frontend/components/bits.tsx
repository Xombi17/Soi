"use client";
import { Back } from "@/components/bits-back";
import { Hold } from "@/components/bits-hold";
import { Own } from "@/components/bits-own";
import { Scan } from "@/components/bits-scan";
import { Pick } from "@/components/bits-token";
import { Reveal } from "@/components/motion";

export const Bits = () => (
  <Reveal className="bits">
    <Scan />
    <Pick />
    <Hold />
    <Own />
    <Back />
  </Reveal>
);
