export type CityPostalEntry = {
  city: string;
  postalCode: string;
};

/**
 * Curated city + postal code entries for Pakistan (multiple postal zones for major cities)
 * and major international hubs for instant zero-latency suggestions.
 */
export const CURATED_POSTAL_DATA: Record<string, CityPostalEntry[]> = {
  PK: [
    { city: "Lahore", postalCode: "54000" },
    { city: "Lahore", postalCode: "53400" },
    { city: "Lahore", postalCode: "53500" },
    { city: "Lahore", postalCode: "53700" },
    { city: "Lahore", postalCode: "53710" },
    { city: "Lahore", postalCode: "53720" },
    { city: "Lahore", postalCode: "54600" },
    { city: "Lahore", postalCode: "54700" },
    { city: "Lahore", postalCode: "54810" },
    { city: "Karachi", postalCode: "74000" },
    { city: "Karachi", postalCode: "74200" },
    { city: "Karachi", postalCode: "74400" },
    { city: "Karachi", postalCode: "74600" },
    { city: "Karachi", postalCode: "75300" },
    { city: "Karachi", postalCode: "75500" },
    { city: "Karachi", postalCode: "75600" },
    { city: "Islamabad", postalCode: "44000" },
    { city: "Islamabad", postalCode: "44010" },
    { city: "Islamabad", postalCode: "44040" },
    { city: "Islamabad", postalCode: "45710" },
    { city: "Rawalpindi", postalCode: "46000" },
    { city: "Rawalpindi", postalCode: "46200" },
    { city: "Rawalpindi", postalCode: "46300" },
    { city: "Faisalabad", postalCode: "38000" },
    { city: "Faisalabad", postalCode: "38040" },
    { city: "Multan", postalCode: "60000" },
    { city: "Multan", postalCode: "60650" },
    { city: "Sialkot", postalCode: "51310" },
    { city: "Sialkot", postalCode: "51340" },
    { city: "Gujranwala", postalCode: "52250" },
    { city: "Gujrat", postalCode: "50700" },
    { city: "Peshawar", postalCode: "25000" },
    { city: "Quetta", postalCode: "87300" },
    { city: "Hyderabad", postalCode: "71000" },
    { city: "Abbottabad", postalCode: "22010" },
    { city: "Bahawalpur", postalCode: "63100" },
    { city: "Sargodha", postalCode: "40100" },
    { city: "Sukkur", postalCode: "65200" },
    { city: "Sahiwal", postalCode: "57000" },
    { city: "Jhelum", postalCode: "49600" },
    { city: "Mardan", postalCode: "23200" },
    { city: "Kasur", postalCode: "55050" },
    { city: "Sheikhupura", postalCode: "39350" },
    { city: "Rahim Yar Khan", postalCode: "64200" },
    { city: "Larkana", postalCode: "77150" },
    { city: "Mirpur", postalCode: "10250" },
    { city: "Muzaffarabad", postalCode: "13100" },
    { city: "Gwadar", postalCode: "91200" },
  ],
  AE: [
    { city: "Dubai", postalCode: "00000" },
    { city: "Abu Dhabi", postalCode: "00000" },
    { city: "Sharjah", postalCode: "00000" },
    { city: "Ajman", postalCode: "00000" },
  ],
  SA: [
    { city: "Riyadh", postalCode: "11564" },
    { city: "Jeddah", postalCode: "21442" },
    { city: "Dammam", postalCode: "31441" },
    { city: "Mecca", postalCode: "21955" },
    { city: "Medina", postalCode: "41311" },
  ],
};

export function searchCuratedByCity(isoCode: string, cityQuery: string): CityPostalEntry[] {
  const list = CURATED_POSTAL_DATA[isoCode.toUpperCase()] ?? [];
  const q = cityQuery.trim().toLowerCase();
  if (!q) return list.slice(0, 12);
  return list.filter((item) => item.city.toLowerCase().includes(q)).slice(0, 15);
}

export function findCuratedByPostal(isoCode: string, postalQuery: string): CityPostalEntry[] {
  const list = CURATED_POSTAL_DATA[isoCode.toUpperCase()] ?? [];
  const q = postalQuery.trim().toLowerCase();
  if (!q) return [];
  return list.filter((item) => item.postalCode.toLowerCase().startsWith(q)).slice(0, 10);
}
