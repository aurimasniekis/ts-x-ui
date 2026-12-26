import type { Mode } from '../theme/create-theme.js'

export type PresetSource = 'material-theme' | 'rex'

/** ThemePreset is what a ready-made look starts from. presetTheme derives every other colour. */
export interface ThemePreset {
  id: string
  name: string
  /** The mode it is made for. In the other one only its accent is used. */
  mode: Mode
  /** Where its colours come from; see THIRD_PARTY_NOTICES.md. */
  source: PresetSource
  colors: Readonly<Record<'canvas' | 'text' | 'accent' | 'red' | 'green' | 'yellow' | 'blue', string>>
}

function seed(id: string, name: string, mode: Mode, source: PresetSource, colors: string): ThemePreset {
  const [canvas, text, accent, red, green, yellow, blue] = colors.split(' ') as [string, string, string, string, string, string, string]
  return { id, name, mode, source, colors: { canvas, text, accent, red, green, yellow, blue } }
}

/** The ready-made looks: canvas, text, accent, red, green, yellow, blue. */
export const presets: readonly ThemePreset[] = [
  seed('oceanic', 'Oceanic', 'dark', 'material-theme', '#263238 #b0bec5 #009688 #f07178 #c3e88d #ffcb6b #82aaff'),
  seed('darker', 'Darker', 'dark', 'material-theme', '#212121 #b0bec5 #ff9800 #f07178 #c3e88d #ffcb6b #82aaff'),
  seed('palenight', 'Palenight', 'dark', 'material-theme', '#292d3e #a6accd #ab47bc #f07178 #c3e88d #ffcb6b #82aaff'),
  seed('deep-ocean', 'Deep Ocean', 'dark', 'material-theme', '#0f111a #8f93a2 #84ffff #f07178 #c3e88d #ffcb6b #82aaff'),
  seed('forest', 'Forest', 'dark', 'material-theme', '#002626 #b2c2b0 #ffcc80 #f07178 #c3e88d #ffcb6b #82aaff'),
  seed('volcano', 'Volcano', 'dark', 'material-theme', '#390000 #ffeaea #00bcd4 #f07178 #c3e88d #ffcb6b #82aaff'),
  seed('space', 'Space', 'dark', 'material-theme', '#1b2240 #efeff1 #ad9bf6 #f07178 #c3e88d #ffcb6b #82aaff'),
  seed('material-rose', 'Material Rose', 'dark', 'material-theme', '#280822 #ffffff #e94686 #f07178 #c3e88d #ffcb6b #82aaff'),
  seed('lighter', 'Lighter', 'light', 'material-theme', '#fafafa #546e7a #00bcd4 #e53935 #91b859 #f6a434 #6182b8'),
  seed('sky-blue', 'Sky Blue', 'light', 'material-theme', '#f5f5f5 #005761 #00c6e0 #e53935 #91b859 #f6a434 #6182b8'),
  seed('sandy-beach', 'Sandy Beach', 'light', 'material-theme', '#fff8ed #546e7a #53c7f0 #e53935 #91b859 #f6a434 #6182b8'),
  seed('dracula', 'Dracula', 'dark', 'material-theme', '#282a36 #f8f8f2 #ff79c5 #ff5555 #8aff80 #feff80 #79cbdc'),
  seed('github', 'GitHub', 'light', 'material-theme', '#f7f8fa #5b6168 #79cb60 #d73a49 #22863a #e36209 #005cc5'),
  seed('github-dark', 'GitHub Dark', 'dark', 'material-theme', '#24292e #e1e4e8 #f9826c #f97583 #85e89d #ffab70 #79b8ff'),
  seed('one-dark', 'One Dark', 'dark', 'material-theme', '#282c34 #979fad #2979ff #e06c75 #98c379 #e5c17c #61aeef'),
  seed('one-light', 'One Light', 'light', 'material-theme', '#f4f4f4 #232324 #2979ff #e4564a #50a14e #c18401 #4078f2'),
  seed('solarized-dark', 'Solarized Dark', 'dark', 'material-theme', '#002b36 #839496 #d33682 #dc322f #859900 #b58900 #268bd2'),
  seed('solarized-light', 'Solarized Light', 'light', 'material-theme', '#fdf6e3 #586e75 #d33682 #dc322f #859900 #b58900 #268bd2'),
  seed('night-owl', 'Night Owl', 'dark', 'material-theme', '#011627 #d6deeb #7e57c2 #ef5350 #addb67 #ecc48d #82aaff'),
  seed('moonlight', 'Moonlight', 'dark', 'material-theme', '#222436 #c8d3f5 #74a0f1 #ff5370 #7af8ca #ffdb8e #70b0ff'),
  seed('arc-dark', 'Arc Dark', 'dark', 'material-theme', '#2f343f #d3dae3 #42a5f5 #cf6a4c #8f9d6a #f9ee98 #7587a6'),
  seed('abyssal-trench', 'Abyssal Trench', 'dark', 'rex', '#06101a #b8cdd9 #4fe3c1 #e26a6a #52c79a #d4b25e #4a90c9'),
  seed('cinder-peak', 'Cinder Peak', 'dark', 'rex', '#151011 #ddccc6 #ff6b4a #f25c4a #97ad72 #f0a04f #9188c4'),
  seed('cobalt-foundry', 'Cobalt Foundry', 'dark', 'rex', '#10151c #c2cedb #4fa8ff #e57373 #81b366 #d4a95f #4f95e0'),
  seed('heliotrope-haze', 'Heliotrope Haze', 'dark', 'rex', '#14101f #dcd2ee #ff7edb #f66e93 #72e0aa #fdca6a #7a9bf5'),
  seed('juniper-smoke', 'Juniper Smoke', 'dark', 'rex', '#171b18 #ccd5cd #a9c7ad #d59090 #99bd9b #d3bb8b #8ea8c0'),
  seed('merino-dark', 'Merino Dark', 'dark', 'rex', '#0d1117 #e6edf3 #2f81f7 #ff7b72 #3fb950 #d29922 #58a6ff'),
  seed('nocturne-rose', 'Nocturne Rose', 'dark', 'rex', '#191216 #e2cdd6 #f27fa5 #ec6d8b #8cba92 #dfae79 #8f95d6'),
  seed('saffron-nightfall', 'Saffron Nightfall', 'dark', 'rex', '#131320 #d9d4c8 #ffc247 #e0705f #9cb56b #ffc247 #7d8fd0'),
  seed('static-noir', 'Static Noir', 'dark', 'rex', '#0a0a0a #ededed #ff3b30 #ff4d42 #9fd08a #e6c15c #7fb2e8'),
  seed('velvet-dusk', 'Velvet Dusk', 'dark', 'rex', '#171122 #d6cbe6 #c9a1f0 #e07396 #83bb8d #dcae76 #7f95dc'),
  seed('alpine-milk', 'Alpine Milk', 'light', 'rex', '#fafafa #333940 #4a90d9 #c94f46 #4a9256 #b28422 #3d7cc9'),
  seed('glacier-mint', 'Glacier Mint', 'light', 'rex', '#f0f9f6 #2f4640 #2aa88a #c05045 #3d9060 #a48224 #3f7ab8'),
  seed('lavender-postcard', 'Lavender Postcard', 'light', 'rex', '#f7f4fb #40374f #7a5bbf #c04e56 #4a8f56 #a67e28 #4a6fc0'),
  seed('peach-veranda', 'Peach Veranda', 'light', 'rex', '#fdf3ec #4d3a33 #e07a4f #c44f36 #578c42 #ab7c1c #4472ac'),
  seed('sunlit-parchment', 'Sunlit Parchment', 'light', 'rex', '#f8f2e3 #4a3f2e #b5722a #b8442f #587f35 #9a7410 #3a6ea5'),
]

/** Accents to offer for `brand`, by name. */
export const accents: readonly { name: string; color: string }[] = [
  { name: 'Teal', color: '#009688' },
  { name: 'Orange', color: '#ff9800' },
  { name: 'Cyan', color: '#00bcd4' },
  { name: 'Purple', color: '#ab47bc' },
  { name: 'Aqua', color: '#84ffff' },
  { name: 'Sand', color: '#ffcc80' },
  { name: 'Sky', color: '#53c7f0' },
  { name: 'Lavender', color: '#ad9bf6' },
  { name: 'Rose', color: '#e94686' },
  { name: 'Green', color: '#79cb60' },
  { name: 'Coral', color: '#f9826c' },
  { name: 'Blue', color: '#2979ff' },
  { name: 'Magenta', color: '#d33682' },
  { name: 'Violet', color: '#7e57c2' },
  { name: 'Gold', color: '#ffc600' },
  { name: 'Crimson', color: '#f43f5e' },
]
