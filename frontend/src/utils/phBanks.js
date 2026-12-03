// Philippine banks (universal/commercial, government, thrift, digital and
// the large rural banks) for bank dropdowns. "Other" entries are handled by
// the BankSelect component, not listed here.
export const PH_BANKS = [
  "AllBank",
  "Asia United Bank (AUB)",
  "Bangkok Bank",
  "Bank of America",
  "Bank of China (Manila)",
  "Bank of Commerce",
  "Bank of the Philippine Islands (BPI)",
  "BDO Network Bank",
  "BDO Unibank",
  "BPI Direct BanKo",
  "CARD Bank",
  "Cebuana Lhuillier Rural Bank",
  "China Bank",
  "China Bank Savings",
  "Citibank",
  "City Savings Bank",
  "CTBC Bank (Philippines)",
  "Development Bank of the Philippines (DBP)",
  "Dungganon Bank",
  "EastWest Bank",
  "Equicom Savings Bank",
  "First Consolidated Bank",
  "GoTyme Bank",
  "HSBC (Hongkong and Shanghai Banking Corporation)",
  "ING Bank",
  "JPMorgan Chase Bank",
  "Land Bank of the Philippines",
  "Maya Bank",
  "Maybank Philippines",
  "Metropolitan Bank and Trust Company (Metrobank)",
  "Mizuho Bank",
  "MUFG Bank",
  "Netbank",
  "Overseas Filipino Bank (OFBank)",
  "Philippine Bank of Communications (PBCOM)",
  "Philippine Business Bank (PBB)",
  "Philippine National Bank (PNB)",
  "Philippine Savings Bank (PSBank)",
  "Philippine Veterans Bank",
  "Producers Savings Bank",
  "Queenbank",
  "Rizal Commercial Banking Corporation (RCBC)",
  "Robinsons Bank",
  "SeaBank Philippines",
  "Security Bank",
  "Standard Chartered Bank",
  "Sterling Bank of Asia",
  "Sumitomo Mitsui Banking Corporation (SMBC)",
  "Tonik Digital Bank",
  "UnionBank of the Philippines",
  "UNO Digital Bank",
  "United Coconut Planters Bank (UCPB)",
  "Wealth Development Bank",
];

const ALIASES = {
  bdo: "BDO Unibank",
  bpi: "Bank of the Philippine Islands (BPI)",
  metrobank: "Metropolitan Bank and Trust Company (Metrobank)",
  mbtc: "Metropolitan Bank and Trust Company (Metrobank)",
  pnb: "Philippine National Bank (PNB)",
  landbank: "Land Bank of the Philippines",
  chinabank: "China Bank",
  chinabankingcorporation: "China Bank",
  rcbc: "Rizal Commercial Banking Corporation (RCBC)",
  unionbank: "UnionBank of the Philippines",
  psbank: "Philippine Savings Bank (PSBank)",
  pbcom: "Philippine Bank of Communications (PBCOM)",
  dbp: "Development Bank of the Philippines (DBP)",
  aub: "Asia United Bank (AUB)",
  ucpb: "United Coconut Planters Bank (UCPB)",
  ofbank: "Overseas Filipino Bank (OFBank)",
  pbb: "Philippine Business Bank (PBB)",
  maybank: "Maybank Philippines",
  hsbc: "HSBC (Hongkong and Shanghai Banking Corporation)",
};

const norm = s => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

// Maps free text (older records, cheque scans) to a listed bank when it is an
// unambiguous match; otherwise returns the text unchanged.
export function matchPhBank(text) {
  const raw = String(text ?? "").trim();
  const n = norm(raw);
  if (!n) return "";
  const exact = PH_BANKS.find(b => norm(b) === n);
  if (exact) return exact;
  if (ALIASES[n]) return ALIASES[n];
  const abbreviation = PH_BANKS.find(b => {
    const m = b.match(/\(([^)]+)\)$/);
    return m && norm(m[1]) === n;
  });
  return abbreviation ?? raw;
}
