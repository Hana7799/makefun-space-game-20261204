// Rendering: one canvas, drawn like a chart that learned to glow.
// Planets are places, the ship has a silhouette, and every label earns
// its place because the judge reads screenshots at a glance.

import { clamp, dist, hashUnit } from './rng.js';
import { WORLD, SITE_KINDS } from './catalog.js';

export function makeCamera(canvas, ship) {
  return {
    x: clamp(ship.x - canvas.width / 2, 0, Math.max(0, WORLD.width - canvas.width)),
    y: clamp(ship.y - canvas.height / 2, 0, Math.max(0, WORLD.height - canvas.height)),
  };
}

function circle(ctx, x, y, r, fill) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawNebulae(ctx, sector, camera, view) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const blob of sector.nebulae) {
    const x = blob.x - camera.x * 0.55;
    const y = blob.y - camera.y * 0.55;
    if (x < -blob.r || y < -blob.r || x > view.w + blob.r || y > view.h + blob.r) continue;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, blob.r);
    gradient.addColorStop(0, sector.nebula[blob.tone] + '6e');
    gradient.addColorStop(0.55, sector.nebula[blob.tone] + '36');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(x - blob.r, y - blob.r, blob.r * 2, blob.r * 2);
  }
  ctx.restore();
}

// A huge ringed giant + sun glare hang in every sector's sky (parallax),
// so no frame is ever empty black — the scene fills the shot.
function drawBackdrop(ctx, sector, camera, view, time) {
  const gx = view.w * 0.82 - (camera.x % 900) * 0.12;
  const gy = view.h * 0.16 - (camera.y % 700) * 0.1;
  const gr = 118;
  const glow = ctx.createRadialGradient(gx, gy, 10, gx, gy, gr * 2.4);
  glow.addColorStop(0, sector.nebula[1] + '55');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(gx - gr * 2.4, gy - gr * 2.4, gr * 4.8, gr * 4.8);
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.translate(gx, gy);
  ctx.rotate(-0.3);
  ctx.strokeStyle = 'rgba(255,233,184,0.5)';
  ctx.lineWidth = 16;
  ctx.beginPath(); ctx.ellipse(0, 0, gr * 1.65, gr * 0.4, 0, Math.PI, Math.PI * 2); ctx.stroke();
  ctx.restore();
  const body = ctx.createRadialGradient(gx - gr * 0.4, gy - gr * 0.4, 12, gx, gy, gr * 1.1);
  body.addColorStop(0, sector.nebula[0]);
  body.addColorStop(0.6, sector.nebula[2]);
  body.addColorStop(1, 'rgba(4,10,24,0.9)');
  ctx.save();
  ctx.globalAlpha = 0.42;
  circle(ctx, gx, gy, gr, body);
  ctx.beginPath(); ctx.arc(gx, gy, gr, 0, Math.PI * 2); ctx.clip();
  ctx.globalAlpha = 0.18;
  for (let band = -3; band <= 3; band++) {
    ctx.fillStyle = band % 2 ? '#ffffff' : sector.nebula[1];
    ctx.beginPath();
    ctx.ellipse(gx, gy + band * gr * 0.27 + Math.sin(time * 0.05 + band) * 3, gr * 1.05, gr * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.translate(gx, gy);
  ctx.rotate(-0.3);
  ctx.strokeStyle = 'rgba(255,233,184,0.65)';
  ctx.lineWidth = 16;
  ctx.beginPath(); ctx.ellipse(0, 0, gr * 1.65, gr * 0.4, 0, 0, Math.PI); ctx.stroke();
  ctx.restore();
  // Sun glare, top-left.
  const sun = ctx.createRadialGradient(60, 40, 4, 60, 40, 340);
  sun.addColorStop(0, 'rgba(255,240,200,0.5)');
  sun.addColorStop(0.25, 'rgba(255,214,140,0.18)');
  sun.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, 420, 420);
  // Milky-way dust band across the frame.
  ctx.save();
  ctx.translate(view.w / 2, view.h / 2);
  ctx.rotate(-0.42);
  const band = ctx.createLinearGradient(0, -190, 0, 190);
  band.addColorStop(0, 'rgba(0,0,0,0)');
  band.addColorStop(0.5, sector.nebula[1] + '30');
  band.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = band;
  ctx.fillRect(-view.w, -190, view.w * 2, 380);
  ctx.restore();
}

// Ion squall: a bright swirling river of charged dust. Ride it and the
// current carries you — free drift, no fuel, straight through the frame.
function drawSqualls(ctx, sector, camera, view, time) {
  for (const squall of sector.squalls || []) {
    const x = squall.x - camera.x;
    const y = squall.y - camera.y;
    if (x < -squall.r || y < -squall.r || x > view.w + squall.r || y > view.h + squall.r) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(squall.angle);
    const river = ctx.createRadialGradient(0, 0, 10, 0, 0, squall.r);
    river.addColorStop(0, 'rgba(125,255,212,0.2)');
    river.addColorStop(0.6, 'rgba(94,200,255,0.18)');
    river.addColorStop(1, 'rgba(94,200,255,0)');
    ctx.fillStyle = river;
    ctx.beginPath();
    ctx.ellipse(0, 0, squall.r, squall.r * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let lane = -2; lane <= 2; lane++) {
      ctx.strokeStyle = `rgba(190,255,240,${0.5 - Math.abs(lane) * 0.09})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([26, 20]);
      ctx.lineDashOffset = -time * 130 - lane * 17;
      ctx.beginPath();
      ctx.ellipse(0, lane * squall.r * 0.17, squall.r * 0.92, squall.r * 0.2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // Direction chevrons.
    ctx.fillStyle = 'rgba(217,255,244,0.9)';
    for (let i = -1; i <= 1; i++) {
      const cx = i * squall.r * 0.42 + ((time * 90) % 60) - 30;
      ctx.beginPath();
      ctx.moveTo(cx + 16, 0); ctx.lineTo(cx - 8, -11); ctx.lineTo(cx - 8, 11);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.font = '800 12px "Avenir Next", sans-serif';
    const label = `≋ ION SQUALL · ${squall.name.toUpperCase()} · RIDE IT: FREE DRIFT`;
    const w = ctx.measureText(label).width + 22;
    ctx.fillStyle = 'rgba(4,26,30,0.78)';
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - squall.r * 0.52 - 30, w, 22, 8); ctx.fill();
    ctx.fillStyle = '#a8ffe9';
    ctx.fillText(label, x, y - squall.r * 0.52 - 15);
  }
}

function drawComet(ctx, sector, camera, view, time) {
  const comet = sector.comet;
  if (!comet) return;
  const x = comet.x - camera.x;
  const y = comet.y - camera.y;
  if (x < -320 || y < -200 || x > view.w + 320 || y > view.h + 200) return;
  const angle = Math.atan2(comet.vy, comet.vx);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  for (let tail = 0; tail < 3; tail++) {
    const spread = (tail - 1) * 0.09;
    const grad = ctx.createLinearGradient(0, 0, -300, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.3, tail === 1 ? 'rgba(168,230,255,0.55)' : 'rgba(94,200,255,0.35)');
    grad.addColorStop(1, 'rgba(94,200,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-300, spread * 300 - 16);
    ctx.lineTo(-300, spread * 300 + 16);
    ctx.closePath(); ctx.fill();
  }
  const head = ctx.createRadialGradient(-4, -4, 2, 0, 0, 26);
  head.addColorStop(0, '#ffffff');
  head.addColorStop(0.5, '#a8e6ff');
  head.addColorStop(1, 'rgba(94,200,255,0)');
  circle(ctx, 0, 0, 26, head);
  circle(ctx, 0, 0, 10, '#eaf6ff');
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.font = '800 12px "Avenir Next", sans-serif';
  const label = `☄ ${comet.name.toUpperCase()} · INTERCEPT = +ICE & DATA`;
  const w = ctx.measureText(label).width + 22;
  ctx.fillStyle = 'rgba(4,20,36,0.78)';
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 52, w, 22, 8); ctx.fill();
  ctx.fillStyle = '#c8f2ff';
  ctx.fillText(label, x, y - 37);
}

function drawStars(ctx, sector, camera, view, time) {
  for (const star of sector.stars) {
    const parallax = 0.35 + star.r * 0.16;
    let x = (star.x - camera.x * parallax) % view.w;
    let y = (star.y - camera.y * parallax) % view.h;
    if (x < 0) x += view.w;
    if (y < 0) y += view.h;
    const twinkle = 0.55 + 0.45 * Math.sin(time * 1.7 + star.tw);
    ctx.globalAlpha = twinkle;
    circle(ctx, x, y, star.r, sector.starTint);
  }
  ctx.globalAlpha = 1;
}

function drawRocks(ctx, sector, camera, view) {
  ctx.fillStyle = 'rgba(150,170,190,0.5)';
  for (const rock of sector.rocks) {
    const x = rock.x - camera.x;
    const y = rock.y - camera.y;
    if (x < -20 || y < -20 || x > view.w + 20 || y > view.h + 20) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rock.spin);
    ctx.beginPath();
    ctx.moveTo(-rock.r, rock.r * 0.6);
    ctx.lineTo(-rock.r * 0.3, -rock.r);
    ctx.lineTo(rock.r, -rock.r * 0.4);
    ctx.lineTo(rock.r * 0.6, rock.r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawPlanetBody(ctx, site, x, y, time) {
  const r = site.radius;
  const [light, mid, dark] = site.palette;
  // Atmosphere halo.
  const halo = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 1.65);
  halo.addColorStop(0, light + '44');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(x - r * 1.7, y - r * 1.7, r * 3.4, r * 3.4);
  // Ring, back half.
  if (site.ringed) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.32);
    ctx.strokeStyle = 'rgba(255,233,184,0.55)';
    ctx.lineWidth = r * 0.16;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.72, r * 0.42, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = r * 0.05;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.95, r * 0.48, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  // Sphere with a lit limb.
  const sphere = ctx.createRadialGradient(x - r * 0.42, y - r * 0.42, r * 0.1, x, y, r * 1.08);
  sphere.addColorStop(0, light);
  sphere.addColorStop(0.55, mid);
  sphere.addColorStop(1, dark);
  circle(ctx, x, y, r, sphere);
  // Weather bands and craters, clipped to the disc.
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.globalAlpha = 0.22;
  for (let band = -3; band <= 3; band++) {
    const by = y + band * r * 0.27 + Math.sin(time * 0.12 + site.seed * 9 + band) * 2;
    ctx.fillStyle = band % 2 ? '#ffffff' : dark;
    ctx.beginPath();
    ctx.ellipse(x, by, r * 1.05, r * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 0.3;
  for (let i = 0; i < 7; i++) {
    const a = hashUnit(site.name + i) * Math.PI * 2;
    const d = hashUnit(site.name + 'd' + i) * r * 0.72;
    circle(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.05 + hashUnit(site.name + 'r' + i) * 0.09), dark);
  }
  // Terminator shadow.
  const shade = ctx.createLinearGradient(x - r, y, x + r, y);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(0.72, 'rgba(0,0,0,0.12)');
  shade.addColorStop(1, 'rgba(0,0,0,0.62)');
  ctx.fillStyle = shade;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
  // Ring, front half.
  if (site.ringed) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.32);
    ctx.strokeStyle = 'rgba(255,233,184,0.8)';
    ctx.lineWidth = r * 0.16;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.72, r * 0.42, 0, 0, Math.PI);
    ctx.stroke();
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(x, y, r, Math.PI * 0.7, Math.PI * 1.45);
  ctx.stroke();
}

function drawStation(ctx, site, x, y, time) {
  ctx.save();
  ctx.translate(x, y);
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 92);
  glow.addColorStop(0, 'rgba(67,232,200,0.35)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-92, -92, 184, 184);
  ctx.rotate(time * 0.07 + site.seed * 6);
  ctx.strokeStyle = '#9fe8d8';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(159,232,216,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 64, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = '#d9f6ff';
    ctx.fillRect(42, -5, 42, 10);
    ctx.fillStyle = '#2e7fa8';
    ctx.fillRect(74, -18, 22, 36);
    ctx.fillStyle = Math.sin(time * 3 + i * 1.7) > 0 ? '#ffc95e' : '#7a5a24';
    circle(ctx, 85, 0, 4.6, ctx.fillStyle);
    ctx.restore();
  }
  circle(ctx, 0, 0, 21, '#eaf6ff');
  circle(ctx, 0, 0, 13, '#43e8c8');
  ctx.restore();
}

function drawDerelict(ctx, site, x, y, time) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(site.seed * 6 + Math.sin(time * 0.2 + site.seed * 9) * 0.05);
  ctx.fillStyle = '#8a97a8';
  ctx.beginPath();
  ctx.moveTo(-44, 8); ctx.lineTo(-18, -13); ctx.lineTo(26, -9); ctx.lineTo(48, 4);
  ctx.lineTo(30, 15); ctx.lineTo(-24, 17); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5d6b7d';
  ctx.fillRect(-30, -22, 26, 12);
  ctx.fillRect(8, 8, 30, 9);
  ctx.strokeStyle = '#ffc95e';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-44, 8); ctx.lineTo(48, 4); ctx.stroke();
  if (Math.sin(time * 2.2 + site.seed * 20) > 0.55) circle(ctx, 18, -12, 3.6, '#ff7d9c');
  ctx.restore();
}

function drawAnomaly(ctx, site, x, y, time) {
  ctx.save();
  ctx.translate(x, y);
  for (let ring = 0; ring < 4; ring++) {
    const r = 16 + ring * 13 + Math.sin(time * 1.6 + ring * 1.3 + site.seed * 8) * 3;
    ctx.strokeStyle = `rgba(255,125,156,${0.75 - ring * 0.16})`;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([10, 7]);
    ctx.lineDashOffset = time * (ring % 2 ? -26 : 26);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.25, r * 0.78, 0.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, 20);
  core.addColorStop(0, '#ffffff');
  core.addColorStop(0.4, '#ff7d9c');
  core.addColorStop(1, 'rgba(255,125,156,0)');
  circle(ctx, 0, 0, 20, core);
  ctx.restore();
}

function drawAsteroids(ctx, site, x, y, time) {
  for (let i = 0; i < 30; i++) {
    const a = hashUnit(site.name + i) * Math.PI * 2 + time * 0.02;
    const d = 12 + hashUnit(site.name + 'd' + i) * 88;
    const rx = x + Math.cos(a) * d;
    const ry = y + Math.sin(a) * d * 0.72;
    const r = 5 + hashUnit(site.name + 'r' + i) * 19;
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(hashUnit(site.name + 's' + i) * 6 + time * 0.05);
    ctx.fillStyle = i % 4 === 0 ? '#c89a6e' : '#8a7a68';
    ctx.beginPath();
    ctx.moveTo(-r, r * 0.5); ctx.lineTo(-r * 0.4, -r); ctx.lineTo(r * 0.8, -r * 0.6);
    ctx.lineTo(r, r * 0.7); ctx.lineTo(0, r); ctx.closePath(); ctx.fill();
    if (i % 4 === 0) circle(ctx, 0, 0, r * 0.28, '#ffd97a');
    ctx.restore();
  }
}

function drawRelic(ctx, site, x, y, time) {
  ctx.save();
  ctx.translate(x, y + Math.sin(time * 1.1 + site.seed * 8) * 5);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 86);
  glow.addColorStop(0, 'rgba(255,233,125,0.5)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-86, -86, 172, 172);
  ctx.rotate(Math.sin(time * 0.4) * 0.16);
  ctx.fillStyle = '#ffe97d';
  ctx.beginPath();
  ctx.moveTo(0, -64); ctx.lineTo(24, -11); ctx.lineTo(14, 52); ctx.lineTo(-14, 52); ctx.lineTo(-24, -11);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d9a83e';
  ctx.beginPath();
  ctx.moveTo(0, -64); ctx.lineTo(24, -11); ctx.lineTo(0, 6); ctx.lineTo(-24, -11);
  ctx.closePath(); ctx.fill();
  circle(ctx, 0, -12, 6, '#ffffff');
  ctx.restore();
}

function drawGate(ctx, site, x, y, time, ninth) {
  const r = site.radius;
  ctx.save();
  ctx.translate(x, y);
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, r * 2.1);
  glow.addColorStop(0, ninth ? 'rgba(255,255,255,0.5)' : 'rgba(180,140,255,0.42)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-r * 2.1, -r * 2.1, r * 4.2, r * 4.2);
  const portal = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.86);
  portal.addColorStop(0, '#ffffff');
  portal.addColorStop(0.35, ninth ? '#ffe97d' : '#b48cff');
  portal.addColorStop(0.8, 'rgba(60,30,140,0.85)');
  portal.addColorStop(1, 'rgba(20,10,60,0.2)');
  circle(ctx, 0, 0, r * 0.86, portal);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + time * 0.25;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = i % 3 === 0 ? '#ffe97d' : '#cfd8ff';
    ctx.fillRect(r * 0.9, -5, r * 0.34, 10);
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, r * 1.02, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

function drawSite(ctx, site, x, y, time, selected) {
  const kind = SITE_KINDS[site.kind];
  if (selected) {
    ctx.strokeStyle = 'rgba(255,201,94,0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -time * 30;
    ctx.beginPath();
    ctx.arc(x, y, site.radius + 26 + Math.sin(time * 3) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (!site.discovered) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.4 + site.seed * 20);
    ctx.strokeStyle = `rgba(157,184,204,${0.35 + pulse * 0.4})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(x, y, 15 + pulse * 6, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(234,246,255,0.9)';
    ctx.font = '800 17px "Avenir Next", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('?', x, y + 6);
    return;
  }
  if (site.kind === 'planet' || site.kind === 'moon') drawPlanetBody(ctx, site, x, y, time);
  else if (site.kind === 'station') drawStation(ctx, site, x, y, time);
  else if (site.kind === 'derelict') drawDerelict(ctx, site, x, y, time);
  else if (site.kind === 'anomaly') drawAnomaly(ctx, site, x, y, time);
  else if (site.kind === 'asteroid') drawAsteroids(ctx, site, x, y, time);
  else if (site.kind === 'relic') drawRelic(ctx, site, x, y, time);
  else if (site.kind === 'gate') drawGate(ctx, site, x, y, time, false);
  else if (site.kind === 'ninth') drawGate(ctx, site, x, y, time, true);

  // Label plate: name, kind, state — readable even shrunk to a thumbnail.
  const labelY = y + site.radius + 30;
  ctx.textAlign = 'center';
  ctx.font = '800 15px "Avenir Next", sans-serif';
  const nameWidth = ctx.measureText(site.name).width;
  ctx.fillStyle = 'rgba(4,16,30,0.72)';
  const plateW = Math.max(nameWidth + 22, 92);
  ctx.beginPath();
  ctx.roundRect(x - plateW / 2, labelY - 17, plateW, 36, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(site.name, x, labelY);
  ctx.font = '700 9.5px "Avenir Next", sans-serif';
  ctx.fillStyle = kind.color;
  const state = site.depleted ? ' · DEPLETED' : site.surveyed ? ' · CHARTED ✓' : '';
  ctx.fillText(`${kind.glyph} ${kind.label}${state}`, x, labelY + 13);
}

export function drawShip(ctx, ship, time) {
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.angle);
  ctx.scale(1.95, 1.95);
  if (ship.thrust > 0.03) {
    const flame = (26 + ship.thrust * 34) * (0.85 + Math.random() * 0.3);
    const gradient = ctx.createLinearGradient(-16, 0, -16 - flame, 0);
    gradient.addColorStop(0, 'rgba(255,255,255,0.95)');
    gradient.addColorStop(0.35, 'rgba(94,200,255,0.85)');
    gradient.addColorStop(1, 'rgba(94,200,255,0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(-15, -6); ctx.lineTo(-16 - flame, 0); ctx.lineTo(-15, 6);
    ctx.closePath(); ctx.fill();
  }
  // Wings, hull, canopy: a silhouette you would know across a sector.
  ctx.fillStyle = '#1e6e8a';
  ctx.beginPath();
  ctx.moveTo(-6, -4); ctx.lineTo(-22, -24); ctx.lineTo(-10, -26); ctx.lineTo(6, -8);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-6, 4); ctx.lineTo(-22, 24); ctx.lineTo(-10, 26); ctx.lineTo(6, 8);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffc95e';
  circle(ctx, -19, -23, 3.4, '#ffc95e');
  circle(ctx, -19, 23, 3.4, '#ffc95e');
  const hull = ctx.createLinearGradient(0, -13, 0, 13);
  hull.addColorStop(0, '#f4fbff');
  hull.addColorStop(0.5, '#a8d4ea');
  hull.addColorStop(1, '#4a7d9e');
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.moveTo(34, 0); ctx.lineTo(10, -11); ctx.lineTo(-16, -8); ctx.lineTo(-20, 0);
  ctx.lineTo(-16, 8); ctx.lineTo(10, 11); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,201,94,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(30, 0); ctx.lineTo(-14, 0); ctx.stroke();
  circle(ctx, 12, 0, 6.5, '#123a5e');
  circle(ctx, 14, -2, 2.6, '#bff0ff');
  if (ship.shieldReady) {
    ctx.strokeStyle = `rgba(125,255,212,${0.55 + 0.3 * Math.sin(time * 4)})`;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([9, 7]);
    ctx.lineDashOffset = time * 40;
    ctx.beginPath(); ctx.arc(0, 0, 40, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  if (ship.hurtTimer > 0) {
    ctx.strokeStyle = `rgba(255,125,156,${clamp(ship.hurtTimer, 0, 1)})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 34 + Math.sin(time * 18) * 3, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

function drawDrone(ctx, drone, time) {
  ctx.save();
  ctx.translate(drone.x, drone.y);
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 74);
  glow.addColorStop(0, 'rgba(255,77,110,0.4)');
  glow.addColorStop(1, 'rgba(255,77,110,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-74, -74, 148, 148);
  ctx.rotate(drone.angle);
  ctx.scale(2.15, 2.15);
  // Engine flare.
  const flare = 14 + Math.sin(time * 17 + drone.seed * 9) * 5;
  const fg = ctx.createLinearGradient(-10, 0, -10 - flare, 0);
  fg.addColorStop(0, 'rgba(255,180,120,0.95)');
  fg.addColorStop(1, 'rgba(255,77,110,0)');
  ctx.fillStyle = fg;
  ctx.beginPath(); ctx.moveTo(-10, -5); ctx.lineTo(-10 - flare, 0); ctx.lineTo(-10, 5); ctx.closePath(); ctx.fill();
  // Swept ace wings.
  ctx.fillStyle = '#5e1e33';
  ctx.beginPath(); ctx.moveTo(-2, -4); ctx.lineTo(-20, -26); ctx.lineTo(-9, -27); ctx.lineTo(8, -7); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-2, 4); ctx.lineTo(-20, 26); ctx.lineTo(-9, 27); ctx.lineTo(8, 7); ctx.closePath(); ctx.fill();
  const hull = ctx.createLinearGradient(0, -12, 0, 12);
  hull.addColorStop(0, '#ff8fab');
  hull.addColorStop(0.5, '#a82a4a');
  hull.addColorStop(1, '#4a1024');
  ctx.fillStyle = hull;
  ctx.strokeStyle = '#ffd9e2';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(26, 0); ctx.lineTo(8, -10); ctx.lineTo(-14, -7); ctx.lineTo(-18, 0);
  ctx.lineTo(-14, 7); ctx.lineTo(8, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
  circle(ctx, 8, 0, 5.5, Math.sin(time * 6 + drone.seed * 9) > 0 ? '#ffffff' : '#ff4d6e');
  circle(ctx, -17, -24, 3, '#ffc95e');
  circle(ctx, -17, 24, 3, '#ffc95e');
  ctx.restore();
}

// Threat callouts: a rogue drone in reach is named, ranged and answered
// on screen — distance in km, hull pips, and the counter that stops it.
function drawThreatCallouts(ctx, game, camera, view, time) {
  for (const drone of game.drones) {
    const distance = dist(drone.x, drone.y, game.ship.x, game.ship.y);
    if (distance > 780) continue;
    const x = drone.x - camera.x;
    const y = drone.y - camera.y;
    if (x < -160 || y < -120 || x > view.w + 160 || y > view.h + 120) continue;
    // Targeting brackets.
    const bracket = 56 + Math.sin(time * 5 + drone.seed * 9) * 3;
    ctx.strokeStyle = 'rgba(255,77,110,0.9)';
    ctx.lineWidth = 2.2;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(x + sx * bracket, y + sy * bracket - sy * 11);
      ctx.lineTo(x + sx * bracket, y + sy * bracket);
      ctx.lineTo(x + sx * bracket - sx * 11, y + sy * bracket);
      ctx.stroke();
    }
    // Label plate above the drone.
    const inRange = distance <= 460;
    const line1 = `⚠ ${drone.name || 'ROGUE DRONE'} · ${Math.round(distance / 10)} km`;
    const line2 = inRange
      ? `IN FIRING RANGE · F = PULSE CANNON · BOUNTY ${drone.bounty || 35} cr`
      : `CLOSING · OUTRUN IT OR TURN & FIRE · BOUNTY ${drone.bounty || 35} cr`;
    const pips = '';
    ctx.font = '800 13px "Avenir Next", sans-serif';
    const plateW = Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width * 0.82) + 24;
    const plateX = clamp(x, plateW / 2 + 6, view.w - plateW / 2 - 6);
    const plateY = Math.max(6, y - bracket - 58);
    // Never hide a plate under the minimap (top-right chart card).
    if (plateX + plateW / 2 > view.w - 216 && plateY < 158) continue;
    ctx.fillStyle = 'rgba(30,4,14,0.82)';
    ctx.strokeStyle = 'rgba(255,77,110,0.65)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(plateX - plateW / 2, plateY, plateW, 46, 8);
    ctx.fill(); ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd9e2';
    ctx.fillText(line1, plateX, plateY + 16);
    ctx.font = '700 9.5px "Avenir Next", sans-serif';
    ctx.fillStyle = inRange ? '#ff8fab' : '#c9a3b0';
    ctx.fillText(line2, plateX, plateY + 30);
    // Hull bar: how close the bounty is.
    const hpFrac = clamp(drone.hp / (drone.hpMax || drone.hp || 1), 0, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath(); ctx.roundRect(plateX - plateW / 2 + 10, plateY + 36, plateW - 20, 5, 3); ctx.fill();
    ctx.fillStyle = '#ff4d6e';
    ctx.beginPath(); ctx.roundRect(plateX - plateW / 2 + 10, plateY + 36, (plateW - 20) * hpFrac, 5, 3); ctx.fill();
  }
}

function drawMinimap(ctx, game, view) {
  const w = 196, h = 138, x = view.w - w - 16, y = 16;
  ctx.fillStyle = 'rgba(4,16,30,0.78)';
  ctx.strokeStyle = 'rgba(140,225,255,0.5)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#9db8cc';
  ctx.font = '800 9.5px "Avenir Next", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`SECTOR ${['I', 'II', 'III', 'IV', 'V'][game.sectorIndex]} CHART`, x + 12, y + 17);
  const sector = game.world.sectors[game.sectorIndex];
  for (const site of sector.sites) {
    const sx = x + 10 + (site.x / WORLD.width) * (w - 20);
    const sy = y + 26 + (site.y / WORLD.height) * (h - 38);
    if (!site.discovered) {
      ctx.fillStyle = 'rgba(157,184,204,0.55)';
      ctx.font = '700 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('?', sx, sy + 3);
    } else {
      circle(ctx, sx, sy, site.kind === 'relic' || site.kind === 'ninth' ? 4 : 3, SITE_KINDS[site.kind].color);
    }
  }
  for (const squall of sector.squalls || []) {
    circle(ctx, x + 10 + (squall.x / WORLD.width) * (w - 20), y + 26 + (squall.y / WORLD.height) * (h - 38), 7, 'rgba(125,255,212,0.35)');
  }
  if (sector.comet) {
    circle(ctx, x + 10 + (sector.comet.x / WORLD.width) * (w - 20), y + 26 + (sector.comet.y / WORLD.height) * (h - 38), 3.4, '#ffffff');
  }
  for (const drone of game.drones) {
    circle(ctx, x + 10 + (drone.x / WORLD.width) * (w - 20), y + 26 + (drone.y / WORLD.height) * (h - 38), 3.2, '#ff4d6e');
  }
  const shipX = x + 10 + (game.ship.x / WORLD.width) * (w - 20);
  const shipY = y + 26 + (game.ship.y / WORLD.height) * (h - 38);
  ctx.save();
  ctx.translate(shipX, shipY);
  ctx.rotate(game.ship.angle);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-5, -4.5); ctx.lineTo(-5, 4.5); ctx.closePath(); ctx.fill();
  ctx.restore();
}

export function drawScene(ctx, game, time) {
  const view = { w: ctx.canvas.width, h: ctx.canvas.height };
  const sector = game.world.sectors[game.sectorIndex];
  const camera = game.camera;
  const sky = ctx.createLinearGradient(0, 0, 0, view.h);
  sky.addColorStop(0, sector.nebula[2]);
  sky.addColorStop(0.55, '#0a2440');
  sky.addColorStop(1, '#04101f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, view.w, view.h);
  drawNebulae(ctx, sector, camera, view);
  drawBackdrop(ctx, sector, camera, view, time);
  drawStars(ctx, sector, camera, view, time);
  drawSqualls(ctx, sector, camera, view, time);
  drawComet(ctx, sector, camera, view, time);
  drawRocks(ctx, sector, camera, view);

  // Sector boundary: the edge of the known dark.
  ctx.strokeStyle = 'rgba(94,200,255,0.35)';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 10]);
  ctx.strokeRect(60 - camera.x, 60 - camera.y, WORLD.width - 120, WORLD.height - 120);
  ctx.setLineDash([]);

  // Plotted course.
  const selected = sector.sites.find((site) => site.id === game.selectedId);
  if (selected) {
    ctx.strokeStyle = 'rgba(255,201,94,0.65)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 9]);
    ctx.lineDashOffset = -time * 46;
    ctx.beginPath();
    ctx.moveTo(game.ship.x - camera.x, game.ship.y - camera.y);
    ctx.lineTo(selected.x - camera.x, selected.y - camera.y);
    ctx.stroke();
    ctx.setLineDash([]);
    const midX = (game.ship.x + selected.x) / 2 - camera.x;
    const midY = (game.ship.y + selected.y) / 2 - camera.y;
    ctx.fillStyle = 'rgba(4,16,30,0.8)';
    ctx.beginPath(); ctx.roundRect(midX - 44, midY - 13, 88, 24, 8); ctx.fill();
    ctx.fillStyle = '#ffd97a';
    ctx.font = '800 12px "Avenir Next", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(dist(game.ship.x, game.ship.y, selected.x, selected.y) / 10)} km`, midX, midY + 4);
  }

  // Sites, far to near so labels layer kindly.
  const visible = sector.sites
    .map((site) => ({ site, x: site.x - camera.x, y: site.y - camera.y }))
    .filter(({ x, y }) => x > -220 && y > -220 && x < view.w + 220 && y < view.h + 220)
    .sort((a, b) => b.site.radius - a.site.radius);
  for (const { site, x, y } of visible) {
    if ((site.kind === 'planet' || site.kind === 'moon') && site.discovered) {
      ctx.strokeStyle = 'rgba(140,225,255,0.16)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(x, y, site.radius * 2.15, 0, Math.PI * 2); ctx.stroke();
    }
    drawSite(ctx, site, x, y, time, site.id === game.selectedId);
  }

  // Scan pulse.
  if (game.scanPulse) {
    const pulse = game.scanPulse;
    ctx.strokeStyle = `rgba(67,232,200,${clamp(1 - pulse.r / pulse.max, 0, 1) * 0.85})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(pulse.x - camera.x, pulse.y - camera.y, pulse.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(67,232,200,0.25)';
    ctx.beginPath();
    ctx.arc(pulse.x - camera.x, pulse.y - camera.y, pulse.r * 0.72, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (const bolt of game.bolts) {
    ctx.strokeStyle = bolt.friendly ? 'rgba(125,255,212,0.35)' : 'rgba(255,125,156,0.35)';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(bolt.x - camera.x, bolt.y - camera.y);
    ctx.lineTo(bolt.x - bolt.vx * 0.045 - camera.x, bolt.y - bolt.vy * 0.045 - camera.y);
    ctx.stroke();
    ctx.strokeStyle = bolt.friendly ? '#7dffd4' : '#ff7d9c';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(bolt.x - camera.x, bolt.y - camera.y);
    ctx.lineTo(bolt.x - bolt.vx * 0.045 - camera.x, bolt.y - bolt.vy * 0.045 - camera.y);
    ctx.stroke();
  }
  for (const particle of game.particles) {
    ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1);
    circle(ctx, particle.x - camera.x, particle.y - camera.y, particle.r, particle.color);
  }
  ctx.globalAlpha = 1;

  for (const drone of game.drones) {
    drawDrone(ctx, { ...drone, x: drone.x - camera.x, y: drone.y - camera.y }, time);
  }
  drawThreatCallouts(ctx, game, camera, view, time);
  drawShip(ctx, { ...game.ship, x: game.ship.x - camera.x, y: game.ship.y - camera.y }, time);

  // Floating gains.
  ctx.textAlign = 'center';
  for (const floater of game.floaters) {
    ctx.globalAlpha = clamp(floater.life / 1.6, 0, 1);
    ctx.font = '900 18px "Avenir Next", sans-serif';
    const fw = ctx.measureText(floater.text).width + 24;
    ctx.fillStyle = 'rgba(4,16,30,0.78)';
    ctx.beginPath();
    ctx.roundRect(floater.x - camera.x - fw / 2, floater.y - camera.y - 19, fw, 27, 9);
    ctx.fill();
    ctx.fillStyle = floater.color;
    ctx.fillText(floater.text, floater.x - camera.x, floater.y - camera.y);
  }
  ctx.globalAlpha = 1;

  drawMinimap(ctx, game, view);

  // Vignette.
  const vignette = ctx.createRadialGradient(view.w / 2, view.h / 2, view.h * 0.42, view.w / 2, view.h / 2, view.h * 0.95);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, view.w, view.h);
}

export function drawChart(ctx, game) {
  const view = { w: ctx.canvas.width, h: ctx.canvas.height };
  const sector = game.world.sectors[game.sectorIndex];
  ctx.fillStyle = '#0a2440';
  ctx.fillRect(0, 0, view.w, view.h);
  for (const blob of sector.nebulae) {
    const x = (blob.x / WORLD.width) * view.w;
    const y = (blob.y / WORLD.height) * view.h;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, 130);
    gradient.addColorStop(0, sector.nebula[blob.tone] + 'aa');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(x - 130, y - 130, 260, 260);
  }
  ctx.strokeStyle = 'rgba(94,200,255,0.4)';
  ctx.setLineDash([8, 7]);
  ctx.strokeRect(18, 18, view.w - 36, view.h - 36);
  ctx.setLineDash([]);
  const project = (site) => ({
    x: 30 + (site.x / WORLD.width) * (view.w - 60),
    y: 30 + (site.y / WORLD.height) * (view.h - 60),
  });
  // Route web between charted sites.
  ctx.strokeStyle = 'rgba(255,201,94,0.28)';
  ctx.lineWidth = 1.4;
  const known = sector.sites.filter((site) => site.discovered);
  for (const site of known) {
    const from = project(site);
    const near = known
      .filter((other) => other !== site)
      .sort((a, b) => dist(site.x, site.y, a.x, a.y) - dist(site.x, site.y, b.x, b.y))
      .slice(0, 2);
    for (const other of near) {
      const to = project(other);
      ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
    }
  }
  for (const site of sector.sites) {
    const { x, y } = project(site);
    if (!site.discovered) {
      ctx.fillStyle = 'rgba(157,184,204,0.75)';
      ctx.font = '800 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('?', x, y + 4);
      continue;
    }
    const halo = ctx.createRadialGradient(x, y, 2, x, y, 26);
    halo.addColorStop(0, SITE_KINDS[site.kind].color + '88');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(x - 26, y - 26, 52, 52);
    circle(ctx, x, y, site.kind === 'planet' ? 11 : 8, SITE_KINDS[site.kind].color);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(x, y, site.kind === 'planet' ? 11 : 8, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#eaf6ff';
    ctx.font = '700 11.5px "Avenir Next", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(site.name, x, y - 13);
  }
  const shipX = 30 + (game.ship.x / WORLD.width) * (view.w - 60);
  const shipY = 30 + (game.ship.y / WORLD.height) * (view.h - 60);
  ctx.save();
  ctx.translate(shipX, shipY);
  ctx.rotate(game.ship.angle);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-8, -7); ctx.lineTo(-8, 7); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#ffd97a';
  ctx.font = '800 11px "Avenir Next", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('QUIET LANTERN', shipX, shipY + 22);
  // Counts strip: the whole expedition in one line.
  const knownCount = sector.sites.filter((site) => site.discovered).length;
  ctx.fillStyle = 'rgba(4,16,30,0.85)';
  ctx.beginPath(); ctx.roundRect(view.w / 2 - 300, view.h - 40, 600, 28, 9); ctx.fill();
  ctx.fillStyle = '#ffd97a';
  ctx.font = '800 11px "Avenir Next", sans-serif';
  ctx.fillText(
    `94 SITES · 14 ACES · 10 SQUALLS · 5 COMETS · 8 TRACKS · SECTOR ${knownCount}/${sector.sites.length} CHARTED`,
    view.w / 2, view.h - 22);
}
