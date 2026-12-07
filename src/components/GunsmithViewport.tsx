import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { buildProceduralWeapon, WeaponAssembly } from '../engine/weaponBuilder';
import { LoadoutSelection, WeaponSkinId } from '../types/ballistics';

interface GunsmithViewportProps {
  weaponId: string;
  loadout: LoadoutSelection;
  skinId?: WeaponSkinId;
  explodeAmount: number;
  resetSignal: number;
}

export const GunsmithViewport: React.FC<GunsmithViewportProps> = ({
  weaponId,
  loadout,
  skinId = 'tactical_black',
  explodeAmount,
  resetSignal,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const explodeTargetRef = useRef(explodeAmount);
  const currentExplodeRef = useRef(0);
  const weaponAssemblyRef = useRef<WeaponAssembly | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const resetCamRef = useRef<() => void>(() => {});
  const [contextLost, setContextLost] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    explodeTargetRef.current = explodeAmount;
    requestRenderRef.current();
  }, [explodeAmount]);

  useEffect(() => {
    if (resetSignal > 0) {
      resetCamRef.current();
    }
  }, [resetSignal]);

  // Rebuild 3D weapon whenever weaponId, loadout, or skinId changes
  const rebuildWeaponRef = useRef<
    ((wId: string, l: LoadoutSelection, s: WeaponSkinId) => void) | null
  >(null);
  useEffect(() => {
    rebuildWeaponRef.current?.(weaponId, loadout, skinId);
  }, [weaponId, loadout, skinId]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    let isSoftwareGl = true;
    try {
      isSoftwareGl = (() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      })();

      const width = Math.max(container.clientWidth, 320);
      const height = Math.max(container.clientHeight, 320);

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      container.appendChild(renderer.domElement);
    } catch (err) {
      setWebglError(
        err instanceof Error ? err.message : '無法初始化 3D WebGL 檢視器',
      );
      return;
    }

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0e14);
    scene.fog = new THREE.FogExp2(0x0b0e14, 0.09);

    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
      roomEnv.dispose();
      pmrem.dispose();
    } catch {
      // Continue with directional/hemisphere lights if PMREM fails
    }

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.05, 50);
    camera.position.set(0.62, 0.24, 0.68);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.target.set(0, 0.02, -0.06);
    controls.minDistance = 0.42;
    controls.maxDistance = 2.25;
    controls.maxPolarAngle = Math.PI * 0.65;
    controls.update();

    // 3-Point Studio Lighting Rig
    const hemi = new THREE.HemisphereLight(0xcbd5e1, 0x1e293b, 0.65);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.2);
    keyLight.position.set(2.2, 3.0, 2.4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -1;
    keyLight.shadow.camera.right = 1;
    keyLight.shadow.camera.top = 1;
    keyLight.shadow.camera.bottom = -1;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.35);
    rimLight.position.set(-2.4, 1.4, -2.0);
    scene.add(rimLight);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const softbox = new THREE.RectAreaLight(0xffffff, 2.2, 1.8, 0.6);
      softbox.position.set(0, 1.4, 0.4);
      softbox.lookAt(0, 0, 0);
      scene.add(softbox);
    }

    // Workbench Pedestal & Grounding Grid
    const pedestalGroup = new THREE.Group();
    const basePlate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.58, 0.024, 36),
      new THREE.MeshStandardMaterial({
        color: 0x161c26,
        roughness: 0.6,
        metalness: 0.4,
      }),
    );
    basePlate.position.y = -0.26;
    basePlate.receiveShadow = true;
    pedestalGroup.add(basePlate);

    const ringAccent = new THREE.Mesh(
      new THREE.RingGeometry(0.52, 0.535, 48),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45,
      }),
    );
    ringAccent.rotation.x = -Math.PI / 2;
    ringAccent.position.y = -0.246;
    pedestalGroup.add(ringAccent);

    // Subtle workbench floor grid
    const grid = new THREE.GridHelper(6, 24, 0x263142, 0x161d28);
    grid.position.y = -0.275;
    pedestalGroup.add(grid);
    scene.add(pedestalGroup);

    const weaponStage = new THREE.Group();
    weaponStage.rotation.y = Math.PI * 0.46;
    scene.add(weaponStage);

    // Declare render loop state BEFORE mountWeapon / requestRender
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;

        const controlsChanged = controls.update();
        const diff = Math.abs(currentExplodeRef.current - explodeTargetRef.current);
        let animating = controlsChanged;

        if (diff > 0.002 && weaponAssemblyRef.current) {
          currentExplodeRef.current = THREE.MathUtils.damp(
            currentExplodeRef.current,
            explodeTargetRef.current,
            9,
            dt,
          );
          const assembly = weaponAssemblyRef.current;
          (
            Object.keys(assembly.parts) as Array<keyof WeaponAssembly['parts']>
          ).forEach((key) => {
            const dir = assembly.explodeDirs[key];
            const base = assembly.baseOffsets[key];
            assembly.parts[key].position
              .copy(base)
              .addScaledVector(dir, currentExplodeRef.current);
          });
          animating = true;
        }

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || animating) {
            requestRender();
          }
        };
        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      });
    }

    const mountWeapon = (wId: string, l: LoadoutSelection, s: WeaponSkinId) => {
      if (weaponAssemblyRef.current) {
        weaponStage.remove(weaponAssemblyRef.current.root);
        weaponAssemblyRef.current.root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          if (mesh.material) {
            if (Array.isArray(mesh.material)) {
              mesh.material.forEach((m) => m.dispose());
            } else {
              mesh.material.dispose();
            }
          }
        });
      }
      const assembly = buildProceduralWeapon(wId, l, isSoftwareGl, s);
      weaponAssemblyRef.current = assembly;
      weaponStage.add(assembly.root);
      requestRender();
    };

    rebuildWeaponRef.current = mountWeapon;
    mountWeapon(weaponId, loadout, skinId);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    requestRenderRef.current = requestRender;
    resetCamRef.current = () => {
      camera.position.set(0.62, 0.24, 0.68);
      controls.target.set(0, 0.02, -0.06);
      controls.update();
      requestRender();
    };

    controls.addEventListener('change', requestRender);
    requestRender();

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 100);
        const h = Math.max(entry.contentRect.height, 100);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      }
    });
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      if (weaponAssemblyRef.current) {
        weaponAssemblyRef.current.root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          if (mesh.material) {
            if (Array.isArray(mesh.material)) {
              mesh.material.forEach((m) => m.dispose());
            } else {
              mesh.material.dispose();
            }
          }
        });
      }
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, []);

  return (
    <div className="relative w-full h-full bg-[#0B0E14] overflow-hidden">
      <div ref={mountRef} className="w-full h-full" />
      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0B0E14] text-slate-300 text-sm px-6 text-center">
          3D 檢視器初始化失敗：{webglError}
        </div>
      )}
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0B0E14]/90 text-slate-200 text-sm">
          3D 顯示上下文已暫停，正在自動恢復中…
        </div>
      )}
    </div>
  );
};
