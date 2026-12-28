import OutfitStudio from "@/components/OutfitStudio";

export default async function StyleLabPage({ searchParams }: {
  searchParams: Promise<{ item?: string | string[] }>;
}) {
  const { item } = await searchParams;
  const id = typeof item === "string" ? Number(item) : 0;
  const anchorId = Number.isSafeInteger(id) && id > 0 ? id : 0;
  return <div className="p-4"><OutfitStudio key={anchorId} initialAnchorId={anchorId} /></div>;
}
