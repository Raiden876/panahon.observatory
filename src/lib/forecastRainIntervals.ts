/** Split each native AIFS interval uniformly into three-hour estimates. */
export function splitRainfallIntervals(
  starts: Map<number, number | undefined>,
  points: { lead: number; value: number | null }[],
): { start: number; value: number | null }[] {
  const result: { start: number; value: number | null }[] = []
  for (const point of points) {
    const start = starts.get(point.lead)
    if (typeof start !== 'number' || !Number.isFinite(start) || !Number.isFinite(point.lead)) continue
    const duration = point.lead - start
    if (duration <= 0 || duration % 3 !== 0) continue
    const value = typeof point.value === 'number' && Number.isFinite(point.value) && point.value >= 0
      ? point.value * 3 / duration : null
    for (let hour = start; hour < point.lead; hour += 3) result.push({ start: hour, value })
  }
  return result
}
