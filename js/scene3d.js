import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const STATUS_COLORS = {
  ok: 0x248a3d,
  warn: 0xff9500,
  fail: 0xd70015,
  neutral: 0x8e8e93,
};

const IDLE_TIMEOUT_MS = 6000;

/**
 * Gelişmiş Etkileşimli 3D Şube / Bina Modelleyici
 * - Gerçekçi mimari detaylar (cephe kayıtları, parapet, giriş saçağı, 3D merdiven basamakları,
 *   kapı açılma yayı, acil çıkış tabelası, yangın dolabı, sprinkler başlıkları, duman dedektörleri)
 * - 6 saniye boşta kaldığında otomatik izometrik açıya geçip zarifçe dönmeye başlar.
 */
export class BuildingScene3D {
  constructor(canvas, hotspotContainer, onHotspotSelect, onAutoIso) {
    this.canvas = canvas;
    this.hotspotContainer = hotspotContainer;
    this.onHotspotSelect = onHotspotSelect;
    this.onAutoIso = onAutoIso;
    this.activeHotspotId = null;
    this.xray = false;
    this.hotspots = [];
    this.targetCamPos = null;
    this.targetLookAt = null;
    this.lastInteraction = performance.now();
    this.isIdleRotating = false;

    this._initThree();
    this._bindIdleTracking();
    this._setupResize();
    this._animate();
  }

  _initThree() {
    this.scene = new THREE.Scene();

    const w = this.canvas.clientWidth || 640;
    const h = this.canvas.clientHeight || 480;

    this.camera = new THREE.PerspectiveCamera(36, w / h, 0.2, 400);
    this.camera.position.set(22, 16, 24);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 110;
    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 0.85;
    this.controls.target.set(0, 4, 0);

    // Studio lighting
    const hemi = new THREE.HemisphereLight(0xffffff, 0xd4dce8, 1.15);
    hemi.position.set(0, 45, 0);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xffffff, 1.2);
    dir.position.set(26, 42, 24);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.near = 2;
    dir.shadow.camera.far = 120;
    const d = 30;
    dir.shadow.camera.left = -d;
    dir.shadow.camera.right = d;
    dir.shadow.camera.top = d;
    dir.shadow.camera.bottom = -d;
    dir.shadow.bias = -0.0005;
    this.scene.add(dir);

    const rim = new THREE.DirectionalLight(0xdbeafe, 0.5);
    rim.position.set(-22, 16, -20);
    this.scene.add(rim);

    // Architectural shadow ground + subtle grid
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.ShadowMaterial({ opacity: 0.14 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const grid = new THREE.GridHelper(68, 34, 0xcbd2dd, 0xe4e8ef);
    grid.position.y = 0.01;
    this.scene.add(grid);

    this.buildingGroup = new THREE.Group();
    this.scene.add(this.buildingGroup);
  }

  _bindIdleTracking() {
    const wake = () => {
      this.lastInteraction = performance.now();
      if (this.isIdleRotating) {
        this.isIdleRotating = false;
        this.controls.autoRotate = false;
      }
      // Kullanıcı manuel sürüklerse otomatik kamera hedefini iptal et
      this.targetCamPos = null;
      this.targetLookAt = null;
    };

    ['pointerdown', 'wheel', 'touchstart'].forEach((evt) => {
      this.canvas.addEventListener(evt, wake, { passive: true });
    });
  }

  notifyActivity() {
    this.lastInteraction = performance.now();
    if (this.isIdleRotating) {
      this.isIdleRotating = false;
      this.controls.autoRotate = false;
    }
  }

  _setupResize() {
    this.resizeObserver = new ResizeObserver(() => {
      const w = this.canvas.clientWidth;
      const h = this.canvas.clientHeight;
      if (w > 0 && h > 0) {
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h, false);
      }
    });
    this.resizeObserver.observe(this.canvas.parentElement);
  }

  setXray(enabled) {
    this.notifyActivity();
    this.xray = enabled;
    if (this._lastData) {
      this.update(this._lastData.building, this._lastData.evalResult);
    }
  }

  setCameraPreset(preset, isAuto = false) {
    if (!isAuto) this.notifyActivity();
    const h = this._currentHeight || 10;
    const midY = Math.max(2.2, h * 0.45);
    if (preset === 'iso') {
      this.targetCamPos = new THREE.Vector3(21, midY + 11, 23);
      this.targetLookAt = new THREE.Vector3(0, midY, 0);
    } else if (preset === 'front') {
      this.targetCamPos = new THREE.Vector3(0, midY + 1.2, 26);
      this.targetLookAt = new THREE.Vector3(0, midY, 0);
    } else if (preset === 'top') {
      this.targetCamPos = new THREE.Vector3(0, Math.max(26, h + 18), 0.1);
      this.targetLookAt = new THREE.Vector3(0, 0.5, 0);
    } else if (preset === 'section') {
      this.xray = true;
      this.targetCamPos = new THREE.Vector3(14, 10, 16);
      this.targetLookAt = new THREE.Vector3(0, 1.8, 0);
      if (this._lastData) this.update(this._lastData.building, this._lastData.evalResult);
    }
  }

  setActiveHotspot(id) {
    this.notifyActivity();
    this.activeHotspotId = id;
    this.hotspotContainer.querySelectorAll('.hotspot-pin').forEach((el) => {
      el.classList.toggle('active', el.dataset.id === id);
    });
  }

  _clearBuilding() {
    while (this.buildingGroup.children.length > 0) {
      const child = this.buildingGroup.children[0];
      this.buildingGroup.remove(child);
      child.traverse?.((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }
  }

  update(b, evalResult) {
    this._lastData = { building: b, evalResult };
    this._clearBuilding();

    const isPlaceholder = !b;
    const data = b || {
      toplamKatSayisi: 3,
      bodrumKatSayisi: 1,
      binaYuksekligi: 11,
      enBuyukKatAlan: 320,
      kapiGenisligi: 100,
      kapiYuksekligi: 215,
      koridorGenisligi: 135,
      merdivenGenisligi: 120,
      bagimsizCikisSayisi: 2,
      kacisMesafesi: 22,
      sondurucuSayisi: 3,
      tupAskiDurumu: 'Askıda <=90 cm',
      sprinkler: 'Var',
      acilAydinlatma: 'Var',
      acilYonlendirme: 'Var',
      otomatikAlgilama: 'Var',
      kapiYonuDisari: 'Evet',
    };

    const hs = evalResult?.hotspotStatus || {};

    const totalFloors = Math.max(1, Math.min(20, Number(data.toplamKatSayisi) || 2));
    const basementFloors = Math.max(0, Math.min(5, Number(data.bodrumKatSayisi) || 0));
    const aboveFloors = Math.max(1, totalFloors - basementFloors);

    const rawHeight = Number(data.binaYuksekligi) || aboveFloors * 3.4;
    const aboveH = Math.max(3.4, Math.min(36, rawHeight * 0.65));
    const floorH = aboveH / aboveFloors;
    const baseFloorH = 2.6;
    const basementH = basementFloors * baseFloorH;
    this._currentHeight = aboveH;

    const floorArea = Number(data.enBuyukKatAlan) || (Number(data.toplamKapaliAlan) || 260) / totalFloors;
    const footprintSide = Math.max(7.5, Math.min(20, Math.sqrt(Math.max(60, floorArea)) * 0.65));
    const W = footprintSide * 1.2;
    const D = footprintSide * 0.88;

    const doorW = Math.max(0.7, Math.min(3.0, (Number(data.kapiGenisligi) || 95) / 100));
    const doorH = Math.max(1.8, Math.min(2.8, (Number(data.kapiYuksekligi) || 210) / 100));
    const corridorW = Math.max(0.85, Math.min(D * 0.45, (Number(data.koridorGenisligi) || 125) / 100));
    const stairW = Math.max(0.75, Math.min(2.4, (Number(data.merdivenGenisligi) || 110) / 100));
    const exitCount = Math.max(1, Math.min(4, Number(data.bagimsizCikisSayisi) || 1));
    const escapeDist = Number(data.kacisMesafesi) || 18;
    const deadEndDist = Number(data.cikmazKoridor) || 0;
    const rampSlope = Number(data.rampaEgimi) || 0;
    const extCount = Math.max(0, Math.min(12, Number(data.sondurucuSayisi) || 0));
    const hasSprinkler = data.sprinkler === 'Var';
    const hasDetect = data.otomatikAlgilama === 'Var';
    const hasEmgSign = data.acilYonlendirme === 'Var' || (data.acilYonlendirme === undefined && data.acilAydinlatma === 'Var');
    const hasCabinet = data.yanginDolabi === 'Var';
    const hasGES = String(data.gesDurumu || '').startsWith('Var') || data.gesKonumu === 'Çatı' || data.gesKonumu === 'Cephe';
    const isFacadeGES = data.gesKonumu === 'Cephe';
    const hasEV = String(data.evSarj || '').startsWith('Var');
    const hasParking = (Number(data.kapaliOtoparkAlani) || 0) > 0;
    const opensOut = data.kapiYonuDisari !== 'Hayır';

    // 1. Mimari Altlık Plakası (çift katmanlı zarif baza)
    const plinthOuter = new THREE.Mesh(
      new THREE.BoxGeometry(W + 4.4, 0.16, D + 4.4),
      new THREE.MeshStandardMaterial({ color: 0xe2e6ee, roughness: 0.9 })
    );
    plinthOuter.position.y = -0.18;
    plinthOuter.receiveShadow = true;
    this.buildingGroup.add(plinthOuter);

    const plinthInner = new THREE.Mesh(
      new THREE.BoxGeometry(W + 2.2, 0.14, D + 2.2),
      new THREE.MeshStandardMaterial({ color: 0xedf0f5, roughness: 0.8 })
    );
    plinthInner.position.y = -0.07;
    plinthInner.receiveShadow = true;
    this.buildingGroup.add(plinthInner);

    // 2. Bodrum Katlar
    if (basementFloors > 0) {
      const baseMesh = new THREE.Mesh(
        new THREE.BoxGeometry(W, basementH, D),
        new THREE.MeshPhysicalMaterial({
          color: hasParking ? 0x64748b : 0x94a3b8,
          transparent: true,
          opacity: 0.3,
          roughness: 0.4,
        })
      );
      baseMesh.position.y = -basementH / 2 - 0.16;
      this.buildingGroup.add(baseMesh);

      for (let bf = 1; bf <= basementFloors; bf++) {
        const bSlab = new THREE.Mesh(
          new THREE.BoxGeometry(W - 0.1, 0.1, D - 0.1),
          new THREE.MeshStandardMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.5 })
        );
        bSlab.position.y = -bf * baseFloorH - 0.16;
        this.buildingGroup.add(bSlab);
      }

      const baseEdges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(W, basementH, D)),
        new THREE.LineBasicMaterial({ color: 0x475569, transparent: true, opacity: 0.55 })
      );
      baseEdges.position.copy(baseMesh.position);
      this.buildingGroup.add(baseEdges);
    }

    // 3. Üst Katlar (Döşemeler, şeffaf cam cephe, alüminyum dikey kayıtlar)
    const slabMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.06 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.25 });
    const facadeMat = new THREE.MeshPhysicalMaterial({
      color: 0xeef6ff,
      roughness: 0.12,
      metalness: 0.08,
      transparent: true,
      opacity: this.xray ? 0.11 : 0.42,
      depthWrite: !this.xray,
    });

    const mullionCountX = Math.max(3, Math.round(W / 2.2));
    const mullionCountZ = Math.max(2, Math.round(D / 2.2));

    for (let i = 0; i < aboveFloors; i++) {
      const y0 = i * floorH;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(W + 0.12, 0.2, D + 0.12), slabMat);
      slab.position.y = y0 + 0.1;
      slab.castShadow = true;
      slab.receiveShadow = true;
      this.buildingGroup.add(slab);

      const wallH = floorH - 0.2;
      const wallBox = new THREE.Mesh(new THREE.BoxGeometry(W - 0.08, wallH, D - 0.08), facadeMat);
      wallBox.position.y = y0 + 0.2 + wallH / 2;
      this.buildingGroup.add(wallBox);

      // Dikey cephe kayıtları (mullions)
      if (!this.xray) {
        const mGeo = new THREE.BoxGeometry(0.06, wallH, 0.06);
        for (let mx = 0; mx <= mullionCountX; mx++) {
          const xPos = -W / 2 + (mx / mullionCountX) * W;
          // Ön cephede zemin katta kapı alanını boş bırak
          if (!(i === 0 && Math.abs(xPos) < doorW * 0.7)) {
            const mFront = new THREE.Mesh(mGeo, trimMat);
            mFront.position.set(xPos, y0 + 0.2 + wallH / 2, D / 2);
            this.buildingGroup.add(mFront);
          }
          const mBack = new THREE.Mesh(mGeo, trimMat);
          mBack.position.set(xPos, y0 + 0.2 + wallH / 2, -D / 2);
          this.buildingGroup.add(mBack);
        }
        for (let mz = 1; mz < mullionCountZ; mz++) {
          const zPos = -D / 2 + (mz / mullionCountZ) * D;
          const mLeft = new THREE.Mesh(mGeo, trimMat);
          mLeft.position.set(-W / 2, y0 + 0.2 + wallH / 2, zPos);
          this.buildingGroup.add(mLeft);
          const mRight = new THREE.Mesh(mGeo, trimMat);
          mRight.position.set(W / 2, y0 + 0.2 + wallH / 2, zPos);
          this.buildingGroup.add(mRight);
        }
      }
    }

    // Çatı döşemesi + Parapet bordürü
    const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 0.24, 0.22, D + 0.24), slabMat);
    roof.position.y = aboveH + 0.11;
    roof.castShadow = true;
    roof.receiveShadow = true;
    this.buildingGroup.add(roof);

    const parapetH = 0.42;
    const pMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.5 });
    const pFB = new THREE.BoxGeometry(W + 0.24, parapetH, 0.14);
    const pLR = new THREE.BoxGeometry(0.14, parapetH, D + 0.24);
    const pF = new THREE.Mesh(pFB, pMat); pF.position.set(0, aboveH + 0.22 + parapetH / 2, D / 2 + 0.05); this.buildingGroup.add(pF);
    const pB = new THREE.Mesh(pFB, pMat); pB.position.set(0, aboveH + 0.22 + parapetH / 2, -D / 2 - 0.05); this.buildingGroup.add(pB);
    const pL = new THREE.Mesh(pLR, pMat); pL.position.set(-W / 2 - 0.05, aboveH + 0.22 + parapetH / 2, 0); this.buildingGroup.add(pL);
    const pR = new THREE.Mesh(pLR, pMat); pR.position.set(W / 2 + 0.05, aboveH + 0.22 + parapetH / 2, 0); this.buildingGroup.add(pR);

    // 4. İç Koridor, Çıkmaz Koridor & Kaçış Rotası
    const corridorColor = STATUS_COLORS[hs.corridor || 'ok'];
    const corridorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(W * 0.84, 0.05, corridorW),
      new THREE.MeshStandardMaterial({ color: corridorColor, transparent: true, opacity: 0.42, roughness: 0.4 })
    );
    corridorMesh.position.set(0, 0.23, 0);
    this.buildingGroup.add(corridorMesh);

    const escapeColor = STATUS_COLORS[hs.escape || 'ok'];
    const escapeLenRatio = Math.min(1, escapeDist / 45);
    const startX = -W * 0.38 * escapeLenRatio;
    const pts = [
      new THREE.Vector3(startX, 0.34, -D * 0.28),
      new THREE.Vector3(startX, 0.34, 0),
      new THREE.Vector3(0, 0.34, 0),
      new THREE.Vector3(0, 0.34, D / 2 + 0.9),
    ];
    const routeLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: escapeColor })
    );
    this.buildingGroup.add(routeLine);

    if (deadEndDist > 0) {
      const deadLen = Math.min(W * 0.36, (deadEndDist / 25) * (W * 0.36));
      const deadMesh = new THREE.Mesh(
        new THREE.BoxGeometry(deadLen, 0.08, corridorW * 0.7),
        new THREE.MeshStandardMaterial({
          color: deadEndDist > (hasSprinkler ? 20 : 15) ? 0xd70015 : 0xff9500,
          transparent: true,
          opacity: 0.58,
        })
      );
      deadMesh.position.set(W * 0.28, 0.25, 0);
      this.buildingGroup.add(deadMesh);
    }

    // 5. Çıkış Kapıları + Giriş Saçağı + Açılma Yönü Yayı + Acil Çıkış Tabelası
    const doorColor = STATUS_COLORS[hs.door || 'ok'];
    const makeDoor = (x, z, rotY = 0, isMain = false) => {
      const g = new THREE.Group();
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(doorW + 0.18, doorH + 0.14, 0.24),
        new THREE.MeshStandardMaterial({ color: 0x1d1d1f, roughness: 0.35 })
      );
      frame.position.y = doorH / 2 + 0.2;
      g.add(frame);

      const leaf = new THREE.Mesh(
        new THREE.BoxGeometry(doorW, doorH, 0.28),
        new THREE.MeshStandardMaterial({ color: doorColor, roughness: 0.32 })
      );
      leaf.position.y = doorH / 2 + 0.2;
      g.add(leaf);

      // Kapı açılma yönü yayı (zemin üstünde)
      const arcCurve = new THREE.EllipseCurve(
        -doorW / 2, 0,
        doorW, doorW,
        0, opensOut ? Math.PI / 2 : -Math.PI / 2,
        !opensOut, 0
      );
      const arcPts = arcCurve.getPoints(16).map((p) => new THREE.Vector3(p.x, 0.24, p.y));
      const arcLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(arcPts),
        new THREE.LineBasicMaterial({ color: opensOut ? 0x248a3d : 0xd70015 })
      );
      g.add(arcLine);

      // Ana giriş saçağı (kanopi)
      if (isMain) {
        const canopy = new THREE.Mesh(
          new THREE.BoxGeometry(doorW + 1.4, 0.08, 1.15),
          new THREE.MeshPhysicalMaterial({ color: 0x334155, roughness: 0.25, metalness: 0.4, transparent: true, opacity: 0.78 })
        );
        canopy.position.set(0, doorH + 0.48, 0.55);
        canopy.castShadow = true;
        g.add(canopy);
      }

      // Acil Çıkış Yönlendirme Tabelası (yeşil ışıklı kutu)
      if (hasEmgSign) {
        const sign = new THREE.Mesh(
          new THREE.BoxGeometry(0.55, 0.2, 0.08),
          new THREE.MeshStandardMaterial({ color: 0x16a34a, emissive: 0x22c55e, emissiveIntensity: 0.7 })
        );
        sign.position.set(0, doorH + 0.36, 0.16);
        g.add(sign);
      }

      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      this.buildingGroup.add(g);
    };

    makeDoor(0, D / 2, 0, true);
    if (exitCount >= 2) makeDoor(0, -D / 2, Math.PI, false);
    if (exitCount >= 3) makeDoor(W / 2, 0, Math.PI / 2, false);
    if (exitCount >= 4) makeDoor(-W / 2, 0, -Math.PI / 2, false);

    // 6. Kaçış Merdiveni Kovası + İç 3D Merdiven Basamakları
    if (aboveFloors > 1 || (Number(data.merdivenEviYuksekligi) || 0) > 0) {
      const stairColor = STATUS_COLORS[hs.stairs || 'ok'];
      const shaftH = Math.max(aboveH + 1.1, (Number(data.merdivenEviYuksekligi) || 0) * 0.65);
      const shaftW = Math.max(2.0, stairW * 1.65);
      const shaftD = Math.max(2.6, stairW * 2.15);
      const sx = W / 2 - shaftW / 2 - 0.55;
      const sz = -D / 2 + shaftD / 2 + 0.55;

      const shaft = new THREE.Mesh(
        new THREE.BoxGeometry(shaftW, shaftH, shaftD),
        new THREE.MeshPhysicalMaterial({ color: stairColor, transparent: true, opacity: 0.16, roughness: 0.2 })
      );
      shaft.position.set(sx, shaftH / 2, sz);
      this.buildingGroup.add(shaft);

      const shaftEdges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(shaftW, shaftH, shaftD)),
        new THREE.LineBasicMaterial({ color: stairColor, transparent: true, opacity: 0.85 })
      );
      shaftEdges.position.copy(shaft.position);
      this.buildingGroup.add(shaftEdges);

      // İç basamaklar (her kat için zig-zag merdiven kolu)
      const stepMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 });
      for (let fl = 0; fl < Math.min(aboveFloors, 10); fl++) {
        const yBase = fl * floorH + 0.2;
        const stepsPerFlight = 6;
        for (let st = 0; st < stepsPerFlight; st++) {
          const step = new THREE.Mesh(new THREE.BoxGeometry(shaftW * 0.45, 0.12, 0.26), stepMat);
          const prog = st / stepsPerFlight;
          step.position.set(sx - shaftW * 0.2, yBase + prog * floorH, sz - shaftD * 0.35 + prog * shaftD * 0.7);
          this.buildingGroup.add(step);
        }
      }
    }

    // 7. Kaçış Rampası
    if (rampSlope > 0) {
      const rampColor = STATUS_COLORS[hs.ramp || 'ok'];
      const rampW = Math.max(1.2, (Number(data.rampaSahanlik) || 150) / 100);
      const rampLen = 3.2;
      const rampMesh = new THREE.Mesh(
        new THREE.BoxGeometry(rampLen, 0.16, rampW),
        new THREE.MeshStandardMaterial({ color: rampColor, roughness: 0.45 })
      );
      rampMesh.rotation.z = -Math.min(0.28, (rampSlope / 100) * 1.4);
      rampMesh.position.set(doorW / 2 + rampLen / 2 + 0.5, 0.34, D / 2 + rampW / 2 + 0.2);
      this.buildingGroup.add(rampMesh);
    }

    // 8. 6 kg Yangın Tüpleri + Yangın Dolabı
    const extColor = STATUS_COLORS[hs.extinguisher || 'ok'];
    const shownExt = Math.min(extCount, 6);
    const isFloorPlaced = data.tupAskiDurumu === 'Askıda Değil / Yerde';
    const isHighMounted = data.tupAskiDurumu === 'Askıda >90 cm';
    const extY = isFloorPlaced ? 0.44 : isHighMounted ? 1.55 : 0.92;

    for (let i = 0; i < shownExt; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.13, 0.13, 0.52, 14),
        new THREE.MeshStandardMaterial({ color: extColor === STATUS_COLORS.ok ? 0xd70015 : extColor, roughness: 0.3 })
      );
      g.add(body);
      const head = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.08, 0.12, 10),
        new THREE.MeshStandardMaterial({ color: 0x1d1d1f, roughness: 0.4 })
      );
      head.position.y = 0.3;
      g.add(head);
      const t = shownExt === 1 ? -0.35 : -0.38 + (i / (shownExt - 1)) * 0.76;
      g.position.set(t * W, extY, D / 2 - 0.45);
      this.buildingGroup.add(g);
    }

    if (hasCabinet) {
      const cab = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.8, 0.22),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 })
      );
      cab.position.set(-W * 0.35, 1.35, -corridorW / 2 - 0.12);
      this.buildingGroup.add(cab);
    }

    // 9. Sprinkler Borusu + Başlıkları & Tavan Duman Dedektörleri
    if (hasSprinkler) {
      const pipe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, W * 0.84, 8),
        new THREE.MeshStandardMaterial({ color: 0x0071e3, metalness: 0.4, roughness: 0.3 })
      );
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(0, floorH - 0.14, 0);
      this.buildingGroup.add(pipe);

      for (let k = -2; k <= 2; k++) {
        const head = new THREE.Mesh(
          new THREE.ConeGeometry(0.08, 0.14, 8),
          new THREE.MeshStandardMaterial({ color: 0x0284c7 })
        );
        head.position.set((k / 2.5) * (W * 0.4), floorH - 0.24, 0);
        this.buildingGroup.add(head);
      }
    }

    if (hasDetect) {
      for (let k = -1; k <= 1; k++) {
        const det = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.14, 0.06, 12),
          new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x38bdf8, emissiveIntensity: 0.4 })
        );
        det.position.set(k * (W * 0.28), floorH - 0.06, D * 0.22);
        this.buildingGroup.add(det);
      }
    }

    // 10. Çatı veya Cephe GES Panelleri
    if (hasGES) {
      const panelMat = new THREE.MeshStandardMaterial({
        color: hs.roof === 'fail' ? 0xd70015 : 0x1e3a8a,
        metalness: 0.65,
        roughness: 0.22,
      });
      if (isFacadeGES) {
        const pv = new THREE.Mesh(new THREE.BoxGeometry(W * 0.62, Math.max(1.8, aboveH * 0.48), 0.08), panelMat);
        pv.position.set(0, aboveH * 0.65, D / 2 + 0.14);
        this.buildingGroup.add(pv);
      } else {
        for (let r = -1; r <= 1; r += 2) {
          const pv = new THREE.Mesh(new THREE.BoxGeometry(W * 0.66, 0.07, D * 0.26), panelMat);
          pv.position.set(0, aboveH + 0.56, r * D * 0.22);
          pv.rotation.x = 0.22;
          this.buildingGroup.add(pv);
        }
      }
    }

    // 11. EV Şarj İstasyonu
    if (hasEV) {
      const evMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 1.38, 0.3),
        new THREE.MeshStandardMaterial({ color: hs.roof === 'fail' ? 0xd70015 : 0x10b981, roughness: 0.3 })
      );
      evMesh.position.set(-W / 2 - 1.0, 0.69, D / 2 - 0.8);
      this.buildingGroup.add(evMesh);
    }

    // 12. 3D Hotspot Rozetleri (veri yoksa gizle, temiz vitrin görünsün)
    if (isPlaceholder) {
      this.hotspots = [];
      this.hotspotContainer.innerHTML = '';
      return;
    }

    this.hotspots = [
      {
        id: 'height',
        label: 'Yükseklik',
        val: `${data.binaYuksekligi || 0} m · ${totalFloors} kat`,
        pos: new THREE.Vector3(-W / 2 - 0.5, aboveH * 0.72, D / 2),
        status: hs.height || 'neutral',
      },
      {
        id: 'door',
        label: 'Çıkış Kapısı',
        val: `${data.kapiGenisligi || 0}×${data.kapiYuksekligi || 0} cm`,
        pos: new THREE.Vector3(0.4, doorH + 0.35, D / 2 + 1.15),
        status: hs.door || 'neutral',
      },
      {
        id: 'corridor',
        label: 'Koridor',
        val: `${data.koridorGenisligi || 0} cm`,
        pos: new THREE.Vector3(W * 0.28, 0.9, 0.4),
        status: hs.corridor || 'neutral',
      },
      {
        id: 'escape',
        label: 'Kaçış Mesafesi',
        val: `${data.kacisMesafesi || 0} m`,
        pos: new THREE.Vector3(-W * 0.22, 1.35, -D * 0.16),
        status: hs.escape || 'neutral',
      },
      {
        id: 'stairs',
        label: 'Merdiven',
        val: `${data.merdivenGenisligi || 0} cm`,
        pos: new THREE.Vector3(W / 2 - 0.6, Math.max(2.6, aboveH * 0.55), -D / 2 + 1.0),
        status: hs.stairs || 'neutral',
      },
      {
        id: 'extinguisher',
        label: 'Yangın Tüpü',
        val: `${extCount} adet`,
        pos: new THREE.Vector3(-W * 0.54, 1.2, D / 2 + 0.2),
        status: hs.extinguisher || 'neutral',
      },
      {
        id: 'sprinkler',
        label: 'Sprinkler / Algılama',
        val: hasSprinkler ? 'Var' : 'Yok',
        pos: new THREE.Vector3(0, aboveH + 0.75, 0),
        status: hs.sprinkler || 'neutral',
      },
    ];

    if (basementFloors > 0 || hasParking) {
      this.hotspots.push({
        id: 'basement',
        label: 'Bodrum / Otopark',
        val: `${basementFloors} kat · ${data.kapaliOtoparkAlani || 0} m²`,
        pos: new THREE.Vector3(-W / 2, -Math.max(1.2, basementH * 0.5), -D / 2),
        status: hs.basement || 'neutral',
      });
    }

    if (rampSlope > 0) {
      this.hotspots.push({
        id: 'ramp',
        label: 'Rampa',
        val: `%${rampSlope}`,
        pos: new THREE.Vector3(doorW / 2 + 2.1, 0.95, D / 2 + 1.0),
        status: hs.ramp || 'neutral',
      });
    }

    if (hasGES || hasEV) {
      this.hotspots.push({
        id: 'roof',
        label: 'GES / EV Şarj',
        val: `${hasGES ? 'GES' : ''}${hasGES && hasEV ? ' + ' : ''}${hasEV ? 'EV' : ''}`,
        pos: new THREE.Vector3(W * 0.28, aboveH + 1.15, -D * 0.22),
        status: hs.roof || 'neutral',
      });
    }

    this._renderHotspotDOM();
  }

  _renderHotspotDOM() {
    this.hotspotContainer.innerHTML = '';
    for (const h of this.hotspots) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hotspot-pin${this.activeHotspotId === h.id ? ' active' : ''}`;
      btn.dataset.id = h.id;
      btn.innerHTML = `<span class="status-dot ${h.status}"></span><span>${h.label}</span><span class="hotspot-val">${h.val}</span>`;
      btn.addEventListener('click', () => {
        this.setActiveHotspot(h.id);
        this.onHotspotSelect?.(h.id);
      });
      h._el = btn;
      this.hotspotContainer.appendChild(btn);
    }
  }

  _updateHotspotPositions() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    const proj = new THREE.Vector3();
    for (const item of this.hotspots) {
      if (!item._el) continue;
      proj.copy(item.pos).project(this.camera);
      if (proj.z > 1) {
        item._el.style.display = 'none';
      } else {
        item._el.style.display = 'inline-flex';
        const x = (proj.x * 0.5 + 0.5) * w;
        const y = (-proj.y * 0.5 + 0.5) * h;
        item._el.style.left = `${x}px`;
        item._el.style.top = `${y}px`;
      }
    }
  }

  _animate() {
    requestAnimationFrame(() => this._animate());

    // 6 saniye boşta kalınca izometrik moda geç ve dönmeye başla
    if (!this.isIdleRotating && performance.now() - this.lastInteraction > IDLE_TIMEOUT_MS) {
      this.isIdleRotating = true;
      this.setCameraPreset('iso', true);
      this.controls.autoRotate = true;
      this.onAutoIso?.();
    }

    if (this.targetCamPos && this.targetLookAt) {
      this.camera.position.lerp(this.targetCamPos, 0.08);
      this.controls.target.lerp(this.targetLookAt, 0.08);
      if (this.camera.position.distanceTo(this.targetCamPos) < 0.15) {
        this.targetCamPos = null;
        this.targetLookAt = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this._updateHotspotPositions();
  }
}
