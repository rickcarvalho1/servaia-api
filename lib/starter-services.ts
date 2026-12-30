export const TRADES = [
  'Landscaping / Lawn Care',
  'House Cleaning',
  'Commercial Cleaning',
  'Plumbing',
  'HVAC',
  'Electrical',
  'Pest Control',
  'Pool Service',
  'Tree Service / Arborist',
  'Snow Removal',
  'Window Cleaning',
  'General Contracting',
  'Other',
] as const

export type StarterService = { name: string; price: number; unit: string; checked: boolean }

export const STARTER_SERVICES: Record<string, Array<{ name: string; price: number; unit: string }>> = {
  'Landscaping / Lawn Care': [
    { name: 'Lawn mowing', price: 55, unit: 'visit' },
    { name: 'Edging and trimming', price: 25, unit: 'visit' },
    { name: 'Weeding', price: 45, unit: 'visit' },
    { name: 'Leaf cleanup', price: 120, unit: 'visit' },
    { name: 'Fertilizer treatment', price: 85, unit: 'visit' },
    { name: 'Mulch install', price: 180, unit: 'job' },
    { name: 'Hedge trimming', price: 90, unit: 'visit' },
    { name: 'Spring cleanup', price: 150, unit: 'job' },
  ],
  'House Cleaning': [
    { name: 'Standard clean', price: 140, unit: 'visit' },
    { name: 'Deep clean', price: 240, unit: 'visit' },
    { name: 'Move-in or move-out clean', price: 300, unit: 'job' },
    { name: 'Inside oven', price: 40, unit: 'visit' },
    { name: 'Inside fridge', price: 35, unit: 'visit' },
    { name: 'Interior windows', price: 60, unit: 'visit' },
    { name: 'Laundry', price: 30, unit: 'visit' },
  ],
  'Commercial Cleaning': [
    { name: 'Office clean', price: 180, unit: 'visit' },
    { name: 'Restroom service', price: 90, unit: 'visit' },
    { name: 'Floor care', price: 220, unit: 'visit' },
    { name: 'Trash and recycling', price: 40, unit: 'visit' },
    { name: 'Deep clean', price: 350, unit: 'visit' },
    { name: 'Post-construction clean', price: 500, unit: 'job' },
    { name: 'Window cleaning', price: 120, unit: 'visit' },
  ],
  Plumbing: [
    { name: 'Drain cleaning', price: 165, unit: 'job' },
    { name: 'Leak repair', price: 195, unit: 'job' },
    { name: 'Toilet repair', price: 175, unit: 'job' },
    { name: 'Faucet replacement', price: 185, unit: 'job' },
    { name: 'Water heater flush', price: 150, unit: 'visit' },
    { name: 'Garbage disposal install', price: 225, unit: 'job' },
    { name: 'Emergency plumbing', price: 275, unit: 'job' },
  ],
  HVAC: [
    { name: 'AC maintenance', price: 149, unit: 'visit' },
    { name: 'Heating tune-up', price: 149, unit: 'visit' },
    { name: 'Filter replacement', price: 45, unit: 'visit' },
    { name: 'Thermostat install', price: 175, unit: 'job' },
    { name: 'Duct cleaning', price: 350, unit: 'job' },
    { name: 'Emergency service', price: 250, unit: 'job' },
  ],
  Electrical: [
    { name: 'Outlet or switch replacement', price: 125, unit: 'job' },
    { name: 'Light fixture install', price: 150, unit: 'job' },
    { name: 'Ceiling fan install', price: 185, unit: 'job' },
    { name: 'Panel inspection', price: 175, unit: 'visit' },
    { name: 'GFCI install', price: 140, unit: 'job' },
    { name: 'EV charger install', price: 650, unit: 'job' },
    { name: 'Emergency electrical', price: 250, unit: 'job' },
  ],
  'Pest Control': [
    { name: 'General pest treatment', price: 125, unit: 'visit' },
    { name: 'Ant treatment', price: 110, unit: 'visit' },
    { name: 'Rodent service', price: 175, unit: 'visit' },
    { name: 'Wasp nest removal', price: 150, unit: 'job' },
    { name: 'Termite inspection', price: 95, unit: 'visit' },
    { name: 'Mosquito treatment', price: 85, unit: 'visit' },
    { name: 'Bed bug inspection', price: 160, unit: 'visit' },
  ],
  'Pool Service': [
    { name: 'Weekly pool cleaning', price: 95, unit: 'visit' },
    { name: 'Chemical balance', price: 45, unit: 'visit' },
    { name: 'Filter clean', price: 75, unit: 'visit' },
    { name: 'Pool opening', price: 250, unit: 'job' },
    { name: 'Pool closing', price: 250, unit: 'job' },
    { name: 'Green pool recovery', price: 300, unit: 'job' },
    { name: 'Equipment check', price: 85, unit: 'visit' },
  ],
  'Tree Service / Arborist': [
    { name: 'Tree trimming', price: 250, unit: 'job' },
    { name: 'Tree removal', price: 600, unit: 'job' },
    { name: 'Stump grinding', price: 175, unit: 'job' },
    { name: 'Storm damage cleanup', price: 350, unit: 'job' },
    { name: 'Crown reduction', price: 400, unit: 'job' },
    { name: 'Shrub pruning', price: 120, unit: 'visit' },
    { name: 'Arborist inspection', price: 95, unit: 'visit' },
  ],
  'Snow Removal': [
    { name: 'Driveway plowing', price: 65, unit: 'event' },
    { name: 'Sidewalk shoveling', price: 40, unit: 'event' },
    { name: 'Salting', price: 35, unit: 'event' },
    { name: 'Roof snow removal', price: 250, unit: 'event' },
    { name: 'Walkway clearing', price: 30, unit: 'event' },
    { name: 'Commercial lot plowing', price: 180, unit: 'event' },
  ],
  'Window Cleaning': [
    { name: 'Exterior windows', price: 12, unit: 'window' },
    { name: 'Interior windows', price: 10, unit: 'window' },
    { name: 'Screen cleaning', price: 6, unit: 'screen' },
    { name: 'Track cleaning', price: 4, unit: 'window' },
    { name: 'Skylight cleaning', price: 25, unit: 'skylight' },
    { name: 'Gutter brightening', price: 80, unit: 'job' },
    { name: 'Solar panel rinse', price: 15, unit: 'panel' },
  ],
  'General Contracting': [
    { name: 'Site visit', price: 95, unit: 'visit' },
    { name: 'Drywall repair', price: 175, unit: 'job' },
    { name: 'Interior painting', price: 350, unit: 'job' },
    { name: 'Door install', price: 225, unit: 'job' },
    { name: 'Deck repair', price: 400, unit: 'job' },
    { name: 'Punch list', price: 150, unit: 'visit' },
    { name: 'Small remodel', price: 800, unit: 'job' },
  ],
  Other: [],
}

export type StarterGroup = { trade: string; services: StarterService[] }

export function groupedServicesForTrades(trades: string[]): StarterGroup[] {
  const seen = new Set<string>()
  return trades.map((trade) => {
    const services: StarterService[] = []
    for (const service of STARTER_SERVICES[trade] || []) {
      const key = service.name.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      services.push({ ...service, checked: true })
    }
    return { trade, services }
  }).filter((group) => group.trade === 'Other' || group.services.length > 0 || (STARTER_SERVICES[group.trade] || []).length === 0)
}

export function servicesForTrades(trades: string[]): StarterService[] {
  return groupedServicesForTrades(trades).flatMap((group) => group.services)
}

export function joinTrades(trades: string[]) {
  return trades.map((trade) => trade.trim()).filter(Boolean).join(', ')
}
