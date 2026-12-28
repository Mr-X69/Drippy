"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useCallback, useSyncExternalStore } from "react";
import { liveQuery } from "dexie";
import { db, type WardrobeItem } from "@/lib/db";
import { getNeutralPlaceholder } from "@/lib/placeholders";

type Props = { item: WardrobeItem; grid?: boolean };

// Multiple outfits can show the same garment. Keep a single live read
// per ID and release its payload as soon as the last photo unmounts.
const photos = new Map<number, {
  url: string;
  listeners: Set<() => void>;
  stop: () => void;
}>();

function usePhoto(item: WardrobeItem) {
  const id = item.imageUrl ? undefined : item.id;
  const subscribe = useCallback((notify: () => void) => {
    if (!id) return () => {};
    let entry = photos.get(id);
    if (!entry) {
      const listeners = new Set<() => void>();
      const subscription = liveQuery(async () => (await db.wardrobe_items.get(id))?.imageUrl ?? "")
        .subscribe({
          next(url) {
            const current = photos.get(id);
            if (current?.listeners !== listeners) return;
            current.url = url;
            listeners.forEach(listener => listener());
          },
          error(error) { console.error("Could not load garment photo", error); },
        });
      entry = { url: "", listeners, stop: () => subscription.unsubscribe() };
      photos.set(id, entry);
    }
    entry.listeners.add(notify);
    return () => {
      entry.listeners.delete(notify);
      if (!entry.listeners.size) {
        entry.stop();
        photos.delete(id);
      }
    };
  }, [id]);
  return useSyncExternalStore(subscribe, () => id ? photos.get(id)?.url ?? "" : item.imageUrl, () => item.imageUrl);
}

function Photo({ item, grid }: Props) {
  const source = usePhoto(item);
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
