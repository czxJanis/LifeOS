import { applyDimensions, buildCenters } from '../lib/body-morph';
import { useEffect, useRef, useState } from 'react';
import { loadBodyMesh, type BodyDimensions } from '../lib/body-mesh';
import { BodyFigureFallback } from './BodyFigureFallback';

const vertex = `attribute vec3 position; attribute vec3 normal; attribute vec3 color; uniform float angle; uniform float aspect; varying vec3 N; varying vec3 C;
void main() { float c=cos(angle),s=sin(angle); mat3 rotation=mat3(c,0.,-s,0.,1.,0.,s,0.,c); vec3 p=rotation*position; N=rotation*normal; C=color; float scale=1.82; gl_Position=vec4(p.x*scale/aspect,(p.y-.5)*scale,-p.z*.6,1.); }`;

const fragment = `precision highp float; varying vec3 N; varying vec3 C;
void main(){
  vec3 n=normalize(N);
  if(n.z<0.)n=-n;
  // 顶点色来自混元 3D 生成的贴图（sRGB），直接作为固有色
  vec3 base=C;
  vec3 light=normalize(vec3(-.55,.9,1.35));
  float wrap=max(dot(n,light)*.5+.5,0.);
  float rim=pow(1.-abs(n.z),3.);
  float shine=pow(max(dot(reflect(-light,n),vec3(0.,0.,1.)),0.),26.);
  gl_FragColor=vec4(base*(.38+wrap*.72)+vec3(1.,.96,.9)*shine*.06+vec3(.60,.76,.66)*rim*.08,1.);
}`;

export function BodyFigure(props: BodyDimensions & { modelUrl?: string; modelLabel?: string; morph?: boolean; gender?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<((angle: number) => void) | null>(null);
  const morph = useRef<((dims: BodyDimensions) => void) | null>(null);
  const drag = useRef<{ x: number; angle: number } | null>(null);
  const rotation = useRef(-.28);
  const [view, setView] = useState('立体');
  const [fallback, setFallback] = useState(false);
  const dimensions = useRef(props);
  const { height, bust, waist, hip, modelUrl, modelLabel, gender } = props;
  // 内置模型按用户围度形变（按性别选基准）；自定义上传模型几何未知，按原形显示
  const shouldMorph = props.morph !== false;

  // 三围变化时重新形变（模型已加载才生效）
  useEffect(() => {
    dimensions.current = { height, bust, waist, hip };
    morph.current?.(dimensions.current);
  }, [height, bust, waist, hip]);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const gl = element.getContext('webgl', { antialias: true, alpha: true });
    if (!gl) { setFallback(true); return; }
    let disposed = false;
    const shaders: WebGLShader[] = [], buffers: WebGLBuffer[] = [];
    let program: WebGLProgram | null = null;
    let observer: ResizeObserver | undefined;
    rotation.current = -.28;
    setView('立体');
    setFallback(false);
    function cleanup() { renderer.current=null; observer?.disconnect(); for(const b of buffers)gl!.deleteBuffer(b); if(program)gl!.deleteProgram(program);for(const s of shaders)gl!.deleteShader(s); }
    loadBodyMesh(modelUrl).then((mesh) => {
      if (disposed) return;
      try {
        const compile = (type: number, code: string) => { const shader=gl.createShader(type); if(!shader)throw new Error('Shader unavailable');shaders.push(shader);gl.shaderSource(shader,code);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader)||'Shader failed');return shader; };
        program=gl.createProgram(); if(!program)throw new Error('Program unavailable');
        gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error('Link failed');gl.useProgram(program);
        const deformedPos = new Float32Array(mesh.positions.length);
        const deformedNor = new Float32Array(mesh.normals.length);
        const centers = shouldMorph ? buildCenters(mesh.positions) : null;
        const attributes: [string, Float32Array | Uint8Array, number, boolean][] = [['position',deformedPos,3,false],['normal',deformedNor,3,false],['color',mesh.colors,3,true]];
        for(const [name,data,size,normalized] of attributes) {
          const buffer=gl.createBuffer();if(!buffer)throw new Error('Buffer unavailable');buffers.push(buffer);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);const attribute=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(attribute);gl.vertexAttribPointer(attribute,size,normalized?gl.UNSIGNED_BYTE:gl.FLOAT,normalized,0,0);
        }
        const indices=gl.createBuffer();if(!indices)throw new Error('Index buffer unavailable');buffers.push(indices);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);
        const angle=gl.getUniformLocation(program,'angle'), aspect=gl.getUniformLocation(program,'aspect');
        renderer.current=(value:number)=>{if(!element.isConnected)return;const ratio=Math.min(window.devicePixelRatio||1,2),width=Math.max(1,Math.round(element.clientWidth*ratio)),height=Math.max(1,Math.round(element.clientHeight*ratio));if(element.width!==width||element.height!==height){element.width=width;element.height=height;}gl.viewport(0,0,width,height);gl.uniform1f(angle,value);gl.uniform1f(aspect,width/height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_SHORT,0);};
        morph.current=(dims:BodyDimensions)=>{
          if (centers) applyDimensions(mesh.positions,mesh.indices,dims,centers,deformedPos,deformedNor,gender);
          else { deformedPos.set(mesh.positions); deformedNor.set(mesh.normals); }
          gl.bindBuffer(gl.ARRAY_BUFFER,buffers[0]);gl.bufferSubData(gl.ARRAY_BUFFER,0,deformedPos);
          gl.bindBuffer(gl.ARRAY_BUFFER,buffers[1]);gl.bufferSubData(gl.ARRAY_BUFFER,0,deformedNor);
          renderer.current?.(rotation.current);
        };
        morph.current(dimensions.current);
        observer=new ResizeObserver(()=>renderer.current?.(rotation.current));observer.observe(element);renderer.current(rotation.current);
      } catch(error) { console.error('[body-figure]',error); cleanup();setFallback(true); }
    }).catch((error) => { if(disposed)return; console.error('[body-figure]',error); setFallback(true); });
    const lost=(event:Event)=>{event.preventDefault();setFallback(true);};element.addEventListener('webglcontextlost',lost);
    return ()=>{disposed=true;morph.current=null;element.removeEventListener('webglcontextlost',lost);cleanup();};
  }, [modelUrl, shouldMorph, gender]);
  function rotate(angle:number,label:string) {rotation.current=angle;renderer.current?.(angle);setView(label);}
  return <div className="body-model">
    <div className="body-model-stage">
      <div className="body-model-orbit" aria-hidden="true" />
      {fallback ? <BodyFigureFallback {...props} /> : <canvas ref={canvas} aria-label="可旋转的三维形体示意模型，左右方向键可旋转" tabIndex={0}
        onPointerDown={e=>{drag.current={x:e.clientX,angle:rotation.current};e.currentTarget.setPointerCapture(e.pointerId);}}
        onPointerMove={e=>{if(drag.current)rotate(drag.current.angle+(e.clientX-drag.current.x)*.012,'自由视角');}}
        onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}
        onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();rotate(rotation.current+(e.key==='ArrowLeft'?-.15:.15),'自由视角');}}} />}

    </div>
    {!fallback && <div className="body-model-views" aria-label="形体观察角度">{([['立体',-.28],['正面',0],['侧面',Math.PI/2],['背面',Math.PI]] as const).map(([label,angle])=><button key={label} className={view===label?'active':''} aria-pressed={view===label} onClick={()=>rotate(angle,label)}>{label}</button>)}</div>}
    <p className="body-model-caption">{fallback ? '当前设备不支持 3D，已显示比例示意图。' : '拖动模型或使用方向键，观察不同角度。'}<br/>{modelLabel ? `${modelLabel} · ${shouldMorph ? '按围度形变显示' : '按原形显示'}` : '基于真实人体扫描重建的形体模型，用于观察比例关系。'}</p>
  </div>;
}
