'use strict';
// BoxBahar v1 Matching, Pricing, Goods Compatibility, and Space Estimation Logic

function haversineKm(lat1, lng1, lat2, lng2) {
  if ([lat1, lng1, lat2, lng2].some(v => v == null || Number.isNaN(Number(v)))) return 0;
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const GOODS_COMPATIBILITY = {
  fresh_produce: {
    best: ['fresh_produce', 'grains_pulses'],
    conditional: ['packaged_food', 'textiles'],
    never: ['chemicals', 'construction', 'machinery'],
    condition: 'Crated and separated from other loads',
  },
  grains_pulses: {
    best: ['grains_pulses', 'fresh_produce'],
    conditional: ['packaged_food', 'textiles'],
    never: ['chemicals', 'machinery'],
    condition: 'Bagged and kept dry',
  },
  packaged_food: {
    best: ['packaged_food', 'grains_pulses'],
    conditional: ['textiles', 'machinery'],
    never: ['chemicals', 'construction'],
    condition: 'Boxed and separated',
  },
  textiles: {
    best: ['textiles', 'packaged_food'],
    conditional: ['grains_pulses', 'machinery'],
    never: ['chemicals', 'construction'],
    condition: 'Dry boxed goods only',
  },
  machinery: {
    best: ['machinery', 'construction'],
    conditional: ['packaged_food', 'textiles'],
    never: ['fresh_produce'],
    condition: 'Secured and loaded below',
  },
  construction: {
    best: ['construction', 'machinery'],
    conditional: ['chemicals'],
    never: ['fresh_produce', 'grains_pulses', 'packaged_food', 'textiles'],
    condition: 'Sealed packaging required',
  },
  chemicals: {
    best: ['chemicals'],
    conditional: ['machinery', 'construction'],
    never: ['fresh_produce', 'grains_pulses', 'packaged_food', 'textiles'],
    condition: 'Sealed containers only',
  },
};

function checkGoodsCompatibility(orderGoods, truckGoods) {
  if (!truckGoods || truckGoods === orderGoods) {
    return { level: 'BEST_MATCH', rank: 1 };
  }
  const rule = GOODS_COMPATIBILITY[orderGoods];
  if (!rule) return { level: 'ALLOWED_WITH_CONDITIONS', rank: 2, condition: 'Standard separation' };
  if (rule.never.includes(truckGoods)) {
    return { level: 'NEVER_WITH', rank: 99, condition: 'Blocked pair' };
  }
  if (rule.best.includes(truckGoods)) {
    return { level: 'BEST_MATCH', rank: 1 };
  }
  if (rule.conditional.includes(truckGoods)) {
    return { level: 'ALLOWED_WITH_CONDITIONS', rank: 2, condition: rule.condition };
  }
  return { level: 'ALLOWED_WITH_CONDITIONS', rank: 2, condition: 'Confirm packing & separation' };
}

// P = C_fm + (w / W) * C_truck + C_lm + h * w_tonnes * n + M
function calculateV1Quote({
  weightKg,
  truckCapacityKg = 5500,
  cFm = 350,
  cTruck = 11000,
  cLm = 350,
  handlingPerTonne = 150,
  handovers = 2,
  marginPct = 15,
  benchmarkPrice = 3500,
}) {
  const w = Math.max(1, Number(weightKg) || 100);
  const W = Math.max(w, Number(truckCapacityKg) || 5500);
  const lineHaulShare = (w / W) * cTruck;
  const handlingCost = handlingPerTonne * (w / 1000) * handovers;
  const baseCost = cFm + lineHaulShare + cLm + handlingCost;
  const margin = baseCost * (marginPct / 100);
  const total = Math.round(baseCost + margin);
  return {
    price: total,
    aboveBenchmark: benchmarkPrice > 0 && total > benchmarkPrice,
    benchmarkPrice,
    etaRange: '2 to 3 days',
    included: ['Doorstep pickup', 'Line-haul transport', 'Doorstep delivery'],
    internalBreakup: {
      cFm: Math.round(cFm),
      lineHaulShare: Math.round(lineHaulShare),
      cLm: Math.round(cLm),
      handlingCost: Math.round(handlingCost),
      margin: Math.round(margin),
    },
  };
}

// Photo-based space estimation fit check
function checkSpaceFit({
  bodyVolumeCft,
  payloadKg,
  fillFraction = 0.3,
  loadedLevel = 'LIGHT', // EMPTY=0, LIGHT=0.25, HALF=0.5, HEAVY=0.75
  goodsWeightKg,
  goodsVolumeCft,
  cantStack = false,
}) {
  const s = 0.85;
  const k = cantStack ? 1.45 : 1.25;
  const loadMap = { EMPTY: 0, LIGHT: 0.25, HALF: 0.5, HEAVY: 0.75 };
  const wLoaded = payloadKg * (loadMap[loadedLevel] ?? 0.25);
  const vFree = bodyVolumeCft * (1 - fillFraction) * s;
  const wFree = payloadKg - wLoaded;
  const fits = goodsWeightKg <= wFree && goodsVolumeCft * k <= vFree;
  return {
    fits,
    vFree: Math.round(vFree * 10) / 10,
    wFree: Math.round(wFree),
    k,
    s,
  };
}

function deriveOrderStatus(legs = []) {
  if (!legs.length) return 'BOOKED';
  if (legs.some(l => l.status === 'EXCEPTION')) return 'EXCEPTION';
  const fm = legs.find(l => l.type === 'first_mile');
  const lh = legs.find(l => l.type === 'line_haul');
  const lm = legs.find(l => l.type === 'last_mile');
  if (lm?.status === 'DELIVERED' || lm?.status === 'COMPLETED') return 'DELIVERED';
  if (lm && ['ACCEPTED', 'REACHED_PICKUP', 'LOADED', 'DEPARTED', 'OUT_FOR_DELIVERY'].includes(lm.status)) {
    return 'OUT_FOR_DELIVERY';
  }
  if (lh?.status === 'HANDED_OVER' || lh?.status === 'COMPLETED') return 'AT_DROP_HUB';
  if (lh && ['ACCEPTED', 'LOADED', 'DEPARTED', 'IN_TRANSIT', 'REACHED_HUB'].includes(lh.status)) {
    return 'IN_TRANSIT';
  }
  if (fm?.status === 'HANDED_OVER' || fm?.status === 'COMPLETED') return 'AT_ORIGIN_HUB';
  if (fm && ['ACCEPTED', 'REACHED_PICKUP', 'LOADED', 'DEPARTED'].includes(fm.status)) {
    return 'PICKUP_IN_PROGRESS';
  }
  if (legs.some(l => l.partner_id)) return 'ASSIGNED';
  return 'BOOKED';
}

module.exports = {
  haversineKm,
  checkGoodsCompatibility,
  calculateV1Quote,
  checkSpaceFit,
  deriveOrderStatus,
};
