import Image, { type StaticImageData } from "next/image";

export type { StaticImageData };

type Props = {
  src: StaticImageData;
  className?: string;
  sizes: string;
  /** Above the fold, so not lazy. */
  first?: boolean;
  fetchPriority?: "high";
  /** 90, because softer files looked blurred. Other values must be listed in next.config.ts. */
  quality?: number;
  [data: `data-${string}`]: string | undefined;
};

/** Every picture on the site. `pic` keeps the pointer off it, so it cannot be dragged or saved from a menu. */
export const Picture = ({ className, first, quality = 90, ...rest }: Props) => (
  <Image {...rest} alt="" className={className ? `pic ${className}` : "pic"} quality={quality} loading={first ? "eager" : "lazy"} draggable={false} />
);
