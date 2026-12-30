(function() {
  'use strict';

  // =========================================================================
  // Shared Opening Mesh Builder (Windows, Doors, Full-Lite, Pocket, 9-Pane French)
  // Single source of truth used by BOTH single-room (index.html) and
  // multi-room (multi-room.js) custom builders so they never visually drift.
  // Loaded right after three.min.js (before the main inline viewer script).
  // =========================================================================

  var CASING = 2.6;

  function T() { return window.THREE; }

  function box(w, h, d, mat) {
    var THREE = T();
    return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  }

  function plane(w, h, mat) {
    var THREE = T();
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  }

  // Effective opening height (Masonite #27600-style doors can align their header to the 84" laser datum)
  function effectiveHeight(op, layoutH, roomH) {
    if (op && op.alignHeaderToLaser) return Math.min((roomH || 96) - 4, Math.max(layoutH, 84));
    return layoutH;
  }

  // Interior casing (head + 2 legs) on the room-facing side of the wall
  function buildCasing(og, g, mTrim3D) {
    var cas = CASING;
    var casTop = box(g.ow + cas * 2, cas, 0.6, mTrim3D);
    casTop.position.set(g.ox, g.sy + g.oh + cas / 2, 0.3);
    var casL = box(cas, g.oh, 0.6, mTrim3D);
    casL.position.set(g.ox - g.ow / 2 - cas / 2, g.cy, 0.3);
    var casR = box(cas, g.oh, 0.6, mTrim3D);
    casR.position.set(g.ox + g.ow / 2 + cas / 2, g.cy, 0.3);
    og.add(casTop, casL, casR);
  }

  // Invisible full-opening tap target (easy selection on mobile)
  function buildPickTarget(og, g, mPick) {
    var cas = CASING;
    var pick = plane(g.ow + cas * 2, g.oh + cas, mPick);
    pick.position.set(g.ox, g.sy + (g.oh + cas) / 2, 0.5);
    og.add(pick);
    return pick;
  }

  // ctx: { mTrim3D, mWinFrame, mWinGlass, mDoorSlab, matHandle, addSwingArc, finFloorY, wallDepth, sharedSwing, pocketZ }
  function buildBody(og, op, g, ctx) {
    var THREE = T();
    var ow = g.ow, oh = g.oh, sy = g.sy, ox = g.ox, cy = g.cy;
    var cas = CASING;
    var finFloorY = ctx.finFloorY || 0;
    var wallDepth = ctx.wallDepth || 0;
    var dirZ = op.swing === 'out' ? -1 : 1;
    var mWinFrame = ctx.mWinFrame;
    var mWinGlass = ctx.mWinGlass;
    var mDoorSlab = ctx.mDoorSlab;
    var matHandle = ctx.matHandle;
    var addSwingArc = ctx.addSwingArc || function() {};

    if (op.type === 'window') {
      var sill = box(ow + cas * 2 + 1.5, 1.4, 1.4, ctx.mTrim3D);
      sill.position.set(ox, sy - 0.7, 0.6);
      var wfT = 1.3;
      var wfTop = box(ow, wfT, 1.2, mWinFrame); wfTop.position.set(ox, sy + oh - wfT / 2, 0.12);
      var wfBot = box(ow, wfT, 1.2, mWinFrame); wfBot.position.set(ox, sy + wfT / 2, 0.12);
      var wfL = box(wfT, oh, 1.2, mWinFrame);   wfL.position.set(ox - ow / 2 + wfT / 2, cy, 0.12);
      var wfR = box(wfT, oh, 1.2, mWinFrame);   wfR.position.set(ox + ow / 2 - wfT / 2, cy, 0.12);
      var gl = plane(ow, oh, mWinGlass);        gl.position.set(ox, cy, 0);
      og.add(sill, wfTop, wfBot, wfL, wfR, gl);
      var wSt = op.winStyle || 'grid';
      if (wSt === 'slider') {
        // Horizontal slider (4040): vertical center meeting stile
        var mVs = box(1.25, oh - wfT * 2, 0.9, mWinFrame);
        mVs.position.set(ox, cy, 0.12);
        og.add(mVs);
      } else if (wSt === 'single-hung') {
        // Single-hung (3040 / 2844): horizontal center meeting rail
        var mHs = box(ow - wfT * 2, 1.25, 0.9, mWinFrame);
        mHs.position.set(ox, cy, 0.12);
        og.add(mHs);
      } else {
        var mH = box(ow, 1.1, 0.7, mWinFrame); mH.position.set(ox, cy, 0.1);
        var mV = box(1.1, oh, 0.7, mWinFrame); mV.position.set(ox, cy, 0.1);
        og.add(mH, mV);
      }
      return;
    }

    if (op.type === 'pocket-door') {
      // Sliding slab tucked ~55% into the wall cavity (zero floor swing arc)
      var pdH = Math.max(20, oh - finFloorY - 0.5);
      var visW = ow * 0.46;
      var slabZ = wallDepth > 0.4 ? (-wallDepth / 2) : (ctx.pocketZ !== undefined ? ctx.pocketZ : -0.4);
      var pSlab = box(visW, pdH, 1.4, mDoorSlab);
      pSlab.position.set(ox - ow / 2 + visW / 2, finFloorY + pdH / 2, slabZ);
      var edgePull = box(0.6, 4.2, 1.7, matHandle);
      edgePull.position.set(ox - ow / 2 + visW - 0.5, 36, slabZ);
      og.add(pSlab, edgePull);
      return;
    }

    if (op.type === 'french-door') {
      // 9-Pane (3x3) French Double Doors with stiles, rails, clear glass & muntin grid
      var fz = wallDepth > 0.4 ? -wallDepth / 2 : 0;
      var leafW = ow / 2;
      var fStile = 3.0, fRailB = 6.5, fRailT = 3.2;
      for (var fSide = 0; fSide < 2; fSide++) {
        var lx = ox + (fSide === 0 ? -leafW / 2 : leafW / 2);
        var glW = Math.max(6, leafW - fStile * 2 - 0.4);
        var glH = Math.max(12, oh - fRailB - fRailT);
        var glY = fRailB + glH / 2;
        var rb = box(leafW - 0.4, fRailB, 1.6, mWinFrame); rb.position.set(lx, fRailB / 2, fz);
        var rt = box(leafW - 0.4, fRailT, 1.6, mWinFrame); rt.position.set(lx, oh - fRailT / 2, fz);
        var slL = box(fStile, glH, 1.6, mWinFrame); slL.position.set(lx - leafW / 2 + fStile / 2 + 0.2, glY, fz);
        var slR = box(fStile, glH, 1.6, mWinFrame); slR.position.set(lx + leafW / 2 - fStile / 2 - 0.2, glY, fz);
        var fgl = plane(glW, glH, mWinGlass); fgl.position.set(lx, glY, fz);
        og.add(rb, rt, slL, slR, fgl);
        for (var mv = 1; mv <= 2; mv++) {
          var mvBar = box(0.7, glH, 0.9, mWinFrame);
          mvBar.position.set(lx - glW / 2 + (glW * mv) / 3, glY, fz);
          og.add(mvBar);
        }
        for (var mh = 1; mh <= 2; mh++) {
          var mhBar = box(glW, 0.7, 0.9, mWinFrame);
          mhBar.position.set(lx, fRailB + (glH * mh) / 3, fz);
          og.add(mhBar);
        }
      }
      // Active-leaf handle on right edge of left leaf
      var fdHandle = box(1.0, 4.2, 3.2, matHandle);
      fdHandle.position.set(ox - 2.6, 37, fz);
      og.add(fdHandle);
      addSwingArc(og, ox - ow / 2, 1, dirZ, ow / 2, finFloorY);
      addSwingArc(og, ox + ow / 2, -1, dirZ, ow / 2, finFloorY);
      return;
    }

    if (op.type === 'door') {
      var dH = Math.max(20, oh - finFloorY - 0.3);
      var hingeRight = op.hinge === 'right';
      if (ctx.sharedSwing) {
        // Shared pass-through wall: slab partially swung open (~41deg) for a clear sightline between rooms
        var piv = new THREE.Group();
        piv.position.set(hingeRight ? (ox + ow / 2 - 0.4) : (ox - ow / 2 + 0.4), finFloorY, dirZ > 0 ? 0.2 : (-wallDepth - 0.2));
        piv.rotation.y = (hingeRight ? 1 : -1) * (dirZ > 0 ? 0.72 : -0.72);
        var sOpen = box(ow - 0.8, dH, 1.4, mDoorSlab);
        sOpen.position.set(hingeRight ? -(ow - 0.8) / 2 : (ow - 0.8) / 2, dH / 2, 0);
        var kn = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 10), matHandle);
        kn.position.set(hingeRight ? -(ow - 4.2) : (ow - 4.2), 36 - finFloorY, 1.1);
        piv.add(sOpen, kn);
        og.add(piv);
      } else {
        if (op.doorStyle === 'full-lite') {
          // Full-Lite Clear-Glass Exterior Door (Masonite #27600 style)
          var flStile = 4.0, flBot = 8.0, flTop = 5.0;
          var flGlW = Math.max(8, ow - flStile * 2 - 0.4);
          var flGlH = Math.max(18, dH - flBot - flTop);
          var flGlY = finFloorY + flBot + flGlH / 2;
          var dBot = box(ow - 0.4, flBot, 1.6, mDoorSlab); dBot.position.set(ox, finFloorY + flBot / 2, 0);
          var dTop = box(ow - 0.4, flTop, 1.6, mDoorSlab); dTop.position.set(ox, finFloorY + dH - flTop / 2, 0);
          var dSL = box(flStile, flGlH, 1.6, mDoorSlab);   dSL.position.set(ox - ow / 2 + flStile / 2 + 0.2, flGlY, 0);
          var dSR = box(flStile, flGlH, 1.6, mDoorSlab);   dSR.position.set(ox + ow / 2 - flStile / 2 - 0.2, flGlY, 0);
          var dGl = plane(flGlW, flGlH, mWinGlass);        dGl.position.set(ox, flGlY, 0);
          og.add(dBot, dTop, dSL, dSR, dGl);
        } else {
          var slab = box(ow - 0.4, dH, 1.4, mDoorSlab);
          slab.position.set(ox, finFloorY + dH / 2, 0);
          og.add(slab);
        }
        var knob = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 10), matHandle);
        knob.position.set(hingeRight ? (ox - ow / 2 + 3.5) : (ox + ow / 2 - 3.5), 36, 1.2 * dirZ);
        og.add(knob);
      }
      addSwingArc(og, hingeRight ? (ox + ow / 2) : (ox - ow / 2), hingeRight ? -1 : 1, dirZ, ow, finFloorY);
    }
    // 'archway' intentionally renders casing only (true open cutout)
  }

  window.TVOpeningBuilder = {
    CASING: CASING,
    effectiveHeight: effectiveHeight,
    buildCasing: buildCasing,
    buildPickTarget: buildPickTarget,
    buildBody: buildBody
  };
})();
