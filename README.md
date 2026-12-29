# Rack planner

Design homelab racks with your own gear. There is no product catalog: you enter each thing you own and the planner draws it.

- **Wireless:** link any two pieces of gear without a cable, with type, network name and band.
- **Patch panels:** while you plug in a cable, see what the other side of every jack goes to.
- **Brush panels:** run any cable through one or more of them, from front to rear.
- **Half units:** gear can be 0.5U, 1.5U and so on, and can start halfway up a unit.
- **Racks:** any number, any height, 19 inch, 10 inch or custom width. See them from the front, rear, left or right; side views are open, and gear in mounts is pulled out beside the rack so nothing hides.
- **Gear:** computers, switches, routers, patch panels, HDD bays, power supplies, UPSes, PDUs, blanks and fully custom items. Edit specs, ports, drives, power, colors and your own fields.
- **Mounts and shelves:** a grid of slots, each holding a complete device. A 3D printed 1U mount with three Pis is one mount and three separate computers.
- **Cables:** click one port, then another, on the same rack or across racks. Mismatched connectors get a warning.
- **Power:** idle, average and full load, monthly cost, and the load on each UPS, PDU and power supply.

Everything is saved in your browser only. Use **Export** in the top bar to save a whole project as a file, then **Import** to open it on another device.

## Development

```bash
npm install
npm run dev
```

`npm test` runs the tests and `npm run build` creates the site in `dist`. Pushing to `main` publishes to GitHub Pages.
