// Harbour Run — main: the state machine, the loop, and the glue.
// Title -> briefing -> flying -> landed -> briefing ... -> done,
// with crashed -> (R) -> briefing. Everything the tests read
// lives on `window.__harbour`, read-only in spirit: the tests
// never write it, they only fly with real keys.

import { FLIGHT, RUNWAYS, SORTIES, RING } from './config.js';
import { makePlane, startOnRunway, stepPlane } from './plane.js';
import { makeInput, attachInput, refresh } from './input.js';
import { makeMission, ringDistance, landingBonus, centrelineOffset, overStrip } from './missions.js';
import { makeAudio } from './audio.js';
import { initWorld, drawWorld } from './render.js';
import { drawHud } from './hud.js';
import { shotParams, applyShot } from './shots.js';

const canvas = document.getElementById('game');
const hudCanvas = document.getElementById('hud');
const hudCtx = hudCanvas.getContext('2d');

function resize() {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.floor(w * ratio);
  canvas.height = Math.floor(h * ratio);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  hudCanvas.width = Math.floor(w * ratio);
  hudCanvas.height = Math.floor(h * ratio);
  hudCanvas.style.width = `${w}px`;
  hudCanvas.style.height = `${h}px`;
}
window.addEventListener('resize', resize);
resize();

const game = {
  state: 'title',
  time: 0,
  score: 0,
  sortieIndex: 0,
  mission: null,
  plane: makePlane(),
  input: makeInput(),
  audio: makeAudio(),
  paused: false,
  frames: 0,
  crashReason: '',
};

window.__harbour = game;

function startSortie(index) {
  game.sortieIndex = index;
  game.mission = makeMission(SORTIES[index]);
  startOnRunway(game.plane, RUNWAYS[SORTIES[index].from], SORTIES[index].fuel);
  game.state = 'briefing';
  game.crashReason = '';
  game.scoreAtSortieStart = game.score;
}

function nextSortie() {
  if (game.sortieIndex + 1 >= SORTIES.length) {
    game.state = 'done';
    return;
  }
  startSortie(game.sortieIndex + 1);
}

function crash(reason) {
  game.plane.damage = 100;
  game.state = 'crashed';
  game.crashReason = reason;
  game.audio.crash();
}

function handleAction(code) {
  game.audio.ensure();
  if (code === 'Enter') {
    if (game.state === 'title') {
      startSortie(0);
    } else if (game.state === 'briefing') {
      game.state = 'flying';
    } else if (game.state === 'landed') {
      nextSortie();
    } else if (game.state === 'done') {
      game.score = 0;
      startSortie(0);
    }
  }
  if (code === 'click') {
    if (game.state === 'title') startSortie(0);
    else if (game.state === 'briefing') game.state = 'flying';
    else if (game.state === 'landed') nextSortie();
  }
  if (code === 'KeyR') {
    if (game.state === 'crashed' || game.state === 'flying' || game.state === 'landed') {
      const idx = game.sortieIndex;
      // A retry restarts the sortie's score from where the campaign
      // stood before this sortie began (rings scored in the failed
      // sortie do not survive it).
      const scoreBefore = game.scoreAtSortieStart ?? 0;
      startSortie(idx);
      game.score = scoreBefore;
      game.scoreAtSortieStart = scoreBefore;
    }
  }
  if (code === 'KeyP') {
    if (game.state === 'flying') game.paused = !game.paused;
  }
  if (code === 'KeyM') {
    game.audio.setMuted(!game.audio.isMuted());
  }
}

attachInput(game.input, canvas, handleAction);
startSortie(0);
game.state = 'title';

// Screenshot staging (dev only): a fixed moment per shot.
const { shot } = shotParams();
if (shot) {
  const staged = applyShot(game, shot);
  if (staged) game.state = staged;
}

let last = performance.now();

function frame(now) {
  const rawDt = (now - last) / 1000;
  last = now;
  const dt = Math.min(rawDt, FLIGHT.dtCap);
  game.frames++;

  refresh(game.input);
  if (!game.paused && game.state === 'flying') {
    game.time += dt;
    const ctl = game.input;
    stepPlane(game.plane, ctl, dt, game.mission.def.wind);

    // Ring check: the next ring only.
    const mission = game.mission;
    if (mission.ringsPassed < mission.rings.length) {
      const ring = mission.rings[mission.ringsPassed];
      if (ringDistance(game.plane, ring) <= RING.radius + RING.passMargin) {
        ring.passed = true;
        mission.ringsPassed++;
        game.score += RING.score;
        game.audio.ring();
      }
    }

    // Touchdown: the plane reports it; the game judges it.
    if (game.plane.touchdown) {
      const td = game.plane.touchdown;
      game.plane.touchdown = null;
      const runway = mission.to;
      if (td.sink > FLIGHT.crashSink) {
        crash(`Too hard — sank ${Math.round(td.sink)} fpm into the runway.`);
      } else if (td.speed > FLIGHT.landingMaxSpeed + FLIGHT.crashSpeedMargin) {
        crash(`Too fast — touched down at ${Math.round(td.speed)} kt.`);
      } else if (!overStrip(game.plane, runway)) {
        crash(`Off the runway — ${Math.round(Math.abs(centrelineOffset(game.plane, runway)))} m from the centreline.`);
      } else {
        mission.landedBonus = landingBonus(game.plane, runway, game.plane.fuel);
        game.score += mission.landedBonus;
        game.state = 'landed';
        game.audio.thud();
      }
    }

    // Damage from a hard landing that did not total the plane.
    if (game.plane.damage >= 100 && game.state === 'flying') {
      crash('The airframe gave out.');
    }
  }

  game.audio.update(game.plane, game.paused || game.state !== 'flying');
  drawWorld(game, canvas.width, canvas.height);
  drawHud(hudCtx, game, hudCanvas.width, hudCanvas.height);

  if (game.frames === 3) window.__shotReady = true;
  requestAnimationFrame(frame);
}

initWorld(canvas, game);
requestAnimationFrame(frame);
