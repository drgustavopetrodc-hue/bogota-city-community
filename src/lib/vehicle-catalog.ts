export type VehicleCatalogEntry = {
  id: string;
  category: string;
  name: string;
  price: number;
};

const groups: Array<{ category: string; vehicles: Array<[string, number]> }> = [
  {
    category: "Compactos y Económicos",
    vehicles: [
      ["Chevlon Revver (2005)", 0],
      ["Electrico Vehicleo (2021)", 24_000_000],
      ["Elysion Slick (2014)", 32_000_000],
      ["Sumo Reflexion (2022)", 58_000_000],
    ],
  },
  {
    category: "Sedanes",
    vehicles: [
      ["Chevlon Captain (2009)", 36_000_000],
      ["Falcon Prime Eques (2003)", 38_000_000],
      ["Chryslus Champion (2005)", 42_000_000],
      ["Falcon Fission (2015)", 48_000_000],
      ["Navara Imperium (2020)", 65_000_000],
      ["Averon S5 (2010)", 75_000_000],
      ["Leland LTS (2010)", 78_000_000],
      ["Vellfire Puremia (2025)", 88_000_000],
      ["Vellfire Puremia XLE (2025)", 92_000_000],
      ["Vellfire Puremia XSE (2025)", 95_000_000],
      ["Celestial Type-6 (2023)", 270_000_000],
      ["Celestial Type-6 (2024)", 275_000_000],
      ["BKM Munich (2020)", 310_000_000],
      ["Stuttgart Executive (2021)", 315_000_000],
      ["Stuttgart Vierturig (2021)", 330_000_000],
      ["Leland LTS5-V Blackwing (2023)", 395_000_000],
      ["Averon Anodic (2024)", 420_000_000],
    ],
  },
  {
    category: "SUVs",
    vehicles: [
      ["Chevlon Camion (2008)", 95_000_000],
      ["Overland Apache (1995)", 98_000_000],
      ["Falcon Traveller (2003)", 110_000_000],
      ["Falcon Scavenger (2016)", 112_000_000],
      ["Overland Apache (2011)", 115_000_000],
      ["Overland Buckaroo (2018)", 135_000_000],
      ["Bullhorn Pueblo (2018)", 160_000_000],
      ["Chevlon Camion (2018)", 165_000_000],
      ["Chevlon Camion (2021)", 175_000_000],
      ["Chevlon Camion High Rock (2021)", 180_000_000],
      ["Falcon Traveller (2022)", 185_000_000],
      ["Falcon Rampage Bigfoot 2-Door (2021)", 190_000_000],
      ["Falcon Rampage Beast (2021)", 285_000_000],
      ["Falcon eStallion (2024)", 290_000_000],
      ["Overland Apache SFP (2020)", 340_000_000],
      ["Ferdinand Jalapeno Turbo (2022)", 345_000_000],
      ["Terrain Traveller (2022)", 360_000_000],
      ["Leland Vault (2020)", 375_000_000],
      ["Leland Series 67 Skyview (2022)", 385_000_000],
      ["Averon Q8 (2022)", 410_000_000],
      ["Stuttgart Landschaft (2022)", 450_000_000],
    ],
  },
  {
    category: "Pick-ups y Todoterreno",
    vehicles: [
      ["Chevlon Landslide (2007)", 95_000_000],
      ["Vellfire Evertt Extended Cab (1995)", 100_000_000],
      ["Bullhorn BH15 (2009)", 105_000_000],
      ["Navara Boundary (2022)", 125_000_000],
      ["Vellfire Prairie (2022)", 125_000_000],
      ["Canyon Descender (2022)", 130_000_000],
      ["Falcon Advance (2018)", 140_000_000],
      ["Falcon Advance Standard Cab (2022)", 142_000_000],
      ["Falcon Advance XET (2022)", 148_000_000],
      ["Falcon Advance (2022)", 152_000_000],
      ["Chevlon Platoro (2019)", 155_000_000],
      ["Falcon Advance 350 (2020)", 185_000_000],
      ["Falcon Advance Beast (2017)", 285_000_000],
      ["Falcon Advance Bolt (2024)", 290_000_000],
      ["Celestial Truckatron (2024)", 480_000_000],
    ],
  },
  {
    category: "Deportivos y Muscle",
    vehicles: [
      ["Bullhorn Determinator (2008)", 150_000_000],
      ["Bullhorn Prancer (2011)", 155_000_000],
      ["Chevlon Amigo S (2011)", 165_000_000],
      ["Chevlon Amigo Sport (2016)", 165_000_000],
      ["Bullhorn Prancer (2015)", 170_000_000],
      ["Falcon Stallion 350 (2015)", 185_000_000],
      ["Chevlon Amigo LZR (2011)", 195_000_000],
      ["Vellfire Pioneer (2019)", 215_000_000],
      ["Vellfire Pioneer Targa (2019)", 220_000_000],
      ["Averon LM (2020)", 225_000_000],
      ["Averon LM R (2020)", 230_000_000],
      ["Averon RS3 (2020)", 235_000_000],
      ["BKM Hofmeister (2020)", 240_000_000],
      ["BKM Hofmeister Estate (2020)", 245_000_000],
      ["BKM Hofmeister F (2021)", 260_000_000],
      ["Bullhorn Prancer Widebody (2020)", 295_000_000],
      ["Bullhorn Determinator SFP Blackjack Widebody (2022)", 310_000_000],
      ["Bullhorn Determinator SFP Fury (2022)", 320_000_000],
      ["Averon Bremen VS Garde (2023)", 415_000_000],
    ],
  },
  {
    category: "Clásicos",
    vehicles: [
      ["Chevlon L/15 (1981)", 110_000_000],
      ["Chevlon L/15 Side Step (1981)", 115_000_000],
      ["Chevlon L/35 Extended (1981)", 120_000_000],
      ["Bullhorn Foreman (1988)", 120_000_000],
      ["Bullhorn Prancer Hot Rod (1969)", 100_000_000],
      ["Vellfire Runabout (1984)", 130_000_000],
      ["Chevlon Inferno (1981)", 140_000_000],
      ["Sentinel Platinum (1968)", 140_000_000],
      ["Sentinel Platinum (1986)", 145_000_000],
      ["Falcon Stallion 350 (1969)", 165_000_000],
      ["Bullhorn Prancer (1969)", 165_000_000],
      ["Arrow Phoenix Nationals (1977)", 165_000_000],
      ["Bullhorn Prancer Colonel Fields (1969)", 175_000_000],
      ["Bullhorn Prancer Talladega (1969)", 180_000_000],
      ["Chevlon Corbeta C1 (1953)", 210_000_000],
      ["Chevlon Corbeta C2 (1967)", 220_000_000],
    ],
  },
  {
    category: "Superdeportivos",
    vehicles: [
      ["Ferdinand Rapido S (2022)", 550_000_000],
      ["Chevlon Corbeta 1M Edition (2014)", 550_000_000],
      ["Chevlon Corbeta X08 (2014)", 570_000_000],
      ["Navara Horizon (2013)", 620_000_000],
      ["Stuttgart Runner (2020)", 620_000_000],
      ["BKM Risen Roadster (2020)", 620_000_000],
      ["Chevlon Corbeta 8 (2023)", 680_000_000],
      ["Chevlon Corbeta RZR (2014)", 680_000_000],
      ["Takeo Experience (2021)", 750_000_000],
      ["Ferdinand Rapido GTR3 (2023)", 750_000_000],
      ["Averon R8 (2017)", 850_000_000],
      ["Surrey 650S (2016)", 850_000_000],
      ["Falcon Heritage (2021)", 950_000_000],
      ["Falcon Heritage Track (2022)", 980_000_000],
      ["Strugatti Ettore (2020)", 1_200_000_000],
    ],
  },
  {
    category: "Vans y Especiales",
    vehicles: [
      ["Chevlon Commuter Van (2006)", 70_000_000],
      ["Falcon Global 350 (2013)", 70_000_000],
      ["Falcon Global 350 Extended (2013)", 74_000_000],
      ["Leland Limo (2018)", 390_000_000],
    ],
  },
];

export const vehicleCatalogGroups = groups.map((group, groupIndex) => ({
  category: group.category,
  vehicles: group.vehicles.map(([name, price], vehicleIndex) => ({
    id: `${groupIndex}-${vehicleIndex}`,
    category: group.category,
    name,
    price,
  })),
}));

export const vehicleCatalog: VehicleCatalogEntry[] =
  vehicleCatalogGroups.flatMap((group) => group.vehicles);

export function getCatalogVehicle(id: string) {
  return vehicleCatalog.find((vehicle) => vehicle.id === id) ?? null;
}

export const VEHICLE_REGISTRATION_FEE = 600_000;
export const VEHICLE_PERMIT_PRICE = 1_200_000;
export const VEHICLE_PERMIT_VALIDITY_DAYS = 15;
