import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/autotag/route";
import { VisionQueue, parseSuggestion } from "@/lib/garment-vision";
import { parseReceipt } from "@/lib/receipt-import";

const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("@google/genai", async original => ({
  ...await original<typeof import("@google/genai")>(),
  GoogleGenAI: class { models = { generateContent }; },
}));

const suggestion = {
  name: "Printed dress", category: "One-piece", color: "Black", secondaryColor: "White",
  pattern: "floral", formality: "casual", uncertain: true, occasions: [],
};
// The route now verifies the full image, including decoded pixels.
import sharp from "sharp";
const bytes=await sharp({create:{width:100,height:100,channels:3,background:"navy"}}).jpeg().toBuffer();
const request = (signal?: AbortSignal) => new NextRequest("http://localhost/api/autotag", {
  method: "POST", body: JSON.stringify({ image: "data:image/jpeg;base64,"+bytes.toString("base64") }), signal,
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("garment intake", () => {
  it("rejects a forged JPEG before contacting Gemini",async()=>{
    vi.stubEnv("GEMINI_API_KEY","synthetic");
    const invalid=new NextRequest("http://localhost/api/autotag",{method:"POST",body:JSON.stringify({image:"data:image/jpeg;base64,/9j/AA=="})});
    const before=generateContent.mock.calls.length;
    expect((await POST(invalid)).status).toBe(400);
    expect(generateContent.mock.calls.length).toBe(before);
  });
  it("returns validated, editable metadata and uncertainty from the provider", async () => {
    vi.stubEnv("GEMINI_API_KEY", "synthetic");
    vi.stubEnv("GEMINI_MODEL", "configured-model");
    generateContent.mockResolvedValue({ text: JSON.stringify(suggestion) });
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(suggestion);
    expect(generateContent.mock.lastCall?.[0].model).toBe("configured-model");
  });
  it("rejects unsupported color, identity and invalid occasions", () => {
    for (const invalid of [{ color: "unknown" }, { category: "Object" }, { occasions: ["imaginary"] }, { name: "" }])
      expect(() => parseSuggestion({ ...suggestion, ...invalid })).toThrow();
  });
  it("returns a deadline error even for a provider that never settles", async () => {
    vi.stubEnv("GEMINI_API_KEY", "synthetic");
    const deadline = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal);
    let started!: () => void;
    const ready = new Promise<void>(resolve => { started = resolve; });
    generateContent.mockImplementation(() => { started(); return new Promise(() => {}); });
    const pending = POST(request());
    await ready;
    deadline.abort();
    expect((await pending).status).toBe(504);
  });
  it("keeps at most two jobs active across batches and cancels removed jobs", async () => {
    const queue = new VisionQueue();
    const releases: (() => void)[] = [];
    const started: string[] = [];
    const cancelled: string[] = [];
    const run = (id: string) => queue.enqueue(id, signal => new Promise<void>(resolve => {
      started.push(id); releases.push(resolve);
      signal.addEventListener("abort", () => { cancelled.push(id); resolve(); }, { once: true });
    }));
    ["a","b","c","d"].forEach(run);
    expect(started).toEqual(["a","b"]);
    queue.cancel("c"); releases[0]();
    await Promise.resolve();
    expect(started).toEqual(["a","b","d"]);
    queue.clear();
    expect(cancelled).toEqual(["b","d"]);
  });
  it("parses garment lines and preserves unknown attributes in receipt previews", () => {
    expect(parseReceipt("Shipping\nTotal shoes: 25\nDress shirt\nBlack jumpsuit")).toEqual([
      { name: "Dress shirt", category: "tops", brand: "", colorHex: "" },
      { name: "Black jumpsuit", category: "one-piece", brand: "", colorHex: "#111111" },
    ]);
  });
});
