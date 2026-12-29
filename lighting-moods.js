(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV || !TV.THREE || !TV.lights) return;

  var THREE = TV.THREE;
  var scene = TV.scene;
  var hemi = TV.lights.hemi;
  var dir1 = TV.lights.dir1;
  var dir2 = TV.lights.dir2;

  var MOODS = {
    studio: {
      label: 'Studio',
      bg: 0x162235,
      exposure: 1.08,
      hemiSky: 0xffffff, hemiGround: 0x334155, hemiInt: 0.85,
      d1Col: 0xfff6e5, d1Int: 0.78, d1Pos: [160, 260, 200],
      d2Col: 0xcbe5ff, d2Int: 0.42, d2Pos: [-180, 140, -160],
      lampGlow: 0.45,
      lampsOn: false
    },
    daylight: {
      label: 'Bright Daylight',
      bg: 0x9ecdf8,
      exposure: 1.12,
      hemiSky: 0xf8fbff, hemiGround: 0x7a8ca0, hemiInt: 1.06,
      d1Col: 0xfffdf2, d1Int: 1.02, d1Pos: [95, 340, 140],
      d2Col: 0xdbeafe, d2Int: 0.45, d2Pos: [-150, 180, -120],
      lampGlow: 0.30,
      lampsOn: false
    },
    golden: {
      label: 'Golden Hour',
      bg: 0x3f2e48,
      exposure: 1.04,
      hemiSky: 0xffd8a8, hemiGround: 0x4b3545, hemiInt: 0.78,
      d1Col: 0xffa652, d1Int: 1.12, d1Pos: [290, 92, 175],
      d2Col: 0xa5bdf0, d2Int: 0.34, d2Pos: [-180, 130, -160],
      lampGlow: 0.85,
      lampsOn: false
    },
    evening: {
      label: 'Cozy Evening',
      bg: 0x0a101f,
      exposure: 0.96,
      hemiSky: 0x8ea4d2, hemiGround: 0x1e293b, hemiInt: 0.38,
      d1Col: 0x93c5fd, d1Int: 0.24, d1Pos: [-140, 210, -160],
      d2Col: 0xffb86c, d2Int: 0.24, d2Pos: [120, 100, 120],
      lampGlow: 1.65,
      lampsOn: true
    }
  };

  // ---- Procedural Showroom PBR Studio Environment Map (PMREMGenerator) ----
  // Gives crisp specular reflections on Brushed Brass, Chrome, Matte Black, Glass, Mirrors & Marble
  function initShowroomEnvironment() {
    if (!TV.renderer || !THREE.PMREMGenerator) return;
    try {
      var pmrem = new THREE.PMREMGenerator(TV.renderer);
      pmrem.compileEquirectangularShader();
      var envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x1e293b);

      // Soft studio enclosure shell
      var roomBox = new THREE.Mesh(
        new THREE.BoxGeometry(40, 24, 40),
        new THREE.MeshBasicMaterial({ color: 0x2a3548, side: THREE.BackSide })
      );
      envScene.add(roomBox);

      // Overhead warm-white studio softbox
      var topLight = new THREE.Mesh(
        new THREE.PlaneGeometry(18, 18),
        new THREE.MeshBasicMaterial({ color: 0xfffaf0, side: THREE.DoubleSide })
      );
      topLight.rotation.x = Math.PI / 2;
      topLight.position.set(0, 11.4, 0);
      envScene.add(topLight);

      // Warm key strip on +X side & cool daylight window bounce on -X / +Z
      var sideWarm = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 9),
        new THREE.MeshBasicMaterial({ color: 0xffedd5, side: THREE.DoubleSide })
      );
      sideWarm.rotation.y = -Math.PI / 2;
      sideWarm.position.set(19.2, 3, 2);
      envScene.add(sideWarm);

      var sideCool = new THREE.Mesh(
        new THREE.PlaneGeometry(16, 10),
        new THREE.MeshBasicMaterial({ color: 0xdbeafe, side: THREE.DoubleSide })
      );
      sideCool.rotation.y = Math.PI / 2;
      sideCool.position.set(-19.2, 2.5, -2);
      envScene.add(sideCool);

      var frontSoft = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 7),
        new THREE.MeshBasicMaterial({ color: 0xf1f5f9, side: THREE.DoubleSide })
      );
      frontSoft.position.set(0, 4, -19.2);
      envScene.add(frontSoft);

      var floorBounce = new THREE.Mesh(
        new THREE.PlaneGeometry(38, 38),
        new THREE.MeshBasicMaterial({ color: 0x475569, side: THREE.DoubleSide })
      );
      floorBounce.rotation.x = -Math.PI / 2;
      floorBounce.position.set(0, -11.4, 0);
      envScene.add(floorBounce);

      var envRT = pmrem.fromScene(envScene, 0.04);
      scene.environment = envRT.texture;
      pmrem.dispose();
    } catch (e) {}
  }
  initShowroomEnvironment();

  var currentMood = 'studio';

  // Fixed mobile-friendly pool of 4 dynamic warm PointLights (zero runtime allocations / high FPS on Safari & Chrome)
  var MAX_LAMP_LIGHTS = 4;
  var lampPool = [];
  for (var i = 0; i < MAX_LAMP_LIGHTS; i++) {
    var pl = new THREE.PointLight(0xffcb80, 0, 240, 1.35);
    pl.visible = false;
    scene.add(pl);
    lampPool.push(pl);
  }

  function collectLightPositions() {
    var sources = [];
    // 1. Placed furniture lamps (floor lamps, table lamps, ceiling fans/lights)
    if (TV.groups && TV.groups.furniture) {
      TV.groups.furniture.updateMatrixWorld(true);
      TV.groups.furniture.traverse(function(obj) {
        if (obj.isMesh && obj.userData && obj.userData.isLampGlow && obj.visible) {
          var wp = new THREE.Vector3();
          obj.getWorldPosition(wp);
          sources.push({ pos: wp, intensity: 1.15, color: 0xffcb80 });
        }
      });
    }
    // 2. Placed electrical lighting fixtures (recessed LEDs, ceiling fans, pendants, wall sconces)
    if (TV.Electrical && TV.Electrical.exportState) {
      var est = TV.Electrical.exportState();
      if (est && est.showOverlay !== false && Array.isArray(est.devices)) {
        est.devices.forEach(function(d) {
          if (!d) return;
          if (d.type === 'recessed-6in' || d.type === 'ceiling-fan-box' || d.type === 'pendant-light' || d.type === 'wall-sconce' || d.type === 'exterior-lantern') {
            var ly = Number(d.y) || 84;
            if (d.type === 'pendant-light') ly = Math.max(48, ly - 18);
            else if (d.type === 'ceiling-fan-box') ly = Math.max(54, ly - 10);
            else if (d.type === 'recessed-6in') ly = Math.max(54, ly - 4);
            sources.push({
              pos: new THREE.Vector3(Number(d.x) || 0, ly, Number(d.z) || 0),
              intensity: d.type === 'recessed-6in' ? 0.95 : 1.10,
              color: 0xffd28e
            });
          }
        });
      }
    }
    return sources;
  }

  function updateEmissiveLamps(cfg) {
    var targets = [];
    if (TV.groups && TV.groups.furniture) targets.push(TV.groups.furniture);
    var elecRoot = scene.getObjectByName('electrical');
    if (elecRoot) targets.push(elecRoot);

    targets.forEach(function(root) {
      root.traverse(function(obj) {
        if (!obj.isMesh || !obj.userData || !obj.userData.isLampGlow) return;
        var mat = obj.material;
        if (!mat || mat.emissiveIntensity === undefined) return;
        mat.emissiveIntensity = cfg.lampGlow;
        if (cfg.lampsOn) {
          mat.emissive.setHex(0xffd27d);
        } else {
          mat.emissive.setHex(0xfde68a);
        }
      });
    });
  }

  function refreshLamps() {
    var cfg = MOODS[currentMood] || MOODS.studio;
    updateEmissiveLamps(cfg);

    for (var i = 0; i < lampPool.length; i++) {
      lampPool[i].visible = false;
      lampPool[i].intensity = 0;
    }
    if (!cfg.lampsOn) return;

    var sources = collectLightPositions();
    if (!sources.length) {
      // Gentle warm interior fill when no lamps are placed yet so Cozy Evening stays cozy & legible
      var fallback = lampPool[0];
      fallback.color.setHex(0xffc978);
      fallback.intensity = 0.72;
      fallback.distance = 280;
      fallback.position.set(0, Math.min(76, (TV.room && TV.room.WALL_TOP_Y ? TV.room.WALL_TOP_Y : 92) - 16), 0);
      fallback.visible = true;
      return;
    }

    var count = Math.min(MAX_LAMP_LIGHTS, sources.length);
    for (var k = 0; k < count; k++) {
      var src = sources[k];
      var pl = lampPool[k];
      pl.color.setHex(src.color);
      pl.intensity = src.intensity;
      pl.distance = 240;
      pl.position.copy(src.pos);
      pl.visible = true;
    }
  }

  function setMood(moodName, silent) {
    if (!MOODS[moodName]) moodName = 'studio';
    currentMood = moodName;
    var cfg = MOODS[moodName];

    scene.background = new THREE.Color(cfg.bg);
    if (TV.renderer && cfg.exposure) TV.renderer.toneMappingExposure = cfg.exposure;
    hemi.color.setHex(cfg.hemiSky);
    hemi.groundColor.setHex(cfg.hemiGround);
    hemi.intensity = cfg.hemiInt;
    dir1.color.setHex(cfg.d1Col);
    dir1.intensity = cfg.d1Int;
    dir1.position.set(cfg.d1Pos[0], cfg.d1Pos[1], cfg.d1Pos[2]);
    dir2.color.setHex(cfg.d2Col);
    dir2.intensity = cfg.d2Int;
    dir2.position.set(cfg.d2Pos[0], cfg.d2Pos[1], cfg.d2Pos[2]);

    var sel = document.getElementById('mood-select');
    if (sel && sel.value !== moodName) sel.value = moodName;

    refreshLamps();

    if (!silent) {
      if (TV.Projects && TV.Projects.scheduleAutoSave) TV.Projects.scheduleAutoSave();
      if (TV.showToast) TV.showToast('Lighting: ' + cfg.label);
    }
  }

  var selEl = document.getElementById('mood-select');
  if (selEl) {
    selEl.addEventListener('change', function() {
      setMood(this.value, false);
    });
  }

  if (TV.Planner && TV.Planner.onChange) {
    TV.Planner.onChange(refreshLamps);
  }
  if (TV.onRoomChange) {
    TV.onRoomChange(refreshLamps);
  }
  if (TV.onVisibilityChange) {
    TV.onVisibilityChange.push(refreshLamps);
  }

  TV.Moods = {
    setMood: setMood,
    getMood: function() { return currentMood; },
    refreshLamps: refreshLamps,
    getActiveLightCount: function() {
      return lampPool.filter(function(p) { return p.visible && p.intensity > 0; }).length;
    }
  };
})();
