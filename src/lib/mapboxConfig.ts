/** The same basemap is used by Quick View and the forecast explorer. */
export const MAPBOX_BASEMAP_STYLE = 'mapbox://styles/mapbox/streets-v11'

/** Only public Mapbox tokens belong in browser-rendered props. */
export function publicMapboxToken(...candidates:unknown[]):string {
 for(const candidate of candidates) {
  if(typeof candidate === 'string' && candidate.trim().startsWith('pk.')) return candidate.trim()
 }
 return ''
}
