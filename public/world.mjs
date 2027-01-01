// Single source of truth for Meridian's maps, regions, city plots, wonders,
// seasons, atmosphere zones, and Veiled Sea chart. Backed by public/world.json.

import manifest from './world.json' with { type: 'json' }

const pct = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100
const unit = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1
const point = (p) => Array.isArray(p) && p.length === 2 && pct(p[0]) && pct(p[1])
const ground = (g) => !!(g?.id && g.name && g.why) && point(g.at) && Number.isInteger(g.suits) &&
  (g.footprint === undefined || (pct(g.footprint) && g.footprint > 0))
const spot = (s) => !!(s?.id && s.name && s.why) && point(s.at)
const box = (b) => Array.isArray(b) && b.length === 3 && pct(b[0]) && pct(b[1]) && b[2] > 0 && b[2] <= 100

// Where a picture lies on a map: left, top, width and height, in percent.
const frame = (f) => Array.isArray(f) && f.length === 4 && f.every(pct) && f[2] > 0 && f[3] > 0 &&
  f[0] + f[2] <= 100 && f[1] + f[3] <= 100

const assetName = (s) => typeof s === 'string' && /^[a-z][a-z0-9-]*$/.test(s)

export function validateWorld(data) {
  const errors = []
  if (!data || typeof data !== 'object') return ['World manifest must be an object.']
  if (!Array.isArray(data.seasons) || data.seasons.length !== 4)
    errors.push('World manifest must define 4 seasons.')
  if (!Array.isArray(data.wonders) || data.wonders.length !== 3)
    errors.push('World manifest must define 3 wonders.')
  if (!Array.isArray(data.styles) || data.styles.length < 6)
    errors.push('World manifest must define at least 6 architectural styles.')
  if (!Array.isArray(data.regions) || !data.regions.length) {
    errors.push('World manifest must define at least 1 region.')
  } else {
    const ids = new Set()
    data.regions.forEach((region, r) => {
      if (!region?.id || !region.name || !region.art)
        errors.push(`Region ${r} requires id, name, and art.`)
      if (region?.id) {
        if (ids.has(region.id)) errors.push(`Duplicate region id: ${region.id}.`)
        ids.add(region.id)
      }
      if (region?.districtSheet !== undefined && !assetName(region.districtSheet))
        errors.push(`Region ${region?.id || r} has an invalid districtSheet.`)
      if (region?.follySheet !== undefined && !assetName(region.follySheet))
        errors.push(`Region ${region?.id || r} has an invalid follySheet.`)
      if (region?.follySpots !== undefined && !(Array.isArray(region.follySpots) && region.follySpots.every(spot)))
        errors.push(`Region ${region?.id || r} has invalid follySpots.`)
      const grounds = Array.isArray(region?.grounds) ? region.grounds : []
      const suited = (data.wonders || []).every((_, n) => grounds.some((g) => g?.suits === n))
      if (new Set(grounds.map((g) => g?.id)).size !== grounds.length || !suited || !grounds.every(ground))
        errors.push(`Region ${region?.id || r} must define named grounds, with a favourite for each wonder.`)
      if (!Array.isArray(region?.slots) || region.slots.length !== 6) {
        errors.push(`Region ${region?.id || r} must define 6 city slots.`)
      } else {
        region.slots.forEach((slot, s) => {
          if (!point(slot?.site)) errors.push(`Region ${region.id} slot ${s} has invalid site coordinates.`)
          if (!Number.isInteger(slot?.style) || slot.style < 0 || slot.style >= data.styles.length)
            errors.push(`Region ${region.id} slot ${s} has invalid style index.`)
          if (slot?.ware !== undefined && (typeof slot.ware !== 'string' || !slot.ware.trim()))
            errors.push(`Region ${region.id} slot ${s} has an invalid ware.`)
          for (const key of ['keep', 'west', 'east', 'lane']) {
            if (!box(slot?.[key])) errors.push(`Region ${region.id} slot ${s} has invalid ${key} bounds.`)
          }
          if (
            slot?.districtSpots !== undefined &&
            (!Array.isArray(slot.districtSpots) || !slot.districtSpots.length || !slot.districtSpots.every(box))
          ) {
            errors.push(`Region ${region.id} slot ${s} has invalid districtSpots bounds.`)
          }
        })
      }
      const atmo = region?.atmosphere
      if (!Array.isArray(atmo?.water) || !atmo.water.every((z) => Array.isArray(z) && z.length === 4 && z.every(unit)))
        errors.push(`Region ${region?.id || r} has invalid atmosphere water zones.`)
      if (!Array.isArray(atmo?.sparkles) || !atmo.sparkles.every((p) => Array.isArray(p) && p.length === 2 && unit(p[0]) && unit(p[1])))
        errors.push(`Region ${region?.id || r} has invalid atmosphere sparkles.`)
    })
  }
  const safeRel = (v) => typeof v === 'string' && !!v && !v.startsWith('/') && !v.includes('..')
  if (data.music !== undefined) {
    if (!data.music || typeof data.music !== 'object' || Array.isArray(data.music)) {
      errors.push('World manifest music map must be an object.')
    } else {
      for (const [theme, entry] of Object.entries(data.music)) {
        const list = Array.isArray(entry) ? entry : [entry]
        if (!list.length || !list.every(safeRel)) {
          errors.push(`Music track for ${theme} must be a safe relative path or array of paths.`)
        }
      }
    }
  }
  const asset = assetName
  for (const key of ['foreign', 'athenaeum']) {
    const realm = data.realms?.[key]
    if (!asset(realm?.art) || !Array.isArray(realm.stages) || realm.stages.length !== 5 ||
        !realm.stages.every(asset) || new Set(realm.stages).size !== 5 ||
        (key === 'foreign' && (!asset(realm.watchport) || !asset(realm.seal))))
      errors.push(`Realm ${key} needs a painting and safe, distinct stage art.`)
    if (!Array.isArray(realm?.sites) || realm.sites.length !== 5 || !realm.sites.every(point) ||
        new Set(realm.sites.map(String)).size !== 5)
      errors.push(`Realm ${key} has invalid marker coordinates.`)
    const sky = realm?.atmosphere
    for (const [kind, size] of [['water', 4], ['sparkles', 2]]) {
      const zones = sky?.[kind]
      if (!Array.isArray(zones) || !zones.length || !zones.every((z) =>
        Array.isArray(z) && z.length === size && z.every(unit) &&
        (size === 2 || (z[2] > 0 && z[3] > 0 && z[0] + z[2] <= 1 && z[1] + z[3] <= 1))))
        errors.push(`Realm ${key} has invalid atmosphere ${kind}.`)
    }
  }
  // What shines there in the evening: where the hall's lights lie on the painting,
  // and where each lamp of an Estate lies on its building.
  const { lights, lamps } = data.realms?.athenaeum || {}
  const frames = (list) => Array.isArray(list) && list.length > 0 && list.every(frame)
  if (!frames(lights)) errors.push('Realm athenaeum needs places for its evening lights.')
  if (!Array.isArray(lamps) || lamps.length !== 5 || !lamps.every(frames))
    errors.push('Realm athenaeum needs evening lamps for every stage.')
  const islands = data.sea?.islands
  if (!Array.isArray(islands) || islands.length < 2) {
    errors.push('World manifest must define sea.islands.')
  } else {
    islands.forEach((isle, n) => {
      if (!isle?.name || !pct(isle.x) || !pct(isle.y) || !point(isle.port))
        errors.push(`Sea island ${n} has invalid metadata or coordinates.`)
      if (!frame(isle?.lights)) errors.push(`Sea island ${n} needs a place on the chart for its evening lights.`)
      if (n > 0) {
        if (!Number.isInteger(isle.from) || isle.from < 0 || isle.from >= n)
          errors.push(`Sea island ${n} must link from an earlier island (acyclic chart).`)
        if (!(isle.miles > 0) || !(isle.loot >= 0))
          errors.push(`Sea island ${n} must have positive miles and non-negative loot.`)
      }
    })
  }
  return errors
}

export function compileWorld(data) {
  const errors = validateWorld(data)
  if (errors.length) throw new Error('Invalid world manifest: ' + errors.join(' '))
  const maps = data.regions.map((region) => ({
    id: region.id,
    name: region.name,
    art: region.art,
    wonderSheet: region.wonderSheet || 'wonders',
    districtSheet: region.districtSheet || 'calling-crownlands',
    follySheet: region.follySheet || 'follies-crownlands',
    music: region.music || region.id,
    defaultScenery: region.defaultScenery || 'town',
    sites: region.slots.map((s) => s.site),
    grounds: region.grounds,
    follySpots: region.follySpots || [],
    slots: region.slots,
    atmosphere: region.atmosphere,
  }))
  const seasonNames = data.seasons.map((s) => s.name)
  const seasonPalettes = data.seasons.map(({ mote, glint }) => ({ mote, glint }))
  const atmosphereFor = (index) => {
    if (Object.hasOwn(data.realms, index)) return data.realms[index].atmosphere
    if (index === 'sea' || index >= maps.length) return data.sea.atmosphere
    return maps[Math.max(0, Math.trunc(Number(index) || 0))]?.atmosphere || maps[0].atmosphere
  }
  const sceneryFor = (place) => {
    const slot = maps[place.region]?.slots?.[place.slot]
    if (slot?.scenery) return slot.scenery
    const style = data.styles[place.style]
    return style?.scenery || maps[place.region]?.defaultScenery || 'town'
  }
  return {
    version: data.version || 1,
    raw: data,
    maps,
    wonders: data.wonders,
    seasons: seasonNames,
    seasonPalettes,
    styles: data.styles,
    vehicles: data.vehicles,
    festivals: data.festivals,
    musicTracks:
      data.music && typeof data.music === 'object'
        ? Object.fromEntries(
            Object.entries(data.music).map(([k, v]) => [k, Array.isArray(v) ? [...v] : [v]]),
          )
        : {},
    anthem: data.anthem || {},
    realms: data.realms,
    sea: data.sea,
    islands: data.sea.islands,
    fare: data.sea.fare,
    atmosphereFor,
    sceneryFor,
  }
}

// Where the region arrows lead. The Athenaeum comes after the last region, when it
// is `open` to them, and the last region meets the first.
export function beyond(from, by, open) {
  const places = [...world.maps.keys(), ...(open || from === 'athenaeum' ? ['athenaeum'] : [])]
  return places.at((places.indexOf(from) + by) % places.length)
}

export const world = compileWorld(manifest)
export const {
  maps,
  wonders,
  seasons,
  seasonPalettes,
  styles,
  vehicles,
  festivals,
  musicTracks,
  anthem,
  realms,
  sea,
  islands,
  fare,
  atmosphereFor,
  sceneryFor,
} = world
