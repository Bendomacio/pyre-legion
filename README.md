# Pyre Legion

An interactive Path of Exile 2 build guide: a fire Infernalist whose spells summon a burning army. Made for patch 1.0.0c.

**Play it here: https://bendomacio.github.io/pyre-legion/**

- **Ascent** – drag the burning fuse to your level and see what to do now
- **Arena** – practise the rotation, then fight a boss
- **Tree** – the passive route, lit in the order you take it
- **Armoury** – what to wear, and a loot judge for items you paste in
- **Companion** – a big, simple view for a second screen or phone

## How far to trust the numbers

Damage and defence come from Path of Building (PoE2) run on assumed gear. Boss totals are estimates with every minion alive, so expect less in real fights. Nothing has been measured in the live game, and the in-game build file has not been opened there yet.

## Run it yourself

```
npm install
npm run dev           # local version
npm run build         # website, into dist/
npm run build:single  # one HTML file, into dist-single/
npm test
```

`scripts/lock.py` then `scripts/build_data.py` rebuild `src/data/build.json` from the research files.

## Credits

Calculations: [Path of Building Community](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2). Skill data checked against [poe2db](https://poe2db.tw/us/). Models, effects, interface and music were made for this project. Built with Claude Code.

Fan-made. Not affiliated with or endorsed by Grinding Gear Games.
