import { SavedLooksLibrary } from "@/components/SavedLooksLibrary";
import OutfitStudio from "@/components/OutfitStudio";

export default async function StyleLabPage({ searchParams }: {
  searchParams: Promise<{ item?: string | string[]; look?: string | string[]; library?: string | string[] }>;
}) {
  const { item, look, library } = await searchParams;
  if (library === "1") return <SavedLooksLibrary />;
  const id = typeof item === "string" ? Number(item) : 0;
  const anchorId = Number.isSafeInteger(id) && id > 0 ? id : 0;
  const lookId = typeof look === "string" && Number.isSafeInteger(Number(look)) && Number(look) > 0 ? Number(look) : 0;
  return <div className="p-4"><OutfitStudio key={anchorId + ":" + lookId} initialAnchorId={anchorId} lookId={lookId} /></div>;
}
