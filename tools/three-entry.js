// vendor/three.bundle.min.js 的來源。只打包遊戲用到的部分，重建方式見 vendor/README.md
export {
  Scene, PerspectiveCamera, WebGLRenderer, WebGLRenderTarget, HalfFloatType, Group, Mesh, InstancedMesh, Object3D, Sprite, SpriteMaterial,
  MeshStandardMaterial, MeshBasicMaterial, ShaderMaterial, AdditiveBlending, DoubleSide, BackSide, Color, Vector2, Vector3, Vector4, Matrix4, Quaternion, Euler,
  BoxGeometry, CylinderGeometry, ConeGeometry, SphereGeometry, PlaneGeometry, TorusGeometry, ExtrudeGeometry, CapsuleGeometry, IcosahedronGeometry,
  RingGeometry, CircleGeometry, TubeGeometry, LatheGeometry, Shape, Path, BufferAttribute, CatmullRomCurve3, CanvasTexture, RepeatWrapping, SRGBColorSpace,
  HemisphereLight, DirectionalLight, PointLight, PCFShadowMap, NeutralToneMapping, Fog, Raycaster, Plane, MathUtils,
} from 'three';
export { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
export { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
export { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
export { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
export { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
export { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
export { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
