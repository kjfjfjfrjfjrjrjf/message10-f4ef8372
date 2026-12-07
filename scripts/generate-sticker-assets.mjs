import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const outputDir = join(process.cwd(), "public", "stickers", "handdrawn");
mkdirSync(outputDir, { recursive: true });

const palettes = [
  ["#f6b7c8", "#d95e83", "#ffe8ee"],
  ["#9dc9f4", "#4387c5", "#e7f3ff"],
  ["#bea9ed", "#805cbf", "#f0eaff"],
  ["#a7d9ad", "#528e5a", "#e9f7e9"],
  ["#f4bd8e", "#cc7845", "#fff0df"],
  ["#8dd6df", "#388e9e", "#e3f9fc"],
  ["#f1d76f", "#b9982f", "#fff8db"],
  ["#e3a7db", "#ac589e", "#fcedf9"],
  ["#9edbc8", "#408f78", "#e6f8f1"],
  ["#eeaaa1", "#c8615d", "#fff0ed"],
  ["#c7d3e4", "#74859f", "#f3f6fb"],
  ["#efb9a2", "#b85e52", "#fff0e9"],
  ["#a4b4e9", "#5f70b4", "#edf0ff"],
  ["#f2a9c4", "#c45383", "#fff0f6"],
  ["#afd7e8", "#518fa9", "#eaf7fc"],
  ["#b8d899", "#6f984d", "#f0f7e7"],
  ["#e7c28c", "#a77a3b", "#fff6e4"],
  ["#b9a8eb", "#7661b4", "#f1edff"],
  ["#f0d3c2", "#aa7661", "#fbf1eb"],
  ["#f0b4a6", "#c96758", "#fff0ed"],
];

function randomFor(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function bodyOutline(random) {
  const count = 12;
  const points = Array.from({ length: count }, (_, i) => {
    const angle = -Math.PI / 2 + (i / count) * Math.PI * 2;
    const radiusX = 29 + random() * 8;
    const radiusY = 30 + random() * 7;
    return {
      x: 60 + Math.cos(angle) * radiusX,
      y: 68 + Math.sin(angle) * radiusY,
    };
  });
  const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const first = midpoint(points[count - 1], points[0]);
  let path = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  for (let i = 0; i < count; i++) {
    const next = midpoint(points[i], points[(i + 1) % count]);
    path += ` Q ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)} ${next.x.toFixed(1)} ${next.y.toFixed(1)}`;
  }
  return `${path} Z`;
}

function starPath(cx, cy, outer, inner, rotation = -Math.PI / 2) {
  const points = [];
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = rotation + (i * Math.PI) / 5;
    points.push(
      `${(cx + Math.cos(angle) * radius).toFixed(1)},${(cy + Math.sin(angle) * radius).toFixed(1)}`,
    );
  }
  return `M ${points.join(" L ")} Z`;
}

function earDrawing(kind, color, ink, random) {
  const tilt = (random() * 10 - 5).toFixed(1);
  if (kind === 0) {
    return `<g fill="${color}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"><circle cx="39" cy="39" r="12"/><circle cx="81" cy="39" r="12"/><circle cx="39" cy="39" r="5" fill="#f19caf" stroke="none"/><circle cx="81" cy="39" r="5" fill="#f19caf" stroke="none"/></g>`;
  }
  if (kind === 1) {
    return `<g fill="${color}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"><path d="M43 48 Q${32 + Number(tilt)} 28 37 14 Q51 16 55 43 Z"/><path d="M77 48 Q${88 - Number(tilt)} 28 83 14 Q69 16 65 43 Z"/><path d="M43 39 Q39 27 41 22 Q49 27 50 40M77 39Q81 27 79 22Q71 27 70 40" fill="#f3a9b8" stroke="none"/></g>`;
  }
  if (kind === 2) {
    return `<g fill="${color}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"><path d="M36 48 Q31 26 30 16 Q45 22 51 43 Z"/><path d="M84 48 Q89 26 90 16 Q75 22 69 43 Z"/><path d="M39 38 35 23 47 39M81 38 85 23 73 39" fill="#f3a9b8" stroke="none"/></g>`;
  }
  if (kind === 3) {
    return `<g fill="${color}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"><path d="M40 48 Q38 28 47 16 Q53 26 55 43 Z"/><path d="M80 48 Q82 28 73 16 Q67 26 65 43 Z"/><path d="M47 23 48 33M73 23 72 33" stroke="#fff" stroke-width="2"/></g>`;
  }
  if (kind === 4) {
    return `<g fill="${color}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"><path d="M37 48 Q22 45 23 31 Q35 27 47 41 Z"/><path d="M83 48 Q98 45 97 31 Q85 27 73 41 Z"/><path d="M29 34Q38 34 43 42M91 34Q82 34 77 42" fill="none" stroke="#fff" stroke-width="2"/></g>`;
  }
  return `<g fill="${color}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"><path d="M38 48 Q29 33 37 19 Q47 24 51 43 Z"/><path d="M82 48 Q91 33 83 19 Q73 24 69 43 Z"/><path d="M45 27 49 37M75 27 71 37" stroke="#fff" stroke-width="2"/></g>`;
}

function propDrawing(kind, accent, random) {
  const x = 91 + random() * 12;
  const y = 39 + random() * 18;
  if (kind === 0)
    return `<path d="M${x} ${y} C${x - 6} ${y - 8} ${x - 14} ${y - 1} ${x} ${y + 9} C${x + 14} ${y - 1} ${x + 6} ${y - 8} ${x} ${y} Z" fill="${accent}" stroke="#fff" stroke-width="1.8"/>`;
  if (kind === 1)
    return `<path d="${starPath(x, y, 9 + random() * 4, 4, random())}" fill="#fff8cf" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>`;
  if (kind === 2)
    return `<g fill="${accent}" stroke="#fff" stroke-width="1.4"><circle cx="${x}" cy="${y - 6}" r="4.2"/><circle cx="${x + 6}" cy="${y - 1}" r="4.2"/><circle cx="${x + 4}" cy="${y + 6}" r="4.2"/><circle cx="${x - 4}" cy="${y + 6}" r="4.2"/><circle cx="${x - 6}" cy="${y - 1}" r="4.2"/><circle cx="${x}" cy="${y}" r="2.6" fill="#fff2a7"/></g>`;
  if (kind === 3)
    return `<g stroke="${accent}" stroke-width="2.4" stroke-linejoin="round"><path d="M${x - 7} ${y - 1}h14l-2 13h-10Z" fill="#fff8ef"/><path d="M${x - 4} ${y - 1}q0-8 7-7q6 1 5 7" fill="none"/><path d="M${x - 4} ${y + 4}h8" stroke-width="1.5"/></g>`;
  if (kind === 4)
    return `<g stroke="${accent}" stroke-width="2.4" stroke-linecap="round"><path d="M${x} ${y + 8}q-2-12 6-18M${x + 1} ${y + 2}q-12 1-12-7q9-2 12 7Zm2-6q-1-10 7-12q3 8-7 12Z" fill="#d8efb9" stroke-linejoin="round"/></g>`;
  if (kind === 5)
    return `<g stroke="${accent}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M${x - 9} ${y - 1}q2-8 9-8t9 8v10h-18Z" fill="#fff9f0"/><path d="M${x - 11} ${y - 1}h22M${x - 3} ${y + 3}q3 3 6 0" fill="none"/></g>`;
  if (kind === 6)
    return `<g fill="none" stroke="${accent}" stroke-width="2.5" stroke-linecap="round"><path d="M${x} ${y - 9}v18M${x - 8} ${y - 5}l16 10M${x + 8} ${y - 5}l-16 10"/><circle cx="${x}" cy="${y}" r="2.5" fill="#fff"/></g>`;
  if (kind === 7)
    return `<g stroke="${accent}" stroke-width="2.4" stroke-linejoin="round"><path d="M${x - 10} ${y - 5}q10-10 20 0l-3 14h-14Z" fill="#fff4d8"/><path d="M${x - 11} ${y - 5}h22M${x} ${y - 5}v14" fill="none"/><path d="M${x - 5} ${y - 8}q-4-6 0-8m8 8q4-6 0-8" fill="none"/></g>`;
  return `<path d="${starPath(x, y, 10, 5, random())}" fill="#fff" stroke="${accent}" stroke-width="2.3" stroke-linejoin="round"/>`;
}

function makeSticker(index) {
  const random = randomFor(index * 7919 + 104729);
  const [fill, accent, belly] = palettes[(index * 7 + Math.floor(index / 13)) % palettes.length];
  const ink = "#484049";
  const body = bodyOutline(random);
  const ear = earDrawing(index % 6, fill, ink, random);
  const prop = propDrawing(index % 9, accent, random);
  const pose = index % 8;
  const eyeMode = (index * 3 + Math.floor(index / 11)) % 7;
  const leftEyeX = 48 + (random() * 2 - 1) * 2;
  const rightEyeX = 72 + (random() * 2 - 1) * 2;
  const eyeY = 64 + (random() * 2 - 1) * 2;
  const mouthY = 77 + random() * 3;
  const eyeRadius = 2.1 + random() * 1.2;
  const bodyDuration = (1.1 + random() * 0.8).toFixed(2);
  const armDuration = (0.65 + random() * 0.55).toFixed(2);
  const lean = (random() * 8 - 4).toFixed(1);
  const eyeDrawing =
    eyeMode === 0
      ? `<circle cx="${leftEyeX}" cy="${eyeY}" r="${eyeRadius}" fill="${ink}"/><circle cx="${rightEyeX}" cy="${eyeY}" r="${eyeRadius}" fill="${ink}"/>`
      : eyeMode === 1
        ? `<path d="M${leftEyeX - 4} ${eyeY}q4 5 8 0m12 0q4 5 8 0" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>`
        : eyeMode === 2
          ? `<path d="M${leftEyeX - 3} ${eyeY + 1}q3-6 6 0" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/><circle cx="${rightEyeX}" cy="${eyeY}" r="${eyeRadius + 0.5}" fill="${ink}"/>`
          : eyeMode === 3
            ? `<path d="${starPath(leftEyeX, eyeY, 4.3, 2, -Math.PI / 2)} ${starPath(rightEyeX, eyeY, 4.3, 2, -Math.PI / 2)}" fill="${ink}"/>`
            : eyeMode === 4
              ? `<ellipse cx="${leftEyeX}" cy="${eyeY}" rx="3.4" ry="5" fill="${ink}"/><ellipse cx="${rightEyeX}" cy="${eyeY}" rx="3.4" ry="5" fill="${ink}"/>`
              : eyeMode === 5
                ? `<path d="M${leftEyeX - 4} ${eyeY}q4-5 8 0m12 0q4-5 8 0" fill="none" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/>`
                : `<circle cx="${leftEyeX}" cy="${eyeY}" r="${eyeRadius}" fill="${ink}"/><path d="M${rightEyeX - 4} ${eyeY}q4-5 8 0" fill="none" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/>`;
  const mouth =
    eyeMode === 4
      ? `<ellipse cx="60" cy="${mouthY}" rx="3.2" ry="4.4" fill="${ink}"/>`
      : eyeMode === 5
        ? `<path d="M55 ${mouthY}q5-4 10 0" fill="none" stroke="${ink}" stroke-width="2.3" stroke-linecap="round"/>`
        : `<path d="M54 ${mouthY}q6 ${pose % 2 ? 7 : 4} 12 0" fill="none" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/>`;
  const leftArm =
    pose % 3 === 0
      ? "M34 78Q23 70 22 57"
      : pose % 3 === 1
        ? "M34 78Q21 81 17 71"
        : "M34 78Q25 87 20 91";
  const rightArm =
    pose % 3 === 0
      ? "M86 78Q98 70 99 56"
      : pose % 3 === 1
        ? "M86 78Q99 80 103 70"
        : "M86 78Q96 88 101 92";
  const accentMark =
    index % 4 === 0
      ? `<path d="M34 51q5-5 10 0m32 0q5-5 10 0" fill="none" stroke="${accent}" stroke-width="2" stroke-linecap="round"/>`
      : index % 4 === 1
        ? `<path d="M53 88q7 5 14 0" fill="none" stroke="${accent}" stroke-width="2.4" stroke-linecap="round"/>`
        : index % 4 === 2
          ? `<path d="M48 91q12 7 24 0" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".9"/>`
          : `<circle cx="60" cy="91" r="3" fill="${accent}" opacity=".7"/>`;
  const outline = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" role="img" aria-label="オリジナル手描き風スタンプ ${String(index).padStart(4, "0")}">
      <style>
        @keyframes body-${index} { 0%,100% { transform: rotate(0deg) translateY(0) } 50% { transform: rotate(${lean}deg) translateY(-2px) } }
        @keyframes arm-${index} { 0%,100% { transform: rotate(0deg) } 50% { transform: rotate(${pose % 2 ? -9 : 8}deg) } }
        @keyframes sparkle-${index} { 0%,100% { opacity:.45; transform:scale(.85) } 50% { opacity:1; transform:scale(1.14) } }
        .body { transform-box:fill-box; transform-origin:50% 62%; animation:body-${index} ${bodyDuration}s ease-in-out infinite; }
        .left-arm { transform-box:fill-box; transform-origin:100% 100%; animation:arm-${index} ${armDuration}s ease-in-out infinite; }
        .right-arm { transform-box:fill-box; transform-origin:0% 100%; animation:arm-${index} ${armDuration}s ease-in-out infinite reverse; }
        .prop { transform-box:fill-box; transform-origin:center; animation:sparkle-${index} 1.25s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .body,.left-arm,.right-arm,.prop { animation:none!important; transform:none!important } }
      </style>
      <ellipse cx="60" cy="106" rx="25" ry="4" fill="#443b43" opacity=".12"/>
      ${ear}
      <g class="body">
        <path d="${body}" fill="${fill}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
        <ellipse cx="60" cy="80" rx="20" ry="14" fill="${belly}" opacity=".96"/>
        <path class="left-arm" d="${leftArm}" fill="none" stroke="${ink}" stroke-width="5.5" stroke-linecap="round"/>
        <path class="right-arm" d="${rightArm}" fill="none" stroke="${ink}" stroke-width="5.5" stroke-linecap="round"/>
        <path d="M47 99q-8 8-15 2m41-2q8 8 15 2" fill="none" stroke="${ink}" stroke-width="4.5" stroke-linecap="round"/>
        ${eyeDrawing}
        <ellipse cx="38" cy="74" rx="5" ry="2.8" fill="#f1839b" opacity=".62"/>
        <ellipse cx="82" cy="74" rx="5" ry="2.8" fill="#f1839b" opacity=".62"/>
        ${mouth}
        ${accentMark}
      </g>
      <g class="prop">${prop}</g>
      <path d="M24 48q3-4 6 0m62 8q3-4 6 0" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" opacity=".92"/>
    </svg>
  `;
  return outline.replace(/\s+/g, " ").trim();
}

for (let index = 1; index <= 1000; index++) {
  const filename = `${String(index).padStart(4, "0")}.svg`;
  writeFileSync(join(outputDir, filename), makeSticker(index), "utf8");
}
console.log(`Generated 1,000 distinct animated SVG stickers in ${outputDir}`);
