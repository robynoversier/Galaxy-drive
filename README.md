# galaxy drive

A sports car made out of glowing particles, driving down a neon road under a huge galaxy. Every now and then it stops and does donuts.

Made with [three.js](https://threejs.org). No build step, it's just plain html + js modules.

## what's going on

- the car is a normal 3D model (`assets/car.glb`). On load every mesh gets replaced by points: random points on the surface + brighter points along the sharp edges. The meshes themselves are drawn pure black so you can't see the road through the car.
- one shader for all the points (`src/particles.js`), each point twinkles a bit and the bloom pass does the glow
- the road is a closed CatmullRom curve with points scattered along the edges, the car just follows it and leans into the bends
- camera cuts between 5 shots every ~4 seconds (inside, chase, side, high, front)
- every ~20s the car brakes and spins 3 donuts around its front axle, with tyre smoke and skid marks
- the hands on the steering wheel are built by hand in `src/hands.js` since the model has no driver
- background is a generated image, see `tools/make_galaxy.py`

## run it

It loads files with fetch so you need a local server, opening index.html directly won't work.

```
npx serve .
```

or

```
python -m http.server
```

then open http://localhost:3000 (or :8000 for python).

Works on GitHub Pages too, just turn it on for the repo.

## files

```
index.html
style.css
src/
  main.js       scene, camera shots, driving + donuts, render loop
  particles.js  glow shader + PointCloud helper
  track.js      the road
  car.js        loads the model and turns it into particles
  hands.js      driver hands
  smoke.js      tyre smoke + skid marks
assets/
  car.glb
  galaxy.jpg
tools/
  make_galaxy.py
```

## credits

- car model: "Ferrari 458 Italia" by vicent091036 on Sketchfab, from the three.js examples. Compressed with gltf-transform (meshopt).
- three.js
