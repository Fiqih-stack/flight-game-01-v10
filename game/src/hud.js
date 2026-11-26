// Harbour Run — HUD: a 2D canvas overlay drawn over the WebGL
// view. Pills with the numbers that matter (score, rings, fuel,
// speed, altitude, heading), a compass strip, an attitude
// indicator, and the guide arrow that points at the next ring or
// the runway. Everything it shows comes from the same game state
// the tests read, so the HUD never lies about the game.

import { METRE_TO_FEET } from './config.js';
import { currentHour } from './render.js';

function pill(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10, 25, 45, 0.72)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
}

function text(ctx, s, x, y, size, color, align, bold) {
  ctx.fillStyle = color || '#ffffff';
  ctx.font = `${bold ? 'bold ' : ''}${size}px sans-serif`;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}

function fmtClock(hour) {
  const h = Math.floor(hour) % 24;
  const m = Math.floor((hour % 1) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function compassLabel(heading) {
  const pts = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return pts[Math.round(((heading % 360) / 45)) % 8];
}

export function drawHud(ctx, game, w, h) {
  const plane = game.plane;
  const mission = game.mission;
  const state = game.state;
  ctx.clearRect(0, 0, w, h);
  const scale = w / 1280;

  // --- Top-left: score and rings.
  pill(ctx, 14, 14, 210 * scale, 52 * scale);
  text(ctx, 'SCORE', 28, 40, 15 * scale, '#9fb8d8', 'left', true);
  text(ctx, String(game.score), 200, 40, 26 * scale, '#ffc82e', 'right', true);
  pill(ctx, 14, 74, 210 * scale, 52 * scale);
  text(ctx, 'RINGS', 28, 100, 15 * scale, '#9fb8d8', 'left', true);
  text(ctx, `${mission.ringsPassed}/${mission.rings.length}`, 200, 100, 26 * scale, '#ffffff', 'right', true);

  // --- Top-centre: sortie name, destination, clock.
  const titleW = 340 * scale;
  pill(ctx, w / 2 - titleW / 2, 14, titleW, 52 * scale);
  text(ctx, mission.def.name.toUpperCase(), w / 2, 34, 19 * scale, '#ffffff', 'center', true);
  text(ctx, `RUNWAY ${mission.to.name} AHEAD`, w / 2, 56, 13 * scale, '#cfe0f2', 'center');
  pill(ctx, w / 2 - 55 * scale, 74, 110 * scale, 30 * scale);
  text(ctx, fmtClock(currentHour(game)), w / 2, 89, 15 * scale, '#ffd9a0', 'center', true);

  // --- Top-right: next ring and fuel.
  const next = mission.rings[mission.ringsPassed];
  pill(ctx, w - 224, 14, 210 * scale, 52 * scale);
  if (next) {
    const d = Math.hypot(plane.x - next.x, plane.z - next.z);
    text(ctx, 'NEXT RING', w - 210, 34, 13 * scale, '#9fb8d8', 'left', true);
    text(ctx, `${mission.ringsPassed + 1}/${mission.rings.length}`, w - 210, 56, 20 * scale, '#ffc82e', 'left', true);
    text(ctx, `${Math.round(d)} m`, w - 28, 46, 18 * scale, '#ffffff', 'right', true);
  } else {
    text(ctx, 'RUNWAY ' + mission.to.name, w - 210, 34, 15 * scale, '#9fb8d8', 'left', true);
    const d = Math.hypot(plane.x - mission.to.cx, plane.z - mission.to.cz);
    text(ctx, `${(d / 1000).toFixed(1)} km`, w - 28, 46, 18 * scale, '#ffffff', 'right', true);
  }
  pill(ctx, w - 224, 74, 210 * scale, 52 * scale);
  text(ctx, 'FUEL', w - 210, 90, 12 * scale, '#9fb8d8', 'left', true);
  ctx.fillStyle = '#1c2f22';
  ctx.fillRect(w - 210, 100, 182 * scale, 8);
  ctx.fillStyle = plane.fuel > 25 ? '#46d160' : '#ff5040';
  ctx.fillRect(w - 210, 100, 182 * scale * (plane.fuel / 100), 8);
  text(ctx, `${Math.round(plane.fuel)}%`, w - 210, 118, 16 * scale, '#ffffff', 'left', true);
  text(ctx, 'DMG', w - 60, 118, 12 * scale, '#9fb8d8', 'left', true);
  ctx.fillStyle = '#2f1c1c';
  ctx.fillRect(w - 60, 100, 32 * scale, 8);
  ctx.fillStyle = '#ff5040';
  ctx.fillRect(w - 60, 100, 32 * scale * (plane.damage / 100), 8);

  // --- Bottom-left: attitude + throttle.
  const ax = 14;
  const ay = h - 106;
  pill(ctx, ax, ay, 84 * scale, 92 * scale);
  ctx.save();
  ctx.beginPath();
  ctx.arc(ax + 42 * scale, ay + 42 * scale, 30 * scale, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(ax + 42 * scale, ay + 42 * scale);
  ctx.rotate((-plane.bank * Math.PI) / 180);
  ctx.fillStyle = '#5aa0e0';
  ctx.fillRect(-32 * scale, -32 * scale - plane.pitch * scale, 64 * scale, 32 * scale + plane.pitch * scale);
  ctx.fillStyle = '#8a6a4a';
  ctx.fillRect(-32 * scale, plane.pitch * scale * -1, 64 * scale, 64 * scale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-32 * scale, -1, 64 * scale, 2);
  ctx.restore();
  text(ctx, 'ATTITUDE', ax + 42 * scale, ay + 82 * scale, 10 * scale, '#9fb8d8', 'center');
  pill(ctx, ax + 92 * scale, ay, 150 * scale, 92 * scale);
  text(ctx, 'THROTTLE', ax + 104 * scale, ay + 18, 12 * scale, '#9fb8d8', 'left', true);
  ctx.fillStyle = '#1c2f22';
  ctx.fillRect(ax + 104 * scale, ay + 32, 126 * scale, 10);
  ctx.fillStyle = '#ffc82e';
  ctx.fillRect(ax + 104 * scale, ay + 32, 126 * scale * plane.throttle, 10);
  text(ctx, `${Math.round(plane.throttle * 100)}%`, ax + 104 * scale, ay + 60, 22 * scale, '#ffffff', 'left', true);
  text(ctx, 'FLOATS', ax + 104 * scale, ay + 80, 12 * scale, '#cfe0f2', 'left', true);

  // --- Bottom-right: speed, altitude, vertical speed, heading.
  pill(ctx, w - 224, h - 106, 210 * scale, 92 * scale);
  const kmh = Math.round(plane.speed * 1.852);
  text(ctx, String(kmh), w - 210, h - 72, 34 * scale, '#ffffff', 'left', true);
  text(ctx, 'km/h', w - 130, h - 66, 14 * scale, '#cfe0f2', 'left');
  text(ctx, `${Math.round(plane.alt * 0.3048)} m`, w - 28, h - 72, 18 * scale, '#ffffff', 'right', true);
  text(ctx, `V/S ${plane.vs >= 0 ? '+' : ''}${Math.round(plane.vs)} fpm`, w - 28, h - 46, 13 * scale, '#cfe0f2', 'right');
  text(ctx, `${String(Math.round(plane.heading)).padStart(3, '0')}°`, w - 28, h - 24, 16 * scale, '#ffffff', 'right', true);

  // --- Compass strip (bottom centre).
  const cw = 260 * scale;
  pill(ctx, w / 2 - cw / 2, h - 44, cw, 30 * scale);
  for (let d = -60; d <= 60; d += 15) {
    const hd = (Math.round(plane.heading) + d + 360) % 360;
    const x = w / 2 + (d / 60) * (cw / 2 - 10 * scale);
    if (hd % 45 === 0) {
      text(ctx, compassLabel(hd), x, h - 29, 13 * scale, d === 0 ? '#ffc82e' : '#cfe0f2', 'center', d === 0);
    } else {
      ctx.fillStyle = '#7a93ad';
      ctx.fillRect(x - 1, h - 36, 2, 8);
    }
  }

  // --- Guide arrow: point at the next ring, or the runway.
  if (state === 'flying' && (next || mission.ringsPassed >= mission.rings.length)) {
    const tx = next ? next.x : mission.to.cx;
    const tz = next ? next.z : mission.to.cz;
    const dx = tx - plane.x;
    const dz = tz - plane.z;
    const bearing = (Math.atan2(dx, dz) * 180) / Math.PI;
    let diff = ((bearing - plane.heading + 540) % 360) - 180;
    const dist = Math.hypot(dx, dz);
    const gy = h * 0.22;
    ctx.save();
    ctx.translate(w / 2, gy);
    ctx.rotate((diff * Math.PI) / 180);
    ctx.fillStyle = next ? '#ffc82e' : '#46d160';
    ctx.beginPath();
    ctx.moveTo(0, -18 * scale);
    ctx.lineTo(12 * scale, 10 * scale);
    ctx.lineTo(-12 * scale, 10 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    const label = next
      ? `NEXT RING ${(dist / 1000).toFixed(1)} km`
      : `RUNWAY ${mission.to.name} ${(dist / 1000).toFixed(1)} km`;
    text(ctx, label, w / 2, gy - 32 * scale, 16 * scale, next ? '#ffc82e' : '#46d160', 'center', true);
    if (Math.abs(diff) < 8) {
      text(ctx, 'ON COURSE', w / 2, gy + 34 * scale, 13 * scale, '#46d160', 'center', true);
    }
  }

  // --- Warnings.
  if (plane.stalled && state === 'flying') {
    text(ctx, 'STALL — NOSE DOWN + POWER', w / 2, h * 0.32, 22 * scale, '#ff5040', 'center', true);
  }
  if (plane.fuel <= 0 && state === 'flying') {
    text(ctx, 'FUEL EMPTY — DEAD STICK', w / 2, h * 0.36, 18 * scale, '#ff5040', 'center', true);
  }
  if (mission.def.wind > 0 && state === 'flying') {
    text(ctx, `WIND ${mission.def.wind} kt FROM LEFT`, w / 2, h - 60, 13 * scale, '#cfe0f2', 'center');
  }

  // --- Screens.
  ctx.textAlign = 'center';
  if (state === 'title') {
    text(ctx, 'HARBOUR RUN', w / 2, h * 0.3, 54 * scale, '#ffffff', 'center', true);
    text(ctx, 'ISLAND COURIER', w / 2, h * 0.3 + 44 * scale, 22 * scale, '#ffc82e', 'center', true);
    text(ctx, 'Press Enter or click to start', w / 2, h * 0.3 + 92 * scale, 18 * scale, '#cfe0f2', 'center');
    text(ctx, 'Arrows fly · W/S throttle · Space airbrake · P pause · M mute', w / 2, h * 0.3 + 122 * scale, 15 * scale, '#9fb8d8', 'center');
  }
  if (state === 'briefing') {
    text(ctx, mission.def.name.toUpperCase(), w / 2, h * 0.3, 34 * scale, '#ffffff', 'center', true);
    text(ctx, mission.def.brief, w / 2, h * 0.3 + 40 * scale, 17 * scale, '#cfe0f2', 'center');
    text(ctx, `${mission.rings.length} rings · fuel ${mission.def.fuel} · wind ${mission.def.wind} kt`, w / 2, h * 0.3 + 70 * scale, 15 * scale, '#9fb8d8', 'center');
    text(ctx, 'Press Enter to fly', w / 2, h * 0.3 + 108 * scale, 18 * scale, '#ffc82e', 'center', true);
  }
  if (state === 'landed') {
    text(ctx, 'Down safe.', w / 2, h * 0.3, 30 * scale, '#46d160', 'center', true);
    text(ctx, `+${mission.landedBonus}`, w / 2, h * 0.3 + 40 * scale, 24 * scale, '#ffc82e', 'center', true);
    text(ctx, 'Press Enter for the next sortie', w / 2, h * 0.3 + 78 * scale, 16 * scale, '#cfe0f2', 'center');
  }
  if (state === 'crashed') {
    text(ctx, 'CRASHED', w / 2, h * 0.3, 34 * scale, '#ff5040', 'center', true);
    text(ctx, game.crashReason || '', w / 2, h * 0.3 + 40 * scale, 17 * scale, '#cfe0f2', 'center');
    text(ctx, 'Press R to retry this sortie', w / 2, h * 0.3 + 78 * scale, 16 * scale, '#ffc82e', 'center', true);
  }
  if (state === 'done') {
    text(ctx, 'COURIER COMPLETE', w / 2, h * 0.3, 36 * scale, '#ffc82e', 'center', true);
    text(ctx, `Total score ${game.score}`, w / 2, h * 0.3 + 46 * scale, 24 * scale, '#ffffff', 'center', true);
    text(ctx, 'All three sorties delivered. Thank you for flying.', w / 2, h * 0.3 + 84 * scale, 16 * scale, '#cfe0f2', 'center');
  }
}
