# Star Flight

A browser game: take off from a launch base in the Tibesti mountains at sunset (press any key), then fly from Earth through the Solar System to the real neighbouring stars, fictional planets and a black hole.
No build step and no dependencies to install: Three.js is in `vendor/`, planet maps are in `tex/`; the fictional worlds, the sea, all sounds and the ambient choir music are computed on the fly (thunder is calculated from the shape of each lightning bolt).

Fight raider squadrons with lasers and homing missiles, blow up almost anything, hold a sight in the crosshair while accelerating to fly to it automatically, visit real spacecraft, and try the missions from the star map: two ring runs, a race around Tycho, and Planet Zoom, a tribute to an old arcade game. Weather changes from place to place: fog, rain, snow, ash and dust storms. You can dive into liquid seas for a short time, and fly through the Tomb of the Sun, a painted tunnel under the Egyptian desert. Press Esc for all controls.

The game works offline: soon after the first start it stores all planet maps (about 16 MB) on the device. Settings, Offline shows the progress.

- Run: `node server.mjs`, then open http://localhost:5181
- Before publishing: `node tools/stamp.mjs` (updates the file list and version in `sw.js`)

Three.js is distributed under the MIT licence, see `vendor/LICENSE`.

## What is real and what is made up

- Real data: the positions of the neighbouring stars, the distances between planets, the surface maps, and the relief of Earth, the Moon, Mars and Mercury. Fine detail between map points is generated.
- Planets and stars are smaller than in reality, so that flying between them stays fun.
- Made up: the relief of Venus, Io, Europa and Titan, the planets of other stars, Angel Star with its twin planets Veronika and Valeria, the black hole Hecate, the raiders, the four missions, the neon moon Zoom and the ocean world Pelagia with its island of dead ships, and sights such as Monument Valley, the Buried City and the Egyptian temples with their tunnel. The Grand Canyon and Everest are sculpted by hand in their real places. City outlines on Earth follow a night photo; the streets and buildings, and the brands on the city planet Lumina, are invented.

## Credits

- Maps of the planets, the Moon and the Milky Way: [Solar System Scope](https://www.solarsystemscope.com/textures/), CC BY 4.0, via Wikimedia Commons; resized, with brightness and format changed
- Relief of the Moon, Mars and Mercury: NASA (SVS, PDS)
- Relief of Earth: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (AWS Open Data)
- Rock and sand textures: [Poly Haven](https://polyhaven.com), CC0

## Author

© Eugene Fedyanin 2026 / 2027, fedyanin.e@gmail.com
