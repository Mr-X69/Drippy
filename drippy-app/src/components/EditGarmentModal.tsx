"use client";

import { processPhoto,type Photo } from "@/lib/garment-photo";
import { list,userValue,type Evidence } from "@/lib/evidence";
import { GarmentReview,PhotoReview } from "./GarmentReview";
import {useLiveQuery} from "dexie-react-hooks";
import {db} from "@/lib/db";
import {parseCategoryFromAi,resolveColorFromAi} from "./AddGarmentModal";
import {requestSuggestion,type VisionSuggestion} from "@/lib/garment-vision";
import ModalSheet from "./ModalSheet";
import React, { useState, useRef } from "react";
import Image from "next/image";
import {
  X,
  Sparkles,
  Waves,
  Check,
  ChevronDown,
  Trash2,
  Camera,
  Link as LinkIcon,
  Tag,
  AlertTriangle,
} from "lucide-react";
import {
  editWardrobeItem,
  GarmentCategory,
  LaundryStatus,
  WardrobeItem,
  safeDeleteWardrobeItem,
} from "@/lib/db";
import { OCCASIONS, DETAIL_FIELDS, type GarmentDetails } from "@/lib/garment-vision";
import { cn } from "@/lib/utils";
import { SecondaryColor } from "./SecondaryColor";
import { CLOTHING_COLORS, type PracticalColor } from "@/lib/colors";
import { getNeutralPlaceholder } from "@/lib/placeholders";

interface EditGarmentModalProps {
  item: WardrobeItem | null;
  isOpen: boolean;
  onClose: () => void;
  onGarmentUpdated?: (updated: WardrobeItem) => void;
  onGarmentDeleted?: (id: number) => void;
}

const CATEGORY_CHIPS: { label: string; value: GarmentCategory }[] = [
  { label: "Top", value: "tops" },
  { label: "Bottom", value: "bottoms" },
  { label: "Outerwear", value: "outerwear" },
  { label: "Footwear", value: "shoes" },
  { label: "Accessory", value: "accessories" },
  { label: "One-Piece", value: "one-piece" },
];

const OCCASION_PILLS = OCCASIONS;

export default function EditGarmentModal({
  item,
  isOpen,
  onClose,
  onGarmentUpdated,
  onGarmentDeleted,
}: EditGarmentModalProps) {
  if (!isOpen || !item || !item.id) return null;

  return (
    <EditGarmentSheet
      key={item.id}
      item={item}
      onClose={onClose}
      onGarmentUpdated={onGarmentUpdated}
      onGarmentDeleted={onGarmentDeleted}
    />
  );
}

interface EditGarmentSheetProps {
  item: WardrobeItem;
  onClose: () => void;
  onGarmentUpdated?: (updated: WardrobeItem) => void;
  onGarmentDeleted?: (id: number) => void;
}

function EditGarmentSheet({
  item,
  onClose,
  onGarmentUpdated,
  onGarmentDeleted,
}: EditGarmentSheetProps) {
  const [name, setName] = useState(item.name || "");
  const [category, setCategory] = useState<GarmentCategory>(
    (item.category || "tops") as GarmentCategory
  );
  const source=useLiveQuery(()=>db.originals.get(item.id!),[item.id]);
  const [photo,setPhoto]=useState<Photo>();
  const [suggestion,setSuggestion]=useState<VisionSuggestion>();
  const [analyzing,setAnalyzing]=useState(false);
  const [evidence,setEvidence]=useState<Evidence>(item.evidence??{});
  const mark=(key:string)=>setEvidence(prev=>({...prev,[key]:userValue}));
  const [details, setDetails] = useState<GarmentDetails>(() => Object.fromEntries(DETAIL_FIELDS.filter(key => key !== "subCategory").map(key => [key, item[key]??(key==="seasons"?item.season.join(", "):key==="keywords"?item.tags.filter(t=>![item.category,item.laundryStatus,...(item.occasions??[]).map(x=>x.toLowerCase())].includes(t)).join(", "):undefined)])));
  const [subCategory, setSubCategory] = useState(item.subCategory || "");
  const [brand, setBrand] = useState(item.brand || "");
  const [selectedColor, setSelectedColor] = useState<PracticalColor>(() => {
    return (
      CLOTHING_COLORS.find(
        (c) => c.hex.toLowerCase() === (item.color || "").toLowerCase()
      ) ||
      CLOTHING_COLORS.find(
        (c) => c.name.toLowerCase() === (item.color || "").toLowerCase()
      ) ||
      { name: item.color || "Unspecified", hex: item.color || "" }
    );
  });
  const [isColorDropdownOpen, setIsColorDropdownOpen] = useState(false);
  const [selectedOccasions, setSelectedOccasions] = useState<string[]>(
    () => item.occasions || []
  );
  const [laundryStatus, setLaundryStatus] = useState<LaundryStatus>(
    item.laundryStatus || "clean"
  );
  const [imageUrl, setImageUrl] = useState(item.imageUrl || "");
  const [isUrlInputOpen, setIsUrlInputOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");
  const [readingPhoto, setReadingPhoto] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const selection = useRef(0);
  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = "";
    if (!file) return;
    const generation = ++selection.current;
    setReadingPhoto(true);
    setSaveError("");
    try {
      const next = await processPhoto(file);
      if (generation === selection.current){setPhoto(next);setSuggestion(undefined);setImageUrl(next.cutout??next.original);}
    } catch (error) {
      if (generation === selection.current) setSaveError(error instanceof Error ? error.message : "Could not load photo.");
    } finally {
      if (generation === selection.current) setReadingPhoto(false);
    }
  };

  const toggleOccasion = (occ: string) => {
    mark("occasions");
    setSelectedOccasions((prev) =>
      prev.includes(occ) ? prev.filter((o) => o !== occ) : [...prev, occ]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readingPhoto || !name.trim() || !item.id) return;

    setSaveError("");
    setIsSubmitting(true);
    try {
      const finalImage =
        imageUrl === item.imageUrl ? item.imageUrl : imageUrl.trim() || getNeutralPlaceholder(category, selectedColor.hex);

      const updatedFields: Partial<WardrobeItem> = {
        ...details,evidence,season:list(details.seasons),
        name: name.trim(),
        category,
        subCategory: subCategory.trim() || undefined,
        brand: brand.trim() || undefined,
        color: selectedColor.hex,
        imageUrl: finalImage,
        tags: [
          category,
          laundryStatus,...list(details.keywords),
          ...selectedOccasions.map((o) => o.toLowerCase()),
        ],
        occasions: selectedOccasions,
        laundryStatus,
        updatedAt: Date.now(),
      };

      const fullUpdated = await editWardrobeItem(item.id, updatedFields, conflicts =>
        window.confirm(
          "This category no longer fits these Planner roles. Saving will remove this garment from the listed roles only. Other pieces and Rest Days stay in place.\n\n" +
          conflicts.join("\n") + "\n\nSave changes and remove these assignments? Cancel keeps all records unchanged."
        ),photo?.cutout===finalImage?photo?.original:undefined
      );
      if (!fullUpdated) return;

      if (onGarmentUpdated) {
        onGarmentUpdated(fullUpdated);
      }

      onClose();
    } catch (err) {
      setSaveError("Could not save changes. Check that the garment still exists and try again.");
      console.error("Failed to update garment:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!item.id) return;
    setSaveError("");
    setIsSubmitting(true);
    try {
      await safeDeleteWardrobeItem(item.id);
      if (onGarmentDeleted) {
        onGarmentDeleted(item.id);
      }
      onClose();
    } catch (err) {
      setSaveError("Could not delete the garment. Try again.");
      console.error("Failed to delete garment:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalSheet label="Edit garment" onDismiss={onClose}>
      <div className="absolute inset-0" onClick={onClose} />

      <div className="relative w-full max-w-md bg-[#F9F8F6] rounded-t-3xl border-t border-[#EAE7E1] shadow-2xl flex flex-col max-h-[92vh] overflow-hidden animate-in slide-in-from-bottom duration-300">
        {saveError && <p role="alert" className="mx-5 mt-2 text-sm text-[#9A4C3D]">{saveError}</p>}
        {/* Grab Handle */}
        <div
          className="w-10 h-1.5 bg-[#D8D4CC] rounded-full mx-auto mt-2.5 mb-1 cursor-pointer hover:bg-[#8C887B] transition-colors"
          onClick={onClose}
        />

        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-2.5 border-b border-[#EAE7E1]">
          <div>
            <span className="text-[10px] font-semibold tracking-widest uppercase text-[#8C887B]">
              Wardrobe Piece
            </span>
            <h2 className="text-lg font-bold tracking-tight text-[#1A1A1A] mt-0.5">
              Edit Garment
            </h2>
          </div>

          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-[#EFECE6] text-[#1A1A1A] flex items-center justify-center hover:bg-[#EAE7E1] transition-colors active:scale-95"
            aria-label="Close modal"
          >
            <X size={15} />
          </button>
        </div>

        {/* Form Body */}
        <form
          id="edit-garment-form"
          onSubmit={handleSave}
          className="flex-1 overflow-y-auto no-scrollbar px-5 py-4 flex flex-col gap-4 pb-24"
        >
          {/* Top Image Preview + Change Actions */}
          <div className="flex items-center gap-4 bg-[#FFFFFF] p-3 rounded-2xl border border-[#EAE7E1]">
            <div className="relative aspect-[3/4] w-20 rounded-xl overflow-hidden bg-[#EFECE6] flex-shrink-0">
              <Image
                src={imageUrl || getNeutralPlaceholder(category, selectedColor.hex)}
                alt={name || "Garment preview"}
                fill
                unoptimized
                className="object-cover"
              />
            </div>

            <div className="flex-1 flex flex-col justify-center gap-2">
              <span className="text-xs font-semibold text-[#1A1A1A]">
                Garment Visual
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2.5 py-1.5 rounded-xl bg-[#EFECE6] text-[#1A1A1A] text-[11px] font-medium flex items-center gap-1 hover:bg-[#E2E0D8] transition-colors"
                >
                  <Camera size={12} />
                  <span>Replace Photo</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsUrlInputOpen(!isUrlInputOpen)}
                  className="px-2.5 py-1.5 rounded-xl border border-[#EAE7E1] text-[#8C887B] hover:text-[#1A1A1A] text-[11px] font-medium flex items-center gap-1"
                >
                  <LinkIcon size={12} />
                  <span>URL</span>
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageFileChange}
                className="hidden"
              />

              {isUrlInputOpen && (
                <div className="flex items-center gap-1.5 mt-1">
                  <input
                    type="url"
                    placeholder="Paste image URL..."
                    value={urlDraft}
                    onChange={(e) => setUrlDraft(e.target.value)}
                    className="flex-1 text-[11px] bg-[#F9F8F6] border border-[#EAE7E1] rounded-lg px-2 py-1 text-[#1A1A1A]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (urlDraft.trim()) {
                        selection.current++;
                        setReadingPhoto(false);
                        selection.current++;setPhoto(undefined);setSuggestion(undefined);setImageUrl(urlDraft.trim());
                        setUrlDraft("");
                        setIsUrlInputOpen(false);
                      }
                    }}
                    className="px-2 py-1 bg-[#2D3A2F] text-white text-[11px] rounded-lg"
                  >
                    Apply
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Garment Name */}
          <div>
            <label className="text-[10px] font-semibold uppercase tracking-widest text-[#8C887B] block mb-1.5">
              Garment Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => {mark("name");setName(e.target.value);}}
              placeholder="e.g. Pleated Slate Wool Trousers"
              className="w-full bg-[#FFFFFF] border border-[#EAE7E1] rounded-2xl px-4 py-3 text-xs text-[#1A1A1A] placeholder-[#8C887B] focus:outline-none focus:ring-1 focus:ring-[#2D3A2F] font-medium"
            />
          </div>

          {/* Category Chips */}
          <div>
            <label className="text-[10px] font-semibold uppercase tracking-widest text-[#8C887B] block mb-1.5">
              Category
            </label>
            <div className="grid grid-cols-3 gap-2">
              {CATEGORY_CHIPS.map((cat) => {
                const isSelected = category === cat.value;
                return (
                  <button
                    key={cat.value}
                    type="button"
                    onClick={() => {mark("category");setCategory(cat.value);}}
                    className={cn(
                      "py-2 px-3 rounded-xl text-xs font-medium tracking-wide transition-all border",
                      isSelected
                        ? "bg-[#2D3A2F] text-[#F9F8F6] border-[#2D3A2F] font-semibold shadow-2xs"
                        : "bg-[#FFFFFF] text-[#8C887B] border-[#EAE7E1] hover:text-[#1A1A1A]"
                    )}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Brand & Subcategory in 2 Columns */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] font-semibold uppercase tracking-widest text-[#8C887B] block mb-1.5">
                Brand
              </label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g. Studio Nicholson"
                className="w-full bg-[#FFFFFF] border border-[#EAE7E1] rounded-2xl px-3.5 py-2.5 text-xs text-[#1A1A1A] placeholder-[#8C887B] focus:outline-none focus:ring-1 focus:ring-[#2D3A2F]"
              />
            </div>

            <div>
              <label className="text-[10px] font-semibold uppercase tracking-widest text-[#8C887B] block mb-1.5">
                Sub-Category
              </label>
              <input
                type="text"
                value={subCategory}
                onChange={(e) => {mark("subCategory");setSubCategory(e.target.value);}}
                placeholder="e.g. Tailoring / Knitwear"
                className="w-full bg-[#FFFFFF] border border-[#EAE7E1] rounded-2xl px-3.5 py-2.5 text-xs text-[#1A1A1A] placeholder-[#8C887B] focus:outline-none focus:ring-1 focus:ring-[#2D3A2F]"
              />
            </div>
          </div>

          {/* Color Tone Swatch Dropdown */}
          <div>
            <label className="text-[10px] font-semibold uppercase tracking-widest text-[#8C887B] block mb-1.5">
              Primary Color Tone
            </label>
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsColorDropdownOpen(!isColorDropdownOpen)}
                className="w-full bg-[#FFFFFF] border border-[#EAE7E1] rounded-2xl p-2.5 flex items-center justify-between text-xs text-[#1A1A1A] shadow-2xs"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-4 h-4 rounded-full border border-black/15 shadow-2xs"
                    style={{ backgroundColor: selectedColor.hex }}
                  />
                  <span className="font-semibold">{selectedColor.name}</span>
                  <span className="text-[10px] text-[#8C887B] uppercase tracking-wider">
                    {selectedColor.hex}
                  </span>
                </div>
                <ChevronDown size={14} className="text-[#8C887B]" />
              </button>

              {isColorDropdownOpen && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-[#FFFFFF] border border-[#EAE7E1] rounded-2xl p-2 shadow-xl z-30 max-h-48 overflow-y-auto no-scrollbar grid grid-cols-2 gap-1 animate-in fade-in zoom-in-95">
                  {CLOTHING_COLORS.map((col) => (
                    <button
                      key={col.hex + col.name}
                      type="button"
                      onClick={() => {
                        mark("color");setSelectedColor(col);
                        setIsColorDropdownOpen(false);
                      }}
                      className={cn(
                        "flex items-center gap-2 p-1.5 rounded-xl text-left text-xs transition-colors",
                        selectedColor.name === col.name
                          ? "bg-[#EFECE6] font-semibold"
                          : "hover:bg-[#F9F8F6]"
                      )}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/10 flex-shrink-0"
                        style={{ backgroundColor: col.hex }}
                      />
                      <span className="truncate">{col.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Suitable Occasions */}
          <div>
            <label className="text-[10px] font-semibold uppercase tracking-widest text-[#8C887B] block mb-1.5">
              Suitable Occasions
            </label>
            <div className="flex flex-wrap gap-1.5">
              {OCCASION_PILLS.map((occ) => {
                const isSelected = selectedOccasions.includes(occ);
                return (
                  <button
                    key={occ}
                    type="button"
                    onClick={() => toggleOccasion(occ)}
                    className={cn(
                      "px-3 py-1.5 rounded-full text-xs font-medium tracking-wide transition-all border flex items-center gap-1",
                      isSelected
                        ? "bg-[#2D3A2F] text-[#F9F8F6] border-[#2D3A2F] font-semibold shadow-2xs"
                        : "bg-[#FFFFFF] text-[#8C887B] border-[#EAE7E1] hover:text-[#1A1A1A]"
                    )}
                  >
                    {isSelected && <Check size={11} strokeWidth={3} />}
                    <span>{occ}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Laundry Status Toggle */}
          <div>
            <label className="text-[10px] font-semibold uppercase tracking-widest text-[#8C887B] block mb-1.5">
              Laundry Status
            </label>
            <div className="grid grid-cols-2 gap-2 bg-[#EFECE6] p-1 rounded-2xl border border-[#EAE7E1]">
              <button
                type="button"
                onClick={() => setLaundryStatus("clean")}
                className={cn(
                  "py-2 px-3 rounded-xl text-xs font-medium tracking-wide flex items-center justify-center gap-1.5 transition-all",
                  laundryStatus === "clean"
                    ? "bg-[#FFFFFF] text-[#2D3A2F] font-semibold shadow-xs"
                    : "text-[#8C887B] hover:text-[#1A1A1A]"
                )}
              >
                <Sparkles
                  size={14}
                  className={laundryStatus === "clean" ? "text-[#2D3A2F]" : "text-[#8C887B]"}
                />
                <span>Clean & Ready</span>
              </button>

              <button
                type="button"
                onClick={() => setLaundryStatus("in_wash")}
                className={cn(
                  "py-2 px-3 rounded-xl text-xs font-medium tracking-wide flex items-center justify-center gap-1.5 transition-all",
                  laundryStatus === "in_wash"
                    ? "bg-[#FFFFFF] text-[#9A4C3D] font-semibold shadow-xs"
                    : "text-[#8C887B] hover:text-[#1A1A1A]"
                )}
              >
                <Waves
                  size={14}
                  className={laundryStatus === "in_wash" ? "text-[#9A4C3D]" : "text-[#8C887B]"}
                />
                <span>In Wash / Hamper</span>
              </button>
            </div>
          </div>

          <SecondaryColor value={details.secondaryColor} onChange={secondaryColor => { mark("secondaryColor");setDetails({ ...details, secondaryColor }); }} />
          <PhotoReview current={imageUrl} photo={photo??(source&&[source.image,item.imageUrl].includes(imageUrl)?{original:source.image,cutout:item.imageUrl}:undefined)}
            choose={s=>{selection.current++;setSuggestion(undefined);setImageUrl(s);}}/>
          <GarmentReview skipSub value={details} change={(k,v)=>{setDetails({...details,[k]:v});setEvidence({...evidence,[k]:userValue});}}
            color={selectedColor.name} setColor={s=>{mark("color");setSelectedColor(resolveColorFromAi(s));}} evidence={evidence}/>
          {/^data:image\/(png|jpeg|webp);/.test(imageUrl)&&<button type="button" className="py-2 text-sm underline" disabled={analyzing||readingPhoto}
            onClick={async()=>{
              const generation=selection.current;
              setAnalyzing(true);setSuggestion(undefined);setSaveError("");
              try{
                const data=await requestSuggestion(imageUrl,new AbortController().signal);
                if(generation===selection.current)setSuggestion(data);
              }catch{setSaveError("Analysis failed. Existing details are unchanged.");}
              finally{setAnalyzing(false);}
            }}>{analyzing?"Checking photo…":"Send to Gemini for new suggestions"}</button>}
          {suggestion&&<div className="flex flex-wrap gap-2 text-xs"><p>Apply individual suggestions. Other fields stay unchanged.</p>
            {(["name","category","color","occasions",...DETAIL_FIELDS] as const).map(k=>suggestion[k]?.length?
              <button type="button" className="rounded-lg border p-2" key={k} onClick={()=>{
                if(k==="category") setCategory(parseCategoryFromAi(suggestion.category));
                else if(k==="color")setSelectedColor(resolveColorFromAi(suggestion.color));
                else if(k==="name")setName(suggestion.name);
                else if(k==="occasions")setSelectedOccasions(suggestion.occasions);
                else if(k==="subCategory")setSubCategory(suggestion[k]!);
                else setDetails({...details,[k]:suggestion[k]});
                setEvidence({...evidence,[k]:suggestion.evidence?.[k]??{confidence:"unknown",source:"inferred"}});
              }}>Use {k} · {String(suggestion[k])} ({suggestion.evidence?.[k]?.confidence??"unknown"})</button>:null)}
          </div>}
          {/* Danger Zone: Delete Garment */}
          <div className="pt-2 border-t border-[#EAE7E1]">
            {!showDeleteConfirm ? (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="w-full py-2.5 px-3 rounded-2xl border border-[#EAE7E1] text-[#9A4C3D] hover:bg-[#FDF2F0] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Trash2 size={13} />
                <span>Delete Garment from Wardrobe</span>
              </button>
            ) : (
              <div className="p-3 bg-[#FDF2F0] border border-[#E08A7C]/40 rounded-2xl flex flex-col gap-2 animate-in fade-in">
                <div className="flex items-start gap-2 text-xs text-[#9A4C3D]">
                  <AlertTriangle size={15} className="flex-shrink-0 mt-0.5" />
                  <span>
                    Are you sure? This will remove <strong>{name}</strong> from your collection and clear references in planned slots.
                  </span>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={isSubmitting}
                    className="flex-1 py-1.5 rounded-xl bg-[#9A4C3D] text-white text-xs font-semibold hover:bg-[#833D30] transition-colors"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowDeleteConfirm(false)}
                    className="flex-1 py-1.5 rounded-xl border border-[#D8D4CC] text-[#1A1A1A] text-xs font-medium hover:bg-white"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </form>

        {/* Sticky Action Footer */}
        <div className="sticky bottom-0 bg-[#F9F8F6]/95 backdrop-blur-md px-5 pt-3 pb-7 border-t border-[#EAE7E1] z-20">
          <button
            type="submit"
            form="edit-garment-form"
            disabled={readingPhoto || isSubmitting || !name.trim()}
            className={cn(
              "w-full py-3.5 rounded-full text-xs font-semibold tracking-wider uppercase transition-all shadow-md active:scale-98 flex items-center justify-center gap-2",
              !name.trim() || isSubmitting
                ? "bg-[#2D3A2F]/50 text-[#F9F8F6] cursor-not-allowed"
                : "bg-[#2D3A2F] text-[#F9F8F6] hover:bg-[#222c24]"
            )}
          >
            <Tag size={14} />
            <span>{isSubmitting ? "Saving..." : "Save Changes"}</span>
          </button>
        </div>
      </div>
    </ModalSheet>
  );
}
