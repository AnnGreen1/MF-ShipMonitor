import {
  ref,
  shallowRef,
  onUnmounted,
  defineComponent,
  createVNode,
  render,
  h,
  nextTick,
} from "vue";

// Three.js 控制器扩展
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";

// Three.js CSS 渲染器扩展（用于在 3D 场景中嵌入 HTML/CSS 元素）
import {
  CSS2DRenderer,
  CSS2DObject,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";
import {
  CSS3DRenderer,
  CSS3DObject,
} from "three/examples/jsm/renderers/CSS3DRenderer.js";

// Three.js 加载器扩展
import {
  GLTFLoader,
  type GLTF,
} from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { EXRLoader } from "three/examples/jsm/loaders/EXRLoader.js";

// Three.js 后期处理扩展
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { OutlinePass } from "three/addons/postprocessing/OutlinePass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

// Three.js 特殊对象和工具库
import { Water } from "three/addons/objects/Water.js";
import TWEEN from "three/examples/jsm/libs/tween.module.js";
import * as THREE from "three";

// lodash 工具函数
import { isFunction } from "lodash-es";

/**
 * Three.js 基础配置
 * 用于快速调整初始化参数
 */
const CONFIG = {
  CAMERA_POSITION: [-500, 300, -500], // 默认相机位置
  CONTROL_TARGET: [0, 0, 0], // 轨道控制器目标点
  DECODER_PATH: `${import.meta.env.VITE_API_DOMAIN}/js/draco/gltf/`, // Draco 解码器路径
} as const;

/**
 * Three.js 场景管理 Hook
 * 提供完整的 Three.js 场景初始化、渲染循环、资源加载和交互能力
 * 作为项目中 Three.js 的基础封装层
 */
export function useThree() {
  // ========== 核心实例引用 ==========
  const container = ref<HTMLElement>(); // 3D 渲染容器 DOM 引用
  const scene = shallowRef<THREE.Scene>(); // Three.js 场景对象
  const camera = shallowRef<THREE.PerspectiveCamera>(); // 透视相机
  const renderer = shallowRef<THREE.WebGLRenderer>(); // WebGL 渲染器
  const css2DRenderer = shallowRef<CSS2DRenderer>(); // CSS2D 渲染器（用于 2D 标签）
  const css3DRenderer = shallowRef<CSS3DRenderer>(); // CSS3D 渲染器（用于 3D 标签）

  // ========== 控制器实例 ==========
  const ocontrol = shallowRef<OrbitControls>(); // 轨道控制器（相机交互）
  const tcontrol = shallowRef<TransformControls>(); // 变换控制器（物体交互）

  // ========== 后期处理相关 ==========
  const outlinePass = shallowRef<OutlinePass>(); // 描边效果通道
  const hexPass = shallowRef(); // 自发光高亮效果
  const composers = new Map(); // 后期处理合成器集合

  // ========== 动画相关 ==========
  const mixers: any = []; // 动画混合器数组（用于播放模型骨骼动画）
  const clock = new THREE.Clock(); // Three.js 时钟（计算时间增量）
  const renderMixins = new Map(); // 渲染帧回调集合（用于逐帧更新特定对象）

  // ========== 加载器初始化 ==========
  const dracoLoader = new DRACOLoader(); // Draco 压缩模型解码器
  dracoLoader.setDecoderPath(CONFIG.DECODER_PATH); // 设置解码器路径
  dracoLoader.setDecoderConfig({ type: "js" }); // 使用纯 JS 解码器（兼容性更好）

  /**
   * 场景初始化入口函数
   * 按顺序初始化场景、相机、渲染器、控制器，并启动渲染循环和后期处理
   */
  const boostrap = () => {
    boostrapScene(); // 1. 创建场景
    boostrapCamera(); // 2. 创建相机
    boostrapRenderer(); // 3. 创建渲染器（含 CSS2D/CSS3D）
    boostrapControls(); // 4. 创建控制器
    // boostrapLights(); // 灯光初始化（预留）
    onAnimate(); // 5. 启动渲染循环
    onWindowResize(); // 6. 监听窗口大小变化
    addOutlineEffect(); // 7. 添加描边后期效果
    addHexEffect(); // 8. 添加自发光高亮效果
  };

  /**
   * 初始化 Three.js 场景
   */
  const boostrapScene = () => {
    scene.value = new THREE.Scene();
  };

  /**
   * 初始化透视相机
   * 根据容器尺寸计算宽高比，设置初始位置
   */
  const boostrapCamera = () => {
    const { clientWidth, clientHeight } = container.value!;

    camera.value = new THREE.PerspectiveCamera(
      45, // 视场角（FOV）
      clientWidth / clientHeight, // 宽高比
      0.1, // 近裁剪面
      10000 // 远裁剪面
    );
    camera.value.position.set(...CONFIG.CAMERA_POSITION); // 设置初始相机位置
  };

  /**
   * 初始化渲染器
   * 创建 WebGLRenderer、CSS2DRenderer 和 CSS3DRenderer
   * 并将它们的 DOM 元素添加到容器中
   */
  const boostrapRenderer = () => {
    const { clientWidth, clientHeight } = container.value!;

    // ========== WebGLRenderer 配置 ==========
    renderer.value = new THREE.WebGLRenderer({
      antialias: true, // 开启抗锯齿
      alpha: true, // 开启透明背景
    });
    renderer.value.shadowMap.enabled = false; // 关闭阴影映射（性能优化）
    renderer.value.setSize(clientWidth, clientHeight); // 设置渲染尺寸
    renderer.value.localClippingEnabled = true; // 开启局部裁剪
    renderer.value.setClearAlpha(0.5); // 设置清除透明度
    renderer.value.domElement.className = "webgl-renderer"; // 添加 CSS 类名
    container.value!.appendChild(renderer.value.domElement); // 添加到容器

    // ========== CSS2DRenderer 配置 ==========
    css2DRenderer.value = new CSS2DRenderer();
    css2DRenderer.value.setSize(clientWidth, clientHeight);
    css2DRenderer.value.domElement.className = "css2d-renderer";
    css2DRenderer.value.domElement.style.position = "absolute"; // 绝对定位覆盖在 3D 场景上
    css2DRenderer.value.domElement.style.top = "0px";
    css2DRenderer.value.domElement.style.pointerEvents = "none"; // 不阻止鼠标事件穿透
    container.value!.appendChild(css2DRenderer.value.domElement);

    // ========== CSS3DRenderer 配置 ==========
    css3DRenderer.value = new CSS3DRenderer();
    css3DRenderer.value.setSize(clientWidth, clientHeight);
    css3DRenderer.value.domElement.className = "css3d-renderer";
    css3DRenderer.value.domElement.style.position = "absolute";
    css3DRenderer.value.domElement.style.top = "0px";
    css3DRenderer.value.domElement.style.pointerEvents = "none";
    container.value!.appendChild(css3DRenderer.value.domElement);
  };

  /**
   * 初始化轨道控制器
   * 配置阻尼效果、角度限制和距离限制
   */
  const boostrapControls = () => {
    ocontrol.value = new OrbitControls(
      camera.value!,
      renderer.value!.domElement
    );
    ocontrol.value.target.set(...CONFIG.CONTROL_TARGET); // 设置控制器目标点
    ocontrol.value.enableDamping = true; // 开启阻尼效果（平滑移动）
    ocontrol.value.dampingFactor = 0.1; // 阻尼系数
    ocontrol.value.maxPolarAngle = THREE.MathUtils.degToRad(90); // 最大垂直角度（90度，即水平）
    ocontrol.value.minPolarAngle = THREE.MathUtils.degToRad(45); // 最小垂直角度（45度）
    ocontrol.value.minDistance = 50; // 最小相机距离
    ocontrol.value.maxDistance = 1000; // 最大相机距离
    ocontrol.value.update(); // 更新控制器状态
  };
  /**
   * 窗口大小变化监听
   * 当窗口大小改变时，更新相机宽高比和所有渲染器尺寸
   */
  const onWindowResize = () => {
    const handleResize = () => {
      const { clientWidth, clientHeight } = container.value!;
      camera.value!.aspect = clientWidth / clientHeight; // 更新相机宽高比
      camera.value!.updateProjectionMatrix(); // 更新投影矩阵
      renderer.value!.setSize(clientWidth, clientHeight); // 更新 WebGL 渲染器尺寸
      css2DRenderer.value!.setSize(clientWidth, clientHeight); // 更新 CSS2D 渲染器尺寸
      css3DRenderer.value!.setSize(clientWidth, clientHeight); // 更新 CSS3D 渲染器尺寸
      ocontrol.value!.update(); // 更新轨道控制器
    };
    window.addEventListener("resize", handleResize);
    onUnmounted(() => {
      window.removeEventListener("resize", handleResize); // 组件卸载时移除监听
    });
  };

  /**
   * 渲染循环
   * 每帧执行以下操作：
   * 1. 渲染 3D 场景
   * 2. 更新骨骼动画混合器
   * 3. 执行后期处理
   * 4. 执行自定义渲染回调
   * 5. 渲染 CSS2D/CSS3D 标签
   * 6. 更新 TWEEN 动画
   */
  const onAnimate = () => {
    const delta = new THREE.Clock().getDelta(); // 获取时间增量
    renderer.value!.render(scene.value!, camera.value!); // 渲染 3D 场景
    const mixerUpdateDelta = clock.getDelta(); // 获取动画混合器时间增量
    mixers.forEach((mixer: any) => mixer.update(mixerUpdateDelta)); // 更新所有动画混合器
    composers.forEach((composer) => composer.render(delta)); // 执行后期处理
    renderMixins.forEach((mixin) => isFunction(mixin) && mixin()); // 执行自定义渲染回调
    css2DRenderer.value!.render(scene.value!, camera.value!); // 渲染 CSS2D 标签
    css3DRenderer.value!.render(scene.value!, camera.value!); // 渲染 CSS3D 标签
    TWEEN.update(); // 更新 TWEEN 动画
    requestAnimationFrame(() => onAnimate()); // 递归调用下一帧
  };

  /**
   * 加载 GLTF/GLB 模型
   * 支持 Draco 压缩格式
   * @param url - 模型文件路径
   * @returns GLTF 对象 Promise
   */
  const loadGltf = (url: string): Promise<GLTF> => {
    const loader = new GLTFLoader();
    loader.setDRACOLoader(dracoLoader); // 配置 Draco 解码器
    const onCompleted = (object: GLTF, resolve: any) => resolve(object);
    return new Promise<GLTF>((resolve) => {
      loader.load(url, (object: GLTF) => onCompleted(object, resolve));
    });
  };

  /**
   * 加载动画混合器
   * 用于播放模型自带的骨骼动画
   * @param mesh - 目标对象（网格、动画组或组对象）
   * @param animations - 动画剪辑数组
   * @param animationName - 要播放的动画名称
   */
  const loadAnimationMixer = (
    mesh: THREE.Mesh | THREE.AnimationObjectGroup | THREE.Group,
    animations: Array<THREE.AnimationClip>,
    animationName: string
  ) => {
    const mixer = new THREE.AnimationMixer(mesh); // 创建动画混合器
    const clip = THREE.AnimationClip.findByName(animations, animationName); // 根据名称查找动画剪辑
    if (!clip) return undefined; // 未找到动画时返回
    const action = mixer.clipAction(clip); // 创建动画动作
    action.play(); // 播放动画
    mixers.push(mixer); // 添加到混合器数组（在渲染循环中自动更新）
    return undefined;
  };

  /**
   * 添加坐标轴辅助器
   * 用于调试时显示场景坐标轴（红色 X、绿色 Y、蓝色 Z）
   */
  const loadAxesHelper = () => {
    const axesHelper = new THREE.AxesHelper(5000); // 创建坐标轴辅助器，长度为 5000
    scene.value!.add(axesHelper);
  };

  /**
   * 通过 Vue 组件创建 CSS2D 对象
   * 将 Vue 组件转换为 HTML 元素，再包装为 CSS2DObject
   * CSS2D 对象始终面向相机，适合用于标签标注
   * @param component - Vue 组件
   * @param props - 组件 props
   * @returns CSS2DObject 实例
   */
  const loadCSS2DByVue = (component: any, props: Record<string, any>) => {
    const crender = (component: any, props: Record<string, any>) => {
      const newComponent = defineComponent({
        render: () => h(component, props), // 创建渲染函数
      });
      const instance = createVNode(newComponent); // 创建虚拟节点
      render(instance, document.createElement("div")); // 渲染到临时 DOM 容器
      return instance.el; // 返回真实 DOM 元素
    };
    const element = crender(component, props) as HTMLElement;
    const css2dObject = new CSS2DObject(element); // 包装为 CSS2DObject
    return css2dObject;
  };

  /**
   * 通过 Vue 组件创建 CSS3D 对象
   * 将 Vue 组件转换为 HTML 元素，再包装为 CSS3DObject
   * CSS3D 对象会跟随 3D 空间变换，适合用于 3D 场景中的 UI 面板
   * @param component - Vue 组件
   * @param props - 组件 props
   * @returns CSS3DObject 实例
   */
  const loadCSS3DByVue = (component: any, props: Record<string, any>) => {
    const crender = (component: any, props: Record<string, any>) => {
      const newComponent = defineComponent({
        render: () => h(component, props),
      });
      const instance = createVNode(newComponent);
      render(instance, document.createElement("div"));
      return instance.el;
    };
    const element = crender(component, props) as HTMLElement;
    const css3dObject = new CSS3DObject(element); // 包装为 CSS3DObject
    return css3dObject;
  };

  /**
   * 加载测试场景
   * 创建一个绿色立方体用于调试测试
   */
  const loadTestScene = () => {
    const geometry = new THREE.BoxGeometry(1, 1, 1); // 创建立方体几何体
    const material = new THREE.MeshBasicMaterial({ color: 0x00ff00 }); // 创建基础材质（绿色）
    const cube = new THREE.Mesh(geometry, material); // 创建网格对象
    scene.value!.add(cube); // 添加到场景
  };

  /**
   * 创建过渡动画
   * 基于 TWEEN.js 实现属性插值动画
   * @param props - 动画配置参数
   * @param props.from - 起始值对象
   * @param props.to - 目标值对象
   * @param props.duration - 动画时长（毫秒）
   * @param props.easing - 缓动函数（默认二次方缓出）
   * @param props.onUpdate - 更新回调
   * @param props.onComplete - 完成回调
   * @returns TWEEN.Tween 实例（需调用 .start() 启动）
   */
  const transitionAnimation = (props: {
    from: Record<string, any>;
    to: Record<string, any>;
    duration: number;
    easing?: any;
    onUpdate?: (params: Record<string, any>) => void;
    onComplete?: (params: Record<string, any>) => void;
  }) => {
    const {
      from,
      to,
      duration,
      easing = TWEEN.Easing.Quadratic.Out, // 默认缓动函数
      onUpdate,
      onComplete,
    } = props;
    return new TWEEN.Tween(from)
      .to(to, duration) // 设置目标值和时长
      .easing(easing) // 设置缓动函数
      .onUpdate((object: any) => isFunction(onUpdate) && onUpdate(object)) // 更新回调
      .onComplete(
        (object: any) => isFunction(onComplete) && onComplete(object)
      ); // 完成回调
  };

  /**
   * 添加描边后期效果
   * 通过 EffectComposer 和 OutlinePass 实现选中对象的描边高亮
   * @param config - 描边效果配置
   * @param config.edgeStrength - 边缘强度（默认 3）
   * @param config.edgeGlow - 边缘发光强度（默认 0）
   * @param config.edgeThickness - 边缘厚度（默认 1）
   * @param config.pulsePeriod - 脉冲周期（默认 0，无脉冲）
   * @param config.visibleEdgeColor - 可见边缘颜色（默认 "#fff"）
   * @param config.hiddenEdgeColor - 隐藏边缘颜色（默认 "#fff"）
   */
  const addOutlineEffect = (config?: {
    edgeStrength?: number;
    edgeGlow?: number;
    edgeThickness?: number;
    pulsePeriod?: number;
    usePatternTexture?: boolean;
    visibleEdgeColor?: string | number;
    hiddenEdgeColor?: string | number;
  }) => {
    const composer = new EffectComposer(renderer.value!);
    const renderPass = new RenderPass(scene.value!, camera.value!);
    composer.addPass(renderPass);

    outlinePass.value = new OutlinePass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      scene.value!,
      camera.value!
    );

    const deafultConfig = {
      edgeStrength: 3,
      edgeGlow: 0,
      edgeThickness: 1,
      pulsePeriod: 0,
      usePatternTexture: false,
      visibleEdgeColor: "#fff",
      hiddenEdgeColor: "#fff",
    };
    const op = { ...deafultConfig, ...config };

    outlinePass.value.edgeStrength = op.edgeStrength;
    outlinePass.value.edgeGlow = op.edgeGlow;
    outlinePass.value.edgeThickness = op.edgeThickness;
    outlinePass.value.visibleEdgeColor.set(op.visibleEdgeColor);
    outlinePass.value.hiddenEdgeColor.set(op.hiddenEdgeColor);
    outlinePass.value.selectedObjects = [];
    composer.addPass(outlinePass.value);

    const outputPass = new OutputPass();
    composer.addPass(outputPass);
    composers.set("outline", composer);
  };

  /**
   * 添加自发光高亮效果
   * 通过修改材质的 emissive 属性实现选中对象的发光效果
   * 与 OutlinePass 不同，此效果通过材质自发光实现，性能更优
   * @param color - 自发光颜色（默认 0x888888）
   */
  const addHexEffect = (color?: number | string) => {
    let selected: any[] = [];
    hexPass.value = {
      get selectedObjects() {
        return selected;
      },
      set selectedObjects(val) {
        selected.forEach((mesh) => {
          if (mesh.material) mesh.material.emissive.setHex(mesh.hex);
        });
        val.forEach((mesh) => {
          mesh.material = mesh.material.clone();
          mesh.hex = mesh.material.emissive.getHex();
          mesh.material.emissive.setHex(color ?? 0x888888);
        });
        selected = [...val];
      },
    };
  };

  /**
   * 模型点击拾取
   * 通过 Raycaster 射线检测实现点击交互
   * @param object - 要检测的 3D 对象
   * @param callback - 点击回调函数，返回射线检测结果
   */
  const addModelPick = (
    object: THREE.Object3D,
    callback: (
      intersects:
        | THREE.Intersection<THREE.Object3D<THREE.Object3DEventMap>>[]
        | []
    ) => void
  ) => {
    const handler = (event: MouseEvent) => {
      const el = container.value as HTMLElement;
      const rect = el.getBoundingClientRect();
      const mouse = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(mouse, camera.value!);
      const intersects = raycaster.intersectObject(object, true);
      isFunction(callback) && callback(intersects);
    };
    document.addEventListener("click", handler);
    onUnmounted(() => document.removeEventListener("click", handler));
  };

  /**
   * 模型悬浮拾取
   * 通过 Raycaster 射线检测实现鼠标悬浮交互
   * @param object - 要检测的 3D 对象
   * @param callback - 悬浮回调函数，返回射线检测结果
   */
  const addModelHoverPick = (
    object: THREE.Object3D,
    callback: (
      intersects:
        | THREE.Intersection<THREE.Object3D<THREE.Object3DEventMap>>[]
        | []
    ) => void
  ) => {
    const handler = (event: MouseEvent) => {
      const el = container.value as HTMLElement;
      const rect = el.getBoundingClientRect();
      const mouse = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(mouse, camera.value!);
      const intersects = raycaster.intersectObject(object, true);
      isFunction(callback) && callback(intersects);
    };
    document.addEventListener("mousemove", handler);
    onUnmounted(() => document.removeEventListener("mousemove", handler));
  };

  /**
   * 备用渲染循环（未使用）
   * 功能与 onAnimate 相同，可能是为了扩展或备用
   */
  const animate = () => {
    const delta = new THREE.Clock().getDelta();
    renderer.value!.render(scene.value!, camera.value!);
    const mixerUpdateDelta = clock.getDelta();
    mixers.forEach((mixer: any) => mixer.update(mixerUpdateDelta));
    composers.forEach((composer) => composer.render(delta));
    renderMixins.forEach((mixin) => isFunction(mixin) && mixin());
    css2DRenderer.value!.render(scene.value!, camera.value!);
    css3DRenderer.value!.render(scene.value!, camera.value!);
    TWEEN.update();
    requestAnimationFrame(() => animate());
  };

  /**
   * 加载 HDR 环境贴图（EXR 格式）
   * 用于 PBR 材质渲染，提供真实的光照和反射效果
   * @param url - EXR 文件路径
   * @returns Promise，包含环境贴图和背景纹理
   */
  const loadEXR = (url: string) => {
    const pmremGenerator = new THREE.PMREMGenerator(renderer.value!);
    return new Promise<{
      exrCubeRenderTarget: any;
      exrBackground: any;
    }>((resolve) => {
      new EXRLoader().load(url, (texture: any) => {
        texture.mapping = THREE.EquirectangularReflectionMapping;
        const exrCubeRenderTarget = pmremGenerator.fromEquirectangular(texture);
        const exrBackground = texture;
        resolve({
          exrCubeRenderTarget,
          exrBackground,
        });
      });
    });
  };

  /**
   * 加载动态水面效果
   * 创建带有波浪动画的水面模型
   * @param config - 水面配置
   * @param config.width - 水面宽度
   * @param config.height - 水面高度
   * @param config.texture - 水面法线纹理路径
   * @param config.options - 额外的水面参数
   * @returns Promise，返回水面 Mesh 对象
   */
  const loadWater = (config: {
    width: number;
    height: number;
    texture: string;
    options?: any;
  }) => {
    return new Promise<THREE.Mesh>((resolve) => {
      const waterNormals = new THREE.TextureLoader().load(
        config.texture,
        (texture) => (texture.wrapS = texture.wrapT = THREE.RepeatWrapping)
      );
      const waterGeometry = new THREE.PlaneGeometry(
        config.width,
        config.height
      );

      const waterOptions = {
        textureWidth: 256,
        textureHeight: 256,
        waterNormals,
        sunColor: 0xf1e8d2,
        waterColor: 0x6183c1,
        distortionScale: 4,
        fog: false,
        side: THREE.DoubleSide,
      };
      const water = new Water(
        waterGeometry,
        Object.assign(waterOptions, config.options ?? {})
      );
      renderMixins.set(water, () => {
        water.material.uniforms.time.value += 2.0 / 60.0;
      });
      resolve(water);
    });
  };

  // Vue nextTick 回调：DOM 更新完成后执行场景初始化
  nextTick(() => {
    boostrap();
  });

  /**
   * 返回 Three.js 场景管理 Hook 的公开 API
   * 包括核心实例、工具方法和配置对象
   */
  return {
    container,
    scene,
    camera,
    renderer,
    css2DRenderer,
    ocontrol,
    mixers,
    renderMixins,
    composers,
    outlinePass,
    hexPass,
    TWEEN,
    loadGltf,
    loadAnimationMixer,
    loadAxesHelper,
    loadCSS2DByVue,
    loadCSS3DByVue,
    loadTestScene,
    loadEXR,
    loadWater,
    addModelPick,
    addModelHoverPick,
    addOutlineEffect,
    addHexEffect,
    transitionAnimation,
    boostrap,
  };
}

export default useThree;
