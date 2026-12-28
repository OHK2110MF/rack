# Rack planner: design

## Intent
A visual planner for homelabbers whose gear is not in anyone's catalog. The user types in everything;
the app draws it. First user: a multi-rack lab (a compute rack, a drive rack, many cables between them).

## Goals
- Several racks side by side; any height; 19", 10" or custom width; front, rear or both faces.
- Any gear, fully editable: computers, switches, routers, patch panels, HDD bays, PSUs, UPSes, PDUs, blanks, custom.
- **Mounts and shelves**: rack gear with a grid of slots; each slot holds a complete device with its own
  specs, ports, cables and power (example: a 3D printed 1U mount holding three Raspberry Pis).
- Gear outside racks (modems, wall outlets, towers) can be cabled too.
- Separate cable page: port to port, across racks, drawn and listed, with mismatch warnings.
- Idle, average and max power, running cost, overload warnings for PSU/UPS/PDU.
- Personal templates, duplicate, undo, multiple projects, file export/import, light and dark themes.

## Non-goals
Accounts, servers, a built-in product catalog, 3D.

## Constraints
Browser storage only. Static GitHub Pages hosting; relative asset paths, so renaming the repo is safe.

## Approaches
1. React + TypeScript, SVG drawn in millimetres, built by a Pages workflow. **Chosen**: ports have true
   positions, so gear, slots and cables share one geometry, and logic is testable.
2. Plain HTML/JS with no build step: simplest hosting, but the editors become hard to maintain.
3. Canvas: faster with thousands of ports, but loses accessible, styleable elements. Not needed at this scale.

## Decisions left to the builder, as made
- One cable per port unless the port allows several. Mismatches warn, never block.
- Slotted gear cannot itself hold slotted gear.
- Half-depth gear lets the opposite side of the same U be used.
