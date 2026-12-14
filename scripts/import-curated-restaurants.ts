import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

import { createClient } from "@supabase/supabase-js";
import { CURATED_RESTAURANTS } from "../src/lib/curated-restaurants-data";

const SUPABASE_URL =
  process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ??
  process.env.SUPABASE_SERVICE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error(
    "Missing Supabase env vars. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
  );
  process.exit(1);
}

const DRY = process.argv.includes("--dry");
const LIMIT_INDEX = process.argv.indexOf("--limit");
const LIMIT =
  LIMIT_INDEX >= 0 ? Number(process.argv[LIMIT_INDEX + 1]) : Infinity;

if (LIMIT_INDEX >= 0 && (!Number.isFinite(LIMIT) || LIMIT < 0)) {
  console.error("--limit expects a non-negative number");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false },
});

async function main() {
  const restaurants = CURATED_RESTAURANTS.slice(0, LIMIT);
  console.log(
    `Preparing ${restaurants.length} curated restaurant(s)${DRY ? " (dry run)" : ""}.`
  );

  if (DRY) {
    for (const restaurant of restaurants) {
      console.log(
        `[dry] ${restaurant.name} | ${restaurant.city} | ${restaurant.area || "-"}`
      );
    }
    return;
  }

  const { data: existing, error: existingError } = await supabase
    .from("restaurants")
    .select("id,name,city,area")
    .limit(10000);

  if (existingError) {
    console.error(`Could not read existing restaurants: ${existingError.message}`);
    process.exit(1);
  }

  const keyFor = (name: string, city: string | null, area: string | null) =>
    `${name.trim().toLowerCase()}|${(city ?? "").trim().toLowerCase()}|${(area ?? "").trim().toLowerCase()}`;
  const existingByKey = new Map(
    (existing ?? []).map((row) => [
      keyFor(row.name, row.city, row.area),
      row.id,
    ])
  );

  let saved = 0;

  for (const restaurant of restaurants) {
    const row = {
      name: restaurant.name,
      city: restaurant.city,
      area: restaurant.area,
      country: "PK",
      category_names: [restaurant.category],
      source: restaurant.source,
      is_featured: restaurant.list_tier === "featured",
      is_active: true,
    };
    const existingId = existingByKey.get(
      keyFor(restaurant.name, restaurant.city, restaurant.area)
    );

    const result = existingId
      ? await supabase.from("restaurants").update(row).eq("id", existingId)
      : await supabase.from("restaurants").insert(row);

    if (result.error) {
      console.error(`Failed for ${restaurant.name}: ${result.error.message}`);
      process.exitCode = 1;
      return;
    }

    saved++;
    if (saved % 10 === 0 || saved === restaurants.length) {
      console.log(`Saved ${saved}/${restaurants.length}`);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
