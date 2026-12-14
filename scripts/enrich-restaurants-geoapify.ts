/**
 * Fills address, lat/lng, geoapify_place_id, phone_number, website and opening_hours
 * for restaurants that don't have an address yet, using the Geoapify key already in your env.
 *
 * Run (server-side only):
 *   npx tsx scripts/enrich-restaurants-geoapify.ts            # enrich rows missing an address
 *   npx tsx scripts/enrich-restaurants-geoapify.ts --all      # re-do every row
 *
 * Env: GEOAPIFY_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 * Low-confidence matches are saved but flagged needs_review = true, so a human checks them.
 */
import { createClient } from "@supabase/supabase-js";

const GEO = process.env.GEOAPIFY_API_KEY!;
const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const redo = process.argv.includes("--all");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clean = (s?: string | null) => (s ?? "").replace(/\s*\(.*?\)/g, "").split(/[\/,]/)[0].trim();

async function geocode(r: any) {
  const knownCity = r.city && !["Unknown", "Pakistan"].includes(r.city) ? r.city : "";
  const text = [r.name, clean(r.area), knownCity, "Pakistan"].filter(Boolean).join(", ");
  const url = `https://api.geoapify.com/v1/geocode/search?text=${encodeURIComponent(text)}&filter=countrycode:pk&limit=1&apiKey=${GEO}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`geocode ${res.status}`);
  return (await res.json()).features?.[0] ?? null;
}

async function details(placeId: string) {
  try {
    const res = await fetch(`https://api.geoapify.com/v2/place-details?id=${placeId}&features=details&apiKey=${GEO}`);
    if (!res.ok) return {};
    const props = (await res.json()).features?.find((f: any) => f.properties?.feature_type === "details")?.properties ?? {};
    return {
      phone: props.contact?.phone ?? props.phone ?? null,
      website: props.website ?? props.contact?.website ?? null,
      hours: props.opening_hours ?? null,
    };
  } catch {
    return {};
  }
}

async function main() {
  let q = sb.from("restaurants").select("id,name,city,area,address,lat").eq("source", "ESR Facebook group");
  if (!redo) q = q.is("address", null);
  const { data: rows, error } = await q;
  if (error) throw error;
  console.log(`${rows!.length} restaurants to enrich`);

  let ok = 0, weak = 0, miss = 0;
  for (const r of rows!) {
    try {
      const f = await geocode(r);
      if (!f) { miss++; console.log("NOT FOUND:", r.name, r.city); continue; }
      const p = f.properties;
      const confidence = p.rank?.confidence ?? 0;
      const goodType = ["amenity", "building"].includes(p.result_type);
      const trusted = confidence >= 0.8 && goodType;
      const d = await details(p.place_id);

      const { error: upErr } = await sb.from("restaurants").update({
        address: p.formatted,
        lat: p.lat,
        lng: p.lon,
        geoapify_place_id: p.place_id,
        phone_number: (d as any).phone ?? undefined,
        website: (d as any).website ?? undefined,
        opening_hours: (d as any).hours ?? undefined,
        needs_review: !trusted,
        updated_at: new Date().toISOString(),
      }).eq("id", r.id);
      if (upErr) throw upErr;

      trusted ? ok++ : weak++;
      console.log(`${trusted ? "OK  " : "WEAK"} ${r.name} -> ${p.formatted} (conf ${confidence}, ${p.result_type})`);
    } catch (e: any) {
      console.log("ERROR:", r.name, e.message);
    }
    await sleep(250); // stay under free-tier rate limit
  }
  console.log(`Done. trusted=${ok} flagged=${weak} not_found=${miss}`);
}

main();
