import type * as Location from "expo-location";
import { DateTime } from "luxon";
import type { StoredTimings } from "./prayer-storage";

const EQURAN_BASE_URL = "https://equran.id/api/v2/shalat";

const PROVINCE_ALIASES: Record<string, string[]> = {
  Aceh: ["aceh", "nanggroe aceh darussalam", "nad"],
  Bali: ["bali"],
  Banten: ["banten"],
  Bengkulu: ["bengkulu"],
  "D.I. Yogyakarta": [
    "d.i. yogyakarta",
    "di yogyakarta",
    "daerah istimewa yogyakarta",
    "special region of yogyakarta",
    "yogyakarta",
    "jogjakarta",
  ],
  "DKI Jakarta": [
    "dki jakarta",
    "daerah khusus ibukota jakarta",
    "special capital region of jakarta",
    "jakarta",
  ],
  Gorontalo: ["gorontalo"],
  Jambi: ["jambi"],
  "Jawa Barat": ["jawa barat", "west java"],
  "Jawa Tengah": ["jawa tengah", "central java"],
  "Jawa Timur": ["jawa timur", "east java"],
  "Kalimantan Barat": ["kalimantan barat", "west kalimantan"],
  "Kalimantan Selatan": ["kalimantan selatan", "south kalimantan"],
  "Kalimantan Tengah": ["kalimantan tengah", "central kalimantan"],
  "Kalimantan Timur": ["kalimantan timur", "east kalimantan"],
  "Kalimantan Utara": ["kalimantan utara", "north kalimantan"],
  "Kepulauan Bangka Belitung": [
    "kepulauan bangka belitung",
    "bangka belitung",
    "bangka-belitung islands",
    "bangka belitung islands",
  ],
  "Kepulauan Riau": ["kepulauan riau", "riau islands"],
  Lampung: ["lampung"],
  Maluku: ["maluku", "moluccas"],
  "Maluku Utara": ["maluku utara", "north maluku"],
  "Nusa Tenggara Barat": [
    "nusa tenggara barat",
    "west nusa tenggara",
    "ntb",
  ],
  "Nusa Tenggara Timur": [
    "nusa tenggara timur",
    "east nusa tenggara",
    "ntt",
  ],
  Papua: ["papua"],
  "Papua Barat": ["papua barat", "west papua"],
  "Papua Barat Daya": ["papua barat daya", "southwest papua"],
  "Papua Pegunungan": ["papua pegunungan", "highland papua"],
  "Papua Selatan": ["papua selatan", "south papua"],
  "Papua Tengah": ["papua tengah", "central papua"],
  Riau: ["riau"],
  "Sulawesi Barat": ["sulawesi barat", "west sulawesi"],
  "Sulawesi Selatan": ["sulawesi selatan", "south sulawesi"],
  "Sulawesi Tengah": ["sulawesi tengah", "central sulawesi"],
  "Sulawesi Tenggara": ["sulawesi tenggara", "southeast sulawesi"],
  "Sulawesi Utara": ["sulawesi utara", "north sulawesi"],
  "Sumatera Barat": ["sumatera barat", "west sumatra"],
  "Sumatera Selatan": ["sumatera selatan", "south sumatra"],
  "Sumatera Utara": ["sumatera utara", "north sumatra"],
};

const NEW_PAPUA_FALLBACK: Record<string, string> = {
  "Papua Barat Daya": "Papua Barat",
  "Papua Pegunungan": "Papua",
  "Papua Selatan": "Papua",
  "Papua Tengah": "Papua",
};

const TIMEZONE_BY_PROVINCE: Record<string, string> = {
  Maluku: "Asia/Jayapura",
  "Maluku Utara": "Asia/Jayapura",
  Papua: "Asia/Jayapura",
  "Papua Barat": "Asia/Jayapura",
  "Papua Barat Daya": "Asia/Jayapura",
  "Papua Pegunungan": "Asia/Jayapura",
  "Papua Selatan": "Asia/Jayapura",
  "Papua Tengah": "Asia/Jayapura",
  Bali: "Asia/Makassar",
  "Nusa Tenggara Barat": "Asia/Makassar",
  "Nusa Tenggara Timur": "Asia/Makassar",
  "Kalimantan Selatan": "Asia/Makassar",
  "Kalimantan Timur": "Asia/Makassar",
  "Kalimantan Utara": "Asia/Makassar",
  "Sulawesi Barat": "Asia/Makassar",
  "Sulawesi Selatan": "Asia/Makassar",
  "Sulawesi Tengah": "Asia/Makassar",
  "Sulawesi Tenggara": "Asia/Makassar",
  "Sulawesi Utara": "Asia/Makassar",
};

const DIRECTION_WORDS: Record<string, string> = {
  north: "utara",
  south: "selatan",
  east: "timur",
  west: "barat",
  central: "tengah",
};

let cachedProvinces: string[] | null = null;

function cleanEquranHHmm(raw: string): string {
  const m = raw.match(/\b(\d{1,2}):(\d{2})\b/);
  if (!m) throw new Error(`Invalid equran time format: ${raw}`);
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[.\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripRegionPrefix(value: string): {
  bare: string;
  kind: "kota" | "kab" | null;
} {
  const norm = normalizeText(value);
  let kind: "kota" | "kab" | null = null;

  if (/\b(kota|city)\b/.test(norm)) {
    kind = "kota";
  } else if (/\b(kab|kabupaten|regency)\b/.test(norm)) {
    kind = "kab";
  }

  const bare = norm
    .replace(
      /\b(kota administrasi|kabupaten|kab|kota|regency|city)\b/g,
      "",
    )
    .replace(/\b(kep|islands?)\b/g, "kepulauan")
    .replace(/\s+/g, " ")
    .trim();

  return { bare, kind };
}

function canonicalTokenKey(bare: string): string {
  const tokens = bare
    .split(" ")
    .filter(Boolean)
    .map((tok) => DIRECTION_WORDS[tok] ?? tok);
  return tokens.sort().join(" ");
}

export function resolveIndonesiaProvince(
  address: Location.LocationGeocodedAddress,
): string | null {
  const candidates = [address.region, address.subregion, address.city]
    .filter((v): v is string => !!v)
    .map(normalizeText);

  for (const candidate of candidates) {
    for (const [province, aliases] of Object.entries(PROVINCE_ALIASES)) {
      if (
        normalizeText(province) === candidate ||
        aliases.some((alias) => normalizeText(alias) === candidate)
      ) {
        return province;
      }
    }
  }

  // Secondary partial match if geocoder includes extra words
  for (const candidate of candidates) {
    for (const [province, aliases] of Object.entries(PROVINCE_ALIASES)) {
      if (
        aliases.some(
          (alias) =>
            candidate.includes(normalizeText(alias)) ||
            normalizeText(alias).includes(candidate),
        )
      ) {
        return province;
      }
    }
  }

  return null;
}

export async function fetchEquranProvinsiList(): Promise<string[]> {
  if (cachedProvinces) return cachedProvinces;
  const res = await fetch(`${EQURAN_BASE_URL}/provinsi`);
  if (!res.ok) {
    throw new Error(`Failed to fetch provinsi list (HTTP ${res.status})`);
  }
  const json = await res.json();
  if (!json || json.code !== 200 || !Array.isArray(json.data)) {
    throw new Error("Invalid provinsi list response from equran.id");
  }
  cachedProvinces = json.data as string[];
  return cachedProvinces;
}

async function resolveApiProvinceName(
  resolvedProvince: string,
): Promise<string> {
  try {
    const apiProvinces = await fetchEquranProvinsiList();
    const normTarget = normalizeText(resolvedProvince);
    const direct = apiProvinces.find(
      (p) => normalizeText(p) === normTarget,
    );
    if (direct) return direct;

    // Match against known aliases if API uses e.g. "DI Yogyakarta" vs "D.I. Yogyakarta"
    const aliases = PROVINCE_ALIASES[resolvedProvince] ?? [];
    for (const alias of aliases) {
      const normAlias = normalizeText(alias);
      const found = apiProvinces.find((p) => normalizeText(p) === normAlias);
      if (found) return found;
    }

    // If API still uses 34 provinces, map the 4 newer Papua provinces back
    const fallback = NEW_PAPUA_FALLBACK[resolvedProvince];
    if (fallback) {
      const normFallback = normalizeText(fallback);
      const found = apiProvinces.find(
        (p) => normalizeText(p) === normFallback,
      );
      if (found) return found;
    }
  } catch {
    // Fall back to static name if /provinsi lookup fails
  }
  return resolvedProvince;
}

export async function fetchEquranKabKotaList(
  provinsi: string,
): Promise<string[]> {
  const url = `${EQURAN_BASE_URL}/kabkota?provinsi=${encodeURIComponent(provinsi)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(
      `Failed to fetch kabkota list for ${provinsi} (HTTP ${res.status})`,
    );
  }
  const json = await res.json();
  if (!json || json.code !== 200 || !Array.isArray(json.data)) {
    throw new Error(`Failed to fetch kabkota list for ${provinsi}`);
  }
  return json.data as string[];
}

export function matchKabKotaFromList(
  provinsi: string,
  kabkotaList: string[],
  address: Location.LocationGeocodedAddress,
): string {
  const rawCandidates = [
    address.subregion,
    address.city,
    address.district,
    address.name,
  ].filter((v): v is string => !!v && v.trim().length > 0);

  // Special handling for DKI Jakarta municipalities -> "Kota Jakarta" / "Kab. Kepulauan Seribu"
  if (normalizeText(provinsi).includes("jakarta")) {
    const joined = normalizeText(rawCandidates.join(" "));
    if (joined.includes("seribu") || joined.includes("thousand islands")) {
      const seribu = kabkotaList.find((k) =>
        normalizeText(k).includes("seribu"),
      );
      if (seribu) return seribu;
    }
    const kotaJakarta = kabkotaList.find(
      (k) => normalizeText(k) === "kota jakarta",
    );
    if (kotaJakarta) return kotaJakarta;
  }

  // Common English/historic aliases returned by mobile geocoders
  const aliasMap: Record<string, string> = {
    solo: "kota surakarta",
    jogja: "kota yogyakarta",
    jogjakarta: "kota yogyakarta",
    "special region of yogyakarta": "kota yogyakarta",
    "south tangerang": "kota tangerang selatan",
  };

  let bestMatch: string | null = null;
  let bestScore = -1;

  for (const raw of rawCandidates) {
    const normRaw = normalizeText(raw);
    const aliased = aliasMap[normRaw] ?? normRaw;
    const { bare: candBare, kind: candKind } = stripRegionPrefix(aliased);
    if (!candBare) continue;

    const candCollapsed = candBare.replace(/\s+/g, "");
    const candTokens = canonicalTokenKey(candBare);

    for (const item of kabkotaList) {
      const normItem = normalizeText(item);
      const { bare: itemBare, kind: itemKind } = stripRegionPrefix(item);
      const itemCollapsed = itemBare.replace(/\s+/g, "");
      const itemTokens = canonicalTokenKey(itemBare);

      let score = 0;
      if (normItem === aliased) {
        score = 100;
      } else if (
        itemBare === candBare ||
        itemCollapsed === candCollapsed ||
        itemTokens === candTokens
      ) {
        if (candKind && itemKind === candKind) score = 95;
        else if (!candKind && itemKind === "kota") score = 85;
        else if (!candKind && itemKind === "kab") score = 80;
        else score = 70;
      } else if (
        itemBare.includes(candBare) ||
        candBare.includes(itemBare)
      ) {
        score = candKind && itemKind === candKind ? 60 : 45;
      }

      if (score > bestScore) {
        bestScore = score;
        bestMatch = item;
      }
    }
  }

  return bestMatch || kabkotaList[0];
}

interface EquranDayEntry {
  tanggal: number;
  tanggal_lengkap?: string;
  imsak: string;
  subuh: string;
  dzuhur: string;
  ashar: string;
  maghrib: string;
  isya: string;
}

export async function fetchEquranPrayerTimes(
  address: Location.LocationGeocodedAddress,
): Promise<{
  timings: StoredTimings;
  imsak: string;
  tz: string;
  provinsi: string;
  kabkota: string;
}> {
  const resolvedProvinsi = resolveIndonesiaProvince(address);
  if (!resolvedProvinsi) {
    throw new Error("Could not map Indonesian province from coordinates");
  }

  const provinsi = await resolveApiProvinceName(resolvedProvinsi);
  const kabkotaList = await fetchEquranKabKotaList(provinsi);
  if (kabkotaList.length === 0) {
    throw new Error(`No kabkota entries returned for ${provinsi}`);
  }

  const kabkota = matchKabKotaFromList(provinsi, kabkotaList, address);
  const tz =
    TIMEZONE_BY_PROVINCE[resolvedProvinsi] ??
    TIMEZONE_BY_PROVINCE[provinsi] ??
    "Asia/Jakarta";
  const now = DateTime.now().setZone(tz);
  const bulan = now.month;
  const tahun = now.year;
  const todayISO = now.toFormat("yyyy-LL-dd");

  const url = `${EQURAN_BASE_URL}?provinsi=${encodeURIComponent(provinsi)}&kabkota=${encodeURIComponent(kabkota)}&bulan=${bulan}&tahun=${tahun}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`equran.id returned HTTP ${res.status}`);
  }
  const json = await res.json();

  if (!json || json.code !== 200 || !Array.isArray(json.data?.jadwal)) {
    throw new Error("Failed to fetch prayer schedule from equran.id");
  }

  const jadwal = json.data.jadwal as EquranDayEntry[];
  const todayEntry =
    jadwal.find((d) => d.tanggal_lengkap === todayISO) ||
    jadwal.find((d) => d.tanggal === now.day);

  if (!todayEntry) {
    throw new Error(`No schedule found for ${todayISO} in equran.id response`);
  }

  const timings: StoredTimings = {
    Fajr: cleanEquranHHmm(todayEntry.subuh),
    Dhuhr: cleanEquranHHmm(todayEntry.dzuhur),
    Asr: cleanEquranHHmm(todayEntry.ashar),
    Maghrib: cleanEquranHHmm(todayEntry.maghrib),
    Isha: cleanEquranHHmm(todayEntry.isya),
  };

  const imsak = cleanEquranHHmm(todayEntry.imsak);

  return { timings, imsak, tz, provinsi, kabkota };
}
