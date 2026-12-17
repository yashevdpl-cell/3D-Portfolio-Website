# EDIT LOBBY

> **Cinema in the Making** — An immersive 3D film editing portfolio shaped frame by frame with Three.js, GSAP, Lenis, and a scroll-synchronized Web Audio sound engine powered by *Interstellar*.

---

## Experience Overview

**EDIT LOBBY** guides visitors through a 10-chapter interactive 3D screening room where picture, motion, and sound evolve together as you scroll forward or backward:

| Chapter | World | Sonic & Visual Experience |
| :--- | :--- | :--- |
| **01** | **The Screening Room** | Atmospheric *Interstellar* intro, low-passed room tone, opening frame |
| **02** | **A Point of View** | Emotional motif entry and manifesto |
| **03** | **The Exhibition** | Interactive concept films with hover video previews |
| **04** | **Study 01** | Contemplative pacing and editing breakdown |
| **05** | **The Edit Suite** | Interactive multitrack timeline with tactile playhead ticks & transport |
| **06** | **The Color Lab** | Split-screen grade comparison with crystalline harmonic shimmer |
| **07** | **The Sound Stage** | **Grand Musical Climax** — peak *Interstellar* passage, D2/A2 drone, wide reverb, live `AnalyserNode` driving 7 Three.js waveform meshes, and real-time slider control |
| **08** | **The Work** | Spacious post-climax release |
| **09** | **The Editor** | Intimate reflection |
| **10** | **The Next Frame** | Emotional resolution fading into quiet stillness |

---

## Cinematic Sound Engine

Built on the **Web Audio API** (`js/soundEngine.js`) with *Interstellar* as the dominant musical core:

- **Dual-Deck Passage Crossfading:** Maps all 10 chapters across the 12:55 *Interstellar* soundtrack (`/audio/interstellar.mp3`) with smooth crossfades and automatic remote/synth fallbacks.
- **Bidirectional Scroll Audio:** Scrolling forward triggers rising sub-bass blooms and upward filtered whooshes (`/audio/scifi-whoosh.mp3`); scrolling backward plays receding filter breaths and restores earlier passages.
- **Spatial & Dynamic Processing:** Routes BGM and SFX through a dynamic `BiquadFilterNode`, `StereoPannerNode`, synthesized `ConvolverNode` reverb, `DynamicsCompressorNode`, and `AnalyserNode`.
- **Layered Ambience & Tactile SFX:** Combines a cosmic room-tone bed (`/audio/space-drone.mp3`), velocity-reactive scroll air, and restrained UI/timeline/grading feedback.
- **Discreet Controls:** Accessible `SOUND ON / OFF` toggle with browser autoplay unlock.

---

## Tech Stack

- **3D & Shaders:** [Three.js](https://threejs.org/) (`0.172.0`)
- **Scroll & Choreography:** [GSAP](https://gsap.com/) + `ScrollTrigger` (`3.12.7`) & [Lenis](https://lenis.darkroom.engineering/) (`1.1.14`)
- **Audio:** Native Web Audio API (`CinematicSoundEngine`)
- **Build Tool:** [Vite](https://vitejs.dev/) (`6.0.0`)

---

## Project Structure

```text
├── index.html
├── package.json
├── vite.config.js
├── css/
│   └── style.css
├── js/
│   ├── main.js          # Three.js world, GSAP/Lenis scroll, UI interactions
│   └── soundEngine.js   # Web Audio cinematic sound engine
└── public/
    └── audio/
        ├── interstellar.mp3
        ├── space-drone.mp3
        └── scifi-whoosh.mp3
```

---

## Local Development

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```
