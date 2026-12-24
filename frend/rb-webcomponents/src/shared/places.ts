// Which country, or which US state, a value means: "Germany", "Deutschland", "DE" and "DEU" are one country, "Texas" and "TX"
// one state. The names come from the browser itself, in the languages below, so none of them is listed here.
//
// The same file stands in the Canvas (ui-startpage/lib/explore-data/places.ts) and in the web components
// (rb-webcomponents/src/shared/places.ts), word for word: the Canvas asks it whether a column holds places, and the map draws
// what it says. A rule test holds the two together.

/** What a map is of. */
export type MapRegion = "world_countries" | "us_states";

/** Every country and territory: its two letters followed by its three. */
const CODES =
  "ADAND AEARE AFAFG AGATG AIAIA ALALB AMARM AOAGO AQATA ARARG ASASM ATAUT AUAUS AWABW AXALA AZAZE BABIH BBBRB BDBGD BEBEL BFBFA " +
  "BGBGR BHBHR BIBDI BJBEN BLBLM BMBMU BNBRN BOBOL BQBES BRBRA BSBHS BTBTN BVBVT BWBWA BYBLR BZBLZ CACAN CCCCK CDCOD CFCAF CGCOG " +
  "CHCHE CICIV CKCOK CLCHL CMCMR CNCHN COCOL CRCRI CUCUB CVCPV CWCUW CXCXR CYCYP CZCZE DEDEU DJDJI DKDNK DMDMA DODOM DZDZA ECECU " +
  "EEEST EGEGY EHESH ERERI ESESP ETETH FIFIN FJFJI FKFLK FMFSM FOFRO FRFRA GAGAB GBGBR GDGRD GEGEO GFGUF GGGGY GHGHA GIGIB GLGRL " +
  "GMGMB GNGIN GPGLP GQGNQ GRGRC GSSGS GTGTM GUGUM GWGNB GYGUY HKHKG HMHMD HNHND HRHRV HTHTI HUHUN IDIDN IEIRL ILISR IMIMN ININD " +
  "IOIOT IQIRQ IRIRN ISISL ITITA JEJEY JMJAM JOJOR JPJPN KEKEN KGKGZ KHKHM KIKIR KMCOM KNKNA KPPRK KRKOR KWKWT KYCYM KZKAZ LALAO " +
  "LBLBN LCLCA LILIE LKLKA LRLBR LSLSO LTLTU LULUX LVLVA LYLBY MAMAR MCMCO MDMDA MEMNE MFMAF MGMDG MHMHL MKMKD MLMLI MMMMR MNMNG " +
  "MOMAC MPMNP MQMTQ MRMRT MSMSR MTMLT MUMUS MVMDV MWMWI MXMEX MYMYS MZMOZ NANAM NCNCL NENER NFNFK NGNGA NINIC NLNLD NONOR NPNPL " +
  "NRNRU NUNIU NZNZL OMOMN PAPAN PEPER PFPYF PGPNG PHPHL PKPAK PLPOL PMSPM PNPCN PRPRI PSPSE PTPRT PWPLW PYPRY QAQAT REREU ROROU " +
  "RSSRB RURUS RWRWA SASAU SBSLB SCSYC SDSDN SESWE SGSGP SHSHN SISVN SJSJM SKSVK SLSLE SMSMR SNSEN SOSOM SRSUR SSSSD STSTP SVSLV " +
  "SXSXM SYSYR SZSWZ TCTCA TDTCD TFATF TGTGO THTHA TJTJK TKTKL TLTLS TMTKM TNTUN TOTON TRTUR TTTTO TVTUV TWTWN TZTZA UAUKR UGUGA " +
  "UMUMI USUSA UYURY UZUZB VAVAT VCVCT VEVEN VGVGB VIVIR VNVNM VUVUT WFWLF WSWSM XKXKX YEYEM YTMYT ZAZAF ZMZMB ZWZWE";

/** The languages a country's name is understood in. */
const LANGUAGES = ["en", "de", "fr", "es", "it", "pt", "nl", "pl", "ro", "sv", "da", "nb", "cs", "hu", "tr"];

/** What people and databases call a country, and the browser does not. */
const ALSO_CALLED: Record<string, string> = {
  bosnia: "BA", burma: "MM", caboverde: "CV", congo: "CG", republicofthecongo: "CG", congorepublic: "CG", congobrazzaville: "CG",
  democraticrepublicofthecongo: "CD", congodemocraticrepublic: "CD", drcongo: "CD", dcongo: "CD", congokinshasa: "CD", zaire: "CD",
  czechrepublic: "CZ", easttimor: "TL", swaziland: "SZ", ivorycoast: "CI", macedonia: "MK", fyrom: "MK", holland: "NL",
  hongkong: "HK", macau: "MO", macao: "MO", palestine: "PS", prchina: "CN", peoplesrepublicofchina: "CN", mainlandchina: "CN",
  republicofireland: "IE", eire: "IE", korea: "KR", republicofkorea: "KR", koreasouth: "KR", dprk: "KP", koreanorth: "KP",
  russianfederation: "RU", serbiaandmontenegro: "RS", republicofserbia: "RS", unitedrepublicoftanzania: "TZ", turkey: "TR", vatican: "VA",
  islamicrepublicofiran: "IR", iranislamicrepublicof: "IR", syrianarabrepublic: "SY", laopeoplesdemocraticrepublic: "LA", laopdr: "LA",
  republicofmoldova: "MD", bruneidarussalam: "BN", socialistrepublicofvietnam: "VN", vietnam: "VN", federatedstatesofmicronesia: "FM",
  micronesia: "FM", uae: "AE", ksa: "SA", rsa: "ZA", drc: "CD", car: "CF", png: "PG",
  uk: "GB", greatbritain: "GB", britain: "GB", england: "GB", scotland: "GB", wales: "GB", northernireland: "GB",
  unitedkingdomofgreatbritainandnorthernireland: "GB", us: "US", usa: "US", america: "US", unitedstatesofamerica: "US",
  saintvincentandthegrenadines: "VC", unitedstatesvirginislands: "VI", frenchsouthernandantarcticlands: "TF",
  unitedstatesminoroutlyingislands: "UM", heardislandandmcdonaldislands: "HM", timorleste: "TL",
  southgeorgiaandtheislands: "GS", saintbarthelemy: "BL", saintmartin: "MF", sintmaarten: "SX", virginislands: "VI",
};

const STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
  DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon",
  PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  AS: "American Samoa", GU: "Guam", MP: "Northern Mariana Islands", PR: "Puerto Rico", VI: "US Virgin Islands",
};

/** A name as it is compared: no capitals, no accents, no spaces, "&" and "St." written out. */
function plain(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ł/g, "l").replace(/[øö]/g, "o").replace(/ß/g, "ss").replace(/æ/g, "ae").replace(/ı/g, "i")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, "and").replace(/\bst\.?\s/g, "saint ")
    .replace(/[^a-z]/g, "");
}

/** `Intl.DisplayNames`, which the older libraries these files are also compiled with do not know. */
type NamesIn = (code: string) => string | undefined;
function namesIn(language: string): NamesIn | null {
  const DisplayNames = (Intl as unknown as { DisplayNames?: new (l: string[], o: object) => { of(code: string): string | undefined } }).DisplayNames;
  if (!DisplayNames) return null;
  try {
    const names = new DisplayNames([language], { type: "region", fallback: "none" });
    return (code) => { try { return names.of(code); } catch { return undefined; } };
  } catch { return null; }
}

let countries: Map<string, string> | null = null;
/** Every way of writing a country that is understood, with its two letters. Built the first time it is asked. */
function countriesByName(): Map<string, string> {
  if (countries) return countries;
  const known = new Map<string, string>();
  // The first to claim a name keeps it: English before the others.
  const add = (name: string, code: string) => { if (name && !known.has(name)) known.set(name, code); };
  const codes = CODES.split(" ").map((both) => [both.slice(0, 2), both.slice(2)]);
  for (const [two, three] of codes) { add(two.toLowerCase(), two); add(three.toLowerCase(), two); }
  for (const name of Object.keys(ALSO_CALLED)) add(name, ALSO_CALLED[name]);
  for (const language of LANGUAGES) {
    const nameOf = namesIn(language);
    if (nameOf) for (const [two] of codes) add(plain(nameOf(two)), two);
  }
  countries = known;
  return known;
}

let states: Map<string, string> | null = null;
function statesByName(): Map<string, string> {
  if (states) return states;
  states = new Map<string, string>([["washingtondc", "DC"], ["usvirginislands", "VI"], ["virginislands", "VI"]]);
  for (const code of Object.keys(STATES)) { states.set(code.toLowerCase(), code); states.set(plain(STATES[code]), code); }
  return states;
}

/** The two letters of the country a value means ("DE"), or null when it means none. "GB-ENG" and "US-CA" are parts of theirs. */
export function countryOf(value: unknown): string | null {
  const text = String(value ?? "").trim();
  const part = /^([A-Za-z]{2})-[A-Za-z0-9]{1,3}$/.exec(text);
  const name = part ? part[1].toLowerCase() : plain(text);
  return countriesByName().get(name) ?? countriesByName().get(name.replace(/^the/, "")) ?? null;
}

/** The two letters of the US state a value means ("CA"), or null when it means none. "US-CA" is one too. */
export function stateOf(value: unknown): string | null {
  return statesByName().get(plain(String(value ?? "").trim().replace(/^us-/i, ""))) ?? null;
}

/** The place a value means on a map of that region. */
export function placeOf(region: MapRegion, value: unknown): string | null {
  return region === "us_states" ? stateOf(value) : countryOf(value);
}

/** What the place is called, in English. */
export function placeName(region: MapRegion, code: string): string {
  return (region === "us_states" ? STATES[code] : namesIn("en")?.(code)) ?? code;
}

/** How a person writes a place, not a word that happens to have the same letters: "DE" and "Germany", never "de" or "it". */
export function isWrittenAsPlace(region: MapRegion, value: unknown): boolean {
  const text = String(value ?? "").trim();
  return (text.length > 3 || text === text.toUpperCase()) && placeOf(region, text) !== null;
}

/**
 * The maps that know at least half of the values, the one that knows more of them first. CA, DE and IN are states and countries both:
 * a map is of the US only when it knows more of them than the world does.
 */
export function regionsOf(values: readonly unknown[]): MapRegion[] {
  const different = Array.from(new Set(values.filter((v) => v !== null && v !== undefined && v !== "").map(String)));
  const known = (region: MapRegion) => different.filter((v) => placeOf(region, v) !== null).length;
  const [countries, states] = [known("world_countries"), known("us_states")];
  const all: [MapRegion, number][] = states > countries ? [["us_states", states], ["world_countries", countries]] : [["world_countries", countries], ["us_states", states]];
  return all.filter(([, n]) => n > 0 && n * 2 >= different.length).map(([region]) => region);
}
