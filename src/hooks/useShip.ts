import { nextTick, onMounted, reactive, ref } from "vue";
import { useThree } from "./useThree";
import WidgetLabel from "@/components/WidgetLabel.vue";
import * as THREE from "three";

/**
 * 资源路径配置
 * 从环境变量中读取 API 域名，拼接资源路径
 */
const CONFIG = {
  WATER: `${import.meta.env.VITE_API_DOMAIN}/textures/waternormals.jpg`, // 水面法线纹理
  HDR: `${import.meta.env.VITE_API_DOMAIN}/hdrs/autumn_field_puresky_1k.exr`, // HDR 环境贴图
  SHIP: `${import.meta.env.VITE_API_DOMAIN}/models/small_cargo_ship.glb`, // 船舶模型
} as const;

/**
 * 船舶场景 Hook
 * 负责初始化船舶监控场景，包括环境、水面、船舶模型及交互逻辑
 */
export function useShip() {
  // 从 useThree Hook 中解构所需的 Three.js 实例和方法
  const {
    container, // 渲染容器引用
    scene, // 3D 场景
    camera, // 透视相机
    outlinePass, // 描边效果通道
    ocontrol, // 轨道控制器
    TWEEN, // TWEEN 动画库
    loadGltf, // GLTF 模型加载方法
    loadEXR, // HDR 环境贴图加载方法
    loadWater, // 水面效果加载方法
    loadCSS2DByVue, // Vue 组件转 CSS2D 标签方法
    addModelPick, // 模型点击拾取方法
    transitionAnimation, // 过渡动画方法
  } = useThree();

  /**
   * 加载状态管理
   */
  const loading = reactive({
    total: 3, // 总资源数（HDR + 水面 + 船舶）
    loaded: 0, // 已加载数量
    isLoading: true, // 是否正在加载中
  });

  /**
   * 场景中模型引用集合
   */
  const models = {
    water: null as any, // 水面模型
    ship: null as any, // 船舶模型
  };

  /**
   * 场景初始化主函数
   * 按顺序加载环境、水面、船舶，然后设置交互和动画
   */
  const boostrap = async () => {
    // 1. 加载 HDR 环境贴图
    await loadExrEnv();
    // 2. 加载水面效果
    await loadWaterEnv();
    // 3. 加载船舶模型
    await loadShipModel();

    // 4. 为船舶模型添加点击拾取交互
    addModelPick(models.ship, (intersects) => {
      if (intersects.length > 0) {
        // 点击到模型时，对选中对象添加描边高亮
        const obj = intersects[0].object;
        outlinePass.value!.selectedObjects = [obj];
      } else {
        // 点击空白区域时，清除描边高亮
        outlinePass.value!.selectedObjects = [];
      }
    });

    // 5. 相机初始位置过渡动画（2秒平滑移动到目标视角）
    transitionAnimation({
      from: camera.value!.position, // 当前相机位置
      to: { x: -504, y: 180, z: 144 }, // 目标相机位置
      duration: 2_000, // 动画时长 2000ms
      easing: TWEEN.Easing.Quintic.InOut, // 缓动函数（五次方曲线，平滑出入）
      onUpdate: ({ x, y, z }: any) => {
        // 动画每一帧更新相机位置
        camera.value!.position.set(x, y, z);
        ocontrol.value?.update(); // 更新轨道控制器状态
      },
      onComplete() {
        // 动画完成回调（预留）
      },
    }).start(); // 启动动画
  };

  /**
   * 加载 HDR 环境贴图
   * 设置场景背景和环境光照，用于 PBR 材质渲染
   */
  const loadExrEnv = () => {
    return loadEXR(CONFIG.HDR).then(
      ({ exrCubeRenderTarget, exrBackground }) => {
        loading.loaded += 1; // 更新加载进度
        scene.value!.background = exrBackground; // 设置场景背景
        scene.value!.environment = exrCubeRenderTarget.texture; // 设置环境贴图（影响 PBR 材质反射）
      },
    );
  };

  /**
   * 加载动态水面效果
   * 创建带有波浪动画的水面模型
   */
  const loadWaterEnv = () => {
    return loadWater({
      texture: CONFIG.WATER, // 水面法线纹理路径
      width: 1000 * 100, // 水面宽度（超大尺寸覆盖整个场景）
      height: 1000 * 100, // 水面高度
    }).then((water) => {
      models.water = water; // 保存水面模型引用
      models.water.rotation.x = -Math.PI * 0.5; // 旋转至水平（默认平面是垂直的）
      models.water.position.y = -40; // 设置水面高度
      scene.value!.add(models.water); // 添加到场景
      loading.loaded += 1; // 更新加载进度
    });
  };

  /**
   * 加载船舶 GLTF 模型
   * 缩放、定位并添加到场景中
   */
  const loadShipModel = () => {
    return loadGltf(CONFIG.SHIP).then((gltf) => {
      models.ship = gltf.scene; // 获取模型场景对象
      const scale = 200; // 模型缩放比例
      models.ship.scale.set(scale, scale, scale); // 均匀缩放
      models.ship.position.set(0, 15, 40); // 设置船舶位置（x, y, z）
      models.ship.rotation.y = Math.PI / 2 + Math.PI / 4; // 设置船舶朝向（旋转 135 度）
      scene.value!.add(models.ship); // 添加到场景
      loading.loaded += 1; // 更新加载进度
    });
  };

  /**
   * 加载 CSS2D 标签
   * 在船体四周添加吃水标记标签，用于显示船舶吃水深度信息
   */
  const loadLabels = () => {
    // 船艏吃水标签（船头位置）
    const obj1 = loadCSS2DByVue(WidgetLabel, {
      name: "船艏吃水11.5米",
    });
    obj1.position.set(139, -38, 179); // 设置标签在 3D 空间中的位置
    scene.value?.add(obj1); // 添加到场景

    // 左舷船舯吃水标签（船身左侧中部）
    const obj2 = loadCSS2DByVue(WidgetLabel, {
      name: "左舷船舯吃水11.5米",
    });
    obj2.position.set(28, -32, 26);
    scene.value?.add(obj2);

    // 右舷船舯吃水标签（船身右侧中部）
    const obj3 = loadCSS2DByVue(WidgetLabel, {
      name: "右舷船舯吃水11.5米",
    });
    obj3.position.set(-18, -38, 58);
    scene.value?.add(obj3);

    // 船艉吃水标签（船尾位置）
    const obj4 = loadCSS2DByVue(WidgetLabel, {
      name: "船艉吃水11.5米",
    });
    obj4.position.set(-95, -39, -67);
    scene.value?.add(obj4);
  };

  // Vue nextTick 回调：DOM 更新完成后执行场景初始化
  nextTick(() => {
    boostrap(); // 启动场景初始化流程
    loadLabels(); // 加载标签（无需等待模型加载完成）

    const axesHelper = new THREE.AxesHelper(100);
    scene.value?.add(axesHelper);
  });

  // 返回容器引用，供外部组件挂载使用
  return { container };
}

export default useShip;
