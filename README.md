# Konkan Coastal Railway — Golden Hour 3D Experience



An interactive, real-time first-person 3D exploration of a fictional Konkan coastal railway level crossing in western India, looking down a sloping coastal road toward an electrified broad-gauge Indian Railways crossing and the shimmering Arabian Sea at golden hour.

## Preview

<p align="center">
  <img
    src="./download.png"
    alt="Konkan Coastal Railway 3D Experience Preview"
    width="100%"
  />
</p>

## Features

An interactive, real-time first-person 3D exploration of a fictional Konkan coastal railway level crossing in western India, looking down a sloping coastal road toward an electrified broad-gauge Indian Railways crossing and the shimmering Arabian Sea at golden hour.

## Features

- **Kamakurakōkōmae-inspired Konkan Composition**: Gently descending coastal asphalt road framed by reddish-brown laterite cuttings, Mangalore clay-tiled houses, a roadside Konkan Chai stall, leaning coconut palms, coastal NH-66 seawall, sandy/rocky beach with fishing boats, shimmering Arabian Sea, and distant hazy headlands.
- **Authentic Indian Railways Infrastructure**: 1.676m broad-gauge track on crushed grey-brown ballast, concrete PSC sleepers, Pandrol fasteners, 25kV OHE H-beam steel masts, cantilevers, brown ceramic insulators, sagging catenary & contact wires, 3-aspect colour-light signal, and trackside relay cabinets.
- **Indian Level Crossing Sequence**: Alternating red-and-white painted lifting barriers with counterweight arms and hanging fringe skirts, synchronized flashing red warning lights, bilingual English & Devanagari signage (`सावधान · रेल्वे फाटक / RAILWAY LEVEL CROSSING`), weathered Konkan gatekeeper hut, and Indian road traffic (auto-rickshaw) that stops safely behind the stop line.
- **WAP-7 Electric Locomotive & LHB Coaches**: Multi-part procedural WAP-7 locomotive (white livery with orange-red stripe, `INDIAN RAILWAYS / भारतीय रेल / WAP-7 30297`, protective-grilled dual windscreens, headlamps, raised single-arm red pantograph contacting the OHE wire) hauling 8 blue-and-grey LHB passenger coaches articulated smoothly along the track spline.
- **Golden-Hour Lighting & Procedural Ocean**: Physical sky dome, PMREM golden-hour reflections, warm backlit sun with tuned shadows, animated wave/Fresnel/sun-glint Arabian Sea shader with shoreline foam, and optional procedural Web Audio soundscape (sea surf, crossing bell, WAP-7 twin-tone horn, rail clack).

## Setup & Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in a modern desktop browser. Append `?autostart=1` to skip the initial control hint.

### Build & Tests

```bash
# Run pure world-math, crossing state machine, and collision unit tests
npx --yes tsx --test src/scene/math/worldMath.test.ts

# Type-check & production build
npm run lint
npm run build
```

## Controls

- **WASD / Arrow Keys**: Walk along the descending road, crossing approaches, and coastal viewpoint
- **Shift**: Jog faster
- **Space**: Subtle hop
- **Mouse**: Click **Walk & Look** (or double-click canvas) for pointer-lock look, or click-and-drag directly on the scene
- **Esc**: Release pointer lock
- **T**: Trigger the Indian passenger train crossing sequence immediately
- **R**: Smoothly return to the upper coastal road starting viewpoint
- **H**: Collapse / expand the bottom HUD for clean full-screen viewing
