/**
 * ESR restaurant importer
 * posts.txt  ->  Gemini (extract)  ->  Geoapify (locate)  ->  Supabase (save)
 *
 * Run:  npx tsx import-restaurants.ts            (all posts)
 *       npx tsx import-restaurants.ts --limit 5  (first 5 posts only, for testing)
 *       npx tsx import-restaurants.ts --dry      (no database writes, just prints)
 */
import dotenv from "dotenv";
dotenv.config();
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { GoogleGenAI } from "@google/genai";

// ---------- config ----------
const SUPABASE_URL =
  process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const GEMINI_KEY = process.env.GEMINI_API_KEY;
const GEOAPIFY_KEY = process.env.GEOAPIFY_API_KEY;
// Model names change over time. If you get a "model not found" error,
// pick a current free model in Google AI Studio and set GEMINI_MODEL in .env
const GEMINI_MODEL = process.env.GEMINI_MODEL ?? "gemini-2.5-flash";

if (!SUPABASE_URL || !SERVICE_KEY || !GEMINI_KEY || !GEOAPIFY_KEY) {
  console.error(
    "Missing env vars. Need SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL), SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY, GEOAPIFY_API_KEY"
  );
  process.exit(1);
}

const args = process.argv.slice(2);
const DRY = args.includes("--dry");
const limitIdx = args.indexOf("--limit");
const LIMIT = limitIdx >= 0 ? Number(args[limitIdx + 1]) : Infinity;

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false },
});
const ai = new GoogleGenAI({ apiKey: GEMINI_KEY });

// Your 7 categories (ids read from your database)
const CATEGORIES: Record<string, string> = {
  Bakery: "f0ef52cf-05bf-43ed-907e-88cf8f68c975",
  Cafe: "55251bda-8c4b-4e67-b9e7-cbc9864976cf",
  Chinese: "ea648aaa-9bb5-451c-a862-29bfbadfbc5c",
  Desi: "ecb48e34-428f-4c0c-9d2d-1e6f47daebf4",
  "Fast Food": "1f24d2c6-f20e-4c3b-a9ee-3dfcfc6b0dcb",
  Pizza: "238133c5-caa1-45d3-993d-67c2dd221e87",
  Restaurant: "f48af10d-4680-4105-8e5c-03e9634445f3",
};

// ---------- types ----------
type Extracted = {
  name: string;
  city: string | null;
  area: string | null;
  category: string;
  note: string;
};

// ---------- helpers ----------
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const slug = (s: string | null | undefined) =>
  (s ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
    .replace(/^-+|-+$/g, "");

const dedupeKey = (name: string, city: string | null, area: string | null) =>
  `${slug(name)}|${slug(city)}|${slug(area)}`;

function readPosts(): string[] {
  const raw = fs.readFileSync("posts.txt", "utf8");
  return raw
    .split(/^-{5,}\s*$/m)
    .map((p) => p.trim())
    .filter((p) => p.length > 15);
}

// ---------- step 1: extract with Gemini ----------
async function extract(post: string): Promise<Extracted[]> {
  const prompt = `You read Facebook posts from a Pakistani food group (ESR).
Extract ONLY real restaurants, cafes, bakeries, food shops or food outlets that are named in the post or its comments.

Rules:
- Skip home cooks, personal recipes, politics, unnamed places, and posts that name no business.
- A business can be mentioned in a negative review: still include it (the app owner decides later).
- "name" must be the business name only (e.g. "Spice Hug"), no area in it.
- "city": a Pakistani city if stated or clearly implied (Lahore, Karachi, Islamabad, Rawalpindi, Faisalabad, Multan, Gujranwala...), else null.
- "area": neighbourhood, road or branch (e.g. "Johar Town", "Jail Road", "Gulberg"), else null.
- "category": exactly one of: ${Object.keys(CATEGORIES).join(", ")}.
  Use "Restaurant" if unsure.
- "note": one short English sentence on what the post says about it (max 160 chars).

Return ONLY a JSON array, no markdown. Return [] if none.
Shape: [{"name":"","city":null,"area":null,"category":"Restaurant","note":""}]

POST:
"""
${post}
"""`;

  const res = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: { responseMimeType: "application/json", temperature: 0 },
  });

  const text = (res.text ?? "[]").replace(/```json|```/g, "").trim();
  try {
    const arr = JSON.parse(text);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((x) => x && typeof x.name === "string" && x.name.trim())
      .map((x) => ({
        name: String(x.name).trim(),
        city: x.city ? String(x.city).trim() : null,
        area: x.area ? String(x.area).trim() : null,
        category: CATEGORIES[x.category] ? x.category : "Restaurant",
        note: String(x.note ?? "").slice(0, 300),
      }));
  } catch {
    console.warn("  ! Could not parse Gemini output, skipping this post");
    return [];
  }
}

// ---------- step 2: locate with Geoapify ----------
type Geo = {
  lat: number;
  lon: number;
  address: string;
  placeId: string | null;
  city: string | null;
  confidence: number;
  resultType: string;
  good: boolean;
};

async function locate(r: Extracted): Promise<Geo | null> {
  const text = [r.name, r.area, r.city, "Pakistan"].filter(Boolean).join(", ");
  const url =
    "https://api.geoapify.com/v1/geocode/search?" +
    new URLSearchParams({
      text,
      filter: "countrycode:pk",
      limit: "1",
      lang: "en",
      apiKey: GEOAPIFY_KEY!,
    });

  const res = await fetch(url);
  if (!res.ok) {
    console.warn(`  ! Geoapify HTTP ${res.status}`);
    return null;
  }
  const json: any = await res.json();
  const p = json?.features?.[0]?.properties;
  if (!p || typeof p.lat !== "number") return null;

  const confidence: number = p.rank?.confidence ?? 0;
  const resultType: string = p.result_type ?? "unknown";
  // A precise hit is a building/amenity with decent confidence.
  // City- or suburb-level hits are only a rough position -> flag for review.
  const precise = ["amenity", "building"].includes(resultType);
  return {
    lat: p.lat,
    lon: p.lon,
    address: p.formatted ?? "",
    placeId: p.place_id ?? null,
    city: p.city ?? null,
    confidence,
    resultType,
    good: precise && confidence >= 0.7,
  };
}

// ---------- step 3: save to Supabase ----------
async function save(r: Extracted, geo: Geo | null, postNo: number) {
  const city = r.city ?? geo?.city ?? null;
  const row = {
    name: r.name,
    city,
    area: r.area,
    address: geo?.address ?? null,
    lat: geo?.lat ?? null,
    lng: geo?.lon ?? null,
    country: "PK",
    category_id: CATEGORIES[r.category],
    category_names: [r.category],
    source: "facebook_esr",
    source_note: `Post #${postNo}: ${r.note}`,
    geoapify_place_id: geo?.placeId ?? null,
    dedupe_key: dedupeKey(r.name, city, r.area),
    // Hidden from the site until you review it in the Supabase Table Editor
    is_active: false,
    needs_review: !(geo && geo.good && city),
  };

  if (DRY) {
    console.log("  [dry]", JSON.stringify(row));
    return;
  }

  const { error } = await supabase
    .from("restaurants")
    .upsert(row, { onConflict: "dedupe_key", ignoreDuplicates: true });
  if (error) console.warn(`  ! DB error for ${r.name}: ${error.message}`);
}

// ---------- main ----------
async function main() {
  const posts = readPosts().slice(0, LIMIT);
  console.log(`Read ${posts.length} post(s). Model: ${GEMINI_MODEL}${DRY ? " (DRY RUN)" : ""}\n`);

  let found = 0, review = 0, saved = 0;
  const seen = new Set<string>();

  for (let i = 0; i < posts.length; i++) {
    const postNo = i + 1;
    console.log(`Post ${postNo}/${posts.length}`);
    let items: Extracted[] = [];
    try {
      items = await extract(posts[i]);
    } catch (e: any) {
      console.warn(`  ! Gemini error: ${e?.message ?? e}`);
      await sleep(4000);
      continue;
    }
    if (!items.length) console.log("  - no restaurants found");

    for (const r of items) {
      const key = dedupeKey(r.name, r.city, r.area);
      if (seen.has(key)) continue; // same place in two posts
      seen.add(key);

      const geo = await locate(r);
      await sleep(250); // stay under Geoapify's 5 requests/second
      found++;
      const flag = !geo ? "NOT FOUND" : geo.good ? "ok" : `rough (${geo.resultType})`;
      if (!geo || !geo.good) review++;
      console.log(`  + ${r.name} | ${r.area ?? "-"} | ${r.city ?? "-"} | ${r.category} | ${flag}`);
      await save(r, geo, postNo);
      if (!DRY) saved++;
    }
    await sleep(1500); // be gentle with Gemini's free-tier rate limit
  }

  console.log(
    `\nDone. Restaurants found: ${found}. Need review: ${review}. ${DRY ? "Nothing saved (dry run)." : `Sent to DB: ${saved} (duplicates skipped).`}`
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});