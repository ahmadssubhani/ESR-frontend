/**
 * ESR restaurant importer
 * posts.txt  ->  Gemini (extract)  ->  Foursquare (locate)  ->  Supabase (save)
 *
 * Run from the project root:
 *   npx tsx scripts/import-restaurants.ts --dry        (prints only, no DB writes)
 *   npx tsx scripts/import-restaurants.ts --limit 5    (first 5 posts)
 *   npx tsx scripts/import-restaurants.ts              (all posts)
 */
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { GoogleGenAI } from "@google/genai";
import { getCity } from "../src/lib/cities";
import {
  FSQ_FOOD_CATEGORY_ID,
  formatFsqAddress,
  getRestaurantFinderKey,
  searchFoursquarePlaces,
} from "../src/lib/foursquare";

const SUPABASE_URL =
  process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const GEMINI_KEY = process.env.GEMINI_API_KEY;
const FINDER_KEY = getRestaurantFinderKey();
// If you get a "model not found" error, set GEMINI_MODEL in .env.local
// to a current free model name from Google AI Studio.
const GEMINI_MODEL = process.env.GEMINI_MODEL ?? "gemini-2.5-flash";

if (!SUPABASE_URL || !SERVICE_KEY || !GEMINI_KEY || !FINDER_KEY) {
  console.error(
    "Missing env vars. Need NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY, restaurant-finder-key"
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

const CATEGORIES: Record<string, string> = {
  Bakery: "f0ef52cf-05bf-43ed-907e-88cf8f68c975",
  Cafe: "55251bda-8c4b-4e67-b9e7-cbc9864976cf",
  Chinese: "ea648aaa-9bb5-451c-a862-29bfbadfbc5c",
  Desi: "ecb48e34-428f-4c0c-9d2d-1e6f47daebf4",
  "Fast Food": "1f24d2c6-f20e-4c3b-a9ee-3dfcfc6b0dcb",
  Pizza: "238133c5-caa1-45d3-993d-67c2dd221e87",
  Restaurant: "f48af10d-4680-4105-8e5c-03e9634445f3",
};

type Extracted = {
  name: string;
  city: string | null;
  area: string | null;
  category: string;
  note: string;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const slug = (s: string | null | undefined) =>
  (s ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
    .replace(/^-+|-+$/g, "");

const dedupeKey = (name: string, city: string | null) =>
  `${slug(name)}|${slug(city)}`;

function readPosts(): string[] {
  const raw = fs.readFileSync("posts.txt", "utf8");
  return raw
    .split(/^-{5,}\s*$/m)
    .map((p) => p.trim())
    .filter((p) => p.length > 15);
}

async function extract(post: string): Promise<Extracted[]> {
  const prompt = `You read Facebook posts from a Pakistani food group (ESR).
Extract ONLY real restaurants, cafes, bakeries, food shops or food outlets that are named in the post or its comments.

Rules:
- Skip home cooks, personal recipes, politics, unnamed places, and posts that name no business.
- The poster's own name (e.g. "B Rajpoot") is NOT a business. Never return people, events, festivals or markets as restaurants.
- Do not guess "area" from where an event or gathering took place; use it only if the post says where the business itself is.
- A business mentioned in a negative review: still include it.
- "name" must be the business name only (e.g. "Spice Hug"), no area in it.
- "city": a Pakistani city if stated or clearly implied (Lahore, Karachi, Islamabad, Rawalpindi, Faisalabad, Multan, Gujranwala...), else null.
- "area": neighbourhood, road or branch (e.g. "Johar Town", "Jail Road", "Gulberg"), else null.
- "category": exactly one of: ${Object.keys(CATEGORIES).join(", ")}. Use "Restaurant" if unsure.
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
  const cityInfo = getCity(r.city);
  const query = [r.name, r.area].filter(Boolean).join(" ");
  const near = !cityInfo ? [r.city, "Pakistan"].filter(Boolean).join(", ") : undefined;
  const res = await searchFoursquarePlaces({
    apiKey: FINDER_KEY!,
    lat: cityInfo?.lat,
    lng: cityInfo?.lng,
    radiusM: cityInfo?.radiusM,
    near,
    query,
    fsqCategoryIds: [FSQ_FOOD_CATEGORY_ID],
    limit: 1,
    sort: "RELEVANCE",
    timeoutMs: 8000,
  });
  if (!res.ok) {
    console.warn(`  ! Foursquare HTTP ${res.status}`);
    return null;
  }
  const p = res.results[0];
  if (!p || typeof p.latitude !== "number" || typeof p.longitude !== "number") return null;

  return {
    lat: p.latitude,
    lon: p.longitude,
    address: formatFsqAddress(p.location),
    placeId: p.fsq_place_id ?? null,
    city: p.location?.locality ?? null,
    confidence: 0.9,
    resultType: "amenity",
    good: true,
  };
}

async function save(r: Extracted, geo: Geo | null, postNo: number) {
  const city = r.city ?? geo?.city ?? null;
  const row = {
    name: r.name,
    city,
    area: r.area,
    address: geo?.good ? geo.address : null,
    lat:
      geo && !["city", "county", "state", "country"].includes(geo.resultType)
        ? geo.lat
        : null,
    lng:
      geo && !["city", "county", "state", "country"].includes(geo.resultType)
        ? geo.lon
        : null,
    country: "PK",
    category_id: CATEGORIES[r.category],
    category_names: [r.category],
    source: "facebook_esr",
    source_note: `Post #${postNo}: ${r.note}`,
    geoapify_place_id: geo?.placeId ?? null,
    dedupe_key: dedupeKey(r.name, city),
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
      for (let attempt = 1; attempt <= 4; attempt++) {
        try {
          items = await extract(posts[i]);
          break;
        } catch (err) {
          if (attempt === 4) throw err;
          console.warn(`Gemini busy, retry ${attempt}/3`);
          await sleep(attempt * 5000);
        }
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      console.warn(`  ! Gemini error: ${msg}`);
      await sleep(4000);
      continue;
    }
    if (!items.length) console.log("  - no restaurants found");

    for (const r of items) {
      const key = dedupeKey(r.name, r.city);
      if (seen.has(key)) continue;
      seen.add(key);

      const geo = await locate(r);
      await sleep(250);
      found++;
      const flag = !geo ? "NOT FOUND" : geo.good ? "ok" : `rough (${geo.resultType})`;
      if (!geo || !geo.good) review++;
      console.log(`  + ${r.name} | ${r.area ?? "-"} | ${r.city ?? "-"} | ${r.category} | ${flag}`);
      await save(r, geo, postNo);
      if (!DRY) saved++;
    }
    await sleep(1500);
  }

  console.log(
    `\nDone. Restaurants found: ${found}. Need review: ${review}. ${DRY ? "Nothing saved (dry run)." : `Sent to DB: ${saved} (duplicates skipped).`}`
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
