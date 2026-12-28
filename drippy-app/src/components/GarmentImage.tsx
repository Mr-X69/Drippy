"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type WardrobeItem } from "@/lib/db";
import { getNeutralPlaceholder } from "@/lib/placeholders";

type Props = { item: WardrobeItem; grid?: boolean };

function Photo({ item, grid }: Props) {
  const source = useLiveQuery(async () => {
    if (item.imageUrl || !item.id) return item.imageUrl;
    return (await db.wardrobe_items.get(item.id))?.imageUrl ?? "";
  }, [item.id, item.imageUrl], item.imageUrl);
  const [failed, setFailed] = useState<string>();
  const fallback = getNeutralPlaceholder(item.category, item.color);
  return <Image unoptimized fill loading="lazy" decoding="async"
    sizes={grid ? "(max-width: 448px) 50vw, 220px" : "150px"}
    src={source && source !== failed && source.trim() ? source : fallback}
    onError={() => setFailed(source)}
    alt={item.name}
    className={grid ? "object-cover transition-transform duration-700 ease-out group-hover:scale-105" : "object-contain"} />;
}

export default function GarmentImage({item, grid}: Props) {
  const host = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!grid || !host.current || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting),
      { rootMargin: "600px 0px" });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [grid]);
  if (!grid) return <Photo key={item.id} item={item} />;
  return <span ref={host} className="absolute inset-0">
    {(near || typeof IntersectionObserver === "undefined") && <Photo key={item.id} item={item} grid />}
  </span>;
}
