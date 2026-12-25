export type BodyDimensions = { height: number; bust: number; waist: number; hip: number };

export type BodyMesh = {
  positions: Float32Array;
  normals: Float32Array;
  colors: Uint8Array;
  indices: Uint16Array;
  height: number;
};

/**
 * 由真实女性人体扫描烘焙的轻量网格（约 3.2 万顶点 / 6.6 万面）。
 * 二进制格式：'BODY' + u32 version + u32 vertexCount + u32 triCount，
 * 随后是 Int16×3 位置、Int8×3 法线、Uint8×3 顶点色（v3 起）、Uint16×3 索引。
 * 顶点色取自混元 3D 生成的 baseColor 贴图，按最近顶点烘焙。
 */
let pending: Promise<BodyMesh> | null = null;

export function parseBodyMesh(buffer: ArrayBuffer): BodyMesh {
  const view = new DataView(buffer);
  if (view.getUint32(0, false) !== 0x424f4459) throw new Error('body model: bad header');
  const version = view.getUint32(4, true);
  if (version !== 3) throw new Error(`body model: unsupported version ${version}`);
  const vertexCount = view.getUint32(8, true);
  const triCount = view.getUint32(12, true);

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  let offset = 16;
  for (let i = 0; i < vertexCount * 3; i++) {
    positions[i] = view.getInt16(offset + i * 2, true) / 32767;
  }
  offset += vertexCount * 6;
  for (let i = 0; i < vertexCount * 3; i++) {
    normals[i] = view.getInt8(offset + i) / 127;
  }
  offset += vertexCount * 3;
  const colors = new Uint8Array(buffer, offset, vertexCount * 3);
  offset += vertexCount * 3;
  const indices = new Uint16Array(triCount * 3);
  for (let i = 0; i < triCount * 3; i++) {
    indices[i] = view.getUint16(offset + i * 2, true);
  }
  return { positions, normals, colors, indices, height: 1 };
}

export function loadBodyMesh(): Promise<BodyMesh> {
  if (!pending) {
    pending = fetch(`${import.meta.env.BASE_URL}models/body.bin?v=3`)
      .then((response) => {
        if (!response.ok) throw new Error(`body model: ${response.status}`);
        return response.arrayBuffer();
      })
      .then(parseBodyMesh)
      .catch((error) => {
        pending = null;
        throw error;
      });
  }
  return pending;
}
