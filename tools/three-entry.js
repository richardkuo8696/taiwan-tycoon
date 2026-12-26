// vendor/three.bundle.min.js 的來源。只打包遊戲用到的部分，重建方式見 vendor/README.md
export {
  Scene, PerspectiveCamera, WebGLRenderer, Group, Mesh, MeshStandardMaterial, MeshBasicMaterial, Color, Vector3, Vector2, Quaternion, Euler,
  BoxGeometry, CylinderGeometry, ConeGeometry, SphereGeometry, PlaneGeometry, TorusGeometry, ExtrudeGeometry, CapsuleGeometry, Shape,
  CatmullRomCurve3, CanvasTexture, SRGBColorSpace, HemisphereLight, DirectionalLight, PCFShadowMap, Raycaster, Plane, MathUtils,
} from 'three';
export { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
export { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
