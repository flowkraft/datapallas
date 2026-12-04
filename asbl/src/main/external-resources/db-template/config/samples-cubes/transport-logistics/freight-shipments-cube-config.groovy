// ═══════════════════════════════════════════════════════════════════════════
// Freight Shipments — the logistics desk
// ═══════════════════════════════════════════════════════════════════════════
//
// What it holds: one row per shipment, with the carrier that took it and the
// depot it left from.
//
// Grain: one row per shipment. Shipments counts shipments; ShippingCost and
// WeightKg add up what each one cost and weighed.
//
// Joins: cube_demo.logistics_carriers on carrier_id and
// cube_demo.logistics_depots on origin_depot_id, both manyToOne. The
// generator writes them as LEFT joins, and that is the point: 40 shipments have
// no carrier yet and 8 name a carrier that no longer exists, so all 48 stay in
// the answer, in one empty group. An inner join would answer 3,952.
//
// What it can answer:
//   - what we ship and what it costs, by month and status, latest month first
//     (BookedDate is declared desc and Status asc, so nobody has to ask);
//   - where it goes (the destination drill, country then city) and where it
//     comes from (the origin drill, country then depot);
//   - what we spend with each carrier, on how much weight, by transport mode;
//   - how fast and how dear each mode is: Air costs 0.187 per kg at 2.2 days
//     against Road's 0.057 at 4.9 — CostPerKg over Mode is the whole answer;
//   - what a shipment costs on a mode and how long it takes, which is the
//     trade-off behind a carrier contract: Road costs 86.72 a shipment and
//     arrives in 4.86 days, Sea 42.42 and 19.35 (AvgCostPerShipment and
//     AvgTransitDays over Mode, narrowed to the lanes that are yours);
//   - which shipments a number is made of: clicking a Shipments cell opens
//     the rows behind it, with the tracking number, the carrier, the depot
//     it left from, where it is going, when it was booked, the service
//     level, the weight and the cost - the list the desk rings the carriers
//     from;
//   - how long things take (AvgTransitDays), how much room they need (Pallets),
//     and the named filters delivered, in_transit and air.
//
// Data: cube_demo.logistics_shipments (4,000), cube_demo.logistics_carriers
// (12 carriers, all 12 shipping since the Air volume arrived) and
// cube_demo.logistics_depots (30 depots, joined in so a shipment can be read by
// the depot it left from).
// ═══════════════════════════════════════════════════════════════════════════

cube {
  table 'cube_demo.logistics_shipments'
  label 'Freight Shipments'
  description 'What we ship, where to, with whom, and what it costs'
  currency 'EUR'

  join('cube_demo.logistics_carriers') {
    label 'Carriers'
    description 'The carrier the shipment was given to'
    on '${table}.carrier_id = cube_demo.logistics_carriers.carrier_id'
    relationship 'manyToOne'
  }
  join('cube_demo.logistics_depots') {
    label 'Origin Depots'
    description 'The depot the shipment left from'
    on '${table}.origin_depot_id = cube_demo.logistics_depots.depot_id'
    relationship 'manyToOne'
  }

  dimension('ShipmentId') {
    label 'Shipment'
    description 'The shipment number'
    sql '${table}.shipment_id'
    type 'number'
    primaryKey true
  }
  dimension('TrackingNo') {
    label 'Tracking No'
    description 'The tracking number as the customer sees it'
    sql '${table}.tracking_no'
    type 'string'
  }
  dimension('BookedDate') {
    label 'Booked'
    description 'The day the shipment was booked'
    sql '${table}.booked_date'
    type 'time'
    order 'desc'
  }
  dimension('DeliveredDate') {
    label 'Delivered'
    description 'The day the shipment arrived. Empty while it is still on its way'
    sql '${table}.delivered_date'
    type 'time'
    order 'asc'
  }
  dimension('Status') {
    label 'Status'
    description 'Awaiting Pickup, In Transit, Delayed, Delivered or Returned'
    sql '${table}.status'
    type 'string'
    order 'asc'
  }
  dimension('DestCountry') {
    label 'Country'
    description 'The country the shipment goes to'
    sql '${table}.dest_country'
    type 'string'
  }
  dimension('DestCity') {
    label 'City'
    description 'The city the shipment goes to'
    sql '${table}.dest_city'
    type 'string'
  }
  dimension('ServiceLevel') {
    label 'Service Level'
    description 'Economy, Standard or Express'
    sql '${table}.service_level'
    type 'string'
  }
  dimension('TransitDays') {
    label 'Transit Days'
    description 'How many days the shipment is planned to take'
    sql '${table}.transit_days'
    type 'number'
  }
  dimension('Carrier') {
    label 'Carrier'
    description 'The carrier name. Empty when the shipment has no carrier yet'
    sql 'cube_demo.logistics_carriers.name'
    type 'string'
  }
  dimension('Mode') {
    label 'Transport Mode'
    description 'Road, Rail, Sea or Air'
    sql 'cube_demo.logistics_carriers.transport_mode'
    type 'string'
  }
  dimension('CarrierCountry') {
    label 'Carrier Country'
    description 'The country the carrier is based in'
    sql 'cube_demo.logistics_carriers.country'
    type 'string'
  }
  dimension('OriginDepot') {
    label 'Origin Depot'
    description 'The depot the shipment left from'
    sql 'cube_demo.logistics_depots.name'
    type 'string'
  }
  dimension('OriginCountry') {
    label 'Origin Country'
    description 'The country the shipment left from'
    sql 'cube_demo.logistics_depots.country'
    type 'string'
  }
  dimension('OriginCity') {
    label 'Origin City'
    description 'The city the shipment left from'
    sql 'cube_demo.logistics_depots.city'
    type 'string'
  }

  measure('Shipments') {
    label 'Shipments'
    description 'How many shipments there are'
    type 'count'
    drillDown 'TrackingNo', 'Carrier', 'OriginDepot', 'DestCountry', 'DestCity', 'BookedDate',
        'ServiceLevel', 'WeightKg', 'ShippingCost'
  }
  measure('ShippingCost') {
    label 'Shipping Cost'
    description 'What the shipments cost, added up'
    sql '${table}.shipping_cost'
    type 'sum'
    format 'currency'
  }
  measure('WeightKg') {
    label 'Weight (kg)'
    description 'How much the shipments weigh, added up'
    sql '${table}.weight_kg'
    type 'sum'
  }
  measure('Pallets') {
    label 'Pallets'
    description 'How many pallets the shipments take, added up'
    sql '${table}.pallets'
    type 'sum'
  }
  measure('AvgTransitDays') {
    label 'Average Transit Days'
    description 'How many days a shipment takes, on average'
    sql '${table}.transit_days'
    type 'average'
  }
  measure('AvgCostPerShipment') {
    label 'Average Cost per Shipment'
    description 'What one shipment costs, on average'
    sql '${table}.shipping_cost'
    type 'average'
    format 'currency'
  }
  measure('CostPerKg') {
    label 'Cost per kg'
    description 'What a kilogram costs to move: the cost divided by the weight'
    sql '${ShippingCost} / NULLIF(${WeightKg}, 0)'
    type 'calculated'
    format 'currency'
  }

  segment('delivered') {
    label 'Delivered'
    description 'Shipments that have arrived'
    where "\${table}.status = 'Delivered'"
  }
  segment('in_transit') {
    label 'In transit'
    description 'Shipments that are on their way'
    where "\${table}.status = 'In Transit'"
  }
  segment('air') {
    label 'By air'
    description 'Shipments given to an air carrier'
    where "cube_demo.logistics_carriers.transport_mode = 'Air'"
  }

  hierarchy('destination') {
    label 'Destination'
    description 'Country first, then the city inside it'
    levels 'DestCountry', 'DestCity'
  }
  hierarchy('origin') {
    label 'Origin'
    description 'The origin country first, then the depot inside it'
    levels 'OriginCountry', 'OriginDepot'
  }
}
