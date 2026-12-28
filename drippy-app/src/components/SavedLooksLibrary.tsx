"use client";

import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { SavedLooks } from "./SavedLooks";

export function SavedLooksLibrary() {
  const looks = useLiveQuery(() => db.outfits.orderBy("createdAt").reverse().toArray());
  return <main className="space-y-3 p-4 pb-28">
    <nav className="flex gap-4 text-sm" aria-label="Saved looks navigation">
      <Link href="/" className="underline">Home</Link>
      <Link href="/style" className="underline">Style Lab</Link>
    </nav>
    <SavedLooks looks={looks} />
  </main>;
}
