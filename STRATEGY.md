# Strategy

One procedural puppy, drawn entirely in code, optimised for instant charm.

## Idea

A sleepy cream puppy fills the frame: oversized round head, floppy ears,
huge glossy eyes with catchlights, tiny nose, tongue-out smile, rosy
cheeks and a heart-tag collar. One clear subject, nothing distracting,
so the first glance reads "aww" before any detail does.

## Drawing

- Vector-style shapes (ellipses, beziers, rounded forms) rasterized into
  an RGB pixel buffer at 2x supersampling, then downsampled for smooth
  anti-aliased edges.
- Soft radial and linear gradients for fur shading, plus a fixed-seed
  coordinate-hash grain for a paper-like texture.
- Warm background gradient with soft blurred circles and a grass band,
  kept quieter than the puppy so the face stays the focus.
- Deterministic: no clock, no unseeded randomness; every run produces
  byte-identical output.

## Output

- Hand-written PNG encoder (signature, IHDR, Paeth-filtered IDAT via
  Node `zlib` deflate, IEND) using only Node built-ins `fs` and `zlib`.
- 1024x1024 truecolor PNG written to `/output/entry.png`, self-checked
  for signature, dimensions (at most 1024x1024) and size (at most
  1 MiB) before writing.
- Runs with `node main.ts`, no network, no extra files.
